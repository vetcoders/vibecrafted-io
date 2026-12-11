// Targeted regression: Sent requires JSON {success:true}; 200 HTML is a failure.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptContactRelaySuccess } from './src/lib/contact-delivery.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(path.join(here, rel), 'utf8');

assert.equal(acceptContactRelaySuccess(200, '{"success":true}'), true);
assert.equal(acceptContactRelaySuccess(200, '<!doctype html><html>Sent</html>'), false);
assert.equal(acceptContactRelaySuccess(200, '{"success":false}'), false);
assert.equal(acceptContactRelaySuccess(200, ''), false);
assert.equal(acceptContactRelaySuccess(500, '{"success":false}'), false);

const form = read('src/components/ContactForm.astro');
assert.match(form, /acceptContactRelaySuccess\(\s*res\.status/);
assert.doesNotMatch(form, /if\s*\(\s*res\.ok\s*\)/);
assert.match(read('src/pages/en/pilot.astro'), /hideContact=\{true\}/);
assert.match(read('src/pages/pl/pilot.astro'), /hideContact=\{true\}/);

console.log('check-contact-delivery: JSON success required before Sent');
