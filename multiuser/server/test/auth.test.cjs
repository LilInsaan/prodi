'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser } = require('./helpers.cjs');

test('auth', async (t) => {
  const s = await startServer();
  t.after(() => s.close());

  await t.test('register, me, login, wrong password', async () => {
    const a = await newUser(s.url, 'Lina');
    const me = await call(s.url, 'GET', '/v1/me', { token: a.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, a.email);
    assert.equal(me.body.orgs.length, 1);
    assert.equal(me.body.orgs[0].personal, true);
    assert.equal(me.body.orgs[0].role, 'owner');
    const ok = await call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email.toUpperCase(), password: 'correct horse battery' } });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.token);
    const wrong = await call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'wrong password!' } });
    assert.equal(wrong.status, 401);
    const nobody = await call(s.url, 'POST', '/v1/auth/login', { body: { email: 'nobody@example.test', password: 'whatever12345' } });
    assert.equal(nobody.status, 401);
    assert.equal(nobody.body.error, wrong.body.error);
  });

  await t.test('passwords and tokens are stored hashed', async () => {
    const a = await newUser(s.url, 'Hash');
    const row = s.app.db.prepare('select password_hash from users where email = ?').get(a.email);
    assert.match(row.password_hash, /^scrypt\$16384\$8\$1\$/);
    assert.ok(!row.password_hash.includes('correct horse'));
    const sessions = s.app.db.prepare('select token_hash from sessions').all();
    assert.ok(sessions.every((x) => x.token_hash.length === 64 && x.token_hash !== a.token));
  });

  await t.test('weak password, bad email, duplicate account', async () => {
    assert.equal((await call(s.url, 'POST', '/v1/auth/register', { body: { email: 'x@example.test', password: 'short', name: 'X' } })).body.error, 'weak_password');
    assert.equal((await call(s.url, 'POST', '/v1/auth/register', { body: { email: 'not-an-email', password: 'long enough pass', name: 'X' } })).status, 400);
    const a = await newUser(s.url, 'Dup');
    const dup = await call(s.url, 'POST', '/v1/auth/register', { body: { email: a.email, password: 'long enough pass', name: 'X' } });
    assert.equal(dup.status, 201, 'a duplicate sign-up looks like any other (see register.test.cjs)');
    assert.equal(s.app.db.prepare('select count(*) as n from users where email = ?').get(a.email).n, 1, 'and creates nothing');
  });

  await t.test('no token, bad token, logout revokes', async () => {
    assert.equal((await call(s.url, 'GET', '/v1/me')).status, 401);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: 'x'.repeat(43) })).status, 401);
    const a = await newUser(s.url, 'Out');
    assert.equal((await call(s.url, 'POST', '/v1/auth/logout', { token: a.token })).status, 200);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: a.token })).status, 401);
  });

  await t.test('magic link signs in once, and unknown emails look the same', async () => {
    const a = await newUser(s.url, 'Magic');
    const r1 = await call(s.url, 'POST', '/v1/auth/magic', { body: { email: a.email } });
    const r2 = await call(s.url, 'POST', '/v1/auth/magic', { body: { email: 'unknown@example.test' } });
    assert.equal(r1.status, 202);
    assert.equal(r2.status, 202);
    const mail = s.app.mailer.sent.filter((m) => m.to === a.email).pop();
    const token = mail.text.match(/#([A-Za-z0-9_-]+)/)[1];
    const v = await call(s.url, 'POST', '/v1/auth/magic/verify', { body: { token, device: 'Mac' } });
    assert.equal(v.status, 200);
    assert.equal(v.body.user.email, a.email);
    assert.equal((await call(s.url, 'POST', '/v1/auth/magic/verify', { body: { token } })).status, 401);
  });

  await t.test('sessions can be listed and revoked per device', async () => {
    const a = await newUser(s.url, 'Dev');
    const second = (await call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'correct horse battery', device: 'Laptop' } })).body.token;
    const list = await call(s.url, 'GET', '/v1/sessions', { token: a.token });
    assert.equal(list.body.sessions.length, 2);
    const other = list.body.sessions.find((x) => !x.current);
    await call(s.url, 'DELETE', `/v1/sessions/${other.id}`, { token: a.token });
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: second })).status, 401);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: a.token })).status, 200);
  });
});

test('invite-only registration and rate limits', async (t) => {
  const s = await startServer({ registration: 'invite', authPerIp: 10, authPerEmail: 5 });
  t.after(() => s.close());
  const first = await call(s.url, 'POST', '/v1/auth/register', { body: { email: 'first@example.test', password: 'correct horse battery', name: 'First' } });
  assert.equal(first.status, 201, 'the first account on a fresh server is free');
  const second = await call(s.url, 'POST', '/v1/auth/register', { body: { email: 'second@example.test', password: 'correct horse battery', name: 'Second' } });
  assert.equal(second.status, 403);
  assert.equal(second.body.error, 'invite_required');
  const statuses = [];
  for (let i = 0; i < 7; i += 1) statuses.push((await call(s.url, 'POST', '/v1/auth/login', { body: { email: 'first@example.test', password: 'wrong password!' } })).status);
  assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]);
  assert.equal(statuses[5], 429, 'five failed attempts for one email in a minute block the sixth');
  let res;
  for (let i = 0; i < 3; i += 1) res = await call(s.url, 'POST', '/v1/auth/login', { body: { email: `other${i}@example.test`, password: 'whatever12345' } });
  assert.equal(res.status, 429, 'the per-address limit of 10 is reached across emails');
  assert.equal(res.headers.get('x-ratelimit-limit'), '10');
});

test('a wrong password does not lock out the real user', async (t) => {
  const s = await startServer({ authPerIp: 1000, authPerEmail: 3, trustProxy: true });
  t.after(() => s.close());
  const a = await newUser(s.url, 'Locky');
  const login = (password) => call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password } });
  await t.test('failures are counted, successes are not', async () => {
    for (let i = 0; i < 10; i += 1) assert.equal((await login('correct horse battery')).status, 200, 'successful sign-ins never count');
    assert.equal((await login('wrong password!')).status, 401);
    assert.equal((await login('correct horse battery')).status, 200, 'one wrong password does not block the right one');
  });
  await t.test('a success clears earlier failures', async () => {
    assert.equal((await login('wrong password 1')).status, 401);
    assert.equal((await login('wrong password 2')).status, 401);
    assert.equal((await login('correct horse battery')).status, 200);
    assert.equal((await login('wrong password 3')).status, 401);
    assert.equal((await login('wrong password 4')).status, 401);
    assert.equal((await login('correct horse battery')).status, 200, 'two failures after a success are still under the limit of 3');
  });
  await t.test('after the limit of failures the address is blocked, even with the right password', async () => {
    for (let i = 0; i < 3; i += 1) assert.equal((await login('wrong password!')).status, 401);
    assert.equal((await login('correct horse battery')).status, 429);
  });
  await t.test('another address is not blocked by someone else failing', async () => {
    const p = await newUser(s.url, 'Other');
    const fail = (ip) => fetch(s.url + '/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ email: p.email, password: 'nope nope nope' }) });
    for (let i = 0; i < 3; i += 1) assert.equal((await fail('9.9.9.9')).status, 401);
    assert.equal((await call(s.url, 'POST', '/v1/auth/login', { body: { email: p.email, password: 'wrong again 12' } })).status, 401, 'the victim, from their own address, is not blocked');
    assert.equal((await call(s.url, 'POST', '/v1/auth/login', { body: { email: p.email, password: 'correct horse battery' } })).status, 200);
  });
});

test('X-Forwarded-For is trusted only with TRUST_PROXY', async (t) => {
  const send = (url, ip, email) => fetch(url + '/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip }, body: JSON.stringify({ email, password: 'whatever12345' }) }).then((r) => r.status);
  await t.test('off: a spoofed header does not give a new limit bucket', async () => {
    const s = await startServer({ authPerIp: 3 });
    try {
      const out = [];
      for (let i = 0; i < 5; i += 1) out.push(await send(s.url, `10.0.0.${i}`, `u${i}@example.test`));
      assert.deepEqual(out, [401, 401, 401, 429, 429]);
    } finally { await s.close(); }
  });
  await t.test('on: the proxy-added last address picks the bucket, and earlier spoofed ones are ignored', async () => {
    const s = await startServer({ authPerIp: 2, trustProxy: true });
    try {
      assert.equal(await send(s.url, '1.1.1.1', 'a@example.test'), 401);
      assert.equal(await send(s.url, '1.1.1.1', 'a@example.test'), 401);
      assert.equal(await send(s.url, '1.1.1.1', 'a@example.test'), 429);
      assert.equal(await send(s.url, '2.2.2.2', 'a@example.test'), 401, 'a different client address has its own bucket');
      assert.equal(await send(s.url, '6.6.6.6, 1.1.1.1', 'a@example.test'), 429, 'a client-supplied first entry does not escape the limit');
    } finally { await s.close(); }
  });
});
