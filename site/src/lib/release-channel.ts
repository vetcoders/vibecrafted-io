/**
 * release-channel.ts — the single build-time source of the public release
 * version for site-wide metadata (JSON-LD, etc.).
 *
 * Source of truth: `site/public/channel/main.json`, the signed channel
 * manifest that `scripts/sync_site_release_assets.py` writes and that
 * `install.sh` / `/en/install/` already consume. Neither the repo-root
 * `VERSION` nor `site/package.json` (both the *site* version) may be used for
 * the product version.
 *
 * Fails the build loudly when the manifest is missing or malformed: shipping
 * a guessed version is the exact drift this module exists to prevent.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface ReleaseChannel {
  version: string;
  /** Human operating-system names derived from the channel's platform keys. */
  operatingSystems: string[];
}

const OS_LABELS: Record<string, string> = {
  macos: "macOS",
  linux: "Linux",
  windows: "Windows",
};

const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

function channelPath(): string {
  // Prerender chunks run from dist/.prerender/, so resolve from the site cwd.
  const candidates = [
    path.join(process.cwd(), "public", "channel", "main.json"),
    path.join(process.cwd(), "site", "public", "channel", "main.json"),
  ];
  const found = candidates.find((file) => existsSync(file));
  if (!found) {
    throw new Error(
      `release-channel: channel/main.json not found (cwd=${process.cwd()}). Run the site build from site/.`,
    );
  }
  return found;
}

let cached: ReleaseChannel | undefined;

export function readReleaseChannel(): ReleaseChannel {
  if (cached) return cached;
  const file = channelPath();
  const manifest = JSON.parse(readFileSync(file, "utf8")) as {
    version?: unknown;
    platforms?: Record<string, unknown>;
  };
  const version =
    typeof manifest.version === "string" ? manifest.version.trim() : "";
  if (!SEMVER.test(version)) {
    throw new Error(
      `release-channel: ${file} has no valid "version" (got ${JSON.stringify(manifest.version)}).`,
    );
  }
  const operatingSystems: string[] = [];
  for (const key of Object.keys(manifest.platforms ?? {})) {
    const label = OS_LABELS[key.split("-")[0] ?? ""];
    if (label && !operatingSystems.includes(label))
      operatingSystems.push(label);
  }
  if (operatingSystems.length === 0) {
    throw new Error(`release-channel: ${file} lists no known platforms.`);
  }
  cached = { version, operatingSystems };
  return cached;
}
