"""Create a date-indexed feed of completed Shanghai calendar days."""

import argparse
from datetime import date, datetime, timedelta
import json
import math
import os
from pathlib import Path
import re
import subprocess
from tempfile import NamedTemporaryFile
from zoneinfo import ZoneInfo

import httpx
from garmin_personal_sync import HOSTS, TOKEN_PATH

ZONE = ZoneInfo("Asia/Shanghai")
SEARCH = "/activitylist-service/activities/search/activities"
SUMMARY = "/usersummary-service/v2/dailysummaries"


def credential(variable, service):
    value = os.getenv(variable)
    if not value:
        result = subprocess.run(
            ["/usr/bin/security", "find-generic-password", "-s", service, "-w"],
            capture_output=True,
            text=True,
        )
        if result.returncode:
            raise SystemExit(f"Missing Keychain item: {service}")
        value = result.stdout.strip()
    return value


def authorize(client, key=None):
    if key is None:
        key = credential("GARMIN_PERSONAL_API_KEY", "running_page.garmin.cn.personal")
    if not key.startswith("GCDC_") or any(c.isspace() for c in key):
        raise ValueError("Invalid Personal API key format")
    reply = client.post(TOKEN_PATH, headers={"Authorization": "ApiKey " + key})
    reply.raise_for_status()
    token = reply.text.strip()
    if not token or any(c.isspace() for c in token):
        raise ValueError("Invalid token response")
    client.headers["Authorization"] = "Bearer " + token


def records(payload, keys):
    if isinstance(payload, dict):
        for key in keys:
            if isinstance(payload.get(key), list):
                return payload[key]
    if isinstance(payload, list):
        return payload
    raise ValueError("Unexpected Garmin response structure")


def activity_window(client, start, end):
    found = {}
    offset = 0
    while True:
        reply = client.get(
            SEARCH,
            params=dict(
                startDate=str(start), endDate=str(end), limit=100, start=offset
            ),
        )
        reply.raise_for_status()
        page = records(reply.json(), ("activities", "activityList", "data"))
        before = len(found)
        for row in page:
            ident = str(row.get("activityId"))
            if not re.fullmatch(r"[1-9][0-9]*", ident):
                raise ValueError("Missing activity ID")
            found[ident] = row
        if len(page) < 100:
            return found
        if len(found) == before:
            raise ValueError("Garmin pagination did not advance")
        offset += len(page)


def number(value):
    if value is None:
        return None
    if type(value) not in (float, int) or not math.isfinite(value) or value < 0:
        raise ValueError("Unexpected metric value")
    return value


def aggregate(client, start, end):
    reply = client.get(SUMMARY, params=dict(startDate=str(start), endDate=str(end)))
    reply.raise_for_status()
    days = {}
    for delta in range((end - start).days + 1):
        day = str(start + timedelta(days=delta))
        days[day] = dict(activity_count=0, distance_m=0, duration_s=0, total_kcal=None)
    for row in records(reply.json(), ("data", "dailySummaries")):
        day = row["calendarDate"]
        if day in days:
            calories = row.get("calories") or {}
            days[day]["total_kcal"] = number(
                calories.get("burnedTotal", row.get("totalKilocalories"))
            )
    for row in activity_window(client, start, end).values():
        day = date.fromisoformat(row["startTimeLocal"][:10]).isoformat()
        if day not in days:
            continue
        item = days[day]
        item["activity_count"] += 1
        for name, source in [("distance_m", "distance"), ("duration_s", "duration")]:
            value = number(row.get(source))
            item[name] = (
                None
                if item[name] is None or value is None
                else round(item[name] + value, 2)
            )
    return days


def refresh(path, client, end):
    feed = (
        json.loads(path.read_text())
        if path.exists()
        else {"schema_version": 1, "timezone": "Asia/Shanghai", "days": {}}
    )
    if feed["schema_version"] != 1:
        raise ValueError("Unrecognized feed version")
    days = feed["days"]
    # Revisit two completed days for watch uploads, and catch up after downtime.
    start = end - timedelta(days=1)
    if days:
        start = min(start, date.fromisoformat(max(days)) + timedelta(days=1))
    while start <= end:
        stop = min(end, start + timedelta(days=6))
        for day, item in aggregate(client, start, stop).items():
            if item["total_kcal"] is None and day in days:
                item["total_kcal"] = days[day]["total_kcal"]
            days[day] = item
        start = stop + timedelta(days=1)
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as file:
        try:
            json.dump(feed, file, sort_keys=True, indent=2, allow_nan=False)
            file.write("\n")
            file.flush()
            os.replace(file.name, path)
        finally:
            Path(file.name).unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    with httpx.Client(base_url=HOSTS["cn"], timeout=45, trust_env=False) as client:
        authorize(client)
        refresh(args.output, client, datetime.now(ZONE).date() - timedelta(days=1))
