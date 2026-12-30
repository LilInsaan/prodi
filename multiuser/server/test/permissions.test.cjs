'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');

test('permissions', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const member = await newUser(s.url, 'Member');
  const guest = await newUser(s.url, 'Guest');
  const outsider = await newUser(s.url, 'Outsider');
  const org = await orgWith(s.url, owner, [[member, 'member'], [guest, 'guest']]);
  const op = opMaker('ownerdev');
  const space = uuidv7();
  const list = uuidv7();
  const task = uuidv7();
  const setup = await push(s.url, owner.token, [
    op(org, 'space', space, { name: 'Product' }),
    op(org, 'list', list, { space_id: space, name: 'Roadmap' }),
    op(org, 'task', task, { space_id: space, list_id: list, title: 'Ship sync', status: 'todo' })
  ]);
  assert.deepEqual(setup.map((r) => r.status), ['applied', 'applied', 'applied']);

  await t.test('a member of another org cannot read or write this org', async () => {
    assert.equal((await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=0`, { token: outsider.token })).status, 403);
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: outsider.token })).status, 403);
    assert.equal((await call(s.url, 'GET', `/v1/entities/task/${task}`, { token: outsider.token })).status, 404);
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: outsider.token })).status, 404);
    const o = opMaker('outsider');
    const [r1] = await push(s.url, outsider.token, [o(org, 'task', task, { title: 'Hacked' })]);
    assert.equal(r1.status, 'rejected');
    assert.equal(r1.code, 'forbidden');
    const [r2] = await push(s.url, outsider.token, [o(outsider.personal, 'task', task, { title: 'Hacked' })]);
    assert.equal(r2.status, 'rejected', 'cannot reach a row of another org through its own org');
    const read = await call(s.url, 'GET', `/v1/entities/task/${task}`, { token: owner.token });
    assert.equal(read.body.row.title, 'Ship sync');
  });

  await t.test('a member can read and write public items', async () => {
    const m = opMaker('memberdev');
    const [r] = await push(s.url, member.token, [m(org, 'task', task, { priority: 'high' })]);
    assert.equal(r.status, 'applied');
    const snap = await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: member.token });
    assert.equal(snap.body.entities.task.length, 1);
  });

  await t.test('a guest sees nothing until something is shared', async () => {
    const snap = await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: guest.token });
    assert.equal(snap.body.entities.task.length, 0);
    assert.equal(snap.body.entities.space.length, 0);
    const g = opMaker('guestdev');
    assert.equal((await push(s.url, guest.token, [g(org, 'space', uuidv7(), { name: 'Mine' })]))[0].code, 'forbidden');
    const grant = await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'user', subject_id: guest.user.id, object_type: 'space', object_id: space, level: 'view' } });
    assert.equal(grant.status, 400, 'guests cannot be given a whole space');
  });

  await t.test('a viewer can read but cannot write or comment', async () => {
    const grant = await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'user', subject_id: guest.user.id, object_type: 'list', object_id: list, level: 'view' } });
    assert.equal(grant.status, 200);
    const snap = await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: guest.token });
    assert.equal(snap.body.entities.task.length, 1);
    assert.equal(snap.body.entities.list.length, 1);
    const g = opMaker('guestdev2');
    const results = await push(s.url, guest.token, [
      g(org, 'task', task, { title: 'Changed by a viewer' }),
      g(org, 'task', uuidv7(), { space_id: space, list_id: list, title: 'New by a viewer' }),
      g(org, 'comment', uuidv7(), { target_type: 'task', target_id: task, body: 'Hello' }),
      g(org, 'task', task, { deleted: true })
    ]);
    assert.deepEqual(results.map((r) => r.code), ['forbidden', 'forbidden', 'forbidden', 'forbidden']);
    const read = await call(s.url, 'GET', `/v1/entities/task/${task}`, { token: owner.token });
    assert.equal(read.body.row.title, 'Ship sync');
    assert.equal(read.body.row.deleted, false);
  });

  await t.test('comment level can comment; an assignee with comment level can change status only', async () => {
    await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'user', subject_id: guest.user.id, object_type: 'list', object_id: list, level: 'comment' } });
    const g = opMaker('guestdev3');
    assert.equal((await push(s.url, guest.token, [g(org, 'comment', uuidv7(), { target_type: 'task', target_id: task, body: 'Looks good' })]))[0].status, 'applied');
    assert.equal((await push(s.url, guest.token, [g(org, 'task', task, { status: 'doing' })]))[0].code, 'forbidden');
    const o = opMaker('ownerdev2');
    const assign = await push(s.url, owner.token, [o(org, 'assignment', require('../../shared/ids.cjs').derivedId('assignment', task, guest.user.id), { task_id: task, user_id: guest.user.id, active: true })]);
    assert.equal(assign[0].status, 'applied');
    assert.equal((await push(s.url, guest.token, [g(org, 'task', task, { status: 'doing' })]))[0].status, 'applied');
    assert.equal((await push(s.url, guest.token, [g(org, 'task', task, { title: 'Nope' })]))[0].code, 'forbidden');
    const row = (await call(s.url, 'GET', `/v1/entities/task/${task}`, { token: owner.token })).body.row;
    assert.equal(row.status_group, 'active', 'the server fills the status group');
  });

  await t.test('private items hide from members without a grant', async () => {
    const secret = uuidv7();
    const o = opMaker('ownerdev3');
    await push(s.url, owner.token, [o(org, 'task', secret, { space_id: space, list_id: list, title: 'Salaries', private: true })]);
    const snap = await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: member.token });
    assert.ok(!snap.body.entities.task.some((x) => x.id === secret));
    const pull = await call(s.url, 'GET', `/v1/sync/pull?org=${org}&since=0`, { token: member.token });
    assert.ok(!pull.body.ops.some((x) => x.eid === secret));
    assert.equal((await push(s.url, member.token, [opMaker('m2')(org, 'task', secret, { title: 'x' })]))[0].code, 'forbidden');
    await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'user', subject_id: member.user.id, object_type: 'task', object_id: secret, level: 'view' } });
    const snap2 = await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: member.token });
    assert.ok(snap2.body.entities.task.some((x) => x.id === secret));
  });

  await t.test('Team grants apply, and nobody shares above their own level', async () => {
    const team = await call(s.url, 'POST', `/v1/orgs/${org}/teams`, { token: owner.token, body: { name: 'Design', members: [guest.user.id] } });
    assert.equal(team.status, 201);
    const list2 = uuidv7();
    await push(s.url, owner.token, [opMaker('o4')(org, 'list', list2, { space_id: space, name: 'Design list', private: true })]);
    await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'team', subject_id: team.body.team.id, object_type: 'list', object_id: list2, level: 'edit' } });
    const g = opMaker('guestdev5');
    assert.equal((await push(s.url, guest.token, [g(org, 'task', uuidv7(), { space_id: space, list_id: list2, title: 'From the Team' })]))[0].status, 'applied');
    const over = await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: guest.token, body: { subject_type: 'user', subject_id: member.user.id, object_type: 'list', object_id: list2, level: 'full' } });
    assert.equal(over.status, 403);
  });

  await t.test('only admins manage members; nobody removes the owner', async () => {
    assert.equal((await call(s.url, 'PATCH', `/v1/orgs/${org}/members/${guest.user.id}`, { token: member.token, body: { role: 'member' } })).status, 403);
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${owner.user.id}`, { token: owner.token })).status, 403);
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: member.token, body: { email: 'z@example.test', role: 'member' } })).status, 403);
  });

  await t.test('bad ops are rejected without changing anything', async () => {
    const o = opMaker('ownerdev6');
    const results = await push(s.url, owner.token, [
      o(org, 'task', task, { title: 42 }),
      o(org, 'task', task, { secret_field: 'x' }),
      o(org, 'task', uuidv7(), { title: 'No space' }),
      o(org, 'task', task, { status: 'nonexistent' }),
      { ...o(org, 'task', task, { title: 'future' }), hlc: `${String(Date.now() + 3600000).padStart(15, '0')}-00000-evil` },
      o(org, 'task', task, { parent_id: task })
    ]);
    assert.deepEqual(results.map((r) => r.code), ['invalid', 'invalid', 'invalid', 'invalid', 'clock_skew', 'invalid']);
  });
});
