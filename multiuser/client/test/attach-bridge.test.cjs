// Attachments through the document bridge: which files become attachment rows, what stays local, and how a teammate's copy looks.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startServer, newUser, orgWith } = require('../../server/test/helpers.cjs');
const { LocalStore } = require('../store.cjs');
const { Api } = require('../api.cjs');
const { SyncEngine } = require('../sync.cjs');
const { diffDocument, applyDocument, materializeAll, mergeView, attachmentSweep, attachmentId, personalSpaceId, workspaceSpaceId, migrationChanges } = require('../docbridge.cjs');
const { uuidv7 } = require('../../shared/ids.cjs');

const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
const file = (name, content, extra = {}) => ({ id: 'f' + name, name, type: 'application/pdf', size: content.length, path: '/Attachments/x-' + name, url: 'file:///Attachments/x-' + name, sha256: sha(content), ...extra });
const USER = uuidv7();
const TEAM = uuidv7();
const personalOrg = uuidv7();

function doc(tasks) {
  return { lists: [{ id: 'listshared1', name: 'Team', order: 1, workspace: TEAM }, { id: 'listprivate1', name: 'Mine', order: 2 }], tasks, settings: {} };
}
const task = (id, listId, attachments) => ({ id, title: id, notes: '', notesHtml: '', listId, tags: [], priority: 'none', checklist: [], done: false, order: 1, ...(attachments ? { attachments } : {}) });
function ctxFor(store) {
  return { userId: USER, spaceId: personalSpaceId(USER), org: personalOrg, workspaces: { [TEAM]: workspaceSpaceId(TEAM) }, index: store ? store.docIndex() : undefined };
}
function seeded() {
  const store = new LocalStore(':memory:');
  store.set('user_id', USER);
  return store;
}

test('files on a task in a shared list become attachment rows; files in a private list stay local', () => {
  const store = seeded();
  const a = file('plan.pdf', 'plan');
  const b = file('mine.pdf', 'mine');
  const next = doc([task('t-shared', 'listshared1', [a]), task('t-private', 'listprivate1', [b])]);
  const result = applyDocument(store, doc([]), next, ctxFor(store));
  assert.equal(result.uploads.length, 1);
  assert.deepEqual({ org: result.uploads[0].org, sha256: result.uploads[0].sha256, path: result.uploads[0].path }, { org: TEAM, sha256: a.sha256, path: a.path });
  const rows = store.rows('attachment', TEAM);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'plan.pdf');
  assert.equal(rows[0].sha256, a.sha256);
  assert.equal(rows[0].storage_key, a.sha256, 'the storage key is the hash');
  assert.equal(rows[0].mime, 'application/pdf');
  assert.equal(rows[0].size, 4);
  assert.equal(rows[0].target_type, 'task');
  const taskRow = store.rows('task', TEAM)[0];
  assert.equal(rows[0].target_id, taskRow.id);
  assert.equal(rows[0].id, attachmentId(taskRow.id, a.sha256), 'the row id comes from the task and the content');
  assert.equal(store.rows('attachment', personalOrg).length, 0, 'nothing for the private list');
});

test('local paths never sync: attachments are not part of a task\'s extra', () => {
  const store = seeded();
  const next = doc([task('t-shared', 'listshared1', [file('plan.pdf', 'plan')]), task('t-private', 'listprivate1', [file('mine.pdf', 'mine')])]);
  const changes = diffDocument(doc([]), next, ctxFor(store));
  for (const c of changes.filter((x) => x.entity === 'task')) assert.equal('attachments' in c.fields.extra, false, JSON.stringify(c.fields.extra));
  assert.ok(!JSON.stringify(changes.map((c) => c.fields)).includes('/Attachments/'), 'no local path in any change');
  const migration = migrationChanges(next, USER);
  assert.ok(!JSON.stringify(migration).includes('/Attachments/'), 'nor in the first-sign-in migration');
});

test('removing a file sets deleted on its row; attaching it again brings it back; the same file twice is one row', () => {
  const store = seeded();
  const a = file('plan.pdf', 'plan');
  const d0 = doc([task('t1', 'listshared1')]);
  applyDocument(store, doc([]), d0, ctxFor(store));
  const d1 = doc([task('t1', 'listshared1', [a, { ...a, id: 'other' }])]);
  applyDocument(store, d0, d1, ctxFor(store));
  assert.equal(store.rows('attachment', TEAM).length, 1, 'same content on the same task is one row');
  const d2 = doc([task('t1', 'listshared1', [])]);
  const r = applyDocument(store, d1, d2, ctxFor(store));
  assert.equal(r.uploads.length, 0);
  assert.equal(store.rows('attachment', TEAM).length, 0);
  assert.equal(store.rows('attachment', TEAM, { includeDeleted: true })[0].deleted, true);
  applyDocument(store, d2, d1, ctxFor(store));
  assert.equal(store.rows('attachment', TEAM).length, 1, 'revived');
});

test('deleting the task, or moving it to a private list, removes its attachment rows', () => {
  const store = seeded();
  const a = file('plan.pdf', 'plan');
  const d1 = doc([task('t1', 'listshared1', [a]), task('t2', 'listshared1', [file('b.pdf', 'b')])]);
  applyDocument(store, doc([]), d1, ctxFor(store));
  assert.equal(store.rows('attachment', TEAM).length, 2);
  const d2 = doc([task('t1', 'listprivate1', [a])]); // t1 moves to the private list, t2 is deleted
  applyDocument(store, d1, d2, ctxFor(store));
  assert.equal(store.rows('attachment', TEAM).length, 0);
  assert.equal(store.rows('attachment', personalOrg).length, 0, 'the private copy keeps its file local');
});

test('a private list that becomes shared brings its files along', () => {
  const store = seeded();
  const a = file('plan.pdf', 'plan');
  const d1 = doc([task('t1', 'listprivate1', [a])]);
  applyDocument(store, doc([]), d1, ctxFor(store));
  assert.equal(store.rows('attachment', personalOrg).length, 0);
  const d2 = structuredClone(d1);
  d2.lists[1].workspace = TEAM;
  const r = applyDocument(store, d1, d2, ctxFor(store));
  assert.equal(r.uploads.length, 1);
  assert.equal(r.uploads[0].org, TEAM);
  assert.equal(store.rows('attachment', TEAM).length, 1);
});

test('files without a hash are left for the sweep, which lists what to hash and what to send', () => {
  const store = seeded();
  const old = file('old.pdf', 'old');
  delete old.sha256;
  const known = file('new.pdf', 'new');
  const d1 = doc([task('t1', 'listshared1', [old, known])]);
  applyDocument(store, doc([]), doc([task('t1', 'listshared1')]), ctxFor(store));
  // The bridge saw the task first without files (as after an update), so the sweep has to find them.
  const s1 = attachmentSweep(d1, { org: personalOrg, workspaces: { [TEAM]: 'x' }, index: store.docIndex() });
  assert.equal(s1.changes.length, 1);
  assert.equal(s1.changes[0].upload.sha256, known.sha256);
  assert.deepEqual(s1.unhashed.map((u) => u.path), [old.path]);
  store.change(TEAM, s1.changes.map((c) => ({ entity: c.entity, eid: c.eid, fields: c.fields })));
  const s2 = attachmentSweep(d1, { org: personalOrg, workspaces: { [TEAM]: 'x' }, index: store.docIndex() });
  assert.equal(s2.changes.length, 0, 'rows that exist are not made again');
  d1.tasks[0].attachments[0].sha256 = sha('old');
  const s3 = attachmentSweep(d1, { org: personalOrg, workspaces: { [TEAM]: 'x' }, index: store.docIndex() });
  assert.equal(s3.changes.length, 1);
  assert.equal(s3.changes[0].upload.sha256, sha('old'));
  assert.equal(s3.unhashed.length, 0);
});

test('a teammate sees the file as a row without a path; a file already on this Mac keeps its path; one removed elsewhere goes', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const ben = await newUser(s.url, 'Ben');
  const team = await orgWith(s.url, ana, [[ben, 'member']]);
  const dev = (person) => { const store = new LocalStore(':memory:'); store.set('user_id', person.user.id); const api = new Api(s.url, { token: person.token }); const engine = new SyncEngine({ store, api, backoffMin: 50, backoffMax: 400, pushDelayMs: 10 }); return { store, engine }; };
  const A = dev(ana); const B = dev(ben);
  t.after(async () => { A.engine.stop(); B.engine.stop(); await s.close(); });
  const space = workspaceSpaceId(team);
  const ctxOf = (person, store) => ({ userId: person.user.id, spaceId: personalSpaceId(person.user.id), org: person.personal, workspaces: { [team]: space }, index: store.docIndex() });
  A.store.change(team, [{ entity: 'space', eid: space, fields: { name: 'Acme', rank: '0' } }]);
  await A.engine.syncNow(); await B.engine.syncNow();
  const a = file('plan.pdf', 'plan bytes');
  const empty = { lists: [{ id: 'lst1', name: 'Team', order: 1, workspace: team }], tasks: [], settings: {} };
  const withTask = { ...empty, tasks: [task('t1', 'lst1', [a])] };
  applyDocument(A.store, { lists: [], tasks: [], settings: {} }, withTask, ctxOf(ana, A.store));
  assert.equal(await A.engine.syncNow(), true);
  assert.equal(await B.engine.syncNow(), true);
  assert.deepEqual(A.store.db.prepare("select json_extract(op, '$.entity') as e, code, message from rejected_ops").all(), []);
  assert.equal(B.store.rows('attachment', team).length, 1);

  const view = materializeAll(B.store, ctxOf(ben, B.store));
  const seen = view.tasks.find((x) => x.id === 't1');
  assert.deepEqual(seen.attachments, [{ id: attachmentId(B.store.rows('task', team)[0].id, a.sha256), name: 'plan.pdf', type: 'application/pdf', size: 10, sha256: a.sha256, org: team }]);
  assert.ok(!JSON.stringify(seen).includes('/Attachments/'), 'no path from Ana reaches Ben');

  let docB = mergeView({ tasks: [], lists: [], settings: {} }, view, B.store.docIndex());
  assert.equal(docB.tasks[0].attachments[0].path, undefined, 'cloud only until fetched');
  // After the file is fetched it is found by its hash and the entry gets its path.
  docB = mergeView(docB, view, B.store.docIndex(), { pathOf: (hash) => (hash === a.sha256 ? { path: '/Attachments/' + hash, url: 'file:///Attachments/' + hash } : null) });
  assert.equal(docB.tasks[0].attachments[0].path, '/Attachments/' + a.sha256);

  // Ben has the file already (his own copy under his own path): his entry is kept, and no second tile appears.
  const mine = { ...file('plan.pdf', 'plan bytes'), id: 'benown', path: '/Attachments/ben-copy' };
  const docB2 = mergeView({ tasks: [{ ...docB.tasks[0], attachments: [mine] }], lists: docB.lists, settings: {} }, view, B.store.docIndex());
  assert.equal(docB2.tasks[0].attachments.length, 1);
  assert.equal(docB2.tasks[0].attachments[0].path, '/Attachments/ben-copy');

  // Ana removes the file; Ben's entry goes, but a file Ben attached and has not saved yet stays.
  const removed = structuredClone(withTask);
  removed.tasks[0].attachments = [];
  applyDocument(A.store, withTask, removed, ctxOf(ana, A.store));
  await A.engine.syncNow(); await B.engine.syncNow();
  const view2 = materializeAll(B.store, ctxOf(ben, B.store));
  assert.deepEqual(view2.tasks[0].attachments, []);
  const fresh = file('new.pdf', 'new');
  const docB3 = mergeView({ tasks: [{ ...docB2.tasks[0], attachments: [mine, fresh] }], lists: docB2.lists, settings: {} }, view2, B.store.docIndex());
  assert.deepEqual(docB3.tasks[0].attachments.map((x) => x.name), ['new.pdf']);
});
