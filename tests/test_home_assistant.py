"""Run an upgrade, live capture, reload and restart on Home Assistant Core."""

import asyncio
import csv
from datetime import UTC, datetime, timedelta
import io
import logging
from pathlib import Path
import shutil
import socket
from tempfile import TemporaryDirectory
from time import perf_counter
from types import MappingProxyType
import unittest
from unittest.mock import patch

import ifaddr

from aiohttp import ClientSession
from homeassistant import bootstrap, loader
from homeassistant.components.recorder import get_instance
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

DOMAIN = "tigo_solar_dashboard"
ROOT = Path(__file__).resolve().parents[1]
PANELS = [
    {
        "id": f"A{index:02d}",
        "string": "A",
        "entities": {"power": f"sensor.tigo_a{index:02d}_power"},
        "x": None,
        "y": None,
    }
    for index in range(1, 49)
]
ENTITY = PANELS[0]["entities"]["power"]


class HomeAssistantTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name)
        shutil.copytree(ROOT / "custom_components", self.path / "custom_components")
        self.hass = None
        # Keep the test on loopback even in sandboxes with no adapter enumeration.
        loopback = ifaddr.Adapter("lo", "lo", [ifaddr.IP("127.0.0.1", 8, "lo")], index=1)
        self.enterContext(patch("ifaddr.get_adapters", return_value=[loopback]))

    async def asyncTearDown(self):
        if self.hass:
            await self.hass.async_stop(force=True)

    async def boot(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        self.hass = HomeAssistant(str(self.path))
        self.hass.config.skip_pip = True
        loader.async_setup(self.hass)
        configured = await bootstrap.async_from_config_dict({
            "homeassistant": {"name": "Archive test", "latitude": 0, "longitude": 0,
                              "elevation": 0, "unit_system": "metric", "time_zone": "UTC"},
            "frontend": {},
            "recorder": {"auto_purge": False, "commit_interval": 1},
            "http": {"server_host": "127.0.0.1", "server_port": self.port},
        }, self.hass)
        self.assertIs(configured, self.hass)
        await self.hass.async_start()
        self.assertTrue(await get_instance(self.hass).async_db_ready)
        self.base_url = f"http://127.0.0.1:{self.port}"

    async def await_import(self):
        history = self.hass.data[DOMAIN]["history"]
        if history.import_task is not None:
            await asyncio.wait_for(asyncio.shield(history.import_task), 25)
        self.assertEqual(history.import_status, "idle")
        return history

    async def archive_rows(self, history, entity):
        return await self.hass.async_add_executor_job(
            history.archive.export_page, entity, 0, 10**18
        )

    async def check_api(self, old, recent):
        user = await self.hass.auth.async_create_user("Archive test")
        token = await self.hass.auth.async_create_refresh_token(user, client_id=self.base_url)
        headers = {"Authorization": f"Bearer {self.hass.auth.async_create_access_token(token)}"}
        request = {"start": 0, "end": round(datetime.now(UTC).timestamp() * 1000),
                   "series": [{"panel": "A01", "metric": "power"}]}
        async with ClientSession() as client:
            url = f"{self.base_url}/api/{DOMAIN}/history/csv"
            async with client.post(url, json=request) as response:
                self.assertEqual(response.status, 401)
            async with client.ws_connect(f"{self.base_url}/api/websocket") as ws:
                self.assertEqual((await ws.receive_json())["type"], "auth_required")
                await ws.send_json({
                    "type": "auth", "access_token": headers["Authorization"].split()[1]
                })
                self.assertEqual((await ws.receive_json())["type"], "auth_ok")
                await ws.send_json({"id": 1, "type": "tigo_dashboard/history", **request})
                response = await ws.receive_json()
                self.assertTrue(response["success"], response)
                result = response["result"]
                self.assertEqual(result["oldest"], old / 1000)
                self.assertEqual(result["series"][0]["points"], [
                    {"t": old / 1000, "v": 42.12345},
                    {"t": recent / 1000, "v": 51.23456},
                ])
                minute = recent // 60_000_000 * 60_000
                window = {**request, "type": "tigo_dashboard/history", "roof_window": True,
                          "start": minute, "end": minute + 60_000}
                await ws.send_json({"id": 2, **window})
                response = await ws.receive_json()
                self.assertTrue(response["success"], response)
                points = response["result"]["series"][0]["points"]
                self.assertEqual(points[-1], {"t": recent // 1000, "v": 51.23456})
                await ws.send_json({"id": 3, **window, "end": minute + 31 * 60_000})
                self.assertFalse((await ws.receive_json())["success"])
            async with client.post(url, json=request, headers=headers) as response:
                self.assertEqual(response.status, 200)
                data = list(csv.DictReader(io.StringIO((await response.read()).decode("utf-8-sig"))))
                self.assertEqual(len(data), 2)
                self.assertEqual(float(data[0]["value"]), 42.12345)
                self.assertEqual(data[0]["panel"], "A01")

    async def test_migrate_reload_purge_and_restart(self):
        await self.boot()
        # v2.23.48 stored only mappings and settings here; Recorder held the readings.
        await Store(self.hass, 1, DOMAIN).async_save({"panels": PANELS, "roof": "", "settings": {}})
        # Put genuine Home Assistant Recorder rows into the pre-upgrade database.
        now = datetime.now(UTC)
        old_time = (now - timedelta(days=35)).replace(microsecond=123456)
        recent_time = (now - timedelta(days=5)).replace(microsecond=654321)
        for panel in PANELS:
            entity = panel["entities"]["power"]
            self.hass.states.async_set_internal(entity, "42.12345", {}, False, None, None,
                                                old_time.timestamp())
            self.hass.states.async_set_internal(entity, "51.23456", {}, False, None, None,
                                                recent_time.timestamp())
        await self.hass.async_block_till_done()
        await get_instance(self.hass).async_block_till_done()
        old = round(old_time.timestamp() * 1_000_000)
        recent = round(recent_time.timestamp() * 1_000_000)
        entry = ConfigEntry(domain=DOMAIN, title="Tigo Solar Dashboard", data={},
                            discovery_keys=MappingProxyType({}), subentries_data=(), options={}, source="user",
                            entry_id=None, unique_id=DOMAIN, version=1, minor_version=1,
                            pref_disable_new_entities=False, pref_disable_polling=False)
        started = perf_counter()
        await self.hass.config_entries.async_add(entry)
        self.assertIs(entry.state, ConfigEntryState.LOADED)
        history = await self.await_import()
        print(f"48-panel Home Assistant setup and test migration: {perf_counter()-started:.2f}s")
        self.assertEqual(await self.archive_rows(history, ENTITY), [
            (old, 42.12345), (recent, 51.23456)
        ])
        self.assertEqual(self.hass.data[DOMAIN]["data"]["panels"], PANELS)
        await self.check_api(old, recent)

        history.request_import()
        await self.await_import()
        self.assertEqual(len(await self.archive_rows(history, ENTITY)), 2)
        self.hass.states.async_set(ENTITY, "72.34567")
        # Reload must flush queued writes and register each API route only once.
        self.assertTrue(await self.hass.config_entries.async_reload(entry.entry_id))
        history = await self.await_import()
        self.assertEqual([row[1] for row in await self.archive_rows(history, ENTITY)],
                         [42.12345, 51.23456, 72.34567])

        await self.hass.services.async_call("recorder", "purge", {"keep_days": 1}, blocking=True)
        await get_instance(self.hass).async_block_till_done()
        await self.hass.async_stop()
        self.hass = None
        await self.boot()
        history = await self.await_import()
        self.assertEqual([row[1] for row in await self.archive_rows(history, ENTITY)],
                         [42.12345, 51.23456, 72.34567])
        self.assertEqual((await self.archive_rows(history, PANELS[-1]["entities"]["power"]))[0][0], old)


if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING)
    unittest.main()
