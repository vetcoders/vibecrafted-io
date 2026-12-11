"""Local fixture: staged macOS 4.6.2 channel vs SHA256SUMS and served installer."""

from __future__ import annotations

import hashlib
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "site" / "public"
SERVED_INSTALLER = Path(
    "/Users/polyversai/.vibecrafted/reports/2026-12-11-stas-bus-history.o7WFu9"
    "/public-vibecrafted-install.sh"
)
PINNED_MACOS = "4.6.2"
CARRIED_WINDOWS = "4.6.1"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_sums(text: str) -> dict[str, str]:
    rows = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        digest, name = line.split(None, 1)
        rows[name] = digest
    return rows


class InstallChannelTupleTests(unittest.TestCase):
    def test_public_version_and_channel_are_staged_macos_462(self) -> None:
        version = (PUBLIC / "VERSION").read_text(encoding="utf-8").strip()
        self.assertEqual(version, PINNED_MACOS)
        channel = json.loads(
            (PUBLIC / "channel" / "main.json").read_text(encoding="utf-8")
        )
        self.assertEqual(channel["version"], PINNED_MACOS)
        self.assertIn(f"vibecrafted-v{PINNED_MACOS}.tar.gz", channel["archive_url"])
        self.assertIn(f"RuntimePack_{PINNED_MACOS}-", channel["runtime_pack_url"])
        self.assertIn("darwin-arm64", channel["runtime_pack_url"])
        self.assertIn(f"Vibecrafted_{PINNED_MACOS}-", channel["dmg_url"])
        windows = channel["platforms"]["windows-x64"]
        self.assertIn(CARRIED_WINDOWS, windows["runtime_pack_url"])
        linux = channel["platforms"]["linux-x64"]
        self.assertIn("archive_url", linux)
        self.assertNotIn("runtime_pack_url", linux)
        linux_arm = channel["platforms"]["linux-arm64"]
        self.assertNotIn("runtime_pack_url", linux_arm)

    def test_sha256sums_match_files_that_exist_locally(self) -> None:
        sums = parse_sums((PUBLIC / "SHA256SUMS").read_text(encoding="utf-8"))
        self.assertEqual(
            set(sums),
            {
                "vibecrafted-v4.6.2.tar.gz",
                "install.sh",
                "Vibecrafted_RuntimePack_4.6.2-20261209-79189c48-darwin-arm64.tar.gz",
                "Vibecrafted_4.6.2-20261209-79189c48.dmg",
            },
        )
        present = []
        missing = []
        for name, digest in sums.items():
            path = PUBLIC / name
            if path.is_file():
                self.assertEqual(sha256_file(path), digest, name)
                present.append(name)
            else:
                missing.append(name)
        self.assertIn("install.sh", present)
        self.assertIn("vibecrafted-v4.6.2.tar.gz", present)
        self.assertEqual(
            missing,
            [
                "Vibecrafted_RuntimePack_4.6.2-20261209-79189c48-darwin-arm64.tar.gz",
                "Vibecrafted_4.6.2-20261209-79189c48.dmg",
            ],
        )

    def test_public_install_sh_matches_served_copy_and_differs_from_root(self) -> None:
        public = PUBLIC / "install.sh"
        root = ROOT / "install.sh"
        self.assertTrue(public.is_file())
        self.assertTrue(root.is_file())
        self.assertNotEqual(sha256_file(public), sha256_file(root))
        self.assertTrue(SERVED_INSTALLER.is_file())
        self.assertEqual(sha256_file(public), sha256_file(SERVED_INSTALLER))
        sums = parse_sums((PUBLIC / "SHA256SUMS").read_text(encoding="utf-8"))
        self.assertEqual(sha256_file(public), sums["install.sh"])

    def test_install_sh_has_no_x9run_and_refuses_empty_runtime_pack(self) -> None:
        text = (PUBLIC / "install.sh").read_text(encoding="utf-8")
        self.assertNotIn("x9run", text)
        self.assertIn("runtime_pack_url", text)
        self.assertIn("No prebuilt Runtime Pack available", text)

    def test_generated_install_manifest_version(self) -> None:
        manifest = json.loads(
            (
                ROOT / "site" / "src" / "lib" / "generated" / "install-manifest.json"
            ).read_text(encoding="utf-8")
        )
        self.assertEqual(manifest["version"], PINNED_MACOS)


if __name__ == "__main__":
    unittest.main()
