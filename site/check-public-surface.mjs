// check-public-surface.mjs — post-build gate for the public-surface truths the
// 2026-12-20 DoU audit found broken (JSON-LD version, llms.txt, brand spelling,
// dead internal links, signing key, pilot onboarding). Runs on site/dist after
// `astro build`. Exit 1 on any violation.
//
// Usage: node check-public-surface.mjs [--self-test]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { rewriteDocHref } from './src/lib/remark-docs-links.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// Known, intentional exceptions to the internal-link gate. Each entry needs a
// reason; keep this list short and remove entries when the source is fixed.
const LINK_EXEMPTIONS = new Map([
  [
    'install/Vibecrafted_4.3.2-ba7de3c9_Instrukcja-instalacji.html',
    // Offline candidate handout published in #13: its DMG link is relative by
    // design ("works when the HTML and DMG sit in the same folder").
    new Set(['/install/Vibecrafted_4.3.2-20261003-ba7de3c9.dmg']),
  ],
]);
const dist = path.join(here, 'dist');
const publicDir = path.join(here, 'public');

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function decode(s) {
  return s.replace(/&(amp|#x2f|#47);/gi, (_m, ent) =>
    ent.toLowerCase() === 'amp' ? '&' : '/',
  );
}

/** Does an internal URL path resolve to a file in dist? */
export function existsInDist(root, urlPath) {
  let p = urlPath;
  try {
    p = decodeURIComponent(p);
  } catch {
    /* keep raw */
  }
  const rel = p.replace(/^\/+/, '');
  const candidates = [
    path.join(root, rel),
    path.join(root, rel, 'index.html'),
    path.join(root, `${rel.replace(/\/$/, '')}.html`),
  ];
  return candidates.some((c) => existsSync(c) && statSync(c).isFile());
}

/** Collect internal hrefs/srcs from one HTML page, resolved to absolute paths. */
export function internalLinks(html, pageUrlPath) {
  const out = new Set();
  const attr = /\s(?:href|src)\s*=\s*("([^"]*)"|'([^']*)')/gi;
  let m;
  while ((m = attr.exec(html))) {
    const raw = decode((m[2] ?? m[3] ?? '').trim());
    if (!raw || raw.startsWith('#') || raw.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(raw)) continue;
    if (raw.includes('{') || raw.includes('$')) continue; // template literals inside inline scripts
    const resolved = new URL(raw, `https://site.invalid${pageUrlPath}`);
    if (resolved.pathname.startsWith('/api/')) continue; // reverse-proxied, not static
    out.add(resolved.pathname);
  }
  return out;
}

function selfTest() {
  assert.equal(decode('&amp;#47;'), '&#47;');
  assert.equal(decode('&amp;#x2F;'), '&#x2F;');
  assert.equal(decode('&#x2F; &#47; &amp;'), '/ / &');

  const slugs = new Set(['doctor', 'install']);
  assert.equal(rewriteDocHref('../troubleshooting/doctor.md', 'getting-started/update.md', slugs), '/docs/doctor/');
  assert.equal(
    rewriteDocHref('../../installer/IN_APP_UPDATE.md', 'getting-started/update.md', slugs),
    'https://github.com/Loctree/vibecrafted/blob/main/docs/installer/IN_APP_UPDATE.md',
  );
  assert.equal(
    rewriteDocHref('../../../Makefile', 'getting-started/build-from-source.md', slugs),
    'https://github.com/Loctree/vibecrafted/blob/main/Makefile',
  );
  assert.equal(
    rewriteDocHref('../../ENTRY_BOOK.md#windows--native', 'getting-started/build-from-source.md', slugs),
    'https://github.com/Loctree/vibecrafted/blob/main/docs/ENTRY_BOOK.md#windows--native',
  );
  assert.equal(rewriteDocHref('/docs/install/', 'getting-started/update.md', slugs), '/docs/install/');
  assert.equal(rewriteDocHref('https://x.io/a', 'getting-started/update.md', slugs), 'https://x.io/a');
  assert.equal(rewriteDocHref('#anchor', 'getting-started/update.md', slugs), '#anchor');
  assert.deepEqual([...internalLinks('<a href="../x/">a</a><a href="https://e.com/">e</a>', '/docs/update/')], ['/docs/x/']);
  console.log('check-public-surface: self-test ok');
}

function main() {
  selfTest();
  if (process.argv.includes('--self-test')) return;
  if (!existsSync(dist)) {
    console.error('check-public-surface: site/dist missing — run astro build first');
    process.exit(1);
  }

  const violations = [];
  const channel = JSON.parse(readFileSync(path.join(publicDir, 'channel/main.json'), 'utf8'));
  const version = channel.version;
  const files = walk(dist);
  const htmlFiles = files.filter((f) => f.endsWith('.html'));

  // 1. JSON-LD softwareVersion equals the channel version on every page.
  let ldPages = 0;
  for (const file of htmlFiles) {
    const html = readFileSync(file, 'utf8');
    const blocks = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
    for (const [, json] of blocks) {
      for (const [, v] of json.matchAll(/"softwareVersion"\s*:\s*"([^"]*)"/g)) {
        ldPages += 1;
        if (v !== version) violations.push(`${path.relative(dist, file)}: JSON-LD softwareVersion ${v} != channel ${version}`);
      }
    }
  }
  if (ldPages === 0) violations.push('no JSON-LD softwareVersion found in any page');

  // 2. llms.txt names the channel version and does not deny native Windows.
  const llms = readFileSync(path.join(dist, 'llms.txt'), 'utf8');
  if (!llms.includes(version)) violations.push(`llms.txt does not mention channel version ${version}`);
  if (/no native Windows build|not a native installer/i.test(llms)) violations.push('llms.txt still denies native Windows support');

  // 3. Brand spelling: canonical "Vetcoders" only.
  for (const file of files.filter((f) => /\.(html|txt|xml|json)$/.test(f))) {
    if (readFileSync(file, 'utf8').includes('VetCoders')) violations.push(`${path.relative(dist, file)}: forbidden brand spelling "VetCoders"`);
  }

  // 4. Internal links: every href/src on every page resolves inside dist.
  let linkCount = 0;
  for (const file of htmlFiles) {
    const relFile = path.relative(dist, file).split(path.sep).join('/');
    const pageUrl = `/${relFile.replace(/index\.html$/, '').replace(/\.html$/, '')}`;
    for (const link of internalLinks(readFileSync(file, 'utf8'), pageUrl)) {
      linkCount += 1;
      if (LINK_EXEMPTIONS.get(relFile)?.has(link)) continue;
      if (!existsInDist(dist, link)) violations.push(`${relFile}: broken internal link ${link}`);
    }
  }

  // 5. Signing key: present, world-readable, matches the signed manifest's SPKI pin.
  const keyPath = path.join(dist, 'vibecrafted-signing.pub');
  if (!existsSync(keyPath)) {
    violations.push('dist/vibecrafted-signing.pub missing');
  } else {
    const mode = statSync(keyPath).mode & 0o777;
    if ((mode & 0o004) === 0) violations.push(`dist/vibecrafted-signing.pub mode ${mode.toString(8)} is not world-readable (web server would 403)`);
    const pin = JSON.parse(readFileSync(path.join(dist, 'release-output.json'), 'utf8'))?.signature_policy?.spki_sha256;
    const der = execFileSync('openssl', ['pkey', '-pubin', '-in', keyPath, '-outform', 'DER']);
    const spki = createHash('sha256').update(der).digest('hex');
    if (!pin) violations.push('release-output.json has no signature_policy.spki_sha256 pin');
    else if (spki !== pin) violations.push(`signing key SPKI ${spki} != release-output.json pin ${pin}`);
  }

  // 6. Pilot onboarding: no instruction to install a package that does not exist on npm.
  for (const rel of ['en/pilot/index.html', 'pl/pilot/index.html']) {
    const p = path.join(dist, rel);
    if (!existsSync(p)) violations.push(`${rel} missing`);
    else if (readFileSync(p, 'utf8').includes('@vetcoders/vc-slack')) violations.push(`${rel}: dead npm instruction @vetcoders/vc-slack`);
  }

  if (violations.length) {
    console.error(`check-public-surface: ${violations.length} violation(s)`);
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log(
    `check-public-surface: ok — ${htmlFiles.length} pages, ${ldPages} JSON-LD softwareVersion=${version}, ${linkCount} internal links resolved, signing key SPKI pinned`,
  );
}

main();
