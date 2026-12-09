"""Mirror original activities from China to Global, on the Synology NAS."""

import argparse
from datetime import date, datetime, timedelta
import fcntl
from getpass import getpass
import os
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory

import httpx
from garmin_daily import SEARCH, ZONE, activity_window, authorize, records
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


def run_on_nas(ledger, start, end, weekly_state=None):
    import garth

    key = os.environ.pop("GARMIN_PERSONAL_API_KEY", "")
    session = os.environ.pop("GARMIN_GLOBAL_SESSION", "")
    if weekly_state is not None:
        import garmin_weekly

        stored = garmin_weekly.load(weekly_state)
        key, session = stored["cn"], stored["global"]
    if not sys.stdin.isatty() and not (key and session):
        raise SystemExit(
            "Both China and Global credentials are required. Open the relay in an SSH terminal."
        )
    if not key:
        key = getpass("Garmin China Personal API key: ").strip()
    if not key.startswith("GCDC_") or any(c.isspace() for c in key):
        raise SystemExit("Invalid China Personal API key format")
    destination = garth.Client()
    destination.configure(
        domain="garmin.com", ssl_verify=True, retries=0, telemetry_enabled=False
    )
    destination.sess.trust_env = False
    if session:
        destination.loads(session)
        if destination.domain != "garmin.com":
            raise SystemExit("A Garmin Global session is required")
    else:
        email = input("Garmin Global account email: ").strip()
        password = getpass("Garmin Global password: ")
        if not email or not password:
            raise SystemExit("Global credentials are required")
        destination.login(
            email, password, prompt_mfa=lambda: getpass("Garmin Global MFA code: ")
        )
    with httpx.Client(base_url=HOSTS["cn"], timeout=60, trust_env=False) as source:
        authorize(source, key)
        if weekly_state is None:
            relay(source, destination, ledger, start, end)
        else:
            try:
                for first, last in garmin_weekly.windows(ledger, end):
                    relay(source, destination, ledger, first, last)
            finally:
                refreshed = destination.dumps()
                if refreshed != session:
                    garmin_weekly.save(weekly_state, key, refreshed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    today = datetime.now(ZONE).date()
    options = parser.add_mutually_exclusive_group()
    options.add_argument("--weekly", action="store_true")
    options.add_argument("--setup-weekly", action="store_true")
    options.add_argument("--store-cn-key", action="store_true")
    options.add_argument(
        "--since", type=date.fromisoformat, default=today - timedelta(days=6)
    )
    args = parser.parse_args()
    if sys.platform != "linux" or not Path("/etc.defaults/VERSION").is_file():
        raise SystemExit("Cross-region transfers run on the Synology NAS only")
    if args.since > today:
        parser.error("start date is in the future")
    os.umask(0o077)
    state = Path.home() / ".local/state/running-page-relay"
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (state / "relay.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit("A cross-region transfer is already running")
        if args.store_cn_key:
            from garmin_weekly import stage_cn

            stage_cn(state)
            return
        if args.setup_weekly:
            from garmin_weekly import setup

            setup(state)
            return
        with sqlite3.connect(state / "cross-region.sqlite3") as ledger:
            run_on_nas(ledger, args.since, today, state if args.weekly else None)
    print("Cross-region check complete.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Upstream exceptions can include account details or response bodies.
        raise SystemExit(
            f"Transfer stopped ({type(error).__name__}); check credentials and the NAS ledger."
        )
