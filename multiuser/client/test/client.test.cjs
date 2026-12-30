'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startServer, call, newUser, orgWith } = require('../../server/test/helpers.cjs');
const { createApp } = require('../../server/src/app.cjs');
const { LocalStore } = require('../store.cjs');
const { Api } = require('../api.cjs');
const { SyncEngine } = require('../sync.cjs');
const { migrate, migrationChanges, materialize, diffDocument, personalSpaceId, legacyId, applyDocument, materializeAll, mergeView, workspaceSpaceId } = require('../docbridge.cjs');
const { uuidv7, derivedId } = require('../../shared/ids.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-client-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return true; await wait(20); }
  return false;
}

function device(url, person, file = ':memory:', options = {}) {
  const store = new LocalStore(file);
  store.set('user_id', person.user.id);
  const api = new Api(url, { token: person.token });
  const engine = new SyncEngine({ store, api, backoffMin: 50, backoffMax: 400, pushDelayMs: 10, ...options });
  return { store, api, engine };
}

test('two devices edit the same task offline, then reconcile', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, ana, [[ben, 'member']]);
  const A = device(s.url, ana);
  const B = device(s.url, ben);
  t.after(async () => { A.engine.stop(); B.engine.stop(); await s.close(); });
  const space = uuidv7();
  const list = uuidv7();
  const task = uuidv7();
  A.store.change(org, [
    { entity: 'space', eid: space, fields: { name: 'Launch' } },
    { entity: 'list', eid: list, fields: { space_id: space, name: 'Week 1' } },
    { entity: 'task', eid: task, fields: { space_id: space, list_id: list, title: 'Write the brief', status: 'todo' } }
  ]);
  assert.equal(await A.engine.syncNow(), true);
  assert.equal(await B.engine.syncNow(), true);
  assert.equal(B.store.row('task', task).title, 'Write the brief');

  // Both offline: Ana changes the title and priority; a little later Ben changes the title and the due date.
  A.store.change(org, [{ entity: 'task', eid: task, fields: { title: 'Brief, by Ana', priority: 'high' } }]);
  await wait(5);
  B.store.change(org, [{ entity: 'task', eid: task, fields: { title: 'Brief, by Ben', due_date: '2026-12-24' } }]);
  assert.equal(A.store.pendingCount(), 1);
  assert.equal(B.store.pendingCount(), 1);
  // Ben reconnects first, then Ana, then Ben again.
  await B.engine.syncNow();
  await A.engine.syncNow();
  await B.engine.syncNow();
  const server = (await call(s.url, 'GET', `/v1/entities/task/${task}`, { token: ana.token })).body.row;
  for (const row of [A.store.row('task', task), B.store.row('task', task), server]) {
    assert.equal(row.title, 'Brief, by Ben');
    assert.equal(row.priority, 'high');
    assert.equal(row.due_date, '2026-12-24');
    assert.equal(row.list_id, list);
  }
  assert.equal(A.store.pendingCount() + B.store.pendingCount(), 0);
});

test('a change reaches the other device in real time over the WebSocket', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, ana, [[ben, 'member']]);
  const A = device(s.url, ana);
  const B = device(s.url, ben);
  t.after(async () => { A.engine.stop(); B.engine.stop(); await s.close(); });
  B.engine.start();
  assert.ok(await until(() => B.engine.status === 'online'));
  A.engine.start();
  const space = uuidv7();
  A.store.change(org, [{ entity: 'space', eid: space, fields: { name: 'Live' } }]);
  assert.ok(await until(() => B.store.row('space', space)), 'Ben sees the new space without asking');
  let notified = false;
  B.engine.on('notifications', () => { notified = true; });
  const task = uuidv7();
  A.store.change(org, [
    { entity: 'task', eid: task, fields: { space_id: space, title: 'Review' } },
    { entity: 'assignment', eid: derivedId('assignment', task, ben.user.id), fields: { task_id: task, user_id: ben.user.id, active: true } }
  ]);
  assert.ok(await until(() => notified), 'Ben hears about the assignment');
  assert.ok(await until(() => B.store.row('watcher', derivedId('watcher', task, ben.user.id))), 'the server-made watcher row syncs too');
  const inbox = await B.api.notifications(true);
  assert.equal(inbox.notifications[0].kind, 'assigned');
});

test('the offline queue survives a restart and reconnects with backoff', async (t) => {
  const dir = tmp();
  const dbFile = path.join(dir, 'server.sqlite');
  const first = createApp({ dbFile, registration: 'open', mailMode: 'memory' });
  const url = await first.listen(0);
  const port = new URL(url).port;
  const ana = await newUser(url, 'Ana');
  const org = (await call(url, 'POST', '/v1/orgs', { token: ana.token, body: { name: 'Offline' } })).body.org.id;
  await first.close();

  const storeFile = path.join(dir, 'sync.sqlite');
  const A = device(url, ana, storeFile);
  const space = uuidv7();
  A.store.change(org, [{ entity: 'space', eid: space, fields: { name: 'Written offline' } }]);
  assert.equal(await A.engine.syncNow(), false, 'the server is down');
  assert.equal(A.engine.status, 'offline');
  A.engine.stop();
  A.store.close();

  const again = device(url, ana, storeFile);
  assert.equal(again.store.pendingCount(), 1, 'the queue is on disk');
  again.engine.start();
  await wait(150);
  const second = createApp({ dbFile, registration: 'open', mailMode: 'memory' });
  await second.listen(Number(port));
  t.after(async () => { again.engine.stop(); await second.close(); });
  assert.ok(await until(() => again.store.pendingCount() === 0, 5000), 'the engine retried and pushed');
  const row = (await call(url, 'GET', `/v1/entities/space/${space}`, { token: ana.token })).body.row;
  assert.equal(row.name, 'Written offline');
  assert.ok(await until(() => again.engine.status === 'online'));
});

test('a change the server refuses is rolled back locally', async (t) => {
  const s = await startServer();
  const owner = await newUser(s.url, 'Owner');
  const guest = await newUser(s.url, 'Guest');
  const org = await orgWith(s.url, owner, [[guest, 'guest']]);
  const O = device(s.url, owner);
  const G = device(s.url, guest);
  t.after(async () => { O.engine.stop(); G.engine.stop(); await s.close(); });
  const space = uuidv7();
  const list = uuidv7();
  const task = uuidv7();
  O.store.change(org, [
    { entity: 'space', eid: space, fields: { name: 'Client work' } },
    { entity: 'list', eid: list, fields: { space_id: space, name: 'Deliverables' } },
    { entity: 'task', eid: task, fields: { space_id: space, list_id: list, title: 'Logo' } }
  ]);
  await O.engine.syncNow();
  await O.api.grant(org, { subject_type: 'user', subject_id: guest.user.id, object_type: 'list', object_id: list, level: 'view' });
  await G.engine.syncNow();
  assert.equal(G.store.row('task', task).title, 'Logo');
  let rejected = null;
  G.store.on('rejected', (r) => { rejected = r; });
  G.store.change(org, [{ entity: 'task', eid: task, fields: { title: 'Changed by a viewer' } }]);
  assert.equal(G.store.row('task', task).title, 'Changed by a viewer', 'applied locally at once');
  await G.engine.syncNow();
  assert.equal(rejected.code, 'forbidden');
  assert.equal(G.store.row('task', task).title, 'Logo', 'back to the truth after the rejection');
  assert.equal(G.store.pendingCount(), 0);

  // Losing access removes rows: the grant goes, the epoch changes, the next sync drops the list and task.
  await O.api.grant(org, { subject_type: 'user', subject_id: guest.user.id, object_type: 'list', object_id: list, level: 'none' });
  await G.engine.syncNow();
  assert.equal(G.store.row('task', task), null);
  assert.equal(G.store.row('list', list), null);
});

test('a clock that runs fast is corrected by the server', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const org = await orgWith(s.url, ana);
  const A = device(s.url, ana);
  t.after(async () => { A.engine.stop(); await s.close(); });
  const space = uuidv7();
  const realNow = Date.now;
  Date.now = () => realNow() + 3600000; // an hour fast, while offline
  try { A.store.change(org, [{ entity: 'space', eid: space, fields: { name: 'Fast clock' } }]); } finally { Date.now = realNow; }
  assert.equal(await A.engine.syncNow(), true);
  assert.equal(A.store.pendingCount(), 0);
  const row = (await call(s.url, 'GET', `/v1/entities/space/${space}`, { token: ana.token })).body.row;
  assert.equal(row.name, 'Fast clock');
  assert.ok(row.clocks.name < `${String(realNow() + 120000).padStart(15, '0')}`);
});

// A document shaped like a real prodi.json: UUID and legacy ids, list-less tasks, dates, checklist, extra keys, Scratchbook tabs.
function syntheticDocument() {
  const work = '6f1c1e9a-5b6a-4c55-9a9e-2a1b3c4d5e6f';
  return {
    version: 2,
    lists: [
      { id: work, name: 'Work', color: '#0E8798', order: 2 },
      { id: 'idlz2k9x8abc', name: 'Personal', color: '#3D9BE0', order: 1 }
    ],
    tasks: [
      {
        id: '0b9e6a2c-1f3d-4e5a-8b7c-9d0e1f2a3b4c', title: 'Send the proposal', notes: 'Attach the deck', notesHtml: '<p>Attach the deck</p>',
        listId: work, tags: ['client'], priority: 'high', date: '2026-12-03', time: '09:30', deadline: '2026-12-05', deadlineTime: '17:00',
        checklist: [{ id: 'c1a7e3b2-0d4f-4b6a-9c8e-7f6a5b4c3d2e', title: 'Draft', done: true }, { id: 'idoldstep1', title: 'Review', done: false }],
        repeat: null, done: false, doneAt: null, createdAt: '2026-11-30T10:00:00.000Z', order: 1,
        crm: { type: 'contacts', id: 'ab12', name: 'Lina Haddad' }
      },
      {
        id: 'idlegacytask01', title: 'Water the plants', notes: '', notesHtml: '', listId: 'idlz2k9x8abc', tags: [], priority: 'none',
        date: '2026-12-02', time: null, deadline: null, deadlineTime: null, checklist: [],
        repeat: { unit: 'week', every: 1 }, done: true, doneAt: '2026-12-02T08:00:00.000Z', createdAt: '2026-11-01T08:00:00.000Z', order: 2
      },
      {
        id: '3c2b1a0f-9e8d-4c7b-a6f5-e4d3c2b1a0f9', title: 'Idea: nightly digest', notes: '', notesHtml: '', listId: null, tags: [],
        priority: 'none', date: '2026-12-02', time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false,
        doneAt: null, createdAt: '2026-12-01T21:00:00.000Z', order: 0, repeatNextId: 'idnext'
      }
    ],
    sessions: [{ id: 's1', taskId: 'idlegacytask01', kind: 'focus', minutes: 25 }],
    scratchbook: 'Plain notes', scratchbookHtml: '<p>Plain notes</p>',
    settings: { language: 'en', scratchTabs: [{ id: 'main', name: '' }, { id: 'tab2', name: 'Meeting notes' }], scratchPages: { tab2: { html: '<p>Agenda</p>', text: 'Agenda' } } },
    timer: {}, interface: {}, updatedAt: 1764633600000
  };
}

const essentials = (tasks) => tasks.map((x) => ({ id: x.id, title: x.title, notes: x.notes, notesHtml: x.notesHtml, date: x.date, time: x.time, deadline: x.deadline, deadlineTime: x.deadlineTime, priority: x.priority, tags: x.tags, repeat: x.repeat, done: x.done, doneAt: x.doneAt, createdAt: x.createdAt, crm: x.crm, repeatNextId: x.repeatNextId, checklist: x.checklist.map((c) => ({ title: c.title, done: c.done })) })).sort((a, b) => String(a.id).localeCompare(String(b.id)));

test('migration of an exported Prodi document into the personal workspace', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const doc = syntheticDocument();
  const A = device(s.url, ana);
  const A2 = device(s.url, ana);
  t.after(async () => { A.engine.stop(); A2.engine.stop(); await s.close(); });
  const org = ana.personal;
  const result = migrate(A.store, doc, { userId: ana.user.id, orgId: org });
  assert.equal(result.skipped, false);
  assert.equal(migrate(A.store, doc, { userId: ana.user.id, orgId: org }).skipped, true, 'runs once');
  assert.equal(await A.engine.syncNow(), true);

  const snap = (await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: ana.token })).body.entities;
  assert.equal(snap.space.length, 1);
  assert.equal(snap.space[0].id, personalSpaceId(ana.user.id));
  assert.equal(snap.list.length, 2);
  assert.equal(snap.task.length, 3);
  assert.equal(snap.checklist_item.length, 2);
  assert.equal(snap.page.length, 2);
  const proposal = snap.task.find((x) => x.title === 'Send the proposal');
  assert.equal(proposal.id, doc.tasks[0].id, 'UUID ids are kept');
  assert.equal(proposal.start_date, '2026-12-03');
  assert.equal(proposal.due_time, '17:00');
  assert.equal(proposal.status_group, 'not_started');
  assert.deepEqual(proposal.extra.crm, doc.tasks[0].crm, 'unknown keys survive in extra');
  const plants = snap.task.find((x) => x.title === 'Water the plants');
  assert.equal(plants.id, legacyId(ana.user.id, 'task', 'idlegacytask01'));
  assert.equal(plants.status_group, 'closed');
  assert.equal(plants.list_id, legacyId(ana.user.id, 'list', 'idlz2k9x8abc'));
  assert.equal(snap.task.find((x) => x.title.startsWith('Idea')).list_id, null, 'a task without a list stays in the Space');

  // A second Mac signs in and rebuilds the same document from the server.
  assert.equal(await A2.engine.syncNow(), true);
  const rebuilt = materialize(A2.store, org);
  assert.deepEqual(essentials(rebuilt.tasks), essentials(doc.tasks));
  assert.deepEqual(rebuilt.lists.map((l) => l.name), ['Personal', 'Work']);
  const plantsBack = rebuilt.tasks.find((x) => x.title === 'Water the plants');
  assert.equal(plantsBack.listId, rebuilt.lists.find((l) => l.name === 'Personal').id, 'list links survive the id change');

  // The same document migrated on another Mac produces the same ops, so the server keeps one copy.
  const ops = migrationChanges(doc, ana.user.id).map((c) => ({ id: c.opId, org, entity: c.entity, eid: c.eid, kind: 'set', fields: c.fields, hlc: A2.store.clock.now() }));
  const pushed = await A2.api.push('mac2', ops.slice(0, 5));
  assert.ok(pushed.results.every((r) => r.status === 'duplicate'));

  // Rebuilding from the store and diffing against the original gives no task changes: the round trip is lossless.
  const ctx = { userId: ana.user.id, spaceId: personalSpaceId(ana.user.id) };
  const roundTrip = diffDocument(doc, { ...doc, tasks: rebuilt.tasks.map((x) => ({ ...x, id: x.id })) }, ctx).filter((c) => c.entity === 'task' && !('rank' in c.fields && Object.keys(c.fields).length === 1));
  assert.deepEqual(roundTrip, []);
});

test('everyday document edits become ops and sync', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const doc = syntheticDocument();
  const A = device(s.url, ana);
  t.after(async () => { A.engine.stop(); await s.close(); });
  const org = ana.personal;
  migrate(A.store, doc, { userId: ana.user.id, orgId: org });
  await A.engine.syncNow();
  const ctx = { userId: ana.user.id, spaceId: personalSpaceId(ana.user.id) };
  const next = structuredClone(doc);
  next.tasks[0].title = 'Send the signed proposal';
  next.tasks[0].done = true;
  next.tasks[0].doneAt = '2026-12-02T12:00:00.000Z';
  next.tasks[0].checklist[1].done = true;
  next.tasks.splice(2, 1);
  next.tasks.push({ id: uuidv7(), title: 'New from the page', notes: '', notesHtml: '', listId: null, tags: [], priority: 'none', date: '2026-12-02', checklist: [], done: false, order: 9 });
  next.scratchbookHtml = '<p>Plain notes, edited</p>';
  const changes = diffDocument(doc, next, ctx);
  assert.deepEqual(changes.map((c) => c.entity).sort(), ['checklist_item', 'page', 'task', 'task', 'task']);
  A.store.change(org, changes);
  await A.engine.syncNow();
  const snap = (await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: ana.token })).body.entities;
  const live = snap.task.filter((x) => !x.deleted);
  assert.equal(live.length, 3);
  const sent = live.find((x) => x.id === doc.tasks[0].id);
  assert.equal(sent.title, 'Send the signed proposal');
  assert.equal(sent.status_group, 'closed');
  assert.ok(snap.page.some((p) => p.html === '<p>Plain notes, edited</p>'));
  const local = materialize(A.store, org);
  assert.equal(local.tasks.length, 3);
});

test('a list shared into a workspace: assign, comment, mention, edit on both sides', async (t) => {
  const s = await startServer();
  const ana = await newUser(s.url, 'Ana');
  const ben = await newUser(s.url, 'Ben');
  const team = await orgWith(s.url, ana, [[ben, 'member']]);
  const A = device(s.url, ana);
  const B = device(s.url, ben);
  t.after(async () => { A.engine.stop(); B.engine.stop(); await s.close(); });
  const space = workspaceSpaceId(team);
  A.store.change(team, [{ entity: 'space', eid: space, fields: { name: 'Acme', statuses: [{ id: 'todo', name: 'To do', group: 'not_started' }, { id: 'complete', name: 'Complete', group: 'closed' }], rank: '0' } }]);
  let docA = syntheticDocument();
  migrate(A.store, docA, { userId: ana.user.id, orgId: ana.personal });
  migrate(B.store, { tasks: [], lists: [], settings: {} }, { userId: ben.user.id, orgId: ben.personal });
  assert.equal(await A.engine.syncNow(), true);
  assert.equal(await B.engine.syncNow(), true);
  const ctxOf = (person, store) => ({ userId: person.user.id, spaceId: personalSpaceId(person.user.id), org: person.personal, workspaces: { [team]: space }, index: store.docIndex() });
  const refresh = (person, store, doc) => mergeView(doc, materializeAll(store, ctxOf(person, store)), store.docIndex());

  // Ana shares her Work list: it and its task move into the workspace; the task keeps its id in the document.
  const work = docA.lists.find((l) => l.name === 'Work');
  const next = structuredClone(docA);
  next.lists.find((l) => l.id === work.id).workspace = team;
  const r = applyDocument(A.store, docA, next, ctxOf(ana, A.store));
  assert.equal(r.moved, true);
  docA = refresh(ana, A.store, next);
  const shared = docA.lists.find((l) => l.workspace === team);
  assert.equal(shared.name, 'Work');
  const task = docA.tasks.find((x) => x.listId === shared.id);
  assert.ok(task, 'the task followed its list');
  // A save that still carries the old list id lands in the same place.
  assert.deepEqual(diffDocument(next, next, ctxOf(ana, A.store)), []);

  // Assign Ben and mention him in a comment.
  const mention = `@[Ben](user:${ben.user.id})`;
  const assigned = structuredClone(docA);
  assigned.tasks.find((x) => x.id === task.id).assignees = [ben.user.id];
  assigned.settings.taskComments = { [task.id]: [{ id: uuidv7(), text: 'Can you check this ' + mention, at: new Date().toISOString() }] };
  applyDocument(A.store, docA, assigned, ctxOf(ana, A.store));
  docA = assigned;
  assert.equal(await A.engine.syncNow(), true);
  assert.equal(await B.engine.syncNow(), true);
  let docB = refresh(ben, B.store, { tasks: [], lists: [], settings: {} });
  const seen = docB.tasks.find((x) => x.id === task.id);
  assert.ok(seen, 'Ben sees the shared task under the same id');
  assert.deepEqual(seen.assignees, [ben.user.id]);
  assert.equal(docB.lists.find((l) => l.id === shared.id).workspace, team);
  assert.ok(docB.settings.taskComments[task.id][0].text.includes(mention));
  assert.equal(docB.settings.taskComments[task.id][0].by, ana.user.id);
  const inbox = (await call(s.url, 'GET', '/v1/notifications', { token: ben.token })).body.notifications;
  assert.ok(inbox.some((n) => n.kind === 'assigned'), 'assigned notification');
  assert.ok(inbox.some((n) => n.kind === 'mentioned'), 'mention notification');

  // Both edit the task: Ben the title, Ana the priority. They converge.
  const editB = structuredClone(docB);
  editB.tasks.find((x) => x.id === task.id).title = 'Checked by Ben';
  applyDocument(B.store, docB, editB, ctxOf(ben, B.store));
  const editA = structuredClone(docA);
  editA.tasks.find((x) => x.id === task.id).priority = 'high';
  applyDocument(A.store, docA, editA, ctxOf(ana, A.store));
  await B.engine.syncNow(); await A.engine.syncNow(); await B.engine.syncNow();
  const finalA = refresh(ana, A.store, editA).tasks.find((x) => x.id === task.id);
  const finalB = refresh(ben, B.store, editB).tasks.find((x) => x.id === task.id);
  assert.equal(finalA.title, 'Checked by Ben');
  assert.equal(finalB.priority, 'high');
  assert.equal(finalA.priority, 'high');
});
