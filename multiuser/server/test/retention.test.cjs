'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const { LocalStore } = require('../../client/store.cjs');
const { Api } = require('../../client/api.cjs');
const { SyncEngine } = require('../../client/sync.cjs');

const { derivedId } = require('../../shared/ids.cjs');

const DAY = 864e5;
const count = (s, sql, ...args) => Number(s.app.db.prepare(sql).get(...args).n);

test('retention trims old data and keeps sync correct', async (t) => {
  const s = await startServer({ retention: { opsDays: 30, activityDays: 30, notificationDays: 30 }, auditRetentionDays: 30 });
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const member = await newUser(s.url, 'Member');
  const org = await orgWith(s.url, owner, [[member, 'member']]);
  const op = opMaker('ret');
  const space = uuidv7();
  const task = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'task', task, { space_id: space, title: 'v0' })]);
  for (let i = 1; i <= 5; i += 1) await push(s.url, owner.token, [op(org, 'task', task, { title: `v${i}` })]);
  const assigned = await push(s.url, owner.token, [op(org, 'assignment', derivedId('assignment', task, member.user.id), { task_id: task, user_id: member.user.id, active: true })]);
  assert.equal(assigned[0].status, 'applied');
  const before = await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: owner.token });
  assert.ok(count(s, 'select count(*) as n from ops where org_id = ?', org) >= 7);
  assert.ok(count(s, 'select count(*) as n from notifications') >= 1);

  await t.test('nothing recent is touched', async () => {
    const out = await s.app.maintain(Date.now() + 10 * DAY);
    assert.equal(out.ops + out.activity + out.notifications, 0);
  });

  await t.test('old ops, activity and notifications go; the newest op stays and the snapshot is unchanged', async () => {
    const out = await s.app.maintain(Date.now() + 60 * DAY);
    assert.ok(out.ops >= 6 && out.activity > 0 && out.notifications >= 1, JSON.stringify(out));
    assert.equal(count(s, 'select count(*) as n from ops where org_id = ?', org), 1, 'only the newest op of the organisation is kept');
    const after = await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: owner.token });
    assert.equal(after.body.seq, before.body.seq, 'the snapshot still reports the latest seq');
    assert.deepEqual(after.body.entities, before.body.entities, 'the snapshot reads the tables, not the op log');
    assert.equal(after.body.entities.task.find((r) => r.id === task).title, 'v5');
    assert.equal(count(s, 'select count(*) as n from notifications'), 0);
  });

  await t.test('a pull with an old cursor is told to resync; a current one is not', async () => {
    const old = await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=2`, { token: member.token });
    assert.equal(old.status, 200);
    assert.equal(old.body.resync, true);
    assert.equal(old.body.epoch, -1, 'an epoch no client holds, so clients fetch a snapshot');
    assert.deepEqual(old.body.ops, []);
    const zero = await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=0`, { token: member.token });
    assert.equal(zero.body.resync, true);
    const snap = await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: member.token });
    const fresh = await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=${snap.body.seq}`, { token: member.token });
    assert.equal(fresh.body.resync, undefined);
    assert.equal(fresh.body.epoch, snap.body.epoch);
    // new work after compaction flows normally from the current cursor
    await push(s.url, owner.token, [op(org, 'task', task, { title: 'v6' })]);
    const next = await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=${snap.body.seq}`, { token: member.token });
    assert.equal(next.body.ops.length, 1);
    assert.equal(next.body.ops[0].fields.title, 'v6');
    assert.equal((await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=0`, { token: (await newUser(s.url, 'Out')).token })).status, 403, 'membership is still checked');
  });
});

test('a device that was offline during compaction catches up through a resync and keeps its own unsent changes', async (t) => {
  const s = await startServer({ retention: { opsDays: 30 } });
  t.after(() => s.close());
  const ana = await newUser(s.url, 'Ana');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, ana, [[ben, 'member']]);
  const device = (person) => {
    const store = new LocalStore(':memory:');
    store.set('user_id', person.user.id);
    const engine = new SyncEngine({ store, api: new Api(s.url, { token: person.token }), backoffMin: 50, backoffMax: 400, pushDelayMs: 10 });
    return { store, engine };
  };
  const A = device(ana);
  const B = device(ben);
  t.after(() => { A.engine.stop(); B.engine.stop(); });
  const [space, task, other] = [uuidv7(), uuidv7(), uuidv7()];
  A.store.change(org, [{ entity: 'space', eid: space, fields: { name: 'Launch' } }, { entity: 'task', eid: task, fields: { space_id: space, title: 'first' } }]);
  await A.engine.syncNow();
  await B.engine.syncNow();
  assert.equal(B.store.row('task', task).title, 'first');
  const cursor = B.store.get(`cursor:${org}`);
  // Ben goes offline. Ana keeps working. The server compacts everything older than a month, and a lot of time has passed.
  A.store.change(org, [{ entity: 'task', eid: task, fields: { title: 'second' } }, { entity: 'task', eid: other, fields: { space_id: space, title: 'new one' } }]);
  await A.engine.syncNow();
  // Ben makes an unsent change of his own while offline.
  B.store.change(org, [{ entity: 'task', eid: other, fields: { priority: 'high' } }]);
  await s.app.maintain(Date.now() + 90 * DAY);
  assert.ok(s.app.db.prepare('select ops_floor from orgs where id = ?').get(org).ops_floor > cursor, 'the cursor of Ben is now below the floor');
  await B.engine.syncNow();
  await A.engine.syncNow();
  await B.engine.syncNow();
  for (const d of [A, B]) {
    assert.equal(d.store.row('task', task).title, 'second');
    assert.equal(d.store.row('task', other).title, 'new one');
    assert.equal(d.store.row('task', other).priority, 'high', 'the change made offline survived the resync');
  }
  assert.equal(B.store.pendingCount(), 0);
  assert.ok(B.store.get(`cursor:${org}`) >= cursor);
});

test('audit, sessions and sign-in links are pruned too', async (t) => {
  const s = await startServer({ auditRetentionDays: 10 });
  t.after(() => s.close());
  const a = await newUser(s.url, 'Old');
  const b = await newUser(s.url, 'Keep');
  await call(s.url, 'POST', '/v1/auth/logout', { token: a.token });
  await call(s.url, 'POST', '/v1/auth/magic', { body: { email: a.email } });
  assert.ok(count(s, 'select count(*) as n from audit_log') > 0);
  const out = await s.app.maintain(Date.now() + 40 * DAY);
  assert.ok(out.audit > 0);
  assert.equal(count(s, 'select count(*) as n from audit_log'), 0);
  assert.equal(out.sessions, 1, 'the revoked session is gone, the live one stays');
  assert.equal(out.magicLinks, 1);
  assert.equal(count(s, 'select count(*) as n from users'), 2);
  void b;
});
