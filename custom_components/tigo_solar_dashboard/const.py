DOMAIN = "tigo_solar_dashboard"
STORAGE_VERSION = 1
TREND_UNITS = {
    "power": "W",
    "voltage_in": "V",
    "voltage_out": "V",
    "current_in": "A",
    "current_out": "A",
    "temperature": "°C",
    "energy": "kWh",
    "rssi": "dBm",
    "duty_cycle": "%",
}
TREND_FIELDS = frozenset(TREND_UNITS)
