'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const { mergeFields } = require('../../shared/lww.cjs');

async function scenario(order) {
  const s = await startServer();
  const a = await newUser(s.url, 'Ana');
  const b = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, a, [[b, 'member']]);
  const space = uuidv7();
  const task = uuidv7();
  const opA = opMaker('deviceA');
  const opB = opMaker('deviceB');
  await push(s.url, a.token, [opA(org, 'space', space, { name: 'Ops' }), opA(org, 'task', task, { space_id: space, title: 'Draft', status: 'todo' })]);
  // Both go offline and edit the same task. Ana edits first (earlier clock), Ben later.
  const fromA = [opA(org, 'task', task, { title: 'Draft from Ana', priority: 'high' })];
  await new Promise((r) => setTimeout(r, 5));
  const fromB = [opB(org, 'task', task, { title: 'Draft from Ben', due_date: '2026-12-24' })];
  const batches = order === 'ab' ? [[a, fromA], [b, fromB]] : [[b, fromB], [a, fromA]];
  for (const [who, ops] of batches) assert.ok((await push(s.url, who.token, ops)).every((r) => r.status === 'applied'));
  const row = (await call(s.url, 'GET', `/v1/entities/task/${task}`, { token: a.token })).body.row;
  const pull = await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=0`, { token: b.token });
  await s.close();
  return { row, pull: pull.body, task };
}

test('two clients edit the same task offline and reconcile', async () => {
  const one = await scenario('ab');
  const two = await scenario('ba');
  for (const { row } of [one, two]) {
    assert.equal(row.title, 'Draft from Ben', 'the later edit of the same field wins');
    assert.equal(row.priority, 'high', 'different fields both survive');
    assert.equal(row.due_date, '2026-12-24');
  }
  // Replaying the pulled ops in any order converges on the server's row.
  for (const { row, pull, task } of [one, two]) {
    const ops = pull.ops.filter((o) => o.eid === task);
    for (const ordering of [ops, [...ops].reverse()]) {
      let state = {};
      let clocks = {};
      for (const o of ordering) { const m = mergeFields(state, clocks, o.fields, o.hlc); state = { ...state, ...m.won }; clocks = m.clocks; }
      assert.equal(state.title, row.title);
      assert.equal(state.priority, row.priority);
      assert.equal(state.due_date, row.due_date);
    }
  }
});

test('the losing text version is kept as a conflict in the history', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const a = await newUser(s.url, 'Cara');
  const org = await orgWith(s.url, a);
  const space = uuidv7();
  const task = uuidv7();
  const early = opMaker('early');
  const late = opMaker('late');
  await push(s.url, a.token, [late(org, 'space', space, { name: 'S' }), late(org, 'task', task, { space_id: space, title: 'T' })]);
  const stale = early(org, 'task', task, { notes: 'Written offline yesterday' });
  await push(s.url, a.token, [late(org, 'task', task, { notes: 'Written today' })]);
  stale.hlc = '000000000000001-00000-early';
  assert.equal((await push(s.url, a.token, [stale]))[0].status, 'applied');
  const row = (await call(s.url, 'GET', `/v1/entities/task/${task}`, { token: a.token })).body.row;
  assert.equal(row.notes, 'Written today');
  const history = (await call(s.url, 'GET', `/v1/activity?type=task&id=${task}`, { token: a.token })).body.activity;
  const conflict = history.find((h) => h.verb === 'conflict');
  assert.equal(conflict.data.notes, 'Written offline yesterday');
});

test('push is idempotent, pull pages in order, deletes are sticky', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const a = await newUser(s.url, 'Dee');
  const org = await orgWith(s.url, a);
  const op = opMaker('dee');
  const space = uuidv7();
  const ops = [op(org, 'space', space, { name: 'S' })];
  for (let i = 0; i < 12; i += 1) ops.push(op(org, 'task', uuidv7(), { space_id: space, title: `Task ${i}` }));
  const first = await push(s.url, a.token, ops);
  const again = await push(s.url, a.token, ops);
  assert.ok(again.every((r, i) => r.status === 'duplicate' && r.seq === first[i].seq));
  const seen = [];
  let since = 0;
  for (;;) {
    const page = (await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=${since}&limit=5`, { token: a.token })).body;
    seen.push(...page.ops.map((o) => o.seq));
    since = page.next;
    if (!page.more) break;
  }
  assert.ok(seen.length >= 13);
  assert.deepEqual(seen, [...seen].sort((x, y) => x - y));
  const task = ops[1].eid;
  const del = op(org, 'task', task, { deleted: true });
  const concurrentEdit = { ...op(org, 'task', task, { title: 'Edited meanwhile' }) };
  await push(s.url, a.token, [concurrentEdit, del]);
  const row = (await call(s.url, 'GET', `/v1/entities/task/${task}`, { token: a.token })).body.row;
  assert.equal(row.deleted, true);
  assert.equal(row.title, 'Edited meanwhile');
});

test('the WebSocket pokes other members when there is something to pull', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const a = await newUser(s.url, 'Eve');
  const b = await newUser(s.url, 'Finn');
  const org = await orgWith(s.url, a, [[b, 'member']]);
  const socket = new WebSocket(s.url.replace('http', 'ws') + '/v1/ws');
  const messages = [];
  const ready = new Promise((resolve, reject) => {
    socket.addEventListener('message', (e) => { const m = JSON.parse(e.data); messages.push(m); if (m.type === 'ready') resolve(); });
    socket.addEventListener('error', reject);
  });
  socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'auth', token: b.token })));
  await ready;
  const op = opMaker('eve');
  await push(s.url, a.token, [op(org, 'space', uuidv7(), { name: 'Live' })]);
  for (let i = 0; i < 50 && !messages.some((m) => m.type === 'ops'); i += 1) await new Promise((r) => setTimeout(r, 10));
  assert.ok(messages.some((m) => m.type === 'ops' && m.org === org));
  socket.close();

  const bad = new WebSocket(s.url.replace('http', 'ws') + '/v1/ws');
  const closed = new Promise((resolve) => bad.addEventListener('close', (e) => resolve(e.code)));
  bad.addEventListener('open', () => bad.send(JSON.stringify({ type: 'auth', token: 'nope'.repeat(10) })));
  assert.equal(await closed, 4001);
});
