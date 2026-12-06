"""Prevent release version and documentation drift."""
import json
from pathlib import Path
import re
import unittest

REPO = Path(__file__).resolve().parents[1]
ROOT = REPO / "custom_components" / "tigo_solar_dashboard"


def keys(value, prefix=()):
    if isinstance(value, dict):
        return {path for k, v in value.items() for path in keys(v, prefix + (k,))}
    return {prefix}


class VersionConsistencyTest(unittest.TestCase):
    def setUp(self):
        self.version = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))["version"]
        self.frontend = (ROOT / "frontend" / "tigo-dashboard.js").read_text(encoding="utf-8")
        self.backend = (ROOT / "__init__.py").read_text(encoding="utf-8")

    def test_frontend_and_panel_resource_match_manifest(self):
        self.assertEqual(re.findall(r"const\s+TIGO_FRONTEND_VERSION\s*=\s*['\"]([^'\"]+)['\"]", self.frontend), [self.version])
        self.assertEqual(re.findall(r"/tigo_solar_dashboard/tigo-dashboard\.js\?v=([0-9.]+)", self.backend), [self.version])
        self.assertEqual(re.findall(r'webcomponent_name="([^"]+)"', self.backend), ["tigo-solar-panel-v" + self.version.replace(".", "-")])
        self.assertIn("const TIGO_PANEL_TAG='tigo-solar-panel-v'+TIGO_FRONTEND_VERSION", self.frontend)
        self.assertIn("'/tigo_solar_dashboard/tigo-dashboard.js?v='+TIGO_FRONTEND_VERSION", self.frontend)

    def test_latest_changelog_and_documentation_review(self):
        changelog = (REPO / "CHANGELOG.md").read_text(encoding="utf-8")
        sections = re.split(r"^## (.+)$", changelog, flags=re.M)
        self.assertGreaterEqual(len(sections), 3)
        self.assertEqual(sections[1], self.version)
        self.assertRegex(sections[2], r"(?m)^- Documentation review: .+")
        readme = (REPO / "README.md").read_text(encoding="utf-8")
        self.assertIn("docs/release-checklist.md", readme)
        self.assertTrue((REPO / "docs" / "release-checklist.md").is_file())
        for heading in ("#### English", "#### Русский", "#### עברית"):
            self.assertIn(heading, readme)

    def test_translations_have_identical_keys_and_nonempty_strings(self):
        base = json.loads((ROOT / "strings.json").read_text(encoding="utf-8"))
        for language in ("en", "ru", "he"):
            data = json.loads((ROOT / "translations" / f"{language}.json").read_text(encoding="utf-8"))
            self.assertEqual(keys(data), keys(base), language)
            for path in keys(data):
                value = data
                for key in path:
                    value = value[key]
                self.assertIsInstance(value, str)
                self.assertTrue(value.strip(), (language, path))
