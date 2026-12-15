"""pua_find: exact-field selectors match locally against one tree read.

WDA's /elements scales with the number of matches (61 matches measured ~10.5 s
against ~0.2 s for /source), so only a standalone predicate still uses it.
"""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "vendor" / "iphone-use" / "server"))

from wda_controller import PhoneController

ELEMENT_KEY = "element-6066-11e4-a52e-4f735466cecf"

XML = """<?xml version="1.0" encoding="UTF-8"?>
<XCUIElementTypeApplication type="XCUIElementTypeApplication" label="Demo" bundleId="com.example.demo" x="0" y="0" width="375" height="667">
  <XCUIElementTypeWindow type="XCUIElementTypeWindow" x="0" y="0" width="375" height="667">
    <XCUIElementTypeButton type="XCUIElementTypeButton" label="Wi-Fi" name="wifi" value="On" enabled="true" visible="true" x="16" y="100" width="343" height="44"/>
    <XCUIElementTypeButton type="XCUIElementTypeButton" label="Hidden" name="hidden" enabled="true" visible="false" x="16" y="200" width="343" height="44"/>
    <XCUIElementTypeStaticText type="XCUIElementTypeStaticText" label="Offscreen" enabled="true" visible="true" x="0" y="900" width="100" height="20"/>
    <XCUIElementTypeStaticText type="XCUIElementTypeStaticText" label="Section" enabled="false" visible="true" x="16" y="300" width="100" height="20"/>
    <XCUIElementTypeButton type="XCUIElementTypeButton" label="Search" name="search" enabled="true" visible="true" x="16" y="400" width="343" height="44"/>
    <XCUIElementTypeAlert type="XCUIElementTypeAlert" x="20" y="200" width="335" height="200"/>
  </XCUIElementTypeWindow>
</XCUIElementTypeApplication>
"""


class FakeClient:
    def __init__(self):
        self.elements_calls = 0
        self.source_calls = 0

    def session(self, method, path, payload=None, timeout=None):
        if path.startswith("/source"):
            self.source_calls += 1
            return XML
        if path == "/window/size":
            return {"width": 375, "height": 667}
        if path == "/elements":
            self.elements_calls += 1
            return [{"element-6066-11e4-a52e-4f735466cecf": "id1",
                     "rect": {"x": 16, "y": 100, "width": 343, "height": 44},
                     "type": "XCUIElementTypeButton", "label": "Remote",
                     "attribute/name": "remote", "attribute/value": "Remote", "enabled": True}]
        raise AssertionError(f"unexpected session {method} {path}")

    def request(self, method, path, payload=None, timeout=None):
        raise AssertionError(f"unexpected request {method} {path}")


class FindTest(unittest.TestCase):
    def setUp(self):
        self.client = FakeClient()
        self.directory = tempfile.mkdtemp(prefix="iphone-use-find-")
        self.controller = PhoneController(self.client, self.directory)

    def test_exact_label_matches_without_touching_elements(self):
        result = self.controller.find({"label": "Wi-Fi"})
        self.assertEqual(result["matches"], 1)
        self.assertEqual(result["elements"][0]["label"], "Wi-Fi")
        self.assertEqual(result["source"], "tree")
        self.assertEqual(self.client.elements_calls, 0)
        self.assertEqual(self.client.source_calls, 1)

    def test_label_contains(self):
        result = self.controller.find({"label_contains": "Wi"})
        self.assertEqual([element["label"] for element in result["elements"]], ["Wi-Fi"])

    def test_short_type_is_expanded(self):
        result = self.controller.find({"type": "Button"})
        self.assertEqual(result["matches"], 2)
        self.assertEqual([e["label"] for e in result["elements"]], ["Wi-Fi", "Search"])

    def test_enabled_false(self):
        result = self.controller.find({"enabled": False})
        self.assertEqual([e["label"] for e in result["elements"]], ["Section"])
        result = self.controller.find({"enabled": True, "type": "Button"})
        self.assertEqual(result["matches"], 2)

    def test_invisible_and_offscreen_are_excluded_by_default(self):
        result = self.controller.find({"type": "Button"})
        labels = [e["label"] for e in result["elements"]]
        self.assertNotIn("Hidden", labels)
        result = self.controller.find({"type": "Button"}, include_invisible=True)
        labels = [e["label"] for e in result["elements"]]
        self.assertIn("Hidden", labels)
        self.assertEqual(result["include_invisible"], True)

    def test_limit_truncates_and_reports_total(self):
        result = self.controller.find({"type": "Button"}, limit=1)
        self.assertEqual(result["matches"], 2)
        self.assertEqual(len(result["elements"]), 1)
        self.assertTrue(result["truncated"])

    def test_index_picks_one_match_in_tree_order(self):
        result = self.controller.find({"type": "Button", "index": 1})
        self.assertEqual(result["matches"], 2)
        self.assertEqual([e["label"] for e in result["elements"]], ["Search"])
        self.assertFalse(result["truncated"])

    def test_index_out_of_range_returns_no_elements(self):
        result = self.controller.find({"label": "Wi-Fi", "index": 5})
        self.assertEqual(result["matches"], 1)
        self.assertEqual(result["elements"], [])

    def test_standalone_predicate_still_uses_elements(self):
        result = self.controller.find({"predicate": "type == 'XCUIElementTypeButton'"})
        self.assertEqual(result["matches"], 1)
        self.assertEqual(result["elements"][0]["label"], "Remote")
        self.assertEqual(result["source"], "wda")
        self.assertEqual(self.client.elements_calls, 1)
        self.assertEqual(self.client.source_calls, 0)


if __name__ == "__main__":
    unittest.main()
