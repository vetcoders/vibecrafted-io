/**
 * Static gate: exactly one decorative chrome around product captures.
 * Complements check-floating-frame.mjs (helpers + wiring).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function read(rel) {
  return readFileSync(path.join(here, rel), 'utf8');
}

const hero = read('src/components/sections/HeroSectionV2.svelte');
const product = read('src/components/sections/SectionProductSurface.astro');
const floating = read('src/components/FloatingProductProof.svelte');
const css = read('src/styles/terminal-window.css');

assert.match(hero, /PlaygroundTui/, 'Hero mounts the operator TUI in-document.');
assert.doesNotMatch(hero, /<iframe/i, 'Hero must not nest an iframe — preview sandboxes kill nested frames.');
assert.match(
  hero,
  /minmax\(0,\s*16rem\)/,
  'Hero copy yields width so the TUI can breathe on a narrow preview.',
);

const tui = read('src/components/PlaygroundTui.svelte');
assert.match(tui, /id="ws-tabs"/, 'Hero preview keeps named session tabs.');
assert.match(tui, /role="tablist"/, 'Hero preview tabs are an accessible tablist.');
assert.match(tui, /vibecrafted init/, 'Hero preview shows the real init command.');
assert.match(tui, /vibecrafted implement codex/, 'Hero preview shows the real implement command.');
assert.match(tui, /vibecrafted review claude/, 'Hero preview shows the real review command.');
assert.doesNotMatch(tui, /operator-tui|attachShadow/, 'Hero preview stays a light static component, no simulator runtime.');
assert.doesNotMatch(
  `${tui}\n${hero}`,
  /SIMULATOR|Guest organs|Demo projection|example state only|Retained run receipts|projection|canonical|HEALTH DEMO|hw-cpu/i,
  'Hero must not carry fake simulator framing or a fake hardware monitor.',
);
assert.equal(
  (hero.match(/vc-termwin__titlebar/g) || []).length,
  0,
  'Hero should not wrap the playground in fake window chrome.',
);

// Product surface: TerminalWindow for tiles + FloatingProductProof for lead
assert.match(product, /import TerminalWindow from/);
assert.match(product, /import FloatingProductProof from/);
assert.match(product, /client:visible/);
assert.match(product, /section\.shots/);

// Floating: single titlebar + resize + multi-shot tabs
assert.equal(
  (floating.match(/vc-termwin__titlebar/g) || []).length,
  1,
  'Floating panel: one titlebar',
);
assert.match(floating, /role="tablist"/);
assert.match(floating, /aria-label="Resize product frame"|aria-label=\{.*Resize/);

// Shared chrome stylesheet still defines the decorative system
assert.match(css, /\.vc-termwin__titlebar/);
assert.match(css, /\.vc-termwin__dot--close/);
assert.match(css, /\.vc-termwin__body img/);

console.log('Product frame structure passed: playground on hero, chrome on floating + tiles.');
