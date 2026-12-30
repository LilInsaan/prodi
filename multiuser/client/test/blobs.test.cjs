// The attachment upload queue and the download on demand, against a stand-in server written from the contract.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { Blobs, downloadBlob } = require('../../../source/app/sync/blobs.cjs');
const { startFakeBlobs } = require('./fake-blobs.cjs');
const { uuidv7 } = require('../../shared/ids.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-blobs-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await wait(15); }
  return false;
}
const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const ORG = uuidv7();

function rig(t, options = {}) {
  const dir = path.join(tmp(), 'Attachments');
  fs.mkdirSync(dir, { recursive: true });
  const dbFile = path.join(path.dirname(dir), 'sync.sqlite');
  const server = { current: options.server || { base: 'http://127.0.0.1:1', token: 't' } };
  const make = () => new Blobs({ db: new DatabaseSync(dbFile), dir, getServer: () => server.current, backoffMin: 20, backoffMax: 100, ...options.blobs });
  const q = make();
  const states = [];
  q.on('state', (s) => states.push(s));
  t.after(() => { try { q.close(); } catch {} });
  const put = (name, content) => { const file = path.join(dir, name); fs.writeFileSync(file, content); return { file, sha256: sha(content), size: Buffer.byteLength(content) }; };
  const row = (sha256) => q.rows('where sha256 = ?', sha256)[0];
  return { dir, dbFile, server, q, make, states, put, row };
}

test('a file is streamed to the server and marked done; the same file again is not sent twice', async (t) => {
  const s = await startFakeBlobs();
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'a' } });
  const big = crypto.randomBytes(3 * 1024 * 1024);
  const f = r.put('x-big.bin', big);
  r.q.enqueue({ org: ORG, sha256: f.sha256, path: f.file, size: f.size });
  assert.equal(r.row(f.sha256).state === 'pending' || r.row(f.sha256).state === 'uploading', true);
  assert.ok(await until(() => r.row(f.sha256).state === 'done'));
  assert.ok(s.blobs.get(`${ORG}:${f.sha256}`).equals(big));
  assert.equal(s.puts, 1);
  // The same bytes attached to another task: nothing goes up again.
  r.q.enqueue({ org: ORG, sha256: f.sha256, path: f.file, size: f.size });
  await wait(100);
  assert.equal(s.puts, 1);
  // Another file the server already has (from a teammate): HEAD answers, no body is sent.
  const g = r.put('x-known.txt', 'known');
  s.blobs.set(`${ORG}:${g.sha256}`, Buffer.from('known'));
  r.q.enqueue({ org: ORG, sha256: g.sha256, path: g.file, size: g.size });
  assert.ok(await until(() => r.row(g.sha256).state === 'done'));
  assert.equal(s.puts, 1);
});

test('a file the server cleaned up is sent again when it is attached again', async (t) => {
  const s = await startFakeBlobs();
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'a' } });
  const f = r.put('x-gone.txt', 'was removed, now back');
  const item = { org: ORG, sha256: f.sha256, path: f.file, size: f.size };
  r.q.enqueue(item);
  assert.ok(await until(() => r.row(f.sha256).state === 'done'));
  s.blobs.delete(`${ORG}:${f.sha256}`);
  r.q.enqueue(item);
  assert.ok(await until(() => s.blobs.has(`${ORG}:${f.sha256}`)), 'teammates see the file but can never open it');
});

test('a server that fails is retried with backoff and the file goes up in the end; too many failures show Retry', async (t) => {
  const s = await startFakeBlobs();
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'a' }, blobs: { maxAttempts: 4 } });
  const f = r.put('x-a.txt', 'hello');
  s.failPut(2, 503);
  r.q.enqueue({ org: ORG, sha256: f.sha256, path: f.file, size: f.size });
  assert.ok(await until(() => r.row(f.sha256).state === 'done'));
  assert.equal(s.blobs.has(`${ORG}:${f.sha256}`), true);
  const g = r.put('x-b.txt', 'again');
  s.failPut(10, 500);
  r.q.enqueue({ org: ORG, sha256: g.sha256, path: g.file, size: g.size });
  assert.ok(await until(() => r.row(g.sha256).state === 'failed'));
  assert.equal(r.row(g.sha256).error, 'server');
  s.failPut(0);
  assert.equal(r.q.retry(g.sha256), true);
  assert.ok(await until(() => r.row(g.sha256).state === 'done'));
});

test('limits: too large and quota stop the file with a reason; Retry works once there is room; a wrong hash is refused', async (t) => {
  const s = await startFakeBlobs({ quota: 1000, maxSize: 500 });
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'a' } });
  const huge = r.put('x-huge.bin', Buffer.alloc(800, 1));
  r.q.enqueue({ org: ORG, sha256: huge.sha256, path: huge.file, size: huge.size });
  assert.ok(await until(() => r.row(huge.sha256).state === 'failed'));
  assert.equal(r.row(huge.sha256).error, 'too_large');
  s.limits.maxSize = 5000;
  s.limits.quota = 500;
  r.q.retry(huge.sha256);
  assert.ok(await until(() => r.row(huge.sha256).state === 'failed' && r.row(huge.sha256).error === 'quota'));
  s.limits.quota = 5000;
  r.q.retry(huge.sha256);
  assert.ok(await until(() => r.row(huge.sha256).state === 'done'));
  const liar = r.put('x-liar.txt', 'real bytes');
  r.q.enqueue({ org: ORG, sha256: sha('something else'), path: liar.file, size: liar.size });
  assert.ok(await until(() => r.row(sha('something else')).state === 'failed'));
  assert.equal(r.row(sha('something else')).error, 'hash_mismatch');
  assert.equal(s.blobs.has(`${ORG}:${sha('something else')}`), false);
});

test('signed out or without a connection the queue waits, and nothing is lost', async (t) => {
  const s = await startFakeBlobs({ allow: (token) => (token === 'good' ? true : 401) });
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'good' } });
  r.server.current = null; // signed out
  const f = r.put('x-a.txt', 'one');
  r.q.enqueue({ org: ORG, sha256: f.sha256, path: f.file, size: f.size });
  await wait(150);
  assert.equal(r.row(f.sha256).state, 'pending');
  assert.equal(s.state.requests.length, 0, 'no request while signed out');
  // An expired token: the server says 401, the file waits and no attempt is used.
  r.server.current = { base: s.url, token: 'expired' };
  r.q.kick();
  assert.ok(await until(() => s.state.requests.length > 0));
  assert.ok(await until(() => r.row(f.sha256).state === 'pending'));
  assert.equal(r.row(f.sha256).attempts, 0);
  // Offline: the connection drops. The file stays pending and attempts are not used up.
  r.server.current = { base: s.url, token: 'good' };
  s.offline(true);
  r.q.kick(true);
  await wait(250);
  assert.ok(await until(() => r.row(f.sha256).state === 'pending'));
  assert.notEqual(r.row(f.sha256).state, 'failed');
  assert.equal(r.row(f.sha256).attempts, 0);
  s.offline(false);
  r.q.kick(true);
  assert.ok(await until(() => r.row(f.sha256).state === 'done'));
});

test('an upload cut off by a restart starts again from the saved queue', async (t) => {
  const s = await startFakeBlobs({ slowMs: 15 });
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'a' } });
  const data = crypto.randomBytes(2 * 1024 * 1024);
  const f = r.put('x-big.bin', data);
  r.q.enqueue({ org: ORG, sha256: f.sha256, path: f.file, size: f.size });
  assert.ok(await until(() => r.row(f.sha256).state === 'uploading'));
  assert.ok(await until(() => r.states.some((x) => x.up[f.sha256] && x.up[f.sha256].sent > 0)), 'progress was reported');
  r.q.close(); // the app quits mid-upload
  await wait(50);
  assert.equal(s.blobs.has(`${ORG}:${f.sha256}`), false, 'the server never kept a partial file');
  const again = r.make();
  t.after(() => again.close());
  assert.equal(again.rows('where sha256 = ?', f.sha256)[0].state, 'pending', 'reopened as waiting');
  s.state.slow = 0;
  again.kick();
  assert.ok(await until(() => again.rows('where sha256 = ?', f.sha256)[0].state === 'done', 15000));
  assert.ok(s.blobs.get(`${ORG}:${f.sha256}`).equals(data));
});

test('a file that is gone, or outside the Attachments folder, is dropped from the queue', async (t) => {
  const s = await startFakeBlobs();
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'a' } });
  const f = r.put('x-a.txt', 'gone soon');
  fs.rmSync(f.file);
  r.q.enqueue({ org: ORG, sha256: f.sha256, path: f.file, size: f.size });
  const outside = path.join(tmp(), 'secret.txt');
  fs.writeFileSync(outside, 'secret');
  r.q.enqueue({ org: ORG, sha256: sha('secret'), path: outside, size: 6 });
  assert.ok(await until(() => r.q.rows().length === 0));
  assert.equal(s.puts, 0);
});

test('download: bytes are checked against the hash and renamed into place; errors say what happened', async (t) => {
  const s = await startFakeBlobs({ slowMs: 12 });
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'a' } });
  const data = crypto.randomBytes(1024 * 1024);
  s.blobs.set(`${ORG}:${sha(data)}`, data);
  const progress = [];
  r.q.on('state', (x) => { if (x.down[sha(data)]) progress.push(x.down[sha(data)].received); });
  const done = await r.q.fetch({ org: ORG, sha256: sha(data), size: data.length });
  assert.equal(done.path, path.join(r.dir, sha(data)));
  assert.ok(fs.readFileSync(done.path).equals(data));
  assert.deepEqual(fs.readdirSync(r.dir).filter((n) => n.endsWith('.part')), [], 'no partial file left');
  assert.ok(progress.length > 0 && Math.max(...progress) > 0, 'progress was reported');
  // Again: found on disk, no second request.
  const gets = s.gets;
  assert.equal((await r.q.fetch({ org: ORG, sha256: sha(data), size: data.length })).cached, true);
  assert.equal(s.gets, gets);

  // Not uploaded yet.
  await assert.rejects(r.q.fetch({ org: ORG, sha256: sha('nothing here'), size: 5 }), { code: 'not_uploaded' });
  // The server hands back the wrong bytes.
  s.blobs.set(`${ORG}:${sha('expected')}`, Buffer.from('tampered'));
  await assert.rejects(r.q.fetch({ org: ORG, sha256: sha('expected'), size: 8 }), { code: 'hash_mismatch' });
  assert.equal(fs.existsSync(path.join(r.dir, sha('expected'))), false);
  assert.deepEqual(fs.readdirSync(r.dir).filter((n) => n.endsWith('.part')), []);
  // Someone without access.
  const denied = await startFakeBlobs({ allow: () => false });
  t.after(() => denied.close());
  await assert.rejects(downloadBlob({ server: { base: denied.url, token: 'a' }, org: ORG, sha256: sha(data), dir: path.join(r.dir, 'other') }), { code: 'forbidden' });
  // Not a hash, not an organisation: refused before any request.
  await assert.rejects(r.q.fetch({ org: ORG, sha256: '../../etc/passwd', size: 1 }), { code: 'failed' });
});

test('download can be cancelled and leaves nothing behind', async (t) => {
  const s = await startFakeBlobs({ slowMs: 20 });
  t.after(() => s.close());
  const r = rig(t, { server: { base: s.url, token: 'a' } });
  const data = crypto.randomBytes(2 * 1024 * 1024);
  s.blobs.set(`${ORG}:${sha(data)}`, data);
  const pending = r.q.fetch({ org: ORG, sha256: sha(data), size: data.length });
  assert.ok(await until(() => r.q.snapshot().down[sha(data)] && r.q.snapshot().down[sha(data)].received > 0));
  assert.equal(r.q.cancelFetch(sha(data)), true);
  await assert.rejects(pending, { code: 'canceled' });
  assert.deepEqual(fs.readdirSync(r.dir), []);
  assert.deepEqual(r.q.snapshot().down, {});
});
