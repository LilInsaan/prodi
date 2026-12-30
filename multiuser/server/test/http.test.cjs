'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const { parseOrigins } = require('../src/serversec-config.cjs');

const get = (url, path, headers = {}, method = 'GET') => fetch(url + path, { method, headers });

test('security headers on every response', async (t) => {
  const s = await startServer({ authPerIp: 3 });
  t.after(() => s.close());
  const u = await newUser(s.url, 'Hdr');

  const expectApiHeaders = (res, what) => {
    const h = res.headers;
    assert.equal(h.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'", what);
    assert.equal(h.get('x-content-type-options'), 'nosniff', what);
    assert.equal(h.get('referrer-policy'), 'no-referrer', what);
    assert.equal(h.get('cache-control'), 'no-store', what);
    assert.equal(h.get('x-frame-options'), 'DENY', what);
  };

  await t.test('success, errors, unknown routes, rate limits', async () => {
    expectApiHeaders(await get(s.url, '/healthz'), '200');
    expectApiHeaders(await get(s.url, '/v1/me'), '401');
    expectApiHeaders(await get(s.url, '/nothing/here'), '404');
    expectApiHeaders(await get(s.url, '/v1/me', { Authorization: `Bearer ${u.token}` }), 'authenticated');
    let limited;
    for (let i = 0; i < 5; i += 1) limited = await fetch(s.url + '/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"a@example.test","password":"x"}' });
    assert.equal(limited.status, 429);
    expectApiHeaders(limited, '429');
    const bad = await fetch(s.url + '/v1/orgs', { method: 'POST', headers: { 'content-type': 'text/plain', Authorization: `Bearer ${u.token}` }, body: 'x' });
    assert.equal(bad.status, 415);
    expectApiHeaders(bad, '415');
  });

  await t.test('no HSTS over plain http without a proxy, and no CORS headers by default', async () => {
    const res = await get(s.url, '/healthz', { Origin: 'https://app.example.test', 'X-Forwarded-Proto': 'https' });
    assert.equal(res.headers.get('strict-transport-security'), null);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.headers.get('access-control-allow-credentials'), null);
  });

  await t.test('file downloads keep their own stricter headers and still get the rest', async () => {
    const dataDirServer = await startServer();
    try {
      const o = await newUser(dataDirServer.url, 'Files');
      const org = await orgWith(dataDirServer.url, o);
      const buf = Buffer.from('hello file');
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      const op = opMaker('hdr');
      const [space, task, att] = [uuidv7(), uuidv7(), uuidv7()];
      await push(dataDirServer.url, o.token, [op(org, 'space', space, { name: 'S' }), op(org, 'task', task, { space_id: space, title: 'T' }),
        op(org, 'attachment', att, { target_type: 'task', target_id: task, name: 'a.txt', mime: 'text/plain', size: buf.length, sha256: sha, storage_key: sha })]);
      const up = await fetch(`${dataDirServer.url}/v1/orgs/${org}/blobs/${sha}`, { method: 'PUT', headers: { Authorization: `Bearer ${o.token}` }, body: buf });
      assert.equal(up.status, 201);
      const down = await fetch(`${dataDirServer.url}/v1/orgs/${org}/blobs/${sha}`, { headers: { Authorization: `Bearer ${o.token}` } });
      assert.equal(down.status, 200);
      assert.equal(down.headers.get('content-security-policy'), "default-src 'none'; sandbox");
      assert.equal(down.headers.get('cache-control'), 'private, no-cache');
      assert.equal(down.headers.get('referrer-policy'), 'no-referrer');
      assert.equal(down.headers.get('x-frame-options'), 'DENY');
    } finally { await dataDirServer.close(); }
  });

  await t.test('a route can set its own headers (landing pages), and a handler that writes its own response can too', async () => {
    s.app.route('GET', '/page', () => ({ body: { ok: true } }), { public: true, headers: { 'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'", 'Cache-Control': 'public, max-age=60' } });
    s.app.route('GET', '/raw', ({ res }) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }); res.end('<p>hi</p>'); }, { public: true, rawBody: true });
    const page = await get(s.url, '/page');
    assert.equal(page.headers.get('content-security-policy'), "default-src 'self'; frame-ancestors 'none'");
    assert.equal(page.headers.get('cache-control'), 'public, max-age=60', 'the route beats the default');
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff', 'what it does not set stays');
    const raw = await get(s.url, '/raw');
    assert.equal(raw.headers.get('content-security-policy'), "default-src 'none'; style-src 'unsafe-inline'");
    assert.equal(raw.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.equal(raw.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(await raw.text(), '<p>hi</p>');
    expectApiHeaders(await get(s.url, '/healthz'), 'other routes are unchanged');
  });
});

test('HSTS', async (t) => {
  await t.test('behind a trusted proxy that says https, or with an https PUBLIC_URL', async () => {
    const s = await startServer({ trustProxy: true });
    const p = await startServer({ trustProxy: true, publicUrl: 'https://prodi.example.test' });
    try {
      assert.match((await get(s.url, '/healthz', { 'X-Forwarded-Proto': 'https' })).headers.get('strict-transport-security'), /max-age=31536000/);
      assert.equal((await get(s.url, '/healthz', { 'X-Forwarded-Proto': 'http' })).headers.get('strict-transport-security'), null);
      assert.equal((await get(s.url, '/healthz')).headers.get('strict-transport-security'), null, 'localhost PUBLIC_URL, no proto header');
      assert.match((await get(p.url, '/healthz')).headers.get('strict-transport-security'), /max-age/);
    } finally { await s.close(); await p.close(); }
  });
  await t.test('a client cannot ask for HSTS when no proxy is trusted', async () => {
    const s = await startServer({ publicUrl: 'https://prodi.example.test' });
    try { assert.equal((await get(s.url, '/healthz', { 'X-Forwarded-Proto': 'https' })).headers.get('strict-transport-security'), null); } finally { await s.close(); }
  });
});

test('CORS', async (t) => {
  const s = await startServer({ allowedOrigins: ['https://app.example.test', 'http://localhost:5173'] });
  t.after(() => s.close());
  const u = await newUser(s.url, 'Cors');
  const preflight = (origin, extra = {}) => get(s.url, '/v1/sync/push', { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization, content-type', ...extra }, 'OPTIONS');

  await t.test('an allowed origin gets a preflight answer naming itself', async () => {
    const res = await preflight('https://app.example.test');
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://app.example.test');
    assert.match(res.headers.get('access-control-allow-methods'), /POST/);
    assert.match(res.headers.get('access-control-allow-headers'), /authorization/i);
    assert.equal(res.headers.get('access-control-max-age'), '600');
    assert.equal(res.headers.get('access-control-allow-credentials'), null, 'bearer tokens need no credentials mode');
    assert.match(res.headers.get('vary'), /Origin/);
  });

  await t.test('other origins are refused, including null and look-alikes', async () => {
    for (const origin of ['https://evil.example.test', 'null', 'https://app.example.test.evil.test', 'http://app.example.test', '*']) {
      const res = await preflight(origin);
      assert.equal(res.status, 403, origin);
      assert.equal(res.headers.get('access-control-allow-origin'), null, origin);
    }
    assert.equal((await get(s.url, '/v1/sync/push', {}, 'OPTIONS')).status, 403, 'a preflight with no Origin gets nothing');
  });

  await t.test('real requests: allowed origin is echoed, others get no CORS headers, never a wildcard', async () => {
    const ok = await get(s.url, '/v1/me', { Origin: 'http://localhost:5173', Authorization: `Bearer ${u.token}` });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.match(ok.headers.get('access-control-expose-headers'), /X-RateLimit-Remaining/);
    const other = await get(s.url, '/v1/me', { Origin: 'https://evil.example.test', Authorization: `Bearer ${u.token}` });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
    assert.match(other.headers.get('vary'), /Origin/, 'caches keep the answers apart');
    const none = await get(s.url, '/healthz');
    assert.notEqual(none.headers.get('access-control-allow-origin'), '*');
    const err = await get(s.url, '/v1/me', { Origin: 'https://app.example.test' });
    assert.equal(err.status, 401);
    assert.equal(err.headers.get('access-control-allow-origin'), 'https://app.example.test', 'the browser can read errors too');
  });
});

test('the origin list never becomes a wildcard', () => {
  assert.deepEqual(parseOrigins('*, null, https://a.example.test/path, ftp://x.example.test, nonsense, http://localhost:3000,https://a.example.test'), ['https://a.example.test', 'http://localhost:3000']);
  assert.deepEqual(parseOrigins(''), []);
});

test('without ALLOWED_ORIGINS a preflight is refused', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const res = await get(s.url, '/v1/me', { Origin: 'https://app.example.test', 'Access-Control-Request-Method': 'GET' }, 'OPTIONS');
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});
