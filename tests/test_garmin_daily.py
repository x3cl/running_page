"""Offline contracts for the daily feed and NAS-only cross-region relay."""

import io
import json
from datetime import date
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from zipfile import ZipFile

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "run_page"))
from garmin_daily import SEARCH, SUMMARY, refresh
from garmin_sync_cn_global import relay

DAY = date(2026, 12, 8)
ACTIVITY = dict(
    activityId=41,
    startTimeLocal="2026-12-08 09:00:00",
    startTimeGMT="2026-12-08 01:00:00",
    duration=1800,
    distance=5000,
    activityName="private title",
    beginLatitude=10,
)


class Contracts(unittest.TestCase):
    def test_feed_minimizes_data_and_corrects_yesterday(self):
        calls = []

        def fake(req):
            calls.append(req.url.path)
            if req.url.path == SEARCH:
                return httpx.Response(200, json={"activityList": [ACTIVITY, ACTIVITY]})
            self.assertEqual(req.url.path, SUMMARY)
            return httpx.Response(
                200,
                json={
                    "data": [
                        dict(calendarDate=str(DAY), calories={"burnedTotal": 2160})
                    ]
                },
            )

        with (
            tempfile.TemporaryDirectory() as tmp,
            httpx.Client(
                base_url="https://unit.invalid", transport=httpx.MockTransport(fake)
            ) as client,
        ):
            output = Path(tmp) / "daily.json"
            refresh(output, client, DAY)
            doc = json.loads(output.read_text())
            self.assertEqual(
                doc["days"][str(DAY)],
                dict(
                    activity_count=1, duration_s=1800, distance_m=5000, total_kcal=2160
                ),
            )
            self.assertIsNone(doc["days"]["2026-12-07"]["total_kcal"])
            self.assertNotIn("private title", output.read_text())
            self.assertEqual(calls, [SUMMARY, SEARCH])

    def test_new_activity_is_uploaded_once(self):
        blob = io.BytesIO()
        with ZipFile(blob, "w") as archive:
            archive.writestr("from-watch.fit", b"original FIT")

        def fake(request):
            if request.url.path == SEARCH:
                return httpx.Response(200, json=[ACTIVITY])
            return httpx.Response(200, content=blob.getvalue())

        class Global:
            def __init__(self):
                self.uploads = []

            def connectapi(self, *args, **kwargs):
                return []

            def upload(self, original):
                self.uploads.append(original.read())
                return {"detailedImportResult": {"successes": [{"internalId": 72}]}}

        dest = Global()
        with (
            sqlite3.connect(":memory:") as db,
            httpx.Client(
                base_url="https://unit.invalid", transport=httpx.MockTransport(fake)
            ) as source,
        ):
            relay(source, dest, db, DAY, DAY)
            relay(source, dest, db, DAY, DAY)
        self.assertEqual(dest.uploads, [b"original FIT"])

    def test_failed_upload_is_not_replayed(self):
        blob = io.BytesIO()
        with ZipFile(blob, "w") as z:
            z.writestr("activity.fit", b"original")

        def fake(req):
            if req.url.path == SEARCH:
                return httpx.Response(200, json=[ACTIVITY])
            return httpx.Response(200, content=blob.getvalue())

        class Destination:
            uploads = 0
            remote = []

            def connectapi(self, *args, **kwargs):
                return self.remote

            def upload(self, fp):
                self.uploads += 1
                raise TimeoutError

        dest = Destination()
        with (
            sqlite3.connect(":memory:") as db,
            httpx.Client(
                base_url="https://unit.invalid", transport=httpx.MockTransport(fake)
            ) as src,
        ):
            with self.assertRaises(TimeoutError):
                relay(src, dest, db, DAY, DAY)
            with self.assertRaisesRegex(RuntimeError, "uncertain upload"):
                relay(src, dest, db, DAY, DAY)
            dest.remote = [ACTIVITY]
            relay(src, dest, db, DAY, DAY)
            relay(src, dest, db, DAY, DAY)
            self.assertEqual(dest.uploads, 1)
            self.assertEqual(
                db.execute("select status from transfers").fetchone(), ("confirmed",)
            )


if __name__ == "__main__":
    unittest.main()
