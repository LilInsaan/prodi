'use strict';
// Audit log in the main process: HMAC chain, edits, cuts, the head file, legacy import, trimming, and the page cross-check.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAuditLog } = require('../source/app/audit-log');

const fake = { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from('X' + Buffer.from(t).toString('hex')), decryptString: (b) => Buffer.from(b.toString().slice(1), 'hex').toString() };
const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-audit-'));
let n = 0;
const test = (name, fn) => { try { fn(); n += 1; console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n' + e.stack); process.exitCode = 1; } };
const add = (log, i) => log.append({ actor: 'spark', tool: 'create_task', tier: 'medium', decision: 'done', detail: 'task ' + i, pseq: i, phash: 'h' + i });

test('entries chain and verify', () => {
  const log = createAuditLog({ dir: fresh(), safeStorage: fake });
  for (let i = 1; i <= 5; i += 1) add(log, i);
  const v = log.verify([]);
  assert.strictEqual(v.ok, true); assert.strictEqual(v.count, 5); assert.strictEqual(v.sealed, true);
  assert.strictEqual(log.list()[0].detail, 'task 5');
});
test('the key is sealed, not stored as plain hex', () => {
  const dir = fresh();
  const log = createAuditLog({ dir, safeStorage: fake }); add(log, 1);
  assert.ok(fs.readFileSync(path.join(dir, 'audit-key'), 'utf8').startsWith('s:'));
});
test('editing an entry is noticed', () => {
  const dir = fresh();
  const log = createAuditLog({ dir, safeStorage: fake });
  for (let i = 1; i <= 4; i += 1) add(log, i);
  const f = path.join(dir, 'audit.log');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"decision":"done"', '"decision":"denied"'));
  const v = createAuditLog({ dir, safeStorage: fake }).verify([]);
  assert.strictEqual(v.ok, false); assert.strictEqual(v.at, 1);
});
test('recomputing hashes without the key does not help: a forged entry fails', () => {
  const dir = fresh();
  const log = createAuditLog({ dir, safeStorage: fake });
  for (let i = 1; i <= 3; i += 1) add(log, i);
  const f = path.join(dir, 'audit.log');
  const lines = fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  lines[1].tool = 'delete_all'; lines[1].mac = require('crypto').createHash('sha256').update('guess').digest('hex');
  fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  assert.strictEqual(createAuditLog({ dir, safeStorage: fake }).verify([]).ok, false);
});
test('removing a middle entry or the tail is noticed', () => {
  for (const cut of [(l) => [l[0], l[2], l[3]], (l) => l.slice(0, 2)]) {
    const dir = fresh();
    const log = createAuditLog({ dir, safeStorage: fake });
    for (let i = 1; i <= 4; i += 1) add(log, i);
    const f = path.join(dir, 'audit.log');
    const lines = fs.readFileSync(f, 'utf8').trim().split('\n');
    fs.writeFileSync(f, cut(lines).join('\n') + '\n');
    assert.strictEqual(createAuditLog({ dir, safeStorage: fake }).verify([]).ok, false);
  }
});
test('a forged head file is refused', () => {
  const dir = fresh();
  const log = createAuditLog({ dir, safeStorage: fake });
  for (let i = 1; i <= 3; i += 1) add(log, i);
  const h = path.join(dir, 'audit-head');
  const head = JSON.parse(fs.readFileSync(h, 'utf8')); head.n = 1;
  fs.writeFileSync(h, JSON.stringify(head));
  assert.strictEqual(createAuditLog({ dir, safeStorage: fake }).verify([]).ok, false);
});
test('a deleted log with a surviving head is noticed', () => {
  const dir = fresh();
  const log = createAuditLog({ dir, safeStorage: fake });
  add(log, 1);
  fs.unlinkSync(path.join(dir, 'audit.log'));
  assert.strictEqual(createAuditLog({ dir, safeStorage: fake }).verify([]).ok, false);
});
test('the log continues after a restart', () => {
  const dir = fresh();
  add(createAuditLog({ dir, safeStorage: fake }), 1);
  const again = createAuditLog({ dir, safeStorage: fake });
  add(again, 2);
  const v = again.verify([]);
  assert.strictEqual(v.ok, true); assert.strictEqual(v.count, 2);
});
test('an unreadable key is never replaced', () => {
  const dir = fresh();
  add(createAuditLog({ dir, safeStorage: fake }), 1);
  const locked = { isEncryptionAvailable: () => true, decryptString: () => { throw new Error('locked'); }, encryptString: fake.encryptString };
  const log = createAuditLog({ dir, safeStorage: locked });
  assert.strictEqual(add(log, 2), null);
  assert.strictEqual(log.verify([]).ok, false);
  assert.strictEqual(createAuditLog({ dir, safeStorage: fake }).verify([]).ok, true);
});
test('the page cross-check: entries the page holds must be signed ones', () => {
  const log = createAuditLog({ dir: fresh(), safeStorage: fake });
  for (let i = 1; i <= 3; i += 1) add(log, i);
  const page = (i, over = {}) => ({ seq: i, hash: 'h' + i, actor: 'spark', tool: 'create_task', decision: 'done', ...over });
  assert.strictEqual(log.verify([page(3), page(2), page(1)]).ok, true);
  assert.strictEqual(log.verify([page(3), page(2, { hash: 'forged' })]).ok, false);
  assert.strictEqual(log.verify([page(2, { decision: 'denied' })]).ok, false);
  assert.strictEqual(log.verify([page(9)]).ok, false);
});
test('legacy entries move in once and a second import is refused', () => {
  const log = createAuditLog({ dir: fresh(), safeStorage: fake });
  const old = [1, 2, 3].map((i) => ({ seq: i, hash: 'o' + i, at: 1000 * i, actor: 'agent', tool: 'update_task', tier: 'medium', decision: 'done', detail: '', trigger: '', grant: '' }));
  assert.deepStrictEqual(log.importLegacy(old), { ok: true, count: 3 });
  assert.strictEqual(log.importLegacy(old).ok, false);
  const v = log.verify([{ seq: 3, hash: 'o3', actor: 'agent', tool: 'update_task', decision: 'done' }]);
  assert.strictEqual(v.ok, true); assert.strictEqual(v.count, 3);
  assert.strictEqual(log.list().length, 3);
});
test('import is refused once the log has entries', () => {
  const log = createAuditLog({ dir: fresh(), safeStorage: fake });
  add(log, 1);
  assert.strictEqual(log.importLegacy([{ seq: 1, hash: 'x', actor: 'spark', tool: 't', decision: 'd' }]).ok, false);
  assert.strictEqual(log.verify([]).count, 1);
});
test('control characters and long text are clipped', () => {
  const log = createAuditLog({ dir: fresh(), safeStorage: fake });
  const e = log.append({ actor: 'spark', tool: 'x\u0000y', detail: 'a'.repeat(5000), decision: 'done' });
  assert.ok(e.detail.length <= 240); assert.ok(!/\u0000/.test(e.tool));
  assert.strictEqual(log.verify([]).ok, true);
});
test('without a keychain the log still works and says it is not sealed', () => {
  const log = createAuditLog({ dir: fresh(), safeStorage: { isEncryptionAvailable: () => false } });
  add(log, 1);
  assert.strictEqual(log.verify([]).sealed, false);
});
console.log(process.exitCode ? 'SOME FAILED' : 'ALL OK (' + n + ')');
