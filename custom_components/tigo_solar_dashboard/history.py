"""Capture live states and copy retained Home Assistant Recorder history."""

import asyncio
from collections import defaultdict
from datetime import UTC, datetime, timedelta
import logging
from itertools import islice

from homeassistant.components.recorder import get_instance
from homeassistant.components.recorder.db_schema import States, StatesMeta
from homeassistant.components.recorder.history import get_significant_states
from homeassistant.components.recorder.util import session_scope
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_state_change_event, async_track_time_interval
from homeassistant.util import dt as dt_util
from sqlalchemy import select

from .archive import Archive, DAY, SECOND, numeric, timestamp_us
from .const import TREND_FIELDS

_LOGGER = logging.getLogger(__name__)
IMPORT_GROUP = 24
IMPORT_OVERLAP = 300 * SECOND


def mapped_entities(data):
    return {
        entity
        for panel in data["panels"]
        for field, entity in panel.get("entities", {}).items()
        if field in TREND_FIELDS and entity
    }


def _recorder_starts(hass, entities):
    """Get the oldest retained timestamp for each entity using Recorder's index."""
    first_stamp = (
        select(States.last_updated_ts)
        .where(States.metadata_id == StatesMeta.metadata_id)
        .order_by(States.last_updated_ts)
        .limit(1)
        .scalar_subquery()
    )
    with session_scope(hass=hass, read_only=True) as session:
        return {
            entity: round(stamp * SECOND)
            for entity, stamp in session.execute(
                select(StatesMeta.entity_id, first_stamp)
                .where(StatesMeta.entity_id.in_(entities))
            )
            if stamp is not None
        }


def _read_recorder(hass, entities, start, end):
    """Recorder uses open intervals. Filter to our half-open boundaries."""
    states = get_significant_states(
        hass,
        datetime.fromtimestamp((start - 1) / SECOND, UTC),
        datetime.fromtimestamp(end / SECOND, UTC),
        list(entities),
        include_start_time_state=False,
        significant_changes_only=False,
        no_attributes=True,
    )
    rows = []
    for entity, records in states.items():
        for state in records:
            stamp = timestamp_us(state.last_updated)
            if start <= stamp < end and (value := numeric(state.state)) is not None:
                rows.append((entity, stamp, value))
    return rows


class History:
    """Manage live capture and a resumable, deduplicated Recorder import."""

    def __init__(self, hass, entry, archive: Archive):
        self.hass = hass
        self.entry = entry
        self.archive = archive
        self.entities = set()
        self.pending = []
        self.flush_lock = asyncio.Lock()
        self.query_lock = asyncio.Semaphore(2)
        self.import_task = None
        self.import_requested = False
        self.import_status = "idle"
        self._unsubscribe = None
        self._stop_flush = async_track_time_interval(
            hass, self.flush, timedelta(seconds=5)
        )
        self._stop_listener = hass.bus.async_listen_once(
            EVENT_HOMEASSISTANT_STOP, self.stop
        )

    @callback
    def update_entities(self, data):
        entities = mapped_entities(data)
        if entities == self.entities:
            return
        if self._unsubscribe:
            self._unsubscribe()
        self.entities = entities
        self._unsubscribe = async_track_state_change_event(
            self.hass, entities, self._capture
        ) if entities else None
        self.request_import()

    @callback
    def _capture(self, event):
        state = event.data["new_state"]
        if state is not None and (value := numeric(state.state)) is not None:
            self.pending.append((state.entity_id, timestamp_us(state.last_updated), value))

    async def flush(self, _now=None):
        async with self.flush_lock:
            if not self.pending:
                return
            rows, self.pending = self.pending, []
            try:
                await self.hass.async_add_executor_job(self.archive.write, rows)
            except Exception:
                self.pending[:0] = rows
                _LOGGER.exception("Could not write Tigo archive; will retry")

    @callback
    def request_import(self):
        self.import_requested = True
        self.import_status = "importing"
        if self.import_task is None or self.import_task.done():
            self.import_task = self.entry.async_create_background_task(
                self.hass, self._run_import(), "Tigo history import"
            )

    async def _run_import(self):
        while self.import_requested:
            self.import_requested = False
            try:
                await self._import()
            except Exception:
                self.import_status = "error"
                _LOGGER.exception("Tigo Recorder history import failed; retrying in one minute")
                await asyncio.sleep(60)
                self.import_requested = True
        self.import_status = "idle"

    async def _import(self):
        try:
            recorder = get_instance(self.hass)
        except KeyError:
            return  # Recorder is optional for live archive collection.
        if not await asyncio.shield(recorder.async_db_ready):
            raise RuntimeError("Home Assistant Recorder database is unavailable")
        # A migration can start while Recorder still has recent states queued.
        await recorder.async_block_till_done()
        recent_end = timestamp_us(dt_util.utcnow()) + 1
        checkpoint_end = recent_end - IMPORT_OVERLAP
        entities = tuple(sorted(self.entities))
        available = {}
        entity_iter = iter(entities)
        while batch := tuple(islice(entity_iter, IMPORT_GROUP)):
            available.update(await recorder.async_add_executor_job(_recorder_starts, self.hass, batch))
        bounds = await self.hass.async_add_executor_job(self.archive.imported_bounds, available)
        intervals = defaultdict(list)
        for entity, stamp in available.items():
            # Align starts to UTC days so nearby sensors can share their queries.
            oldest = stamp // DAY * DAY
            saved = bounds[entity]
            if saved is None:
                intervals[(oldest, recent_end)].append(entity)
                continue
            first, last = saved
            if oldest < first:
                intervals[(oldest, min(first, recent_end))].append(entity)
            intervals[(max(oldest, last), recent_end)].append(entity)
        for (start, finish), group in intervals.items():
            if start >= finish:
                continue
            entity_iter = iter(group)
            while batch := tuple(islice(entity_iter, IMPORT_GROUP)):
                cursor = start
                while cursor < finish:
                    stop = min(cursor + DAY, finish)
                    rows = await recorder.async_add_executor_job(
                        _read_recorder, self.hass, batch, cursor, stop
                    )
                    await self.hass.async_add_executor_job(self.archive.write, rows)
                    cursor = stop
                checkpoint = [(entity, start, min(checkpoint_end, finish)) for entity in batch
                              if start < min(checkpoint_end, finish)]
                await self.hass.async_add_executor_job(
                    lambda: self.archive.write((), imported=checkpoint)
                )

    async def stop(self, _event=None):
        if self._stop_flush:
            self._stop_flush()
            self._stop_flush = None
        if self._stop_listener:
            if _event is None:
                self._stop_listener()
            self._stop_listener = None
        if self._unsubscribe:
            self._unsubscribe()
            self._unsubscribe = None
        if self.import_task and not self.import_task.done():
            self.import_task.cancel()
            await asyncio.gather(self.import_task, return_exceptions=True)
        await self.flush()
