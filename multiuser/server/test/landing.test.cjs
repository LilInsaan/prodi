'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { startServer } = require('./helpers.cjs');

const get = async (url, path, headers = {}) => {
  const res = await fetch(url + path, { headers });
  return { status: res.status, headers: res.headers, text: await res.text() };
};
const sha = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;

test('the landing pages are served with a strict policy and nothing external', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  for (const page of ['/invite', '/signin', '/reset']) {
    const res = await get(s.url, page + '?lang=ar');
    assert.equal(res.status, 200, page);
    assert.match(res.headers.get('content-type'), /^text\/html; charset=utf-8/);
    const csp = res.headers.get('content-security-policy');
    assert.ok(csp.includes("default-src 'none'"));
    assert.ok(csp.includes("frame-ancestors 'none'"));
    assert.ok(csp.includes("connect-src 'self'"));
    assert.ok(!csp.includes('unsafe-inline') && !csp.includes('unsafe-eval'));
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    // The one script and the one stylesheet are allowed by hash, and the hashes are right.
    const script = /<script>([\s\S]*?)<\/script>/.exec(res.text)[1];
    const style = /<style>([\s\S]*?)<\/style>/.exec(res.text)[1];
    assert.ok(csp.includes(`script-src ${sha(script)}`));
    assert.ok(csp.includes(`style-src ${sha(style)}`));
    assert.equal((res.text.match(/<script/g) || []).length, 2, 'the script and one JSON data block');
    assert.ok(!/\sstyle=|\son[a-z]+=/i.test(res.text), 'no inline style attributes or event handlers');
    assert.ok(!/(src|href|action)=["']https?:/i.test(res.text), 'no external resources');
    assert.ok(!/@import|url\(/i.test(style));
    new vm.Script(script); // the script at least parses
  }
});

test('the pages hold both languages, right to left Arabic, and the protocol button only opens the app', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const { text } = await get(s.url, '/invite');
  const data = JSON.parse(/<script id="i18n" type="application\/json">([\s\S]*?)<\/script>/.exec(text)[1]);
  assert.deepEqual(Object.keys(data), ['en', 'es', 'tr', 'ar']);
  assert.equal(data.ar.dir, 'rtl');
  assert.equal(data.en.dir, 'ltr');
  for (const lang of Object.values(data)) for (const key of ['invite', 'signin', 'reset']) assert.ok(lang[key].h && lang[key].p);
  assert.ok(data.ar.invite.h.includes('Prodi'));
  assert.ok(!/[\u2014\u2013]/.test(JSON.stringify(data)));
  assert.match(text, /href="prodi:\/\/open"/);
  assert.match(text, /data-kind="invite"/);
  assert.match((await get(s.url, '/reset')).text, /data-kind="reset"/);
  assert.match((await get(s.url, '/signin')).text, /data-kind="signin"/);
});

test('the token in the fragment never reaches the server, and other methods and paths are refused', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const token = 'T'.repeat(43);
  const res = await get(s.url, '/invite#' + token); // fetch drops the fragment, as every browser does
  assert.ok(!res.text.includes(token));
  assert.equal((await get(s.url, '/invite/extra')).status, 404);
  assert.equal((await fetch(s.url + '/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404);
  assert.equal((await get(s.url, '/healthz')).status, 200);
});

test('the invite email links to a page that exists', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const { call, newUser } = require('./helpers.cjs');
  const owner = await newUser(s.url, 'Founder');
  const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Studio' } })).body.org.id;
  const inv = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'x@example.test', role: 'member' } });
  const [path] = new URL(inv.body.link).pathname.split('#');
  assert.equal((await get(s.url, path)).status, 200);
});
