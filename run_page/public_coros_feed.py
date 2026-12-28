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


def valid_relative_route(line):
    """Check a canonical polyline in integer units of 10^-5 degrees."""
    if not isinstance(line, str):
        return False
    limits = (9_000_000, 18_000_000)
    position = [0, 0]
    low = list(limits)
    high = [-limit for limit in limits]
    value = shift = count = 0
    for char in line:
        part = ord(char) - 63
        if not 0 <= part <= 63:
            return False
        value |= (part & 31) << shift
        if part & 32:
            shift += 5
            if shift > 25:  # Even a 360-degree delta fits in six groups.
                return False
            continue
        if shift and not part:  # Redundant leading zero group.
            return False
        axis = count % 2
        position[axis] += (value >> 1) ^ -(value & 1)
        if abs(position[axis]) > limits[axis]:
            return False
        low[axis] = min(low[axis], position[axis])
        high[axis] = max(high[axis], position[axis])
        count += 1
        value = shift = 0

    if shift or count < 4 or count % 2 or low == high:
        return False
    # The bounding box must be centered within one encoded unit on both axes.
    return all(abs(lo + hi) <= 2 for lo, hi in zip(low, high))


def merge(archive, feed):
    # Keep published routes and heart rates for matching IDs. New routes must
    # be explicitly marked by the NAS and independently checked for centering.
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
        if (
            "summary_polyline" not in item
            and row.get("route_format") == "relative-v1"
            and valid_relative_route(row.get("summary_polyline"))
        ):
            item["summary_polyline"] = row["summary_polyline"]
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
