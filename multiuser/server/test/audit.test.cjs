'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');

const events = (s, where = '') => s.app.db.prepare(`select * from audit_log ${where} order by id`).all();
const names = (s, where = '') => events(s, where).map((e) => `${e.event}:${e.outcome}`);

test('audit log records security events', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const admin = await newUser(s.url, 'Root'); // the first account is the instance admin

  await t.test('sign-in success and failure, unknown address kept only as a fingerprint, no secrets anywhere', async () => {
    const a = await newUser(s.url, 'Audited');
    await call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'wrong password!' } });
    const typed = 'someone.unknown@example.test';
    await call(s.url, 'POST', '/v1/auth/login', { body: { email: typed, password: 'correct horse battery' } });
    const ok = await call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'correct horse battery', device: 'Mac' } });
    assert.equal(ok.status, 200);
    const rows = events(s, "where event = 'auth.login'");
    const mine = rows.filter((r) => r.actor_id === a.user.id);
    assert.deepEqual(mine.map((r) => r.outcome), ['fail', 'ok']);
    assert.ok(mine[0].ip, 'the address is recorded');
    const unknown = rows.find((r) => r.actor_id === null);
    assert.equal(unknown.outcome, 'fail');
    assert.ok(JSON.parse(unknown.detail).unknownEmail, 'a fingerprint stands in for the address');
    const dump = JSON.stringify(s.app.db.prepare('select * from audit_log').all());
    for (const secret of ['correct horse battery', 'wrong password!', typed, ok.body.token, a.token]) assert.ok(!dump.includes(secret), `the log never holds ${secret.slice(0, 8)}...`);
    assert.ok(names(s).includes('auth.register:ok'));
  });

  await t.test('sign-out and session revoke', async () => {
    const a = await newUser(s.url, 'Sessions');
    const second = (await call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'correct horse battery', device: 'Laptop' } })).body.token;
    const list = await call(s.url, 'GET', '/v1/sessions', { token: a.token });
    const other = list.body.sessions.find((x) => !x.current);
    await call(s.url, 'DELETE', `/v1/sessions/${other.id}`, { token: a.token });
    await call(s.url, 'DELETE', `/v1/sessions/${other.id}`, { token: a.token }); // repeating records nothing new
    await call(s.url, 'POST', '/v1/auth/logout', { token: a.token });
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: second })).status, 401);
    assert.deepEqual(events(s, `where actor_id = '${a.user.id}' and event in ('session.revoke', 'auth.logout')`).map((r) => r.event), ['session.revoke', 'auth.logout']);
  });

  await t.test('org events: create, invite, accept, revoke, role change, grant, team, removal, leave', async () => {
    const owner = await newUser(s.url, 'Owner');
    const bob = await newUser(s.url, 'Bob');
    const eve = await newUser(s.url, 'Eve');
    const org = await orgWith(s.url, owner, [[bob, 'member']]);
    const inv = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: eve.email, role: 'guest' } });
    const invId = inv.body.invite.id;
    await call(s.url, 'DELETE', `/v1/orgs/${org}/invites/${invId}`, { token: owner.token });
    const bad = await call(s.url, 'POST', '/v1/invites/accept', { token: bob.token, body: { token: inv.body.link.split('#')[1] } });
    assert.equal(bad.status, 400);
    await call(s.url, 'PATCH', `/v1/orgs/${org}/members/${bob.user.id}`, { token: owner.token, body: { role: 'admin' } });
    const team = await call(s.url, 'POST', `/v1/orgs/${org}/teams`, { token: owner.token, body: { name: 'Crew', members: [bob.user.id] } });
    await call(s.url, 'DELETE', `/v1/orgs/${org}/teams/${team.body.team.id}`, { token: owner.token });
    const op = opMaker('audit');
    const space = uuidv7();
    await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' })]);
    const grant = await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'user', subject_id: bob.user.id, object_type: 'space', object_id: space, level: 'edit' } });
    assert.equal(grant.status, 200);
    await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${bob.user.id}`, { token: owner.token });
    const got = names(s, `where org_id = '${org}'`);
    for (const wanted of ['invite.create:ok', 'invite.revoke:ok', 'member.role_change:ok', 'team.create:ok', 'team.delete:ok', 'grant.set:ok', 'member.remove:ok', 'invite.accept:ok']) assert.ok(got.includes(wanted), `${wanted} in ${got}`);
    const change = events(s, "where event = 'member.role_change'").pop();
    assert.deepEqual(JSON.parse(change.detail), { from: 'member', to: 'admin' });
    // a wrong-address accept is a denied event
    const eve2 = await newUser(s.url, 'Eve2');
    const inv2 = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: eve2.email, role: 'member' } });
    await call(s.url, 'POST', '/v1/invites/accept', { token: eve.token, body: { token: inv2.body.link.split('#')[1] } });
    assert.ok(names(s, `where org_id = '${org}'`).includes('invite.accept:denied'));
    const dump = JSON.stringify(events(s));
    assert.ok(!dump.includes(inv2.body.link.split('#')[1]), 'invite tokens are never logged');
  });

  await t.test('the audit helper drops secret-looking details', () => {
    s.app.audit.record({ event: 'test.scrub', detail: { password: 'hunter2hunter2', token: 'abc', note: 'fine', blob: crypto.randomBytes(40).toString('base64url'), n: 3 } });
    const row = events(s, "where event = 'test.scrub'")[0];
    const detail = JSON.parse(row.detail);
    assert.equal(detail.note, 'fine');
    assert.equal(detail.n, 3);
    assert.equal(detail.password, undefined);
    assert.equal(detail.token, undefined);
    assert.equal(detail.blob, '[redacted]');
  });

  await t.test('owners and admins read their org events, paged; members and outsiders cannot; no addresses for org admins', async () => {
    const owner = await newUser(s.url, 'Reader');
    const member = await newUser(s.url, 'Plain');
    const outsider = await newUser(s.url, 'Out');
    const org = await orgWith(s.url, owner, [[member, 'member']]);
    for (let i = 0; i < 5; i += 1) await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: `n${i}.${Date.now()}@example.test`, role: 'guest' } });
    const first = await call(s.url, 'GET', `/v1/orgs/${org}/audit?limit=4`, { token: owner.token });
    assert.equal(first.status, 200);
    assert.equal(first.body.events.length, 4);
    assert.ok(first.body.next);
    assert.ok(first.body.events.every((e) => e.org === org && e.ip === undefined));
    assert.equal(first.body.events[0].actorName, 'Reader');
    const second = await call(s.url, 'GET', `/v1/orgs/${org}/audit?limit=4&before=${first.body.next}`, { token: owner.token });
    assert.ok(second.body.events.every((e) => e.id < first.body.next));
    const all = [...first.body.events, ...second.body.events];
    assert.equal(new Set(all.map((e) => e.id)).size, all.length, 'pages do not overlap');
    const filtered = await call(s.url, 'GET', `/v1/orgs/${org}/audit?event=invite.`, { token: owner.token });
    assert.ok(filtered.body.events.length >= 5 && filtered.body.events.every((e) => e.event.startsWith('invite.')));
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/audit`, { token: member.token })).status, 403);
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/audit`, { token: outsider.token })).status, 404);
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/audit`)).status, 401);
  });

  await t.test('only instance admins read everything, with addresses', async () => {
    const plain = await newUser(s.url, 'Nosy');
    assert.equal((await call(s.url, 'GET', '/v1/admin/audit', { token: plain.token })).status, 403);
    const res = await call(s.url, 'GET', '/v1/admin/audit?limit=5', { token: admin.token });
    assert.equal(res.status, 200);
    assert.ok(res.body.events.length > 0 && res.body.events.every((e) => 'ip' in e));
    const mine = await call(s.url, 'GET', `/v1/admin/audit?actor=${admin.user.id}`, { token: admin.token });
    assert.ok(mine.body.events.every((e) => e.actor === admin.user.id));
  });
});

test('quota rejections and rate limits are audited', async (t) => {
  const s = await startServer({ orgQuotaMb: 0.001, maxBlobMb: 0.002, authPerIp: 2 });
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Stor');
  const org = await orgWith(s.url, owner);
  const big = Buffer.alloc(1500, 7);
  const sha = crypto.createHash('sha256').update(big).digest('hex');
  const res = await fetch(`${s.url}/v1/orgs/${org}/blobs/${sha}`, { method: 'PUT', headers: { Authorization: `Bearer ${owner.token}` }, body: big });
  assert.equal(res.status, 413);
  const row = s.app.db.prepare("select * from audit_log where event = 'quota.rejected'").get();
  assert.equal(row.actor_id, owner.user.id);
  assert.equal(row.org_id, org);
  assert.equal(JSON.parse(row.detail).code, 'quota_exceeded');
  for (let i = 0; i < 5; i += 1) await call(s.url, 'POST', '/v1/auth/login', { body: { email: 'x@example.test', password: 'whatever12345' } });
  assert.equal(s.app.db.prepare("select count(*) as n from audit_log where event = 'auth.rate_limited'").get().n, 1, 'one entry per address per minute, not one per refused call');
});

test('password events are audited without secrets', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const a = await newUser(s.url, 'Pw');
  assert.equal((await call(s.url, 'POST', '/v1/auth/password', { token: a.token, body: { current: 'wrong password!', password: 'another long password' } })).status, 403);
  assert.equal((await call(s.url, 'POST', '/v1/auth/password', { token: a.token, body: { current: 'correct horse battery', password: 'another long password' } })).status, 200);
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: a.email } });
  await s.app.mailer.idle();
  const mail = s.app.mailer.sent.find((m) => m.kind === 'reset');
  const token = /#([A-Za-z0-9_-]+)/.exec(mail.text)[1];
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token: 'x'.repeat(40), password: 'yet another password' } })).status, 400);
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'yet another password' } })).status, 200);
  assert.deepEqual(names(s, "where event like 'password.%'"), ['password.change:fail', 'password.change:ok', 'password.forgot:ok', 'password.reset:fail', 'password.reset:ok']);
  const dump = JSON.stringify(events(s));
  for (const secret of [token, 'another long password', 'yet another password', 'correct horse battery']) assert.ok(!dump.includes(secret));
});
