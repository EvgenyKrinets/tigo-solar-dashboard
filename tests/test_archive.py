"""Archive storage and chart limits for a 48-panel installation."""

from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import unittest

from custom_components.tigo_solar_dashboard.archive import DAY, SECOND, Archive, iso_timestamp


class ArchiveTest(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "history.sqlite3"
        self.archive = Archive(self.path)
        self.archive.initialize()

    def test_roof_window_raw_last_per_minute_and_preceding_state(self):
        minute = 60 * SECOND
        start = 100 * minute
        self.archive.write([("a", start + offset, value) for offset, value in [
            (-minute, 1), (-1, 2), (0, 3), (minute - 1, 4),
            (minute, 0), (2 * minute, 99),
        ]])
        result = self.archive.roof_window(["a", "b"], start, start + 2 * minute)
        self.assertEqual([p["v"] for p in result["series"]["a"]], [2, 4, 0])
        self.assertEqual(result["series"]["b"], [])
        self.assertFalse(result["reduced"])

    def test_original_precision_and_duplicate_import_after_reopen(self):
        entity = "sensor.tigo_a1_power"
        first = 1_790_000_000 * SECOND + 123456
        rows = [(entity, first, 36.12345), (entity, first + 1, 77.87654)]
        self.archive.write(rows, imported=[(entity, first, first + 2)])
        reopened = Archive(self.path)
        reopened.initialize()
        reopened.write(rows, imported=[(entity, first, first + 2)])
        self.assertEqual(reopened.export_page(entity, first, first + 2), [
            (first, 36.12345), (first + 1, 77.87654)
        ])
        self.assertEqual(reopened.imported_bounds([entity])[entity], (first, first + 2))
        self.assertTrue(iso_timestamp(first).endswith(".123456+00:00"))

    def test_archive_beyond_14_days_and_bounded_48_panel_trend(self):
        first = 1_790_000_000 * SECOND
        entities = [f"sensor.tigo_a{panel}_{metric}" for panel in range(48)
                    for metric in ("power", "temperature", "voltage", "current",
                                   "rssi", "energy", "voltage_out", "current_out")]
        for day in range(45):
            self.archive.write(
                (entity, first + day * DAY + point * 1800 * SECOND, point + .12345)
                for entity in entities for point in range(48)
            )
        end = first + 45 * DAY
        start_time = perf_counter()
        day = self.archive.trend(entities[:1], end - DAY, end, 1)
        self.assertEqual(len(day["series"][entities[0]]), 48)
        print(f"Default one-panel day query on 829,440 rows: {perf_counter()-start_time:.4f}s")
        lifetime = self.archive.trend(entities, 0, end, len(entities))
        self.assertEqual(lifetime["start"], first / 1000)
        self.assertEqual(lifetime["oldest"], first / 1000)
        self.assertLessEqual(sum(map(len, lifetime["series"].values())), 48_000)
        self.assertTrue(lifetime["reduced"])
        self.assertEqual(len(self.archive.export_page(entities[-1], first, end)), 2160)
        self.assertEqual(self.archive.export_page(entities[-1], first, first + 1),
                         [(first, .12345)])


if __name__ == "__main__":
    unittest.main()
