#!/usr/bin/env python3
"""Render the public content-truth matrix from docs/content-truth.manifest.json."""

from __future__ import annotations

import argparse
import json
import sys
import tarfile
from pathlib import Path

from sync_site_release_assets import (
    SITE_PUBLIC,
    ensure_checksum_contract,
    release_archive_name,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = REPO_ROOT / "docs" / "content-truth.manifest.json"
FRAMEWORK_DOCS_PREFIX = "framework/docs/"
CARRIED_DOCS_PREFIX = "vibecrafted/docs/"
MAX_CARRIED_DOC_BYTES = 2_000_000


def load_manifest(path: Path = MANIFEST_PATH) -> dict:
    return json.loads(path.read_text())


def resolve_source(
    source: str, *, repo_root: Path = REPO_ROOT
) -> tuple[Path | None, bool]:
    """Resolve a manifest source to a local path.

    Local sources are repo-relative. Cross-repo sources use the
    ``owner/repo:path`` form and resolve against a sibling checkout next to
    this repository (the vibecrafted-suite layout). Returns
    ``(path, checkable)``: when the sibling repo is not checked out at all
    (CI, partial workstations), the source is not checkable here and must
    not be reported as missing — absence of a checkout is not absence of
    the document.
    """
    if ":" in source and not source.startswith("/"):
        repo_spec, rel_path = source.split(":", 1)
        repo_name = repo_spec.rsplit("/", 1)[-1]
        sibling_root = repo_root.parent / repo_name
        if not sibling_root.is_dir():
            return None, False
        return sibling_root / rel_path, True
    return repo_root / source, True


def _framework_docs_rel(source: str) -> str | None:
    if not source.startswith(FRAMEWORK_DOCS_PREFIX):
        return None
    rel = Path(source[len(FRAMEWORK_DOCS_PREFIX) :])
    if rel.is_absolute() or not rel.parts or ".." in rel.parts:
        return None
    return rel.as_posix()


def carried_release_archive(site_public: Path = SITE_PUBLIC) -> Path | None:
    """Return the checksum-verified carried source archive, or None if absent."""
    version_path = site_public / "VERSION"
    if not version_path.is_file():
        return None
    version = version_path.read_text(encoding="utf-8").strip()
    if not version:
        return None
    archive_name = release_archive_name(version)
    archive = site_public / archive_name
    checksums = site_public / "SHA256SUMS"
    if not archive.is_file() or not checksums.is_file():
        return None
    ensure_checksum_contract(site_public, checksums, archive_name)
    return archive


def carried_framework_docs(site_public: Path = SITE_PUBLIC) -> frozenset[str]:
    """Relative ``docs/`` paths that exist as regular files in the carried archive."""
    archive_path = carried_release_archive(site_public)
    if archive_path is None:
        return frozenset()
    present: set[str] = set()
    with tarfile.open(archive_path, "r:gz") as archive:
        for member in archive.getmembers():
            name = member.name
            if not name.startswith(CARRIED_DOCS_PREFIX):
                continue
            rel = Path(name[len(CARRIED_DOCS_PREFIX) :])
            if (
                not member.isfile()
                or member.size <= 0
                or member.size > MAX_CARRIED_DOC_BYTES
                or rel.is_absolute()
                or not rel.parts
                or ".." in rel.parts
            ):
                continue
            present.add(rel.as_posix())
    return frozenset(present)


def validate_manifest(
    manifest: dict,
    *,
    repo_root: Path = REPO_ROOT,
    site_public: Path = SITE_PUBLIC,
) -> list[str]:
    missing: list[str] = []
    carried_rels: frozenset[str] | None = None

    def archive_has(rel: str) -> bool:
        nonlocal carried_rels
        if carried_rels is None:
            carried_rels = carried_framework_docs(site_public)
        return rel in carried_rels

    for mapping in manifest.get("mappings", []):
        source = mapping["source"]
        source_path, checkable = resolve_source(source, repo_root=repo_root)
        if checkable and source_path is not None and not source_path.is_file():
            rel = _framework_docs_rel(source)
            if rel is None or not archive_has(rel):
                missing.append(source)
        for consumer in mapping.get("consumers", []):
            target = repo_root / consumer["file"]
            if not target.is_file():
                missing.append(consumer["file"])
    return sorted(set(missing))


def render_markdown(manifest: dict) -> str:
    lines = [
        "# Content Truth Matrix",
        "",
        f"_Updated: {manifest.get('updated_at', 'unknown')}_",
        "",
        "| Source document | Live site location | Drift status | Notes |",
        "| --- | --- | --- | --- |",
    ]
    for mapping in manifest.get("mappings", []):
        source = mapping["source"]
        for consumer in mapping.get("consumers", []):
            surface = f"{consumer['file']} :: {consumer['surface']}"
            lines.append(
                f"| `{source}` | `{surface}` | `{consumer['status']}` | {consumer['notes']} |"
            )
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--format",
        choices=("markdown", "json"),
        default="markdown",
        help="Output format",
    )
    args = parser.parse_args()

    manifest = load_manifest()
    try:
        missing = validate_manifest(manifest)
    except RuntimeError as exc:
        print(f"content-truth: {exc}", file=sys.stderr)
        return 1
    if missing:
        print("Missing manifest targets:", file=sys.stderr)
        for item in missing:
            print(f"  - {item}", file=sys.stderr)
        return 1

    if args.format == "json":
        print(json.dumps(manifest, indent=2, ensure_ascii=False))
    else:
        print(render_markdown(manifest), end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
