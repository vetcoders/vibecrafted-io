import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GATE = ROOT / "scripts/check_release_archive_secrets.py"


class RepoPrivacyTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name)
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.git("init", "--quiet")

    def git(self, *args):
        return subprocess.check_output(
            ["git", *args], cwd=self.repo, env=self.env, text=True
        ).strip()

    def scan(self, *args):
        return subprocess.run(
            [sys.executable, GATE, "--repo-tree", *args],
            cwd=self.repo,
            env=self.env,
            check=False,
            capture_output=True,
            text=True,
        )

    def stage(self, data, name="sample"):
        (self.repo / name).write_bytes(data)
        self.git("add", "-f", "--", name)

    def test_rejects_private_paths_and_addresses_without_printing_values(self):
        for value, rule in [
            (b"/Users/" + b"dev/project", "macOS home"),
            (b"/Users/" + b"tester-2", "macOS home"),
            (b"/Volumes/" + b"PrivateDisk/project", "local workspace"),
            (b"/home/" + b"private-ops/site", "deploy home"),
            (b"100.64." + b"1.0", "private Tailscale address"),
            (b"100.127." + b"255.255", "private Tailscale address"),
        ]:
            with self.subTest(rule=rule):
                self.stage(b"\x00\xff" + value)
                result = self.scan()
                self.assertEqual(result.returncode, 9, result.stderr)
                self.assertEqual(result.stdout, "")
                self.assertEqual(result.stderr, f"[repo-privacy] b'sample': {rule}\n")

    def test_accepts_documentation_placeholders(self):
        self.stage(b"/Users/tester/demo /Volumes/<volume>/project /home/<user>/site")
        result = self.scan()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_rejects_tracked_bytecode_even_when_removed_from_disk(self):
        self.stage(b"", "tracked.pyc")
        (self.repo / "tracked.pyc").unlink()
        result = self.scan()
        self.assertEqual(result.returncode, 9, result.stderr)
        self.assertIn("tracked Python bytecode", result.stderr)

    def test_clean_index_and_outgoing_tree_are_independent(self):
        self.stage(b"/Users/" + b"dev")
        outgoing = self.git("write-tree")
        self.stage(
            b"/Users/tester/demo /workspace/app 100.64.0.255 100.63.1.1 100.128.0.1"
        )
        (self.repo / "sample").write_bytes(b"/Users/" + b"unstaged")
        (self.repo / "untracked.pyc").touch()
        result = self.scan()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.scan(outgoing).returncode, 9)

    def test_unknown_revision_fails_closed(self):
        self.assertNotEqual(self.scan("missing-ref").returncode, 0)
