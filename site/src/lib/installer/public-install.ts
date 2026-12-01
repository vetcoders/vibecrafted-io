import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SEMVER = /^\d+\.\d+\.\d+$/;

/** Channel file this site ships. Live deploys publish the same path. */
export function installerChannelFile(cwd: string = process.cwd()): string {
  // During Astro prerendering, import.meta.url points into dist/.prerender/
  // rather than src/lib/installer/, so resolve from the project cwd first.
  const candidates = [
    path.join(cwd, "public/channel/main.json"),
    path.join(cwd, "site/public/channel/main.json"),
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../../public/channel/main.json",
    ),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

/**
 * Version the installer channel names. Returns undefined when the file
 * is missing or the version is not a plain MAJOR.MINOR.PATCH string, so
 * callers omit the number instead of substituting a stale literal.
 */
export function readInstallerChannelVersion(
  channelFile: string = installerChannelFile(),
): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(channelFile, "utf8"));
  } catch {
    return undefined;
  }
  if (!parsed || typeof parsed !== "object" || !("version" in parsed)) {
    return undefined;
  }
  const version = (parsed as { version: unknown }).version;
  if (typeof version !== "string" || !SEMVER.test(version)) return undefined;
  return version;
}
