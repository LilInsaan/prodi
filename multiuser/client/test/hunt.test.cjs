// Bugs found in the 1.6.5 hunt, on the app's side of sync: each test failed before its fix.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startServer, call, newUser, orgWith } = require('../../server/test/helpers.cjs');
const { LocalStore } = require('../store.cjs');
const { Api } = require('../api.cjs');
const { SyncEngine } = require('../sync.cjs');
const { diffDocument, applyDocument, materializeAll, mergeView, personalSpaceId, workspaceSpaceId, scratchPageId } = require('../docbridge.cjs');
const { make } = require('../../shared/hlc.cjs');
const { uuidv7 } = require('../../shared/ids.cjs');
const { registerSync } = require('../../../source/app/sync/register.cjs');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await wait(25); }
  return false;
}
function device(url, person) {
  const store = new LocalStore(':memory:');
  store.set('user_id', person.user.id);
  const api = new Api(url, { token: person.token });
  const engine = new SyncEngine({ store, api, backoffMin: 50, backoffMax: 400, pushDelayMs: 10 });
  return { store, api, engine };
}

const USER = uuidv7(); const HOME = uuidv7(); const TEAM = uuidv7();
const PATHS = '/Users/someone/Library/Application Support/Prodi/Attachments/a1-plan.pdf';
const block = (id, file) => `<p>Before</p><div data-prodi-file="" data-id="${id}" data-name="plan.pdf"${file ? ` data-path="${file}"` : ''} data-size="4" data-type="application/pdf"></div><p>After</p>`;
const task = (id, extra = {}) => ({ id, title: 'T', notes: '', notesHtml: '', listId: null, tags: [], priority: 'none', checklist: [], order: 1, done: false, ...extra });
const doc = (tasks = [], extra = {}) => ({ tasks, lists: [], scratchbook: '', scratchbookHtml: '', settings: {}, updatedAt: 1, ...extra });
function seeded() {
  const store = new LocalStore(':memory:');
  store.set('user_id', USER);
  store.change(HOME, [{ entity: 'space', eid: personalSpaceId(USER), fields: { name: 'Personal' } }]);
  store.change(TEAM, [{ entity: 'space', eid: workspaceSpaceId(TEAM), fields: { name: 'Team' } }]);
  return store;
}
const ctxOf = (store) => ({ userId: USER, org: HOME, spaceId: personalSpaceId(USER), workspaces: { [TEAM]: workspaceSpaceId(TEAM) }, index: store.docIndex() });
const rebuilt = (store, d) => mergeView(d, materializeAll(store, ctxOf(store)), store.docIndex());

test('the place of an inline file on this Mac never leaves it, and is still there after a rebuild', () => {
  const store = seeded();
  const before = doc();
  const next = doc([task('t1', { notesHtml: block('f1', PATHS) })], { scratchbookHtml: block('f2', PATHS), settings: { scratchTabs: [{ id: 'main' }, { id: 'x', name: 'X' }], scratchPages: { x: { html: block('f3', PATHS), text: '' } } } });
  applyDocument(store, before, next, ctxOf(store));
  const sent = JSON.stringify(store.pending(100));
  assert.ok(!sent.includes('Application Support'), 'a local path is in what goes to the server');
  assert.ok(sent.includes('data-prodi-file'), 'the block itself goes');
  assert.equal(rebuilt(store, next).tasks[0].notesHtml, block('f1', PATHS), 'this Mac lost the place of its file');
  // A teammate changes the text around it: the block keeps working here.
  const row = store.rows('task', HOME)[0];
  store.applyRemote([{ entity: 'task', org: HOME, eid: row.id, fields: { notes_html: block('f1', '').replace('Before', 'Changed') }, hlc: make(Date.now() + 5000, 0, 'other'), actor: USER, space: row.space_id }]);
  assert.equal(rebuilt(store, next).tasks[0].notesHtml, block('f1', PATHS).replace('Before', 'Changed'));
});

test('text too long to sync stays on this Mac', () => {
  const store = seeded();
  const long = `<p>${'x'.repeat(400001)}</p>`;
  const next = doc([task('t1', { title: 'y'.repeat(4001), notesHtml: long, checklist: [{ id: 'c1', title: 'z'.repeat(4001), done: false }] })], { lists: [{ id: 'l1', name: 'n'.repeat(300), order: 1 }] });
  applyDocument(store, doc(), next, ctxOf(store));
  const got = rebuilt(store, next);
  assert.equal(got.tasks[0].notesHtml, long, 'the notes were emptied');
  assert.equal(got.tasks[0].title, next.tasks[0].title);
  assert.equal(got.tasks[0].checklist[0].title, 'z'.repeat(4000));
  assert.equal(got.lists[0].name, 'n'.repeat(200));
});

test('a page that was closed and reopened is not deleted on the server', () => {
  const store = seeded();
  const tabs = doc([], { settings: { scratchTabs: [{ id: 'main' }, { id: 'x', name: 'X' }], scratchPages: { x: { html: '<p>Hi</p>', text: 'Hi' } } } });
  applyDocument(store, doc(), tabs, ctxOf(store));
  applyDocument(store, tabs, doc(), ctxOf(store));
  applyDocument(store, doc(), tabs, ctxOf(store));
  assert.equal(store.row('page', scratchPageId(USER, 'x')).deleted, false);
});

test('an item the server never took is sent whole when it is edited again', () => {
  const store = seeded();
  const d1 = doc([task('t1', { checklist: [{ id: 'c1', title: 'One', done: false }] })]);
  const d2 = doc([task('t1', { title: 'Renamed', checklist: [{ id: 'c1', title: 'One', done: false }] })]);
  const changes = diffDocument(d1, d2, ctxOf(store)); // t1 is in the document but not in the store
  const create = changes.find((c) => c.entity === 'task');
  assert.equal(create.fields.space_id, personalSpaceId(USER), 'without its space the server refuses it every time');
  assert.ok(changes.some((c) => c.entity === 'checklist_item'));
});

test('an edit after a snapshot or a repair from a Mac whose clock is ahead still counts', () => {
  const store = seeded();
  const id = uuidv7(); const space = personalSpaceId(USER);
  const ahead = make(Date.now() + 60000, 7, 'fast');
  const row = { id, org_id: HOME, space_id: space, created_by: USER, created_at: null, title: 'Theirs', clocks: { title: ahead, space_id: ahead } };
  store.applySnapshot(HOME, { seq: 1, epoch: 1, entities: { task: [row] } });
  store.change(HOME, [{ entity: 'task', eid: id, fields: { title: 'Mine' } }]);
  assert.equal(store.row('task', id).title, 'Mine');
  const ahead2 = make(Date.now() + 90000, 7, 'fast');
  store.replaceRow('task', id, { ...row, clocks: { title: ahead2, space_id: ahead2 } });
  store.setServerTime(Date.now()); // resets a clock that runs far ahead
  store.change(HOME, [{ entity: 'task', eid: id, fields: { title: 'Mine again' } }]);
  assert.equal(store.row('task', id).title, 'Mine again');
});

test('a queue bigger than one request goes up in parts', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const A = device(s.url, ana);
  t.after(async () => { A.engine.stop(); await s.close(); });
  const space = uuidv7();
  A.store.change(ana.personal, [{ entity: 'space', eid: space, fields: { name: 'S' } }]);
  for (let i = 0; i < 40; i += 1) A.store.change(ana.personal, [{ entity: 'task', eid: uuidv7(), fields: { space_id: space, title: `T${i}`, notes_html: 'x'.repeat(300000) } }]);
  // The largest a single op can be: two full texts in a script that takes three bytes a character.
  A.store.change(ana.personal, [{ entity: 'page', eid: uuidv7(), fields: { space_id: space, title: 'Big', html: '\u6f22'.repeat(400000), text: '\u6f22'.repeat(400000) } }]);
  assert.equal(await A.engine.syncNow(), true, String(A.engine.lastError));
  assert.equal(A.store.pendingCount(), 0);
});

test('removed from a workspace while offline: everything else keeps syncing', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, ana, [[ben, 'member']]);
  const B = device(s.url, ben);
  t.after(async () => { B.engine.stop(); await s.close(); });
  assert.equal(await B.engine.syncNow(), true);
  await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${ben.user.id}`, { token: ana.token });
  assert.equal(await B.engine.syncNow(), true, String(B.engine.lastError));
  assert.ok(!B.store.get('orgs').some((o) => o.id === org));
});

test('added to a workspace while offline: it appears when the connection is back', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const ben = await newUser(s.url, 'Ben');
  const B = device(s.url, ben);
  t.after(async () => { B.engine.stop(); await s.close(); });
  B.engine.start();
  assert.ok(await until(() => s.app.sockets.count(ben.user.id) === 1));
  await B.engine.syncNow();
  const connect = B.engine.connect.bind(B.engine);
  let offline = true;
  B.engine.connect = () => { if (offline) B.engine.later('ws', 20, () => B.engine.connect()); else connect(); };
  s.app.sockets.closeUser(ben.user.id, 1001);
  assert.ok(await until(() => !B.engine.socket));
  const org = await orgWith(s.url, ana, [[ben, 'member']]);
  offline = false;
  assert.ok(await until(() => B.store.get('orgs').some((o) => o.id === org)), 'the new workspace never showed up');
});

test('working offline does not pile up retries', async () => {
  const store = seeded();
  const failing = { me: async () => { throw new TypeError('fetch failed'); } };
  const engine = new SyncEngine({ store, api: failing, WebSocketImpl: null, backoffMin: 5000, backoffMax: 5000, pushDelayMs: 1 });
  engine.start();
  for (let i = 0; i < 15; i += 1) { store.change(HOME, [{ entity: 'space', eid: personalSpaceId(USER), fields: { name: `P${i}` } }]); await wait(5); }
  const n = engine.timers.size;
  engine.stop();
  assert.ok(n <= 2, `${n} timers wait`);
});

test('a refused change is put right even when the connection drops half way', async () => {
  const store = seeded();
  store.acknowledge(store.pending().map((p) => p.op.id));
  const id = personalSpaceId(USER);
  const real = store.row('space', id);
  store.change(HOME, [{ entity: 'space', eid: id, fields: { name: 'Refused' } }]);
  let down = true;
  const api = {
    me: async () => ({ user: { id: USER }, orgs: [] }),
    push: async (_c, ops) => ({ results: ops.map((o) => ({ id: o.id, status: 'rejected', code: 'forbidden' })) }),
    entity: async () => { if (down) { down = false; throw new TypeError('fetch failed'); } return { row: real }; }
  };
  const engine = new SyncEngine({ store, api, WebSocketImpl: null, backoffMin: 5000 });
  assert.equal(await engine.syncNow(), false);
  assert.equal(await engine.syncNow(), true);
  engine.stop();
  assert.equal(store.row('space', id).name, 'Personal');
});

test('a request still running when someone signs out says nothing afterwards', async () => {
  const store = seeded();
  const api = { me: async () => { await wait(30); const e = new Error('unauthorized'); e.status = 401; throw e; } };
  const engine = new SyncEngine({ store, api, WebSocketImpl: null });
  let failed = 0;
  engine.on('failed', () => { failed += 1; });
  const run = engine.syncNow();
  engine.stop();
  await run;
  assert.equal(failed, 0, 'the app takes this for the end of the next session');
});

// The app's main-process part, without Electron: the page's calls go through `ask`, saves through `save`.
function app(url, person, dir, document) {
  const handlers = new Map();
  const a = { doc: document, events: [] };
  a.sync = registerSync({
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, userData: dir, tokenInStore: true, readSecret: () => '', writeSecret: () => true,
    getDocument: () => a.doc, replaceDocument: (d) => { a.doc = d; }, broadcast: (_c, e) => a.events.push(e)
  });
  a.ask = (name, body) => handlers.get(`sync:${name}`)(null, body);
  a.save = (next) => { a.sync.onSave(a.doc, next); a.doc = next; };
  a.signIn = () => a.ask('signIn', { server: url, email: person.email, password: 'correct horse battery' });
  return a;
}
const titles = async (s, person) => (await call(s.url, 'GET', `/v1/orgs/${person.personal}/snapshot`, { token: person.token })).body.entities.task.filter((x) => !x.deleted).map((x) => x.title).sort();

test('what someone changes while signed out is kept and sent at the next sign-in', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-hunt-app-'));
  const a = app(s.url, ana, dir, doc([task('t1', { title: 'One' }), task('t2', { title: 'Two', order: 2 })]));
  t.after(async () => { a.sync.close(); await s.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  assert.equal((await a.signIn()).signedIn, true);
  assert.ok(await until(async () => (await titles(s, ana)).length === 2));
  await a.ask('signOut');
  a.save({ ...a.doc, tasks: [{ ...a.doc.tasks.find((x) => x.title === 'One'), title: 'One, edited signed out' }, task('t3', { title: 'New, signed out', order: 3 })], updatedAt: Date.now() });
  assert.equal((await a.signIn()).signedIn, true);
  const want = ['New, signed out', 'One, edited signed out'];
  assert.ok(await until(async () => JSON.stringify(await titles(s, ana)) === JSON.stringify(want)), `server has ${await titles(s, ana)}`);
  await wait(400);
  assert.deepEqual(a.doc.tasks.map((x) => x.title).sort(), want);
});

test('settings that belong to this Mac stay as they are and are not sent', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-hunt-app-'));
  const settings = { toolbarLayout: { order: ['bold', 'secret-layout'] }, scratchTabs: [{ id: 'main' }, { id: 'x', name: 'X', color: 'blue', group: 'g1' }], scratchGroups: [{ id: 'g1', name: 'G' }], scratchPages: { x: { html: '<p>Hi</p>', text: 'Hi' } } };
  const a = app(s.url, ana, dir, doc([task('t1', { title: 'One' })], { settings }));
  t.after(async () => { a.sync.close(); await s.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  await a.signIn();
  assert.ok(await until(async () => (await titles(s, ana)).length === 1));
  const B = device(s.url, ana);
  await B.engine.syncNow();
  B.store.change(ana.personal, [{ entity: 'task', eid: B.store.rows('task', ana.personal)[0].id, fields: { title: 'From the other Mac' } }]);
  await B.engine.syncNow();
  B.engine.stop();
  assert.ok(await until(() => a.doc.tasks[0].title === 'From the other Mac'));
  for (const [k, v] of Object.entries(settings)) assert.deepEqual(a.doc.settings[k], v, k);
  assert.ok(!JSON.stringify(s.app.db.prepare('select data from ops').all()).includes('secret-layout'));
});
