import importlib.util
import json
from pathlib import Path
import unittest

MODULE = Path(__file__).resolve().parents[1] / "api" / "backup_validation.py"
spec = importlib.util.spec_from_file_location("fullstack_app", MODULE)
backend = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backend)


class BackupParsingTests(unittest.TestCase):
    def test_representative_older_backup_fixture_is_accepted(self):
        fixture = Path(__file__).parent / "fixtures" / "full-backup-v7.json"
        parsed = backend.parse_backup(fixture.read_bytes())
        self.assertEqual(parsed["v"], 7)
        self.assertIn("bills", parsed["tools"])

    def test_empty_backup_has_actionable_error(self):
        with self.assertRaisesRegex(ValueError, "zero bytes"):
            backend.parse_backup(b"")

    def test_utf8_bom_legacy_version_and_supported_tools(self):
        body = {"app": "nepali-tools-all", "v": 4, "at": "2024-01-01", "tools": {"bills": {"reminders": [], "expenses": []}}}
        parsed = backend.parse_backup(b"\xef\xbb\xbf" + json.dumps(body).encode())
        self.assertEqual(parsed["v"], 4)

    def test_malformed_json_rejected(self):
        with self.assertRaisesRegex(ValueError, "complete, valid UTF-8 JSON"):
            backend.parse_backup(b'{"app":')

    def test_non_full_backup_rejected(self):
        with self.assertRaisesRegex(ValueError, "not a Nepali Tools"):
            backend.parse_backup(b'{"app":"single-tool"}')

    def test_unknown_only_tools_rejected(self):
        with self.assertRaisesRegex(ValueError, "no recognized tool"):
            backend.parse_backup(b'{"app":"nepali-tools-all","tools":{"removed":{}}}')

    def test_malformed_recognized_tool_shapes_are_rejected(self):
        for tools in (
            {"bills": None},
            {"bills": {"reminders": "not-a-list", "expenses": []}},
            {"bills": {}},
            {"todo": {"tasks": "not-a-list"}},
        ):
            with self.subTest(tools=tools), self.assertRaises(ValueError):
                backend.parse_backup(json.dumps({"app": "nepali-tools-all", "tools": tools}).encode())

    def test_legacy_null_settings_and_string_bank_names_remain_valid(self):
        body = {
            "app": "nepali-tools-all",
            "tools": {
                "bankint": {
                    "records": [], "ledger": [], "banks": ["NABIL"], "tpl": [],
                    "fds": [], "meta": None, "fyCfg": None, "last": None, "pin": None,
                },
                "tds": {"bills": [], "parties": [], "cfg": None, "cfg1": None},
            },
        }
        parsed = backend.parse_backup(json.dumps(body).encode())
        self.assertEqual(parsed["tools"]["bankint"]["banks"], ["NABIL"])


if __name__ == "__main__":
    unittest.main()
