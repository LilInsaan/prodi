'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createKdf, BusyError } = require('../src/kdf.cjs');
const auth = require('../src/auth.cjs');
const { startServer, call, newUser } = require('./helpers.cjs');

test('the queue runs at most N hashes at once and refuses beyond its length', async () => {
  let running = 0;
  let peak = 0;
  const release = [];
  const fake = (password, salt, keylen, params, done) => {
    running += 1;
    peak = Math.max(peak, running);
    release.push(() => { running -= 1; done(null, Buffer.from(String(password))); });
  };
  const kdf = createKdf({ concurrency: 2, maxQueue: 3, scrypt: fake });
  const jobs = Array.from({ length: 5 }, (_, i) => kdf.derive(`p${i}`, Buffer.alloc(1), 8, {}));
  assert.deepEqual([kdf.stats().active, kdf.stats().queued], [2, 3]);
  await assert.rejects(kdf.derive('overflow', Buffer.alloc(1), 8, {}), (error) => error instanceof BusyError && error.busy === true);
  while (release.length) { release.shift()(); await new Promise((r) => setImmediate(r)); }
  const out = await Promise.all(jobs);
  assert.deepEqual(out.map(String), ['p0', 'p1', 'p2', 'p3', 'p4'], 'every queued job completes, in order');
  assert.equal(peak, 2);
  assert.deepEqual([kdf.stats().active, kdf.stats().queued], [0, 0]);
  const after = kdf.derive('after', Buffer.alloc(1), 8, {});
  release.shift()();
  assert.equal(String(await after), 'after', 'a drained queue accepts new work');
});

test('an error from scrypt rejects that job only and frees the slot', async () => {
  let n = 0;
  const kdf = createKdf({ concurrency: 1, maxQueue: 5, scrypt: (p, s, k, o, done) => setImmediate(() => (n++ === 0 ? done(new Error('boom')) : done(null, Buffer.from('ok')))) });
  const [a, b] = await Promise.allSettled([kdf.derive('a', Buffer.alloc(1), 8, {}), kdf.derive('b', Buffer.alloc(1), 8, {})]);
  assert.equal(a.status, 'rejected');
  assert.equal(String(b.value), 'ok');
});

test('async and sync hashing are interchangeable and keep the parameters', async () => {
  const sync = auth.hashPassword('correct horse battery');
  const fresh = await auth.hashPasswordAsync('correct horse battery');
  assert.match(fresh, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await auth.verifyPasswordAsync('correct horse battery', sync), true);
  assert.equal(await auth.verifyPasswordAsync('wrong password!!', sync), false);
  assert.equal(auth.verifyPassword('correct horse battery', fresh), true);
  assert.equal(await auth.verifyPasswordAsync('anything at all', null), false, 'no stored hash: false, after the same work');
  assert.equal(await auth.verifyPasswordAsync('x', 'garbage'), false);
});

test('sign-up, sign-in and account deletion never call the blocking scrypt, and run at most N at once', async (t) => {
  const s = await startServer({ scryptConcurrency: 2 });
  t.after(() => s.close());
  const a = await newUser(s.url, 'Kdf');
  const original = crypto.scryptSync;
  const asyncOriginal = crypto.scrypt;
  let running = 0;
  let peak = 0;
  crypto.scryptSync = () => { throw new Error('blocking scrypt was called on the request path'); };
  crypto.scrypt = (...args) => {
    const done = args.pop();
    running += 1;
    peak = Math.max(peak, running);
    return asyncOriginal(...args, (error, key) => { running -= 1; done(error, key); });
  };
  try {
    const logins = await Promise.all(Array.from({ length: 8 }, () => call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'correct horse battery' } })));
    assert.ok(logins.every((r) => r.status === 200));
    assert.equal((await call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'wrong password!' } })).status, 401);
    assert.equal((await call(s.url, 'POST', '/v1/auth/login', { body: { email: 'nobody@example.test', password: 'wrong password!' } })).status, 401);
    const reg = await call(s.url, 'POST', '/v1/auth/register', { body: { email: 'kdf.new@example.test', password: 'correct horse battery', name: 'New' } });
    assert.equal(reg.status, 201);
    assert.equal((await call(s.url, 'POST', '/v1/auth/register', { body: { email: a.email, password: 'correct horse battery', name: 'Dup' } })).status, 201);
    assert.equal((await call(s.url, 'POST', '/v1/me/delete', { token: reg.body.token, body: { password: 'correct horse battery' } })).status, 200);
    assert.ok(peak >= 1 && peak <= 2, `at most 2 hashes at once, saw ${peak}`);
  } finally { crypto.scryptSync = original; crypto.scrypt = asyncOriginal; }
});

test('two sign-ups for one address at the same moment make one account', async (t) => {
  const s = await startServer({ registration: 'invite' });
  t.after(() => s.close());
  const body = (email) => ({ email, password: 'correct horse battery', name: 'Racer' });
  const [first, second] = await Promise.all([
    call(s.url, 'POST', '/v1/auth/register', { body: body('race@example.test') }),
    call(s.url, 'POST', '/v1/auth/register', { body: body('race2@example.test') })
  ]);
  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, [201, 403], 'only one first account on a fresh invite-only server');
  assert.equal(s.app.db.prepare('select count(*) as n from users').get().n, 1);
  assert.equal(s.app.db.prepare('select count(*) as n from users where instance_admin = 1').get().n, 1);
});

test('a flooded queue answers 503 with Retry-After instead of hanging', async (t) => {
  const s = await startServer({ scryptConcurrency: 1, scryptQueue: 1 });
  t.after(async () => { auth.kdf.configure({ concurrency: 2, maxQueue: 200 }); await s.close(); });
  const a = await newUser(s.url, 'Flood');
  const all = await Promise.all(Array.from({ length: 12 }, () => call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'correct horse battery' } })));
  const busy = all.filter((r) => r.status === 503);
  assert.ok(busy.length > 0 && all.some((r) => r.status === 200));
  assert.equal(busy[0].body.error, 'busy');
  assert.equal(busy[0].headers.get('retry-after'), '2');
});
