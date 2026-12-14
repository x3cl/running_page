"""Apply a validated, public Garmin activity feed to the existing website archive."""

from datetime import date, datetime
import json
from pathlib import Path
import sys

SINCE = "2026-12-01"
PUBLIC = {
    "run_id",
    "name",
    "type",
    "subtype",
    "start_date",
    "start_date_local",
    "moving_time",
    "distance",
    "average_speed",
    "average_heartrate",
    "elevation_gain",
    "location_country",
    "summary_polyline",
    "streak",
}


def merge(archive, feed):
    if (
        feed["schema_version"] != 1
        or feed["since"] != SINCE
        or not isinstance(feed["activities"], list)
    ):
        raise ValueError("Unrecognized public activity feed")
    recent = feed["activities"]
    ids = set()
    prev = [row for row in archive if row["start_date_local"][:10] < SINCE]
    for row in recent:
        if set(row) != PUBLIC or type(row["run_id"]) is not int or row["run_id"] in ids:
            raise ValueError("Invalid public activity")
        ids.add(row["run_id"])
        if datetime.fromisoformat(row["start_date_local"]).date() < date.fromisoformat(
            SINCE
        ):
            raise ValueError("Activity outside the published period")
        for field in ("type", "name", "moving_time", "start_date"):
            if not isinstance(row[field], str):
                raise ValueError("Invalid public activity field")
    return sorted(
        prev + recent, key=lambda row: (row["start_date_local"], row["run_id"])
    )


if __name__ == "__main__":
    archive, feed = map(Path, sys.argv[1:])
    previous = json.loads(archive.read_text())
    updated = merge(previous, json.loads(feed.read_text()))
    if updated != previous:
        archive.write_text(json.dumps(updated, ensure_ascii=True))
