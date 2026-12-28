"""Build a COROS snapshot from the public NAS calendar and published route archive."""

from datetime import datetime
import json
from math import isfinite
from pathlib import Path
import re
import sys

FIELDS = (
    "run_id",
    "name",
    "type",
    "subtype",
    "start_date_local",
    "moving_time",
    "distance",
    "elevation_gain",
)


def merge(archive, feed):
    # COROS publishes a complete calendar. Preserve only already published
    # GPS and heart rate for matching IDs, never private fields from the feed.
    previous = {row["run_id"]: row for row in archive}
    rows = feed["activities"]
    if feed["schema_version"] != 1 or not isinstance(rows, list) or not rows:
        raise ValueError("Missing public COROS calendar")
    result = {}
    for row in rows:
        key = row["run_id"]
        if type(key) is not int or not 0 < key < 2**53 or key in result:
            raise ValueError("Invalid COROS activity ID")
        if not all(isinstance(row[k], str) for k in ("name", "type", "subtype")):
            raise ValueError("Invalid COROS activity field")
        datetime.strptime(row["start_date_local"], "%Y-%m-%d %H:%M:%S")
        if not re.fullmatch(
            r"(?:(?:\d+) days?, )?\d+:\d\d:\d\d(?:\.\d+)?", row["moving_time"]
        ):
            raise ValueError("Invalid COROS duration")
        for field in ("distance", "elevation_gain"):
            if type(row[field]) not in (int, float) or not isfinite(row[field]):
                raise ValueError("Invalid COROS metric")
        item = {field: row[field] for field in FIELDS}
        old = previous.get(key, {})
        for field in ("average_heartrate", "summary_polyline"):
            if old.get(field):
                item[field] = old[field]
        result[key] = item
    return [result[key] for key in sorted(result)]


if __name__ == "__main__":
    archive, feed = map(Path, sys.argv[1:])
    snapshot = merge(json.loads(archive.read_bytes()), json.loads(feed.read_bytes()))
    lines = [
        json.dumps(row, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        for row in snapshot
    ]
    archive.write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")
