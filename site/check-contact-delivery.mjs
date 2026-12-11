// Isolated contact-delivery gate: "Sent" requires relay JSON {success:true}.
// Does not submit a live public form, send mail, or touch Resend credentials.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  acceptContactRelaySuccess,
  interpretContactResponse,
} from './src/lib/contact-delivery.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');

function read(rel) {
  return readFileSync(path.join(here, rel), 'utf8');
}

function legacyHttpOk(status) {
  return Number.isInteger(status) && status >= 200 && status < 300;
}

const cases = [
  {
    name: '200 HTML page (static fallback)',
    status: 200,
    body: '<!doctype html><html><body>Sent</body></html>',
    accepted: false,
    json: false,
  },
  {
    name: '200 empty body',
    status: 200,
    body: '',
    accepted: false,
    json: false,
  },
  {
    name: '200 whitespace',
    status: 200,
    body: '  \n',
    accepted: false,
    json: false,
  },
  {
    name: '200 invalid JSON',
    status: 200,
    body: '{',
    accepted: false,
    json: false,
  },
  {
    name: '200 JSON success false',
    status: 200,
    body: '{"success":false,"error":"could not send"}',
    accepted: false,
    json: true,
  },
  {
    name: '200 JSON success string true',
    status: 200,
    body: '{"success":"true"}',
    accepted: false,
    json: true,
  },
  {
    name: '200 JSON success 1',
    status: 200,
    body: '{"success":1}',
    accepted: false,
    json: true,
  },
  {
    name: '200 JSON array',
    status: 200,
    body: '[{"success":true}]',
    accepted: false,
    json: true,
  },
  {
    name: '200 JSON true scalar',
    status: 200,
    body: 'true',
    accepted: false,
    json: true,
  },
  {
    name: '200 JSON success true',
    status: 200,
    body: '{"success":true}',
    accepted: true,
    json: true,
  },
  {
    name: '201 JSON success true',
    status: 201,
    body: '{"success":true}',
    accepted: true,
    json: true,
  },
  {
    name: '500 JSON mailer not configured',
    status: 500,
    body: '{"success":false,"error":"mailer not configured"}',
    accepted: false,
    json: true,
  },
  {
    name: '502 JSON could not send',
    status: 502,
    body: '{"success":false,"error":"could not send"}',
    accepted: false,
    json: true,
  },
  {
    name: '204 empty',
    status: 204,
    body: '',
    accepted: false,
    json: false,
  },
];

let failed = 0;
for (const row of cases) {
  const got = interpretContactResponse(row.status, row.body);
  try {
    assert.equal(got.accepted, row.accepted, row.name);
    assert.equal(got.json, row.json, `${row.name} json`);
    assert.equal(acceptContactRelaySuccess(row.status, row.body), row.accepted);
  } catch (err) {
    failed += 1;
    console.error(`FAIL table: ${err.message}`);
  }
}

const html200 = cases[0];
assert.equal(legacyHttpOk(html200.status), true, 'instrument: old res.ok accepts HTML 200');
assert.equal(
  acceptContactRelaySuccess(html200.status, html200.body),
  false,
  'instrument: new gate rejects HTML 200 that old res.ok accepted',
);

const formSrc = read('src/components/ContactForm.astro');
assert.match(
  formSrc,
  /import\s+\{\s*acceptContactRelaySuccess\s*\}\s+from\s+['"]\.\.\/lib\/contact-delivery\.mjs['"]/,
  'ContactForm must import acceptContactRelaySuccess',
);
assert.doesNotMatch(
  formSrc,
  /if\s*\(\s*res\.ok\s*\)/,
  'ContactForm must not treat res.ok as the Sent gate',
);
assert.match(
  formSrc,
  /acceptContactRelaySuccess\(\s*res\.status/,
  'ContactForm must gate Sent on relay JSON success',
);
assert.match(formSrc, /await\s+res\.text\(\)/, 'ContactForm must read the relay body');
assert.match(
  formSrc,
  /mailto:\$\{email\}/,
  'ContactForm must keep the visible mailto fallback',
);

for (const [rel, lang, cta] of [
  ['src/pages/en/pilot.astro', 'en', null],
  ['src/pages/pl/pilot.astro', 'pl', null],
]) {
  const src = read(rel);
  assert.match(src, /hideContact=\{true\}/, `${rel} must hide the footer contact form`);
  assert.match(src, /hideNewsletter=\{true\}/, `${rel} must keep hideNewsletter`);
  assert.match(src, /section\.emailHref/, `${rel} must render the mailto CTA`);
}

const enPilot = read('content/pilot/en.md');
const plPilot = read('content/pilot/pl.md');
assert.match(
  enPilot,
  /emailHref:\s*"mailto:hello@vibecrafted\.io/,
  'EN pilot CTA must be mailto hello@vibecrafted.io',
);
assert.match(enPilot, /ctaLabel:\s*"Email about a pilot"/, 'EN pilot CTA label');
assert.match(
  plPilot,
  /emailHref:\s*"mailto:hello@vibecrafted\.io/,
  'PL pilot CTA must be mailto hello@vibecrafted.io',
);
assert.match(plPilot, /ctaLabel:\s*"Napisz o pilocie"/, 'PL pilot CTA label');
assert.doesNotMatch(
  read('src/pages/en/pilot.astro') + read('src/pages/pl/pilot.astro'),
  /successLocal|localStorage/,
  'pilot pages must not persist leads in localStorage',
);

async function allocPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.close(resolve);
  });
  return port;
}

async function withRelay(fn) {
  const port = await allocPort();
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port) };
  delete env.RESEND_API_KEY;
  delete env.CONTACT_FROM;
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: path.join(repoRoot, 'contact-relay'),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`relay did not listen on ${port}; stderr=${stderr.slice(0, 400)}`));
    }, 8000);
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.includes('contact mailer')) finish();
    });
    child.once('exit', (code) => {
      finish(new Error(`relay exited ${code} before listen; stderr=${stderr.slice(0, 400)}`));
    });
  });
  try {
    await ready;
    await fn(port, { stdout, stderr });
  } finally {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
    }
  }
}

await withRelay(async (port) => {
  const url = `http://127.0.0.1:${port}/api/contact`;
  const real = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'probe@example.test',
      subject: 'isolated delivery check',
      message: 'do not send',
      site: 'vibecrafted',
    }),
  });
  const realBody = await real.text();
  assert.equal(real.status, 500, 'unconfigured relay must not claim HTTP success');
  const realJson = JSON.parse(realBody);
  assert.equal(realJson.success, false);
  assert.equal(acceptContactRelaySuccess(real.status, realBody), false);

  const honey = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      company: 'bot',
      email: 'probe@example.test',
      subject: 'isolated delivery check',
      message: 'do not send',
    }),
  });
  const honeyBody = await honey.text();
  assert.equal(honey.status, 200);
  assert.equal(JSON.parse(honeyBody).success, true);
  assert.equal(
    acceptContactRelaySuccess(honey.status, honeyBody),
    true,
    'honeypot JSON success is a relay contract, not inbox delivery',
  );

  const html = await fetch(`http://127.0.0.1:${port}/`);
  const htmlBody = await html.text();
  assert.equal(html.status, 404);
  assert.equal(acceptContactRelaySuccess(html.status, htmlBody), false);
});

assert.equal(failed, 0, `${failed} table cases failed`);
console.log('check-contact-delivery: JSON success required before Sent; mailto CTA holds; no live mail sent');
