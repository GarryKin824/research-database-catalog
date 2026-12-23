"""Offline checks for the public installation guide and bundles. No client changes."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import install


class Installation(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="luwen test ")
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        home = patch.object(Path, "home", return_value=self.home)
        home.start()
        self.addCleanup(home.stop)
        network = patch.object(install, "urlopen", side_effect=AssertionError("network access"))
        network.start()
        self.addCleanup(network.stop)
        self.args = argparse.Namespace(client="skill", skills_dir=self.home / "my skills",
                                       archive=ROOT / "docs/luwen-skill.zip")

    def test_published_instructions(self):
        guide = (ROOT / "INSTALL.md").read_text(encoding="utf-8")
        digest = hashlib.sha256(Path(install.__file__).read_bytes()).hexdigest()
        self.assertEqual(re.findall(r"[0-9a-f]{64}", guide), [digest, digest])
        self.assertIn(f"{install.RAW}/v{install.VERSION}/scripts/install.py", guide)
        link = f"{install.RAW}/main/INSTALL.md"
        for file in ("README.md", "scripts/PLUGIN.md", "web/src/research.js", "docs/index.html"):
            self.assertIn(link, (ROOT / file).read_text(encoding="utf-8"))
        for kind in ("agent", "skill"):
            name = f"luwen-{kind}.zip"
            self.assertIn(f"{install.ORIGIN}/raw/refs/tags/v{install.VERSION}/docs/{name}", guide)
            raw = install.get_package(kind, ROOT / "docs" / name)
            for system in ("windows", "posix") if kind == "agent" else ("direct",):
                with patch.object(install, "SYSTEM", system):
                    out = self.home / system
                    rel = install.unpack(raw, kind, out)
                    self.assertTrue((out / rel / "SKILL.md").exists())
                    if kind == "agent":
                        for client in ("codex", "claude"):
                            path = out / f"plugins/luwen/.{client}-plugin/plugin.json"
                            self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["version"],
                                             install.VERSION)

    def test_skill_reuse_and_conflict(self):
        result = install.install(self.args)
        self.assertEqual((result["client_status"], result["files"]), ("skill_installed", "installed"))
        self.assertEqual(result["check"]["rows"], 16)
        self.assertEqual(install.install(self.args)["files"], "reused")
        modified = Path(result["directory"]) / "SKILL.md"
        modified.write_text("preserve", encoding="utf-8")
        with self.assertRaises(install.SetupError):
            install.install(self.args)
        self.assertEqual(modified.read_text(encoding="utf-8"), "preserve")

    def test_only_mcp_requires_registration(self):
        self.args.client, self.args.skills_dir = "mcp", None
        result = install.install(self.args)
        self.assertEqual(result["client_status"], "needs_registration")
        entry = result["mcpServers"]["luwen"]
        self.assertTrue(Path(entry["args"][-1]).is_file())
        self.assertEqual(result["check"]["tools"], 10)

    def test_bad_archive_and_missing_destination(self):
        invalid = self.home / "bad.zip"
        invalid.write_bytes(self.args.archive.read_bytes()[:-1])
        self.args.archive = invalid
        with self.assertRaises(install.SetupError):
            install.install(self.args)
        self.assertFalse(self.args.skills_dir.exists())
        with self.assertRaises(install.SetupError):
            install.destination("skill", None)
        with self.assertRaises(install.SetupError):
            install.destination("skill", Path("relative"))

    def test_disabled_or_different_server_is_preserved(self):
        for existing in ("luwen stdio disabled command", "luwen stdio enabled another-command"):
            with patch.object(install, "run", return_value=existing) as run:
                with self.assertRaises(install.SetupError):
                    install.agy_status("agy", ["command"])
                run.assert_called_once_with(["agy", "mcp", "list"])


if __name__ == "__main__":
    unittest.main()
