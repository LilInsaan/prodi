'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const config = require('../src/serversec-config.cjs');

test('settings come from the environment with safe defaults', () => {
  const d = config.fromEnv({});
  assert.deepEqual([d.limits.maxOrgsPerUser, d.limits.maxMembersPerOrg, d.limits.maxSpacesPerOrg, d.retention.opsDays, d.maxSocketsPerUser], [20, 500, 200, 90, 10]);
  const e = config.fromEnv({ MAX_ORGS_PER_USER: '3', MAX_MEMBERS_PER_ORG: 'many', OPS_PER_MINUTE: '-5', OPLOG_RETENTION_DAYS: '30', SCRYPT_CONCURRENCY: '0' });
  assert.equal(e.limits.maxOrgsPerUser, 3);
  assert.equal(e.limits.maxMembersPerOrg, 500, 'nonsense falls back to the default');
  assert.equal(e.limits.opsPerMinute, 6000, 'negative numbers fall back too');
  assert.equal(e.retention.opsDays, 30);
  assert.equal(e.scryptConcurrency, 1, 'at least one hash at a time');
  assert.equal(config.fromEnv({ MAX_SPACES_PER_ORG: '0' }).limits.maxSpacesPerOrg, 0, '0 turns a cap off');
});

test('caps', async (t) => {
  const s = await startServer({ limits: { maxOrgsPerUser: 2, maxMembersPerOrg: 3, maxSpacesPerOrg: 2, maxRowsPerOrg: 6, opsPerMinute: 12 } });
  t.after(() => s.close());

  await t.test('organisations per person: the personal one does not count, the 4xx names the setting', async () => {
    const a = await newUser(s.url, 'Maker');
    for (const n of ['One', 'Two']) assert.equal((await call(s.url, 'POST', '/v1/orgs', { token: a.token, body: { name: n } })).status, 201);
    const res = await call(s.url, 'POST', '/v1/orgs', { token: a.token, body: { name: 'Three' } });
    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'limit_reached');
    assert.match(res.body.message, /2 organisations.*MAX_ORGS_PER_USER/);
    const b = await newUser(s.url, 'Other');
    assert.equal((await call(s.url, 'POST', '/v1/orgs', { token: b.token, body: { name: 'Mine' } })).status, 201, 'the cap is per person');
    assert.equal(s.app.db.prepare("select count(*) as n from audit_log where event = 'quota.rejected'").get().n, 1);
  });

  await t.test('members per organisation count open invites, and acceptance is checked too', async () => {
    const owner = await newUser(s.url, 'Boss');
    const p1 = await newUser(s.url, 'P1');
    const p2 = await newUser(s.url, 'P2');
    const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Small' } })).body.org.id;
    const inv1 = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: p1.email, role: 'member' } });
    const inv2 = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: p2.email, role: 'member' } });
    assert.equal(inv1.status, 201);
    assert.equal(inv2.status, 201);
    const third = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'third@example.test', role: 'member' } });
    assert.equal(third.status, 403);
    assert.equal(third.body.error, 'limit_reached');
    // revoking frees the seat
    await call(s.url, 'DELETE', `/v1/orgs/${org}/invites/${inv2.body.invite.id}`, { token: owner.token });
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'third@example.test', role: 'member' } })).status, 201);
    // the room can be gone by the time someone accepts
    assert.equal((await call(s.url, 'POST', '/v1/invites/accept', { token: p1.token, body: { token: inv1.body.link.split('#')[1] } })).status, 200);
    const late = await newUser(s.url, 'Late');
    const invLate = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: late.email, role: 'guest' } });
    assert.equal(invLate.status, 403, 'owner, one member and one open invite fill the three seats');
  });

  await t.test('spaces and rows per organisation: creates are refused, edits and retries are not', async () => {
    const owner = await newUser(s.url, 'Builder');
    const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Rows' } })).body.org.id;
    const op = opMaker('quota');
    const [s1, s2, s3] = [uuidv7(), uuidv7(), uuidv7()];
    const first = op(org, 'space', s1, { name: 'A' });
    const r1 = await push(s.url, owner.token, [first, op(org, 'space', s2, { name: 'B' })]);
    assert.deepEqual(r1.map((r) => r.status), ['applied', 'applied']);
    const r2 = await push(s.url, owner.token, [op(org, 'space', s3, { name: 'C' })]);
    assert.equal(r2[0].status, 'rejected');
    assert.equal(r2[0].code, 'limit_reached');
    assert.match(r2[0].message, /MAX_SPACES_PER_ORG/);
    const edit = await push(s.url, owner.token, [op(org, 'space', s1, { name: 'A renamed' })]);
    assert.equal(edit[0].status, 'applied', 'changing an existing space is not a create');
    const retry = await push(s.url, owner.token, [first]);
    assert.equal(retry[0].status, 'duplicate', 'a retried op is a duplicate, not a refusal');
    // rows: 2 spaces + 4 more reach 6
    const tasks = [];
    for (let i = 0; i < 6; i += 1) tasks.push(op(org, 'task', uuidv7(), { space_id: s1, title: `t${i}` }));
    const out = await push(s.url, owner.token, tasks);
    assert.equal(out.filter((r) => r.status === 'applied').length, 4);
    assert.ok(out.slice(4).every((r) => r.status === 'rejected' && r.code === 'limit_reached' && /MAX_ROWS_PER_ORG/.test(r.message)));
    assert.equal((await push(s.url, owner.token, [op(org, 'task', tasks[0].eid, { title: 'edited' })]))[0].status, 'applied', 'edits still work when full');
  });

  await t.test('ops per minute per person: 429, other people unaffected', async () => {
    const a = await newUser(s.url, 'Busy');
    const b = await newUser(s.url, 'Calm');
    const op = opMaker('rate');
    const mk = (n, who) => Array.from({ length: n }, () => op(who.personal, 'pref', uuidv7(), { key: 'x', value: {} }));
    assert.equal((await call(s.url, 'POST', '/v1/sync/push', { token: a.token, body: { clientId: 'c', ops: mk(8, a) } })).status, 200);
    const refused = await call(s.url, 'POST', '/v1/sync/push', { token: a.token, body: { clientId: 'c', ops: mk(8, a) } });
    assert.equal(refused.status, 429);
    assert.equal(refused.body.error, 'ops_rate_limited');
    assert.equal((await call(s.url, 'POST', '/v1/sync/push', { token: b.token, body: { clientId: 'c', ops: mk(8, b) } })).status, 200);
  });
});

test('caps can be switched off with 0', async (t) => {
  const s = await startServer({ limits: { maxOrgsPerUser: 0, maxMembersPerOrg: 0, maxSpacesPerOrg: 0, maxRowsPerOrg: 0, opsPerMinute: 0 } });
  t.after(() => s.close());
  const a = await newUser(s.url, 'Free');
  for (let i = 0; i < 25; i += 1) assert.equal((await call(s.url, 'POST', '/v1/orgs', { token: a.token, body: { name: `o${i}` } })).status, 201);
});
