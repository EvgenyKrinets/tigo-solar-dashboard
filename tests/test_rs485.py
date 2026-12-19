"""Regression tests for real discovery code."""
import unittest
from types import SimpleNamespace as NS
from unittest.mock import patch
from custom_components.tigo_solar_dashboard.api import discover, FIELDS, with_source_metadata, history_unit

class DiscoveryTest(unittest.TestCase):
    def scan(self, ids, source="auto", overrides=None):
        platforms = {i: "tigo_rs485" for i in ids if i.startswith("sensor.panel_")}
        platforms.update(overrides or {})
        registry = NS(async_get=lambda i: NS(platform=platforms[i]) if platforms.get(i) else None)
        hass = NS(states=NS(async_all=lambda _: [NS(entity_id=i) for i in ids]))
        with patch("custom_components.tigo_solar_dashboard.api.er.async_get", return_value=registry):
            return discover(hass, source)
    def test_legacy(self):
        ids = [f"sensor.tigotaptap_a{i}_{f}" for i in range(1,49) for f in FIELDS]
        panels = self.scan(ids)
        self.assertEqual(len(panels),48)
        for i,p in enumerate(panels,1):
            self.assertEqual(p["id"],f"A{i}")
            self.assertEqual(p["entities"],{f:f"sensor.tigotaptap_a{i}_{f}" for f in FIELDS})
    def test_rs485(self):
        ids = [f"sensor.panel_{s}{i}_{f}" for s in "ab" for i in range(1,13) for f in ("power","energy_today","current","voltage_in","voltage_out","temperature","rssi")]
        panels = self.scan(ids)
        self.assertEqual(len(panels),24)
        self.assertEqual([p["id"] for p in panels],[f"{s}{i}" for s in "AB" for i in range(1,13)])
        for p in panels:
            self.assertNotIn("current_out",p["entities"])
            self.assertEqual(p["entities"]["current_in"],f"sensor.panel_{p['id'].lower()}_current")
            self.assertEqual(p["entities"]["energy"],f"sensor.panel_{p['id'].lower()}_energy_today")
    def test_shuffled_rs485_discovery(self):
        order = [4,5,6,7,8,9,1,2,3,10,11,12]
        ids = [f"sensor.panel_{s}{i}_power" for s in "ba" for i in order]
        self.assertEqual([p["id"] for p in self.scan(ids, "rs485")], [f"{s}{i}" for s in "AB" for i in range(1,13)])
    def test_collision(self):
        ids = ["sensor.tigo_a1_power","sensor.panel_a1_power","sensor.panel_a1_current"]
        self.assertEqual(self.scan(ids)[0]["entities"],{"power":ids[0]})
        self.assertEqual(self.scan(ids,"rs485")[0]["entities"]["current_in"],ids[2])
    def test_sources(self):
        ids = ["sensor.tigo-a1_power","sensor.panel_b1_power"]
        self.assertEqual(len(self.scan(ids)),2)
        self.assertEqual(self.scan(ids,"legacy")[0]["id"],"A1")
        self.assertEqual(self.scan(ids,"rs485")[0]["id"],"B1")
    def test_foreign(self):
        i="sensor.panel_a1_power"
        for platform in ("template","mqtt",None):
            self.assertEqual(self.scan([i],overrides={i:platform}),[])
    def test_foreign_current(self):
        i="sensor.panel_a1_current"
        self.assertNotIn("current_in",self.scan(["sensor.panel_a1_power",i],overrides={i:"mqtt"})[0]["entities"])
    def test_alias_priority(self):
        ids=["sensor.panel_a1_power","sensor.panel_a1_current","sensor.panel_a1_current_in","sensor.panel_a1_energy","sensor.panel_a1_energy_today"]
        a=self.scan(ids)[0]["entities"]
        self.assertEqual(a,self.scan(ids[::-1])[0]["entities"])
        self.assertEqual(a["current_in"],ids[2])
        self.assertEqual(a["energy"],ids[3])
    def test_output_optional(self):
        self.assertIn("current_out",self.scan(["sensor.panel_a1_power","sensor.panel_a1_current_out"])[0]["entities"])
    def test_empty_or_unrelated(self):
        self.assertEqual(self.scan([]),[])
        self.assertEqual(self.scan(["sensor.panel_a1_temperature","sensor.other_a1_power"]),[])

    def test_slugified_labels_and_foreign_suffixes(self):
        ids = ["sensor.panel_a_12_power", "sensor.panel_dach_links_3_power",
               "sensor.panel_dach_links_3_voltage_in", "sensor.panel_roof_power",
               "sensor.panel_dach_links_3_current", "sensor.panel_fake_1_power",
               "sensor.panel_dach_links_3_energy_today", "sensor.panel_a_12_bad_field"]
        found = self.scan(ids, "rs485", {"sensor.panel_fake_1_power": "mqtt"})
        self.assertEqual([p["id"] for p in found], ["A_12", "DACH_LINKS_3", "ROOF"])
        self.assertEqual([p["string"] for p in found], ["A", "DACH_LINKS", "Other"])
        self.assertEqual(found[1]["entities"], {
            "power": ids[1], "voltage_in": ids[2], "current_in": ids[4], "energy": ids[6]
        })

    def test_legacy_and_slugs_do_not_collide(self):
        ids = ["sensor.tigo_a12_power", "sensor.panel_a_12_power",
               "sensor.panel_a12_power"]
        found = self.scan(ids)
        self.assertEqual({p["id"]: p["entities"]["power"] for p in found},
                         {"A12": ids[0], "A_12": ids[1]})

    def test_source_metadata_is_not_persisted(self):
        saved = {"panels": [{"id": "A1", "entities": {"power": "sensor.renamed",
                            "rssi": "sensor.legacy_rssi"}, "x": 8, "y": 12}]}
        registry = NS(async_get=lambda i: NS(platform="tigo_rs485") if i=="sensor.renamed" else None)
        with patch("custom_components.tigo_solar_dashboard.api.er.async_get", return_value=registry):
            result = with_source_metadata(NS(), saved)
        self.assertEqual(result["panels"][0]["rs485Fields"], ["power"])
        self.assertNotIn("rs485Fields", saved["panels"][0])
        self.assertEqual(result["panels"][0]["x"], 8)

    def test_rssi_csv_units_derive_from_actual_source(self):
        state = NS(attributes={})
        hass = NS(states=NS(get=lambda _: state))
        registry = NS(async_get=lambda i: NS(platform="tigo_rs485") if i=="sensor.renamed" else None)
        with patch("custom_components.tigo_solar_dashboard.api.er.async_get", return_value=registry):
            self.assertEqual(history_unit(hass, "rssi", "sensor.renamed"), "")
            self.assertEqual(history_unit(hass, "rssi", "sensor.legacy"), "dBm")
            state.attributes["unit_of_measurement"] = "dB"
            self.assertEqual(history_unit(hass, "rssi", "sensor.renamed"), "dB")
            self.assertEqual(history_unit(hass, "power", "sensor.renamed"), "W")
