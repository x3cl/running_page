import unittest

from run_page.public_coros_feed import merge


class PublicCorosFeedTest(unittest.TestCase):
    def setUp(self):
        self.row = {
            "run_id": 1234,
            "type": "Run",
            "subtype": "trail",
            "name": "Trail",
            "start_date_local": "2025-02-01 00:00:00",
            "moving_time": "0:42:00",
            "distance": 5000,
            "elevation_gain": 120,
        }

    def test_full_calendar_matches_only_published_route_ids(self):
        old = [
            {"run_id": 1},
            dict(self.row, summary_polyline="published", average_heartrate=100),
        ]
        calendar = [
            dict(self.row, run_id=5678, summary_polyline="unpublished", extra="skip"),
            dict(self.row, distance=5100, average_heartrate=99),
        ]
        feed = {"schema_version": 1, "activities": calendar}
        result = merge(old, feed)
        self.assertEqual(
            result, [dict(old[1], distance=5100), dict(self.row, run_id=5678)]
        )
        self.assertEqual(merge(result, feed), result)

    def test_invalid_calendar(self):
        for rows in ([], [self.row, self.row], [dict(self.row, distance=float("nan"))]):
            with self.assertRaises(ValueError):
                merge([], {"schema_version": 1, "activities": rows})
