"""Tigo dashboard: uses existing Tigo sensors; does not control inverter/optimizers."""
from pathlib import Path
import inspect
import logging
from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.helpers import config_validation as cv

from . import api
from .archive import Archive
from .const import DOMAIN, STORAGE_VERSION
from .history import History

_LOGGER = logging.getLogger(__name__)

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    return True

async def async_setup_entry(hass: HomeAssistant, entry) -> bool:
    if DOMAIN in hass.data:
        return True
    store = Store(hass, STORAGE_VERSION, DOMAIN)
    data = await store.async_load() or {"panels": [], "roof": "", "settings": {}}
    archive = Archive(Path(hass.config.path(".storage", f"{DOMAIN}_history.sqlite3")))
    await hass.async_add_executor_job(archive.initialize)
    history = History(hass, entry, archive)
    hass.data[DOMAIN] = {"store": store, "data": data, "entry_id": entry.entry_id, "history": history}
    history.update_entities(data)
    registration_key = f"{DOMAIN}_registered"
    if registration_key not in hass.data:
        js_path = Path(__file__).parent / "frontend" / "tigo-dashboard.js"
        await hass.http.async_register_static_paths([
            StaticPathConfig("/tigo_solar_dashboard/tigo-dashboard.js", str(js_path), False)
        ])
        api.register(hass)
        hass.http.register_view(api.RoofImageView(hass))
        hass.http.register_view(api.HistoryCsvView(hass))
        hass.data[registration_key] = True
    try:
        await api.migrate_roof(hass)
    except OSError:
        _LOGGER.exception("Could not migrate legacy roof image; dashboard will still load")
    panel_result = panel_custom.async_register_panel(
        hass,
        webcomponent_name="tigo-solar-panel-v2-23-53",
        frontend_url_path="tigo-solar",
        module_url="/tigo_solar_dashboard/tigo-dashboard.js?v=2.23.53",
        sidebar_title="Tigo Solar",
        sidebar_icon="mdi:solar-panel-large",
        require_admin=False,
        config={},
    )
    if inspect.isawaitable(panel_result):
        await panel_result
    return True

async def async_unload_entry(hass: HomeAssistant, entry) -> bool:
    if DOMAIN in hass.data:
        frontend.async_remove_panel(hass, "tigo-solar")
        await hass.data[DOMAIN]["history"].stop()
        hass.data.pop(DOMAIN)
    return True
