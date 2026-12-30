'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startServer, call, newUser } = require('./helpers.cjs');

const mode = (file) => fs.statSync(file).mode & 0o777;

test('data at rest: database files are owner-only', { skip: process.platform === 'win32' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-rest-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const previous = process.umask(0o022); // a permissive umask must not matter
  let s;
  try {
    s = await startServer({ dbFile: path.join(dir, 'data', 'prodi.sqlite'), dataDir: path.join(dir, 'data') });
    await newUser(s.url, 'Disk');
    const file = path.join(dir, 'data', 'prodi.sqlite');
    assert.equal(mode(file), 0o600);
    for (const extra of ['-wal', '-shm']) if (fs.existsSync(file + extra)) assert.equal(mode(file + extra), 0o600, extra);
    assert.equal(mode(path.join(dir, 'data')), 0o700);
    assert.equal(mode(path.join(dir, 'data', 'blobs')), 0o700);
  } finally { process.umask(previous); if (s) await s.close(); }

  await t.test('a database an older version created with 0644 is tightened on start', async () => {
    const file = path.join(dir, 'old', 'prodi.sqlite');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '', { mode: 0o644 });
    fs.chmodSync(file, 0o644);
    const again = await startServer({ dbFile: file, dataDir: path.dirname(file) });
    try { assert.equal(mode(file), 0o600); } finally { await again.close(); }
  });
});
