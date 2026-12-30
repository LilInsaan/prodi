'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const { connect } = require('./sec-helpers.cjs');

const login = (s, u, password = 'correct horse battery') => call(s.url, 'POST', '/v1/auth/login', { body: { email: u.email, password } });
const eventsOf = (s, event) => s.app.db.prepare('select * from audit_log where event = ? order by id').all(event);

test('admin user management', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const root = await newUser(s.url, 'Root'); // first account: instance admin
  const ann = await newUser(s.url, 'Ann');
  const bob = await newUser(s.url, 'Bob');

  await t.test('the first account is an instance admin and nobody else is', async () => {
    assert.equal((await call(s.url, 'GET', '/v1/admin/users', { token: root.token })).status, 200);
    for (const route of ['/v1/admin/users', '/v1/admin/orgs', '/v1/admin/audit']) assert.equal((await call(s.url, 'GET', route, { token: ann.token })).status, 403, route);
    for (const [method, route, body] of [['POST', `/v1/admin/users/${bob.user.id}/disable`], ['POST', `/v1/admin/users/${bob.user.id}/admin`, { admin: true }], ['DELETE', `/v1/admin/users/${bob.user.id}`]]) {
      assert.equal((await call(s.url, method, route, { token: ann.token, body })).status, 403, route);
    }
    assert.equal((await call(s.url, 'GET', '/v1/admin/users')).status, 401);
  });

  await t.test('list with search and paging, counts of orgs and sessions', async () => {
    await orgWith(s.url, ann);
    const all = await call(s.url, 'GET', '/v1/admin/users', { token: root.token });
    assert.equal(all.body.total, 3);
    const me = all.body.users.find((u) => u.id === ann.user.id);
    assert.equal(me.orgs, 1);
    assert.equal(me.sessions, 1);
    assert.equal(me.disabled, false);
    assert.ok(!('password_hash' in me) && !JSON.stringify(all.body).includes('scrypt'));
    const found = await call(s.url, 'GET', '/v1/admin/users?q=BOB', { token: root.token });
    assert.deepEqual(found.body.users.map((u) => u.id), [bob.user.id]);
    const percent = await call(s.url, 'GET', '/v1/admin/users?q=%25', { token: root.token });
    assert.equal(percent.body.total, 0, 'a percent sign is searched for literally');
    const paged = await call(s.url, 'GET', '/v1/admin/users?limit=2&offset=2', { token: root.token });
    assert.equal(paged.body.users.length, 1);
    const orgs = await call(s.url, 'GET', '/v1/admin/orgs', { token: root.token });
    assert.equal(orgs.body.total, 1);
    assert.equal(orgs.body.orgs[0].owner, ann.email);
  });

  await t.test('disable ends sessions, closes sockets, blocks sign-in; enable restores it', async () => {
    const carl = await newUser(s.url, 'Carl');
    const live = await connect(s.url, carl.token);
    const second = (await login(s, carl)).body.token;
    const res = await call(s.url, 'POST', `/v1/admin/users/${carl.user.id}/disable`, { token: root.token });
    assert.equal(res.status, 200);
    assert.equal(res.body.sessionsRevoked, 2);
    assert.equal(await live.whenClosed(), 4003, 'the open socket is closed at once');
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: carl.token })).status, 401);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: second })).status, 401);
    assert.equal((await login(s, carl)).status, 401);
    assert.equal((await call(s.url, 'POST', '/v1/auth/magic', { body: { email: carl.email } })).status, 202);
    assert.equal(s.app.mailer.sent.filter((m) => m.to === carl.email).length, 0, 'no sign-in link for a disabled account');
    assert.equal((await call(s.url, 'GET', '/v1/admin/users?disabled=1', { token: root.token })).body.total, 1);
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${carl.user.id}/enable`, { token: root.token })).status, 200);
    assert.equal((await login(s, carl)).status, 200);
    assert.equal(eventsOf(s, 'user.disable').length, 1);
    assert.equal(eventsOf(s, 'user.enable').length, 1);
  });

  await t.test('force sign-out', async () => {
    const dan = await newUser(s.url, 'Dan');
    const live = await connect(s.url, dan.token);
    const res = await call(s.url, 'POST', `/v1/admin/users/${dan.user.id}/signout`, { token: root.token });
    assert.equal(res.body.sessionsRevoked, 1);
    assert.equal(await live.whenClosed(), 4003);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: dan.token })).status, 401);
    assert.equal((await login(s, dan)).status, 200, 'the account still works: only the sessions ended');
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${uuidv7()}/signout`, { token: root.token })).status, 404);
    assert.equal((await call(s.url, 'POST', '/v1/admin/users/not-an-id/signout', { token: root.token })).status, 404);
  });

  await t.test('make and revoke instance admin; never the last one', async () => {
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${root.user.id}/admin`, { token: root.token, body: { admin: false } })).body.error, 'last_admin');
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${root.user.id}/disable`, { token: root.token })).body.error, 'last_admin');
    assert.equal((await call(s.url, 'DELETE', `/v1/admin/users/${root.user.id}`, { token: root.token })).body.error, 'last_admin');
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${bob.user.id}/admin`, { token: root.token, body: { admin: 'yes' } })).status, 400);
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${bob.user.id}/admin`, { token: root.token, body: { admin: true } })).status, 200);
    assert.equal((await call(s.url, 'GET', '/v1/admin/users', { token: bob.token })).status, 200, 'the new admin can act at once');
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${root.user.id}/admin`, { token: bob.token, body: { admin: false } })).status, 200);
    assert.equal((await call(s.url, 'GET', '/v1/admin/users', { token: root.token })).status, 403, 'a revoked admin loses access on the next call');
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${bob.user.id}/admin`, { token: bob.token, body: { admin: false } })).body.error, 'last_admin');
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${root.user.id}/admin`, { token: bob.token, body: { admin: true } })).status, 200);
    assert.deepEqual(eventsOf(s, 'user.admin_grant').map((e) => e.target_id), [bob.user.id, root.user.id]);
    assert.equal(eventsOf(s, 'user.admin_revoke').length, 1);
  });

  await t.test('a disabled account cannot be made admin', async () => {
    const eve = await newUser(s.url, 'Eve');
    await call(s.url, 'POST', `/v1/admin/users/${eve.user.id}/disable`, { token: root.token });
    assert.equal((await call(s.url, 'POST', `/v1/admin/users/${eve.user.id}/admin`, { token: root.token, body: { admin: true } })).body.error, 'disabled');
  });
});

test('deleting accounts', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const root = await newUser(s.url, 'Root');
  const owner = await newUser(s.url, 'Boss');
  const member = await newUser(s.url, 'Worker');
  const org = await orgWith(s.url, owner, [[member, 'member']]);
  const op = opMaker('del');
  const space = uuidv7();
  await push(s.url, member.token, [op(member.personal, 'space', space, { name: 'Mine' })]);

  await t.test('an owner of an organisation must transfer or delete it first', async () => {
    const res = await call(s.url, 'DELETE', `/v1/admin/users/${owner.user.id}`, { token: root.token });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'owns_orgs');
    assert.match(res.body.message, /Acme/);
    const self = await call(s.url, 'POST', '/v1/me/delete', { token: owner.token, body: { password: 'correct horse battery' } });
    assert.equal(self.body.error, 'owns_orgs');
  });

  await t.test('a member is deleted with their personal data; the org stays', async () => {
    const live = await connect(s.url, member.token);
    assert.equal((await call(s.url, 'DELETE', `/v1/admin/users/${member.user.id}`, { token: root.token })).status, 200);
    assert.equal(await live.whenClosed(), 4003);
    const db = s.app.db;
    assert.equal(db.prepare('select count(*) as n from users where id = ?').get(member.user.id).n, 0);
    assert.equal(db.prepare('select count(*) as n from sessions where user_id = ?').get(member.user.id).n, 0);
    assert.equal(db.prepare('select count(*) as n from members where user_id = ?').get(member.user.id).n, 0);
    assert.equal(db.prepare('select count(*) as n from orgs where id = ?').get(member.personal).n, 0, 'the personal organisation goes');
    assert.equal(db.prepare('select count(*) as n from spaces where org_id = ?').get(member.personal).n, 0);
    assert.equal(db.prepare('select count(*) as n from ops where org_id = ?').get(member.personal).n, 0);
    assert.equal((await login(s, member)).status, 401);
    const dir = await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: owner.token });
    assert.ok(!dir.body.members.some((m) => m.id === member.user.id));
    const ev = eventsOf(s, 'user.delete').pop();
    assert.equal(ev.target_id, member.user.id);
    assert.ok(!JSON.stringify(ev).includes(member.email), 'the deleted address is not kept in the log');
  });

  await t.test('after the organisation is deleted the owner can go; self-service needs the password', async () => {
    assert.equal((await call(s.url, 'POST', '/v1/me/delete', { token: owner.token, body: { password: 'wrong password!' } })).status, 403);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: owner.token })).status, 200, 'a wrong password deletes nothing');
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}?confirm=Acme`, { token: owner.token })).status, 200);
    assert.equal((await call(s.url, 'POST', '/v1/me/delete', { token: owner.token, body: { password: 'correct horse battery' } })).status, 200);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: owner.token })).status, 401);
    assert.equal(s.app.db.prepare('select count(*) as n from users').get().n, 1);
  });

  await t.test('the last instance admin cannot delete themselves', async () => {
    const res = await call(s.url, 'POST', '/v1/me/delete', { token: root.token, body: { password: 'correct horse battery' } });
    assert.equal(res.body.error, 'last_admin');
  });
});

test('organisation rename, transfer and delete', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const admin = await newUser(s.url, 'Adm');
  const member = await newUser(s.url, 'Mem');
  const guest = await newUser(s.url, 'Gst');
  const org = await orgWith(s.url, owner, [[admin, 'admin'], [member, 'member'], [guest, 'guest']]);
  const role = async (u) => (await call(s.url, 'GET', '/v1/me', { token: u.token })).body.orgs.find((o) => o.id === org).role;

  await t.test('rename: owner only, not for a personal organisation', async () => {
    assert.equal((await call(s.url, 'PATCH', `/v1/orgs/${org}`, { token: admin.token, body: { name: 'Nope' } })).status, 403);
    assert.equal((await call(s.url, 'PATCH', `/v1/orgs/${org}`, { token: owner.token, body: { name: '  ' } })).status, 400);
    const ok = await call(s.url, 'PATCH', `/v1/orgs/${org}`, { token: owner.token, body: { name: 'Globex' } });
    assert.equal(ok.body.org.name, 'Globex');
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: member.token })).body.orgs.find((o) => o.id === org).name, 'Globex');
    assert.equal((await call(s.url, 'PATCH', `/v1/orgs/${owner.personal}`, { token: owner.token, body: { name: 'X' } })).status, 400);
    assert.equal((await call(s.url, 'PATCH', `/v1/orgs/${org}`, { token: guest.token, body: { name: 'X' } })).status, 403);
    assert.equal(eventsOf(s, 'org.rename').length, 1);
  });

  await t.test('transfer: to an active non-guest member; the old owner becomes admin', async () => {
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${org}/transfer`, { token: admin.token, body: { user: admin.user.id } })).status, 403);
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${org}/transfer`, { token: owner.token, body: { user: owner.user.id } })).status, 400);
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${org}/transfer`, { token: owner.token, body: { user: guest.user.id } })).status, 400);
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${org}/transfer`, { token: owner.token, body: { user: uuidv7() } })).status, 400);
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${org}/transfer`, { token: owner.token, body: { user: admin.user.id } })).status, 200);
    assert.equal(await role(admin), 'owner');
    assert.equal(await role(owner), 'admin');
    assert.equal(s.app.db.prepare("select count(*) as n from members where org_id = ? and role = 'owner'").get(org).n, 1);
    assert.equal((await call(s.url, 'PATCH', `/v1/orgs/${org}`, { token: owner.token, body: { name: 'X' } })).status, 403, 'the former owner can no longer rename');
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${org}/transfer`, { token: admin.token, body: { user: owner.user.id } })).status, 200);
    assert.equal(await role(owner), 'owner');
    assert.equal(eventsOf(s, 'org.transfer').length, 2);
  });

  await t.test('delete: owner only, needs the exact name, removes everything including files', async () => {
    const op = opMaker('orgdel');
    const space = uuidv7();
    assert.equal((await push(s.url, owner.token, [op(org, 'space', space, { name: 'Gone soon' })]))[0].status, 'applied');
    const fileDir = path.join(s.app.blobs.root, org, 'aa');
    fs.mkdirSync(fileDir, { recursive: true });
    fs.writeFileSync(path.join(fileDir, 'x'), 'x');
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}?confirm=Globex`, { token: admin.token })).status, 403);
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}`, { token: owner.token })).body.error, 'confirm_required');
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}?confirm=globex`, { token: owner.token })).body.error, 'confirm_required');
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${owner.personal}?confirm=Personal`, { token: owner.token })).status, 400);
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}?confirm=Globex`, { token: owner.token })).status, 200);
    const db = s.app.db;
    for (const table of ['members', 'spaces', 'ops', 'activity', 'invites', 'teams']) assert.equal(db.prepare(`select count(*) as n from ${table} where org_id = ?`).get(org).n, 0, table);
    assert.equal(db.prepare('select count(*) as n from orgs where id = ?').get(org).n, 0);
    assert.ok(!fs.existsSync(path.join(s.app.blobs.root, org)));
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: member.token })).status, 404);
    assert.equal(eventsOf(s, 'org.delete').length, 1);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: owner.token })).status, 200, 'the accounts stay');
  });
});
