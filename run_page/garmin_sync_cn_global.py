"""Mirror original activities from China to Global, on the owner's Mac only."""

import argparse
from datetime import date, datetime, timedelta
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory

import httpx
from garmin_daily import SEARCH, ZONE, activity_window, authorize, credential, records
from garmin_personal_sync import HOSTS, MAX_FILE_SIZE, save_original


def utc_start(activity):
    raw = activity.get("startTimeGMT")
    if not raw:
        raise ValueError("Missing GMT start time; cannot check for duplicates")
    return datetime.fromisoformat(raw.replace("Z", "+00:00")).strftime(
        "%Y-%m-%d %H:%M:%S"
    )


def signature(activity):
    return (round(float(activity["duration"])), round(float(activity["distance"])))


def global_starts(client, start, end):
    starts = {}
    offset = 0
    while True:
        response = client.connectapi(
            SEARCH,
            params=dict(
                startDate=str(start), endDate=str(end), start=offset, limit=100
            ),
        )
        page = records(response, ("activities", "activityList", "data"))
        previous = len(starts)
        for row in page:
            starts.setdefault(utc_start(row), set()).add(signature(row))
        if len(page) < 100:
            return starts
        if len(starts) == previous:
            raise ValueError("Global pagination did not advance")
        offset += len(page)


def relay(source, destination, ledger, start, end):
    ledger.execute(
        "CREATE TABLE IF NOT EXISTS transfers (id TEXT PRIMARY KEY, status TEXT NOT NULL)"
    )
    pending = {
        key: row
        for key, row in activity_window(source, start, end).items()
        if not ledger.execute(
            "SELECT 1 FROM transfers WHERE id=? AND status='confirmed'", (key,)
        ).fetchone()
    }
    if not pending:
        return
    # Pad the target date range for accounts with different local time zones.
    starts = global_starts(
        destination, start - timedelta(days=1), end + timedelta(days=1)
    )
    for ident, row in pending.items():
        stamp = utc_start(row)
        if stamp in starts and signature(row) not in starts[stamp]:
            raise RuntimeError(
                f"Conflicting activity start time for {ident}; manual review needed"
            )
        if stamp not in starts:
            if ledger.execute(
                "SELECT 1 FROM transfers WHERE id=?", (ident,)
            ).fetchone():
                raise RuntimeError(
                    f"Check Global import for {ident} before retrying an uncertain upload"
                )
            with TemporaryDirectory() as tmp:
                folders = {ext: Path(tmp) for ext in ("fit", "gpx", "tcx")}
                data = bytearray()
                with source.stream(
                    "GET", f"/download-service/files/activity/{ident}"
                ) as response:
                    response.raise_for_status()
                    for chunk in response.iter_bytes(chunk_size=65536):
                        if len(data) + len(chunk) > MAX_FILE_SIZE:
                            raise ValueError("Original activity exceeds size limit")
                        data.extend(chunk)
                save_original(ident, data, folders)
                with ledger:
                    ledger.execute(
                        "INSERT INTO transfers VALUES (?, 'uncertain')", (ident,)
                    )
                with next(Path(tmp).iterdir()).open("rb") as original:
                    result = destination.upload(original)
                detail = result.get("detailedImportResult") or {}
                if not detail.get("successes"):
                    raise RuntimeError(f"Global did not confirm import of {ident}")
                starts[stamp] = {signature(row)}
        with ledger:
            ledger.execute(
                "INSERT OR REPLACE INTO transfers VALUES (?, 'confirmed')", (ident,)
            )


def main():
    if sys.platform != "darwin":
        raise SystemExit("Cross-region transfers run on the Mac only")
    import garth

    today = datetime.now(ZONE).date()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--since", type=date.fromisoformat, default=today - timedelta(days=6)
    )
    args = parser.parse_args()
    if args.since > today:
        parser.error("start date is in the future")
    destination = garth.Client()
    destination.loads(
        credential("GARMIN_GLOBAL_SESSION", "running_page.garmin.global.session")
    )
    if destination.domain != "garmin.com":
        raise SystemExit("A Garmin Global session is required")
    destination.configure(ssl_verify=True, retries=0, telemetry_enabled=False)
    state = Path.home() / "Library/Application Support/running_page"
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with sqlite3.connect(state / "cross-region.sqlite3") as ledger, httpx.Client(
        base_url=HOSTS["cn"], timeout=60, trust_env=False
    ) as source:
        authorize(source)
        relay(source, destination, ledger, args.since, today)


if __name__ == "__main__":
    main()
