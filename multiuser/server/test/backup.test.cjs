'use strict';
// The backup tool in ../deploy/backup.cjs, run against a real server data folder: backup while the server is running, verify,
// restore into an empty folder, start a server on the restored data and read the attachment back.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { startServer, newUser, orgWith, opMaker, push, uuidv7 } = require('./helpers.cjs');

const TOOL = path.join(__dirname, '..', '..', 'deploy', 'backup.cjs');
const run = (...a) => execFileSync(process.execPath, [TOOL, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

test('backup, verify and restore with attachments', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-backup-test-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const data = path.join(tmp, 'data'), dest = path.join(tmp, 'backups'), restored = path.join(tmp, 'restored');
  fs.mkdirSync(data);
  const s = await startServer({ dataDir: data, dbFile: path.join(data, 'prodi.sqlite') });
  const owner = await newUser(s.url, 'Owner');
  const org = await orgWith(s.url, owner, []);
  const op = opMaker('bk');
  const space = uuidv7(), list = uuidv7(), task = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'list', list, { space_id: space, name: 'L' }), op(org, 'task', task, { space_id: space, list_id: list, title: 'T' })]);
  const file = Buffer.from('attachment bytes '.repeat(50));
  const sha = sha256(file);
  const put = await fetch(`${s.url}/v1/orgs/${org}/blobs/${sha}`, { method: 'PUT', headers: { Authorization: `Bearer ${owner.token}` }, body: file });
  assert.equal(put.status, 201);
  const [r] = await push(s.url, owner.token, [op(org, 'attachment', uuidv7(), { target_type: 'task', target_id: task, name: 'a.txt', mime: 'text/plain', size: file.length, sha256: sha, storage_key: sha })]);
  assert.equal(r.status, 'applied');

  await t.test('backup while the server is running', () => {
    const out = run('backup', '--data', data, '--dest', dest, '--keep', '2');
    assert.match(out, /database ok, 1 attachment files, 1 new/);
    assert.match(out, /verify prodi-\d{8}-\d{6} ok: 1 attachment files present and correct/);
  });
  await t.test('a second backup copies no attachment again and retention keeps the newest two', async () => {
    for (let i = 0; i < 2; i++) { await new Promise((r2) => setTimeout(r2, 1100)); run('backup', '--data', data, '--dest', dest, '--keep', '2'); }
    assert.equal(fs.readdirSync(path.join(dest, 'snapshots')).length, 2);
    const names = fs.readdirSync(path.join(dest, 'snapshots')).sort();
    const m = JSON.parse(fs.readFileSync(path.join(dest, 'snapshots', names[1], 'MANIFEST.json'), 'utf8'));
    assert.equal(m.blobFilesCopied, 0);
  });
  await t.test('verify notices a damaged attachment and a missing one', () => {
    const f = path.join(dest, 'blobs', org, sha.slice(0, 2), sha.slice(2, 4), sha);
    const keep = fs.readFileSync(f);
    fs.writeFileSync(f, 'tampered');
    assert.throws(() => run('verify', '--dest', dest), (e) => /1 with a wrong hash/.test(e.stderr));
    fs.rmSync(f);
    assert.throws(() => run('verify', '--dest', dest), (e) => /1 missing/.test(e.stderr));
    fs.writeFileSync(f, keep);
    assert.match(run('verify', '--dest', dest), /ok/);
  });
  await t.test('restore into an empty folder, then a server on it serves the file and the task', async () => {
    const name = fs.readdirSync(path.join(dest, 'snapshots')).sort().pop();
    run('restore', name, '--data', restored, '--dest', dest);
    const s2 = await startServer({ dataDir: restored, dbFile: path.join(restored, 'prodi.sqlite') });
    t.after(() => s2.close());
    const got = await fetch(`${s2.url}/v1/orgs/${org}/blobs/${sha}`, { headers: { Authorization: `Bearer ${owner.token}` } });
    assert.equal(got.status, 200);
    assert.equal(sha256(Buffer.from(await got.arrayBuffer())), sha);
    assert.throws(() => run('restore', name, '--data', restored, '--dest', dest), (e) => /exists/.test(e.stderr));
    assert.match(run('restore', name, '--data', restored, '--dest', dest, '--force'), /kept the current database/);
  });
  await s.close();
});
