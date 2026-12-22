// Targeted regression: Sent requires JSON {success:true}; 200 HTML is a failure.
// Ported from PR #8 (fix/pilot-contact-relay-confirmation-261211) without the
// pilot `hideContact` assertions, which do not exist on develop.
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
assert.equal(acceptContactRelaySuccess(204, ''), false);
assert.equal(acceptContactRelaySuccess(404, ''), false);
assert.equal(acceptContactRelaySuccess(500, '{"success":false}'), false);

const form = read('src/components/ContactForm.astro');
assert.match(form, /acceptContactRelaySuccess\(\s*res\.status/);
assert.doesNotMatch(form, /if\s*\(\s*res\.ok\s*\)/);
// Inputs survive failure: the only form.reset() sits in the confirmed branch.
assert.equal((form.match(/form\.reset\(\)/g) || []).length, 1);
assert.match(form, /acceptContactRelaySuccess\([^)]*\)\)\s*\{\s*form\.reset\(\)/);

console.log('check-contact-delivery: JSON success required before Sent; inputs kept on failure');
