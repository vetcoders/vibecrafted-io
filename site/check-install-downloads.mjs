/**
 * Deterministic static regression check for /en/install/ and /pl/install/ downloads.
 * Verifies Astro ClientRouter bypass attributes and Windows .exe version label alignment
 * directly against built HTML under site/dist/ (no browser required).
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const BINARY_DOWNLOAD_RE = /\.(?:dmg|exe|msi|tar\.gz|zip)$/i;
const METADATA_LINK_RE = /(?:\.(?:sha256|sig)|(?:^|\/)windows-release\.json)$/i;
const SEMVER_IN_FILENAME_RE = /(?:^|[_-]v?)(\d+\.\d+\.\d+)(?:[-.+]|$)/i;
const SEMVER_TOKEN_RE = /(?<![0-9.])(\d+\.\d+\.\d+)(?![0-9.])/g;

function stripQueryAndHash(href) {
  return href.split(/[?#]/, 1)[0];
}

export function extractSemverFromUrl(href) {
  const clean = stripQueryAndHash(href);
  const filename = clean.split('/').pop() ?? '';
  const match = filename.match(SEMVER_IN_FILENAME_RE);
  return match?.[1] ?? null;
}

function parseAttributes(rawAttrs) {
  const attrs = new Map();
  const attrRe = /([:@a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of rawAttrs.matchAll(attrRe)) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs.set(name, value);
  }
  return attrs;
}

function extractAnchors(html) {
  const anchors = [];
  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(anchorRe)) {
    const attrs = parseAttributes(match[1]);
    const href = attrs.get('href');
    if (!href) continue;
    const text = match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    anchors.push({ href, attrs, text });
  }
  return anchors;
}

export function validateInstallHtml(html, fileLabel, options = {}) {
  const { requireWindowsExe = false } = options;
  const violations = [];
  const anchors = extractAnchors(html);
  const counts = { binary: 0, metadata: 0, exe: 0 };
  const exeVersions = [];

  for (const { href, attrs, text } of anchors) {
    const cleanPath = stripQueryAndHash(href);
    const isBinary = BINARY_DOWNLOAD_RE.test(cleanPath);
    const isMetadata = METADATA_LINK_RE.test(cleanPath);

    if (isBinary) {
      counts.binary += 1;
      if (!attrs.has('download')) {
        violations.push(`${fileLabel}: binary download link missing "download" attribute -> ${href}`);
      }
      if (!attrs.has('data-astro-reload')) {
        violations.push(
          `${fileLabel}: binary download link missing "data-astro-reload" attribute -> ${href}`,
        );
      }
      if (attrs.get('data-astro-prefetch') !== 'false') {
        violations.push(
          `${fileLabel}: binary download link missing data-astro-prefetch="false" -> ${href}`,
        );
      }
    }

    if (isMetadata) {
      counts.metadata += 1;
      if (!attrs.has('data-astro-reload')) {
        violations.push(
          `${fileLabel}: release metadata link missing "data-astro-reload" attribute -> ${href}`,
        );
      }
      if (attrs.get('data-astro-prefetch') !== 'false') {
        violations.push(
          `${fileLabel}: release metadata link missing data-astro-prefetch="false" -> ${href}`,
        );
      }
    }

    if (cleanPath.toLowerCase().endsWith('.exe')) {
      counts.exe += 1;
      const expectedVersion = extractSemverFromUrl(href);
      if (!expectedVersion) {
        violations.push(
          `${fileLabel}: Windows .exe URL does not contain a recognizable semver version -> ${href}`,
        );
      } else {
        exeVersions.push(expectedVersion);
        const labelVersions = [...text.matchAll(SEMVER_TOKEN_RE)].map((m) => m[1]);
        if (!labelVersions.includes(expectedVersion)) {
          violations.push(
            `${fileLabel}: Windows .exe button label "${text}" must include version ${expectedVersion} from ${href}`,
          );
        }
        const mismatched = labelVersions.filter((v) => v !== expectedVersion);
        if (mismatched.length > 0) {
          violations.push(
            `${fileLabel}: Windows .exe button label "${text}" contains mismatched version(s) [${mismatched.join(', ')}] (expected ${expectedVersion} from ${href})`,
          );
        }
      }
    }
  }

  if (counts.binary === 0) {
    violations.push(`${fileLabel}: no binary download links (.dmg/.exe/.msi/.tar.gz/.zip) found`);
  }
  if (requireWindowsExe && counts.exe === 0) {
    violations.push(`${fileLabel}: expected at least one Windows .exe download link, found 0`);
  }

  return { violations, counts, exeVersions };
}

function runNegativeSelfTests() {
  const validHtml = `
    <a href="https://vibecrafted.io/Vibecrafted_4.7.0-20261216-94f0342a.dmg" download data-astro-reload data-astro-prefetch="false">Download for Mac</a>
    <a href="https://vibecrafted.io/Vibecrafted_4.6.1-20261204-d294698f-windows-x64.exe" download data-astro-reload data-astro-prefetch="false">Download Windows installer 4.6.1 (.exe)</a>
    <a href="https://vibecrafted.io/Vibecrafted_4.6.1-20261204-d294698f-windows-x64.exe.sha256" data-astro-reload data-astro-prefetch="false">EXE · SHA256</a>
    <a href="https://vibecrafted.io/windows-release.json" data-astro-reload data-astro-prefetch="false">Release manifest</a>
    <a href="https://vibecrafted.io/windows-release.json.sig" data-astro-reload data-astro-prefetch="false">Manifest signature</a>
  `;
  const validResult = validateInstallHtml(validHtml, 'self-test:valid', { requireWindowsExe: true });
  assert.deepEqual(validResult.violations, [], 'Valid synthetic install HTML should pass');

  const brokenHtml = `
    <a href="https://vibecrafted.io/Vibecrafted_4.7.0-20261216-94f0342a.dmg" data-astro-reload data-astro-prefetch="false">Missing download</a>
    <a href="https://vibecrafted.io/Vibecrafted_4.6.1-20261204-d294698f-windows-x64.msi" download data-astro-prefetch="false">Missing reload</a>
    <a href="https://vibecrafted.io/Vibecrafted_4.6.1-20261204-d294698f-windows-x64.zip" download data-astro-reload>Missing prefetch false</a>
    <a href="https://vibecrafted.io/Vibecrafted_4.6.1-20261204-d294698f-windows-x64.exe" download data-astro-reload data-astro-prefetch="false">Download Windows installer 4.7.0 (.exe)</a>
    <a href="https://vibecrafted.io/Vibecrafted_4.6.1-20261204-d294698f-windows-x64.exe.sha256" data-astro-prefetch="false">Missing reload on sha256</a>
    <a href="https://vibecrafted.io/windows-release.json" data-astro-reload>Missing prefetch on manifest</a>
    <a href="https://vibecrafted.io/windows-release.json.sig">Missing both on sig</a>
  `;
  const brokenResult = validateInstallHtml(brokenHtml, 'self-test:broken', {
    requireWindowsExe: true,
  });

  const expectedPatterns = [
    /missing "download" attribute.*\.dmg/,
    /missing "data-astro-reload" attribute.*\.msi/,
    /missing data-astro-prefetch="false".*\.zip/,
    /must include version 4\.6\.1/,
    /mismatched version\(s\) \[4\.7\.0\]/,
    /missing "data-astro-reload" attribute.*\.sha256/,
    /missing data-astro-prefetch="false".*windows-release\.json/,
    /missing "data-astro-reload" attribute.*windows-release\.json\.sig/,
    /missing data-astro-prefetch="false".*windows-release\.json\.sig/,
  ];

  for (const pattern of expectedPatterns) {
    assert.ok(
      brokenResult.violations.some((msg) => pattern.test(msg)),
      `Negative self-test failed to catch violation matching ${pattern}. Got:\n${brokenResult.violations.join('\n')}`,
    );
  }
}

function main() {
  runNegativeSelfTests();

  const channelPath = path.join(here, 'public/channel/main.json');
  let requireWindowsExe = false;
  if (existsSync(channelPath)) {
    const channel = JSON.parse(readFileSync(channelPath, 'utf8'));
    requireWindowsExe = Boolean(channel?.platforms?.['windows-x64']?.exe_url);
  }

  const targets = ['dist/en/install/index.html', 'dist/pl/install/index.html'];
  const allViolations = [];
  const summaries = [];

  for (const relPath of targets) {
    const absPath = path.join(here, relPath);
    if (!existsSync(absPath)) {
      allViolations.push(`${relPath}: file not found (run astro build before smoke:install-downloads)`);
      continue;
    }
    const html = readFileSync(absPath, 'utf8');
    const { violations, counts, exeVersions } = validateInstallHtml(html, relPath, {
      requireWindowsExe,
    });
    allViolations.push(...violations);
    summaries.push(
      `${relPath} (binary=${counts.binary}, metadata=${counts.metadata}, exe=${exeVersions.join(',') || 'none'})`,
    );
  }

  if (allViolations.length > 0) {
    console.error(`Install downloads smoke FAILED with ${allViolations.length} violation(s):`);
    for (const violation of allViolations) {
      console.error(`  - ${violation}`);
    }
    process.exit(1);
  }

  console.log(
    `Install downloads smoke passed (self-tests ok): ${summaries.join('; ')}.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
