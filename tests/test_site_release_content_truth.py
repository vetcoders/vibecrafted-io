from __future__ import annotations

import hashlib
import importlib.util
import io
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))

SPEC = importlib.util.spec_from_file_location(
    "content_truth_report", SCRIPTS / "content_truth_report.py"
)
truth = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(truth)


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _write_tar(path: Path, files: dict[str, bytes]) -> None:
    with tarfile.open(path, "w:gz") as archive:
        for name, payload in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(payload)
            archive.addfile(info, io.BytesIO(payload))


class ContentTruthCarriedReleaseTests(unittest.TestCase):
    def setUp(self) -> None:
        self.sandbox = tempfile.TemporaryDirectory()
        self.addCleanup(self.sandbox.cleanup)
        self.root = Path(self.sandbox.name)
        self.public = self.root / "site" / "public"
        self.public.mkdir(parents=True)
        (self.root / "docs").mkdir()
        consumer = self.root / "site" / "src" / "lib" / "i18n" / "en.ts"
        consumer.parent.mkdir(parents=True)
        consumer.write_text("export const copy = 'ok';\n", encoding="utf-8")
        (self.public / "VERSION").write_text("4.6.2\n", encoding="utf-8")
        (self.public / "install.sh").write_text("#!/bin/sh\n", encoding="utf-8")

    def _manifest(self, source: str = "framework/docs/FOUNDATION.md") -> dict:
        return {
            "updated_at": "2026-12-11",
            "mappings": [
                {
                    "source": source,
                    "consumers": [
                        {
                            "file": "site/src/lib/i18n/en.ts",
                            "surface": "test",
                            "status": "match",
                            "notes": "fixture",
                        }
                    ],
                }
            ],
        }

    def _seal_archive(self, files: dict[str, bytes]) -> Path:
        archive = self.public / "vibecrafted-v4.6.2.tar.gz"
        _write_tar(archive, files)
        checksums = self.public / "SHA256SUMS"
        checksums.write_text(
            f"{_sha256(archive)}  {archive.name}\n"
            f"{_sha256(self.public / 'install.sh')}  install.sh\n",
            encoding="utf-8",
        )
        return archive

    def test_carried_archive_member_satisfies_validation_without_writing(self) -> None:
        self._seal_archive({"vibecrafted/docs/FOUNDATION.md": b"# Foundation\n"})
        missing = truth.validate_manifest(
            self._manifest(), repo_root=self.root, site_public=self.public
        )
        self.assertEqual(missing, [])
        self.assertFalse((self.root / "framework").exists())

    def test_missing_archive_member_stays_missing(self) -> None:
        self._seal_archive({"vibecrafted/docs/OTHER.md": b"nope\n"})
        missing = truth.validate_manifest(
            self._manifest(), repo_root=self.root, site_public=self.public
        )
        self.assertEqual(missing, ["framework/docs/FOUNDATION.md"])
        self.assertFalse((self.root / "framework").exists())

    def test_checksum_mismatch_refuses_validation(self) -> None:
        self._seal_archive({"vibecrafted/docs/FOUNDATION.md": b"# Foundation\n"})
        (self.public / "SHA256SUMS").write_text(
            "0" * 64 + "  vibecrafted-v4.6.2.tar.gz\n"
            f"{_sha256(self.public / 'install.sh')}  install.sh\n",
            encoding="utf-8",
        )
        with self.assertRaises(RuntimeError):
            truth.validate_manifest(
                self._manifest(), repo_root=self.root, site_public=self.public
            )
        self.assertFalse((self.root / "framework").exists())

    def test_missing_doc_in_local_framework_stays_missing(self) -> None:
        self._seal_archive({"vibecrafted/docs/FOUNDATION.md": b"# Foundation\n"})
        (self.root / "framework" / "docs").mkdir(parents=True)
        missing = truth.validate_manifest(
            self._manifest(), repo_root=self.root, site_public=self.public
        )
        self.assertEqual(missing, ["framework/docs/FOUNDATION.md"])

    def test_invalid_consumer_still_fails(self) -> None:
        self._seal_archive({"vibecrafted/docs/FOUNDATION.md": b"# Foundation\n"})
        manifest = self._manifest()
        manifest["mappings"][0]["consumers"][0]["file"] = "site/src/missing.ts"
        missing = truth.validate_manifest(
            manifest, repo_root=self.root, site_public=self.public
        )
        self.assertEqual(missing, ["site/src/missing.ts"])

    def test_absent_sibling_repo_is_not_reported_missing(self) -> None:
        manifest = {
            "mappings": [
                {
                    "source": "vetcoders/vibecrafted:docs/FOUNDATION.md",
                    "consumers": [
                        {
                            "file": "site/src/lib/i18n/en.ts",
                            "surface": "test",
                            "status": "match",
                            "notes": "fixture",
                        }
                    ],
                }
            ]
        }
        self.assertEqual(
            truth.validate_manifest(
                manifest, repo_root=self.root, site_public=self.public
            ),
            [],
        )

    def test_existing_local_framework_doc_is_used_without_archive(self) -> None:
        dest = self.root / "framework" / "docs" / "FOUNDATION.md"
        dest.parent.mkdir(parents=True)
        dest.write_text("local canonical\n", encoding="utf-8")
        missing = truth.validate_manifest(
            self._manifest(), repo_root=self.root, site_public=self.public
        )
        self.assertEqual(missing, [])
        self.assertEqual(dest.read_text(encoding="utf-8"), "local canonical\n")


class ContentTruthCleanCheckoutTests(unittest.TestCase):
    def test_repo_manifest_passes_from_carried_4_6_2_archive(self) -> None:
        repo = Path(__file__).resolve().parents[1]
        manifest = truth.load_manifest(repo / "docs" / "content-truth.manifest.json")
        missing = truth.validate_manifest(
            manifest,
            repo_root=repo,
            site_public=repo / "site" / "public",
        )
        self.assertEqual(missing, [])


if __name__ == "__main__":
    unittest.main()
