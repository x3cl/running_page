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

    def test_imports_only_centered_routes_and_keeps_published_fields(self):
        # Integer latitude/longitude pairs (-100, 200) and (100, -200).
        route = "fEoKoK~W"
        row = dict(
            self.row,
            route_format="relative-v1",
            summary_polyline=route,
            average_heartrate=99,
            private_detail="skip",
        )
        feed = {"schema_version": 1, "activities": [row]}
        published = [dict(self.row, summary_polyline=route)]
        for old in ([], [self.row], published):
            self.assertEqual(merge(old, feed), published)
        previous = [dict(self.row, summary_polyline="archived", average_heartrate=100)]
        self.assertEqual(merge(previous, feed), previous)

    def test_rounding_and_straight_lines(self):
        for line in ("dEqKmK`X", "VJs@S", "fE?oK?"):
            with self.subTest(line=line):
                row = dict(self.row, route_format="relative-v1", summary_polyline=line)
                result = merge([], {"schema_version": 1, "activities": [row]})
                self.assertEqual(result, [dict(self.row, summary_polyline=line)])

    def test_requires_per_activity_marker(self):
        for marker in ({}, {"route_format": "relative-v2"}):
            row = dict(self.row, summary_polyline="fEoKoK~W", **marker)
            feed = {
                "schema_version": 1,
                "route_format": "relative-v1",
                "activities": [row],
            }
            self.assertEqual(merge([], feed), [self.row])

    def test_ignores_malformed_and_absolute_routes_without_losing_activities(self):
        for line in (
            None,
            100,
            [],
            "",
            "??",  # Single point.
            "????",  # No movement.
            "@BC",  # Missing longitude.
            "@BCG_",  # Unfinished delta.
            "@BCG\n",
            "@BCG\x7f",
            "`?BCG",  # Noncanonical encoding of @.
            "______@BCG",  # Excessive continuation groups.
            "_c`|@_upzAAC",  # Absolute coordinates.
            "VJu@S",  # Latitude midpoint outside rounding tolerance.
            "fEwKoKfX",  # Longitude midpoint outside rounding tolerance.
            "@@i@Kd@F",  # Endpoints centered but intermediate point isn't.
            "`cidPNcgsia@_@",  # Centered but outside latitude limits.
            "N`gsia@_@cogtcA",  # Centered but outside longitude limits.
        ):
            with self.subTest(line=line):
                row = dict(self.row, route_format="relative-v1", summary_polyline=line)
                feed = {"schema_version": 1, "activities": [row]}
                self.assertEqual(merge([], feed), [self.row])

    def test_invalid_calendar(self):
        for rows in ([], [self.row, self.row], [dict(self.row, distance=float("nan"))]):
            with self.assertRaises(ValueError):
                merge([], {"schema_version": 1, "activities": rows})
