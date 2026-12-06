"""Prevent release version drift between the integration and dashboard."""
import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1] / "custom_components" / "tigo_solar_dashboard"


class VersionConsistencyTest(unittest.TestCase):
    def test_frontend_and_panel_resource_match_manifest(self):
        version = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))["version"]
        frontend = (ROOT / "frontend" / "tigo-dashboard.js").read_text(encoding="utf-8")
        backend = (ROOT / "__init__.py").read_text(encoding="utf-8")
        self.assertEqual(
            re.findall(r"const\s+TIGO_FRONTEND_VERSION\s*=\s*['\"]([^'\"]+)['\"]", frontend),
            [version],
        )
        self.assertEqual(
            re.findall(r"/tigo_solar_dashboard/tigo-dashboard\.js\?v=([0-9.]+)", backend),
            [version],
        )
