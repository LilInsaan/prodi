'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const http = require('node:http');
const { PassThrough } = require('node:stream');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const DAY = 864e5;

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p)); else out.push(p);
  }
  return out;
}

// A server with a real data folder and small limits, so limits can be hit with small bodies.
async function blobServer(t, options = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-blob-test-'));
  const s = await startServer({ dataDir, maxBlobMb: 0.002, orgQuotaMb: 0.01, ...options });
  t.after(async () => { await s.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const put = async (token, org, sha, body, headers = {}) => {
    const res = await fetch(`${s.url}/v1/orgs/${org}/blobs/${sha}`, { method: 'PUT', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body });
    return { status: res.status, body: await res.json() };
  };
  const get = async (token, org, sha, headers = {}, method = 'GET') => {
    const res = await fetch(`${s.url}/v1/orgs/${org}/blobs/${sha}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers } });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, buf };
  };
  return { s, dataDir, put, get, blobFiles: () => walk(path.join(dataDir, 'blobs')).filter((f) => path.relative(path.join(dataDir, 'blobs'), f).split(path.sep)[0] !== 'tmp'), tmpFiles: () => walk(path.join(dataDir, 'blobs', 'tmp')) };
}

test('blobs', async (t) => {
  const { s, dataDir, put, get, blobFiles, tmpFiles } = await blobServer(t);
  const owner = await newUser(s.url, 'Owner');
  const member = await newUser(s.url, 'Member');
  const guest = await newUser(s.url, 'Guest');
  const outsider = await newUser(s.url, 'Outsider');
  const org = await orgWith(s.url, owner, [[member, 'member'], [guest, 'guest']]);
  const op = opMaker('blobdev');
  const space = uuidv7();
  const publicList = uuidv7();
  const privateList = uuidv7();
  const publicTask = uuidv7();
  const privateTask = uuidv7();
  const setup = await push(s.url, owner.token, [
    op(org, 'space', space, { name: 'Product' }),
    op(org, 'list', publicList, { space_id: space, name: 'Open' }),
    op(org, 'list', privateList, { space_id: space, name: 'Secret', private: true }),
    op(org, 'task', publicTask, { space_id: space, list_id: publicList, title: 'Public' }),
    op(org, 'task', privateTask, { space_id: space, list_id: privateList, title: 'Private' })
  ]);
  assert.deepEqual(setup.map((r) => r.status), Array(5).fill('applied'));
  const attach = async (token, taskId, buf, extra = {}) => {
    const id = uuidv7();
    const sha = sha256(buf);
    const [r] = await push(s.url, token, [op(org, 'attachment', id, { target_type: 'task', target_id: taskId, name: 'report.txt', mime: 'text/plain', size: buf.length, sha256: sha, storage_key: sha, ...extra })]);
    return { id, sha, result: r };
  };

  const data = Buffer.from('hello attachment world '.repeat(20));
  const sha = sha256(data);

  await t.test('upload stores the file, idempotent re-upload answers without reading the body', async () => {
    const up = await put(owner.token, org, sha, data);
    assert.equal(up.status, 201);
    assert.deepEqual({ sha256: up.body.sha256, size: up.body.size }, { sha256: sha, size: data.length });
    assert.equal(up.body.existing, undefined);
    const file = path.join(dataDir, 'blobs', org, sha.slice(0, 2), sha.slice(2, 4), sha);
    assert.ok(fs.readFileSync(file).equals(data));
    assert.deepEqual(tmpFiles(), [], 'the temp file is gone after the rename');
    const row = s.app.db.prepare('select * from blobs where org_id = ? and sha256 = ?').get(org, sha);
    assert.equal(row.size, data.length);
    const again = await put(member.token, org, sha, data);
    assert.equal(again.status, 200);
    assert.deepEqual({ sha256: again.body.sha256, size: again.body.size, existing: again.body.existing }, { sha256: sha, size: data.length, existing: true });
    const junk = await put(member.token, org, sha, Buffer.from('not the same bytes'));
    assert.equal(junk.status, 200, 'an existing blob is answered before the body is looked at');
    assert.equal(blobFiles().length, 1);
  });

  await t.test('who may upload', async () => {
    const other = Buffer.from('another file');
    assert.equal((await put(null, org, sha256(other), other)).status, 401);
    assert.equal((await put(outsider.token, org, sha256(other), other)).status, 404, 'a non-member does not learn the org exists');
    const g = await put(guest.token, org, sha256(other), other);
    assert.equal(g.status, 403, 'guests cannot upload');
    assert.equal(blobFiles().length, 1);
  });

  await t.test('hash mismatch is rejected and leaves no file', async () => {
    const body = Buffer.from('some bytes');
    const res = await put(owner.token, org, sha256(Buffer.from('other bytes')), body);
    assert.equal(res.status, 422);
    assert.equal(res.body.error, 'hash_mismatch');
    assert.deepEqual(tmpFiles(), []);
    assert.equal(blobFiles().length, 1);
    assert.equal(s.app.db.prepare('select count(*) as n from blobs').get().n, 1);
  });

  await t.test('too large: by Content-Length, and while streaming', async () => {
    const big = Buffer.alloc(5000, 7);
    const res = await put(owner.token, org, sha256(big), big);
    assert.equal(res.status, 413);
    assert.equal(res.body.error, 'too_large');
    assert.deepEqual(tmpFiles(), []);
    // Streaming guard, below HTTP framing: a body longer than declared or than the limit stops the write and removes the temp file.
    const store = s.app.blobs;
    const over = new PassThrough();
    const p1 = store.put(org, sha256(Buffer.from('x')), over, 10);
    over.write(Buffer.alloc(20, 1));
    await assert.rejects(p1, (e) => e.status === 413 && e.code === 'too_large');
    const hugeDeclared = new PassThrough();
    const p2 = store.put(org, sha256(Buffer.from('x')), hugeDeclared, 1e9);
    hugeDeclared.write(Buffer.alloc(store.maxBlobBytes + 1, 1));
    await assert.rejects(p2, (e) => e.status === 413);
    assert.deepEqual(tmpFiles(), []);
  });

  await t.test('Content-Length is required', async () => {
    const status = await new Promise((resolve, reject) => {
      const u = new URL(s.url);
      const req = http.request({ host: u.hostname, port: u.port, method: 'PUT', path: `/v1/orgs/${org}/blobs/${sha256(Buffer.from('chunked'))}`, headers: { Authorization: `Bearer ${owner.token}`, 'Transfer-Encoding': 'chunked' } }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject);
      req.write('chunked');
      req.end();
    });
    assert.equal(status, 411);
    assert.deepEqual(tmpFiles(), []);
  });

  await t.test('path traversal and bad hashes in the URL', async () => {
    const d = Buffer.from('x');
    for (const bad of ['..%2F..%2Fetc%2Fpasswd', '..', sha.toUpperCase(), sha.slice(1), `${sha}00`, `${sha.slice(0, 60)}%2F..`, '%2e%2e%2f%2e%2e%2f' + sha.slice(0, 40), `${sha.slice(0, 63)}g`]) {
      const up = await put(owner.token, org, bad, d);
      assert.ok([400, 404].includes(up.status), `PUT ${bad} -> ${up.status}`);
      const dl = await get(owner.token, org, bad);
      assert.equal(dl.status, 404, `GET ${bad}`);
    }
    assert.equal(blobFiles().length, 1);
    assert.deepEqual(walk(dataDir).filter((f) => !f.startsWith(path.join(dataDir, 'blobs')) && !f.includes('prodi.sqlite')), []);
    assert.equal((await get(owner.token, `..%2F..`, sha)).status, 404);
  });

  await t.test('download needs a live attachment row the caller can view', async () => {
    // Before any attachment row exists nobody can download, not even the uploader.
    assert.equal((await get(owner.token, org, sha)).status, 404);
    const a = await attach(owner.token, publicTask, data, { name: 'Q1 report.txt' });
    assert.equal(a.result.status, 'applied');
    const ok = await get(member.token, org, sha);
    assert.equal(ok.status, 200);
    assert.ok(ok.buf.equals(data));
    assert.equal(ok.headers.get('content-type'), 'application/octet-stream');
    assert.equal(ok.headers.get('content-length'), String(data.length));
    assert.equal(ok.headers.get('etag'), `"${sha}"`);
    assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');
    assert.match(ok.headers.get('content-disposition'), /^attachment; filename="Q1 report\.txt"/);
    assert.equal((await get(owner.token, org, sha)).status, 200);
    assert.equal((await get(outsider.token, org, sha)).status, 404, 'a non-member');
    assert.equal((await get(null, org, sha)).status, 401);
    const head = await get(member.token, org, sha, {}, 'HEAD');
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String(data.length));
    assert.equal(head.buf.length, 0);
    assert.equal((await get(outsider.token, org, sha, {}, 'HEAD')).status, 404);
    const cached = await get(member.token, org, sha, { 'If-None-Match': `"${sha}"` });
    assert.equal(cached.status, 304);

    // A guest sees nothing until the task is shared with them.
    assert.equal((await get(guest.token, org, sha)).status, 404, 'guest without a grant gets 404, not 403');
    const grant = await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'user', subject_id: guest.user.id, object_type: 'list', object_id: publicList, level: 'view' } });
    assert.equal(grant.status, 200);
    assert.equal((await get(guest.token, org, sha)).status, 200, 'once the list is shared the guest can download');
    await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'user', subject_id: guest.user.id, object_type: 'list', object_id: publicList, level: 'none' } });
    assert.equal((await get(guest.token, org, sha)).status, 404);
  });

  await t.test('a file attached only to a private task is hidden from members without access', async () => {
    const secret = Buffer.from('secret plans '.repeat(10));
    assert.equal((await put(owner.token, org, sha256(secret), secret)).status, 201);
    const a = await attach(owner.token, privateTask, secret, { name: 'plans.txt' });
    assert.equal(a.result.status, 'applied');
    assert.equal((await get(owner.token, org, a.sha)).status, 200);
    assert.equal((await get(member.token, org, a.sha)).status, 404);
    // The same bytes attached to a task the member can see make them downloadable, by the member's own access.
    assert.equal((await attach(owner.token, publicTask, secret, { name: 'copy.txt' })).result.status, 'applied');
    const dl = await get(member.token, org, a.sha);
    assert.equal(dl.status, 200);
    assert.match(dl.headers.get('content-disposition'), /copy\.txt/);
  });

  await t.test('a deleted attachment row stops the download; a row without a blob answers 404', async () => {
    const d = Buffer.from('short lived '.repeat(10));
    assert.equal((await put(owner.token, org, sha256(d), d)).status, 201);
    const a = await attach(owner.token, publicTask, d);
    assert.equal((await get(member.token, org, a.sha)).status, 200);
    const [r] = await push(s.url, owner.token, [op(org, 'attachment', a.id, { deleted: true })]);
    assert.equal(r.status, 'applied');
    assert.equal((await get(member.token, org, a.sha)).status, 404);
    assert.equal((await get(owner.token, org, a.sha)).status, 404);
    const later = Buffer.from('uploaded after the row '.repeat(5));
    const row = await attach(owner.token, publicTask, later);
    assert.equal(row.result.status, 'applied', 'the row may exist before the file (offline first)');
    assert.equal((await get(owner.token, org, row.sha)).status, 404);
    assert.equal((await put(owner.token, org, row.sha, later)).status, 201);
    assert.equal((await get(owner.token, org, row.sha)).status, 200);
  });

  await t.test('range requests', async () => {
    const body = Buffer.from(Array.from({ length: 300 }, (_, i) => i % 251));
    assert.equal((await put(owner.token, org, sha256(body), body)).status, 201);
    await attach(owner.token, publicTask, body);
    const h = sha256(body);
    const r1 = await get(member.token, org, h, { Range: 'bytes=10-19' });
    assert.equal(r1.status, 206);
    assert.equal(r1.headers.get('content-range'), 'bytes 10-19/300');
    assert.equal(r1.headers.get('content-length'), '10');
    assert.ok(r1.buf.equals(body.subarray(10, 20)));
    const r2 = await get(member.token, org, h, { Range: 'bytes=290-' });
    assert.equal(r2.status, 206);
    assert.ok(r2.buf.equals(body.subarray(290)));
    const r3 = await get(member.token, org, h, { Range: 'bytes=-5' });
    assert.equal(r3.status, 206);
    assert.ok(r3.buf.equals(body.subarray(295)));
    const r4 = await get(member.token, org, h, { Range: 'bytes=250-9999' });
    assert.equal(r4.headers.get('content-range'), 'bytes 250-299/300');
    const r5 = await get(member.token, org, h, { Range: 'bytes=300-310' });
    assert.equal(r5.status, 416);
    assert.equal(r5.headers.get('content-range'), 'bytes */300');
    const r6 = await get(member.token, org, h, { Range: 'bytes=0-1,5-6' });
    assert.equal(r6.status, 200, 'several ranges are ignored and the whole file is sent');
    assert.equal(r6.buf.length, 300);
    assert.equal((await get(outsider.token, org, h, { Range: 'bytes=0-1' })).status, 404);
  });

  await t.test('the usage endpoint', async () => {
    const u = await call(s.url, 'GET', `/v1/orgs/${org}/usage`, { token: guest.token });
    assert.equal(u.status, 200);
    const total = s.app.db.prepare('select sum(size) as n, count(*) as c from blobs where org_id = ?').get(org);
    assert.deepEqual({ blobBytes: u.body.blobBytes, blobCount: u.body.blobCount, quotaBytes: u.body.quotaBytes }, { blobBytes: total.n, blobCount: total.c, quotaBytes: Math.floor(0.01 * 1048576) });
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/usage`, { token: outsider.token })).status, 404);
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/usage`)).status, 401);
  });
});

test('attachment ops are validated', async (t) => {
  const { s } = await blobServer(t, { maxBlobMb: 1 });
  const owner = await newUser(s.url, 'Owner');
  const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Acme' } })).body.org.id;
  const op = opMaker('valdev');
  const space = uuidv7();
  const task = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'task', task, { space_id: space, title: 'T' })]);
  const good = sha256(Buffer.from('a'));
  const make = async (fields, id = uuidv7()) => {
    const [r] = await push(s.url, owner.token, [op(org, 'attachment', id, { target_type: 'task', target_id: task, name: 'a.txt', ...fields })]);
    return { r, id };
  };
  const row = (id) => s.app.db.prepare('select * from attachments where id = ?').get(id);

  await t.test('storage_key must be exactly the sha256 (no traversal)', async () => {
    for (const key of ['../../etc/passwd', '/etc/passwd', good.toUpperCase(), `${good}/..`, 'x', sha256(Buffer.from('b'))]) {
      const { r, id } = await make({ sha256: good, storage_key: key });
      assert.equal(r.status, 'rejected', key);
      assert.equal(r.code, 'invalid');
      assert.equal(row(id), undefined);
    }
    const noHash = await make({ storage_key: '../../etc/passwd' });
    assert.equal(noHash.r.status, 'rejected');
    const ok = await make({ sha256: good, storage_key: good });
    assert.equal(ok.r.status, 'applied');
    const [upd] = await push(s.url, owner.token, [op(org, 'attachment', ok.id, { storage_key: '../x' })]);
    assert.equal(upd.status, 'rejected');
    assert.equal(row(ok.id).storage_key, good);
  });

  await t.test('storage_key is filled in from the hash when only the hash is sent', async () => {
    const { r, id } = await make({ sha256: good });
    assert.equal(r.status, 'applied');
    assert.equal(row(id).storage_key, good);
  });

  await t.test('sha256 must be 64 lowercase hex', async () => {
    for (const h of [good.toUpperCase(), good.slice(1), `${good}0`, '../'.repeat(20) + 'ab', `${good.slice(0, 63)}g`]) {
      assert.equal((await make({ sha256: h, storage_key: h })).r.status, 'rejected', h);
    }
  });

  await t.test('size is a whole number from 0 up to the file limit', async () => {
    assert.equal((await make({ size: 0 })).r.status, 'applied');
    assert.equal((await make({ size: 1048576 })).r.status, 'applied');
    assert.equal((await make({ size: 1048577 })).r.status, 'rejected');
    assert.equal((await make({ size: -1 })).r.status, 'rejected');
    assert.equal((await make({ size: 1.5 })).r.status, 'rejected');
    assert.equal((await make({ size: '5' })).r.status, 'rejected');
  });

  await t.test('names are cleaned and cut to 255 characters, mime to 127', async () => {
    const dirty = await make({ name: '../../etc/pass\\wd\u0000\n‮.txt' });
    assert.equal(dirty.r.status, 'applied');
    const name = row(dirty.id).name;
    assert.ok(!/[/\\\u0000-\u001f‮]/.test(name), name);
    assert.ok(name.endsWith('.txt'));
    const long = await make({ name: 'a'.repeat(400) });
    assert.equal(row(long.id).name.length, 255);
    assert.equal(row((await make({ name: '..' })).id).name, 'file');
    assert.equal((await make({ mime: 'a/' + 'b'.repeat(125) })).r.status, 'applied');
    assert.equal((await make({ mime: 'a/' + 'b'.repeat(126) })).r.status, 'rejected');
    assert.equal((await make({ mime: 'text/plain\r\nX: y' })).r.status, 'rejected');
  });
});

test('quota and isolation between organisations', async (t) => {
  const { s, put, get, blobFiles } = await blobServer(t, { maxBlobMb: 0.002, orgQuotaMb: 0.001 });
  const quota = Math.floor(0.001 * 1048576);
  const a = await newUser(s.url, 'Alice');
  const b = await newUser(s.url, 'Bob');
  const orgA = await orgWith(s.url, a);
  const orgB = await orgWith(s.url, b);
  const op = opMaker('isodev');
  const setup = async (token, org) => {
    const space = uuidv7();
    const task = uuidv7();
    await push(s.url, token, [op(org, 'space', space, { name: 'S' }), op(org, 'task', task, { space_id: space, title: 'T' })]);
    return task;
  };
  const taskA = await setup(a.token, orgA);
  const taskB = await setup(b.token, orgB);
  const attach = async (token, org, task, buf) => (await push(s.url, token, [op(org, 'attachment', uuidv7(), { target_type: 'task', target_id: task, name: 'f.bin', size: buf.length, sha256: sha256(buf), storage_key: sha256(buf) })]))[0];

  const one = crypto.randomBytes(600);
  const two = crypto.randomBytes(600);

  await t.test('the per-org quota counts unique bytes and answers 413 quota_exceeded', async () => {
    assert.equal((await put(a.token, orgA, sha256(one), one)).status, 201);
    const full = await put(a.token, orgA, sha256(two), two);
    assert.equal(full.status, 413);
    assert.equal(full.body.error, 'quota_exceeded');
    assert.equal((await put(a.token, orgA, sha256(one), one)).status, 200, 'what is stored already does not count twice');
    const u = await call(s.url, 'GET', `/v1/orgs/${orgA}/usage`, { token: a.token });
    assert.deepEqual({ b: u.body.blobBytes, c: u.body.blobCount, q: u.body.quotaBytes }, { b: 600, c: 1, q: quota });
    assert.equal(blobFiles().length, 1);
  });

  await t.test('two orgs share neither files nor quota', async () => {
    const up = await put(b.token, orgB, sha256(one), one);
    assert.equal(up.status, 201, 'the same bytes in another org are stored again, and not reported as existing');
    assert.equal((await put(b.token, orgB, sha256(two), two)).status, 413 , 'orgB is full too: its own quota');
    const files = blobFiles();
    assert.equal(files.length, 2);
    assert.ok(files.some((f) => f.includes(orgA)) && files.some((f) => f.includes(orgB)));
    assert.equal((await attach(a.token, orgA, taskA, one)).status, 'applied');
    // Bob has no attachment row in his own org for these bytes yet, and cannot read org A at all.
    assert.equal((await get(b.token, orgB, sha256(one))).status, 404);
    assert.equal((await get(b.token, orgA, sha256(one))).status, 404);
    assert.equal((await get(a.token, orgA, sha256(one))).status, 200);
    assert.equal((await get(a.token, orgB, sha256(one))).status, 404);
    assert.equal((await attach(b.token, orgB, taskB, one)).status, 'applied');
    assert.equal((await get(b.token, orgB, sha256(one))).status, 200);
    assert.equal((await put(a.token, orgB, sha256(two), two)).status, 404, 'cannot upload into another org');
    // An attachment row in org B does not open org A's copy, and org A's deletion leaves org B's file alone.
    s.app.db.prepare('update attachments set deleted = 1 where org_id = ?').run(orgA);
    s.app.gc(Date.now() + 30 * DAY);
    assert.equal((await get(b.token, orgB, sha256(one))).status, 200);
    assert.deepEqual(blobFiles().map((f) => f.includes(orgB)), [true]);
  });
});

test('an aborted upload removes its temp file', async (t) => {
  const { s, tmpFiles, blobFiles } = await blobServer(t, { maxBlobMb: 1, orgQuotaMb: 10 });
  const a = await newUser(s.url, 'Alice');
  const org = await orgWith(s.url, a);
  const body = crypto.randomBytes(100000);
  const u = new URL(s.url);
  const sock = net.connect(Number(u.port), u.hostname);
  sock.on('error', () => {});
  sock.write(`PUT /v1/orgs/${org}/blobs/${sha256(body)} HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${a.token}\r\nContent-Length: ${body.length}\r\n\r\n`);
  sock.write(body.subarray(0, 40000));
  const waitFor = async (check) => { for (let i = 0; i < 150; i += 1) { if (check()) return true; await new Promise((r) => setTimeout(r, 20)); } return false; };
  assert.ok(await waitFor(() => tmpFiles().length === 1), 'a temp file exists while the body is arriving');
  sock.destroy();
  assert.ok(await waitFor(() => tmpFiles().length === 0), 'and is removed when the client goes away');
  assert.equal(blobFiles().length, 0);
  assert.equal(s.app.db.prepare('select count(*) as n from blobs').get().n, 0);
});

test('garbage collection', async (t) => {
  const { s, dataDir, put, get, blobFiles } = await blobServer(t, { maxBlobMb: 1, orgQuotaMb: 10, blobGraceDays: 7 });
  const a = await newUser(s.url, 'Alice');
  const org = await orgWith(s.url, a);
  const op = opMaker('gcdev');
  const space = uuidv7();
  const task = uuidv7();
  await push(s.url, a.token, [op(org, 'space', space, { name: 'S' }), op(org, 'task', task, { space_id: space, title: 'T' })]);
  const kept = crypto.randomBytes(500);
  const dropped = crypto.randomBytes(500);
  const never = crypto.randomBytes(500);
  const keptRow = uuidv7();
  const droppedRow = uuidv7();
  for (const buf of [kept, dropped, never]) assert.equal((await put(a.token, org, sha256(buf), buf)).status, 201);
  const [r1, r2] = await push(s.url, a.token, [kept, dropped].map((buf, i) => op(org, 'attachment', i ? droppedRow : keptRow, { target_type: 'task', target_id: task, name: 'f', size: buf.length, sha256: sha256(buf), storage_key: sha256(buf) })));
  assert.equal(r1.status, 'applied');
  assert.equal(r2.status, 'applied');
  const t0 = Date.now();
  const orgDir = path.join(dataDir, 'blobs', org);

  await t.test('nothing is deleted inside the grace period', async () => {
    s.app.gc(t0 + 6 * DAY);
    assert.equal(blobFiles().length, 3);
  });

  await t.test('an unreferenced blob goes after the grace period, referenced ones stay', async () => {
    const res = s.app.gc(t0 + 8 * DAY);
    assert.equal(res.deleted, 1);
    assert.equal(blobFiles().length, 2);
    assert.equal(s.app.db.prepare('select 1 from blobs where org_id = ? and sha256 = ?').get(org, sha256(never)), undefined);
    assert.equal((await get(a.token, org, sha256(kept))).status, 200);
    assert.deepEqual(fs.readdirSync(path.join(orgDir)).sort(), [...new Set(blobFiles().map((f) => path.relative(orgDir, f).split(path.sep)[0]))].sort(), 'no empty folders are left');
  });

  await t.test('the grace period counts from when the last live row went away', async () => {
    const [r] = await push(s.url, a.token, [op(org, 'attachment', droppedRow, { deleted: true })]);
    assert.equal(r.status, 'applied');
    s.app.gc(t0 + 8 * DAY + 3600e3);
    assert.equal(blobFiles().length, 2, 'just dereferenced: kept for the grace period');
    s.app.gc(t0 + 14 * DAY);
    assert.equal(blobFiles().length, 2, 'six days after the last reference: still kept');
    s.app.gc(t0 + 16 * DAY);
    assert.equal(blobFiles().length, 1);
    assert.equal((await get(a.token, org, sha256(kept))).status, 200);
    assert.equal(s.app.db.prepare('select count(*) as n from blobs').get().n, 1);
    // Restoring a row after its blob went means the file has to be uploaded again; the server never serves a missing file.
    await push(s.url, a.token, [op(org, 'attachment', droppedRow, { deleted: false })]);
    assert.equal((await get(a.token, org, sha256(dropped))).status, 404);
  });

  await t.test('the last blob of an org takes its folders with it; usage drops', async () => {
    await push(s.url, a.token, [op(org, 'attachment', keptRow, { deleted: true })]);
    await push(s.url, a.token, [op(org, 'attachment', droppedRow, { deleted: true })]);
    s.app.gc(t0 + 17 * DAY);
    s.app.gc(t0 + 30 * DAY);
    assert.equal(blobFiles().length, 0);
    assert.equal(fs.existsSync(orgDir), false);
    assert.ok(fs.existsSync(path.join(dataDir, 'blobs', 'tmp')), 'the temp folder stays');
    const u = await call(s.url, 'GET', `/v1/orgs/${org}/usage`, { token: a.token });
    assert.deepEqual({ b: u.body.blobBytes, c: u.body.blobCount }, { b: 0, c: 0 });
  });

  await t.test('stale temp files and orphan files are removed, fresh ones are not', async () => {
    const stale = path.join(dataDir, 'blobs', 'tmp', 'stale');
    const fresh = path.join(dataDir, 'blobs', 'tmp', 'fresh');
    fs.writeFileSync(stale, 'x');
    fs.writeFileSync(fresh, 'y');
    const old = new Date(Date.now() - 2 * DAY);
    fs.utimesSync(stale, old, old);
    const orphanSha = sha256(Buffer.from('orphan'));
    const orphanDir = path.join(dataDir, 'blobs', org, orphanSha.slice(0, 2), orphanSha.slice(2, 4));
    fs.mkdirSync(orphanDir, { recursive: true });
    const orphan = path.join(orphanDir, orphanSha);
    fs.writeFileSync(orphan, 'orphan');
    s.app.gc();
    assert.ok(fs.existsSync(orphan), 'a young orphan file may belong to an upload in progress');
    assert.equal(fs.existsSync(stale), false, 'a temp file older than a day is removed');
    assert.equal(fs.existsSync(fresh), true, 'a fresh temp file is left alone');
    fs.utimesSync(orphan, old, old);
    const res = s.app.gc(Date.now() + 8 * DAY);
    assert.equal(res.orphans, 1);
    assert.equal(fs.existsSync(orphan), false);
  });
});
