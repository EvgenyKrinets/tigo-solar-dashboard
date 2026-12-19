"""Local, unpruned storage for numeric panel readings."""

from contextlib import contextmanager
from datetime import UTC, datetime
import math
from pathlib import Path
import sqlite3

SECOND = 1_000_000
DAY = 86_400 * SECOND


def timestamp_us(value: datetime) -> int:
    """Use Recorder's timestamp at its original microsecond precision."""
    return round(value.timestamp() * SECOND)


def numeric(value: str) -> float | None:
    try:
        number = float(value)
    except (ValueError, TypeError):
        return None
    return number if math.isfinite(number) else None


class Archive:
    """An indexed archive outside the HACS installation directory."""

    def __init__(self, path: Path) -> None:
        self.path = path

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=15)
        try:
            with db:
                yield db
        finally:
            db.close()

    def initialize(self) -> None:
        if not self.path.exists():
            self.path.touch(mode=0o600, exist_ok=True)
        with self.connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS samples (
                    entity TEXT NOT NULL,
                    stamp INTEGER NOT NULL,
                    value REAL NOT NULL,
                    PRIMARY KEY (entity, stamp)
                ) WITHOUT ROWID;
                CREATE TABLE IF NOT EXISTS recorder_import (
                    entity TEXT PRIMARY KEY,
                    start INTEGER NOT NULL,
                    end INTEGER NOT NULL
                ) WITHOUT ROWID;
            """)

    def write(self, rows, *, imported=()) -> None:
        with self.connect() as db:
            db.executemany("INSERT OR IGNORE INTO samples VALUES (?, ?, ?)", rows)
            db.executemany("""
                INSERT INTO recorder_import VALUES (?, ?, ?)
                ON CONFLICT(entity) DO UPDATE SET
                    start = min(start, excluded.start),
                    end = max(end, excluded.end)
            """, imported)

    def imported_bounds(self, entities):
        with self.connect() as db:
            return {
                entity: db.execute(
                    "SELECT start, end FROM recorder_import WHERE entity = ?", (entity,)
                ).fetchone()
                for entity in entities
            }

    def roof_window(self, entities, start: int, end: int):
        """One last raw value per minute plus the preceding state for each entity."""
        minute = 60 * SECOND
        series = {}
        with self.connect() as db:
            db.execute("BEGIN")
            for entity in entities:
                previous = db.execute("""
                    SELECT stamp, value FROM samples
                    WHERE entity = ? AND stamp < ? ORDER BY stamp DESC LIMIT 1
                """, (entity, start)).fetchall()
                # SQLite takes bare columns from the row containing the sole MAX.
                # The primary key guarantees unique timestamps for each entity.
                rows = db.execute("""
                    SELECT max(stamp), value FROM samples
                    WHERE entity = ? AND stamp >= ? AND stamp < ?
                    GROUP BY stamp / ? ORDER BY max(stamp)
                """, (entity, start, end, minute)).fetchall()
                series[entity] = [{"t": stamp // 1000, "v": value}
                                  for stamp, value in previous + rows]
        return {"series": series, "start": start // 1000, "reduced": False}

    def trend(self, entities, start: int, end: int, series_count: int):
        """Limit chart points in SQLite, keeping raw rows for CSV export."""
        with self.connect() as db:
            db.execute("BEGIN")
            oldest = min(
                (row[0] for entity in entities if (row := db.execute(
                    "SELECT stamp FROM samples WHERE entity = ? ORDER BY stamp LIMIT 1",
                    (entity,),
                ).fetchone())),
                default=None,
            )
            if start == 0 and oldest is not None:
                start = oldest
            span = max(1, end - start)
            limit = min(1200 if span <= 2 * DAY else 900 if span <= 40 * DAY else 600,
                        48_000 // max(1, series_count))
            bucket = (span + limit - 1) // limit
            series = {}
            reduced = False
            for entity in entities:
                points = db.execute("""
                    SELECT stamp, value FROM samples
                    WHERE entity = ? AND stamp >= ? AND stamp < ?
                    ORDER BY stamp LIMIT ?
                """, (entity, start, end, limit + 1)).fetchall()
                if len(points) > limit:
                    reduced = True
                    points = db.execute("""
                        SELECT max(stamp), avg(value) FROM samples
                        WHERE entity = ? AND stamp >= ? AND stamp < ?
                        GROUP BY (stamp - ?) / ? ORDER BY max(stamp)
                    """, (entity, start, end, start, bucket)).fetchall()
                series[entity] = [{"t": stamp / 1000, "v": value} for stamp, value in points]
        return {
            "series": series,
            "start": start / 1000,
            "oldest": None if oldest is None else oldest / 1000,
            "reduced": reduced,
        }

    def export_page(self, entity, start, end, limit=4096):
        with self.connect() as db:
            return db.execute("""
                SELECT stamp, value FROM samples
                WHERE entity = ? AND stamp >= ? AND stamp < ?
                ORDER BY stamp LIMIT ?
            """, (entity, start, end, limit)).fetchall()


def iso_timestamp(stamp: int) -> str:
    seconds, micros = divmod(stamp, SECOND)
    return datetime.fromtimestamp(seconds, UTC).replace(microsecond=micros).isoformat()
