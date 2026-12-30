'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser, orgWith } = require('./helpers.cjs');

const register = (s, email, extra = {}) => call(s.url, 'POST', '/v1/auth/register', { body: { email, password: 'correct horse battery', name: 'Newcomer', ...extra } });
const shape = (body) => Object.keys(body).sort().join() + '|' + Object.keys(body.user).sort().join() + '|' + typeof body.token + '|' + body.token.length;

test('open registration does not reveal whether an address has an account', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const existing = await newUser(s.url, 'Existing');
  const fresh = await register(s, 'brand.new@example.test');
  const dup = await register(s, existing.email);

  await t.test('same status and shape either way', () => {
    assert.equal(fresh.status, 201);
    assert.equal(dup.status, 201);
    assert.equal(shape(fresh.body), shape(dup.body));
    assert.equal(dup.body.user.email, existing.email);
    assert.equal(dup.body.user.name, 'Newcomer', 'the answer echoes what was sent, not the stored account');
    assert.notEqual(dup.body.user.id, existing.user.id, 'no id of the real account leaks');
  });

  await t.test('the duplicate creates nothing, its token is not a session, and the owner gets a notice', async () => {
    assert.equal(s.app.db.prepare('select count(*) as n from users where email = ?').get(existing.email).n, 1);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: dup.body.token })).status, 401);
    assert.equal((await call(s.url, 'GET', '/v1/me', { token: fresh.body.token })).status, 200);
    const real = await call(s.url, 'POST', '/v1/auth/login', { body: { email: existing.email, password: 'correct horse battery' } });
    assert.equal(real.body.user.id, existing.user.id, 'the existing password still works: the attempt changed nothing');
    await s.app.mailer.idle();
    const notes = s.app.mailer.sent.filter((m) => m.to === existing.email);
    assert.equal(notes.length, 1);
    assert.ok(!/#|token|invite/i.test(notes[0].text), 'the notice carries no link or secret');
    assert.equal(s.app.mailer.sent.filter((m) => m.to === 'brand.new@example.test').length, 0, 'nothing is sent for a new address');
  });

  await t.test('a repeat within the hour sends no second notice, and the audit log keeps the difference', async () => {
    await register(s, existing.email);
    await s.app.mailer.idle();
    assert.equal(s.app.mailer.sent.filter((m) => m.to === existing.email).length, 1);
    const rows = s.app.db.prepare("select outcome from audit_log where event = 'auth.register' order by id").all().map((r) => r.outcome);
    assert.deepEqual(rows.slice(-2), ['duplicate', 'duplicate']);
    assert.ok(rows.includes('ok'));
  });

  await t.test('checks that do not depend on the address still apply', async () => {
    assert.equal((await register(s, existing.email, { password: 'short' })).body.error, 'weak_password');
    assert.equal((await register(s, 'not-an-email')).status, 400);
  });
});

test('invite-only sign-up gives the same answer for every uninvited address', async (t) => {
  const s = await startServer({ registration: 'invite' });
  t.after(() => s.close());
  const first = await register(s, 'first@example.test');
  assert.equal(first.status, 201);
  const known = await register(s, 'first@example.test');
  const unknown = await register(s, 'stranger@example.test');
  assert.equal(known.status, 403);
  assert.deepEqual(known.body.error, unknown.body.error);
  assert.equal(known.body.error, 'invite_required');
});

test('the invite flow keeps working', async (t) => {
  const s = await startServer({ registration: 'invite' });
  t.after(() => s.close());
  const owner = (await register(s, 'owner@example.test')).body;
  const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Team' } })).body.org.id;

  await t.test('a new person registers through their invite and lands in the organisation', async () => {
    const inv = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'new.hire@example.test', role: 'member' } });
    const token = inv.body.link.split('#')[1];
    const res = await register(s, 'new.hire@example.test', { invite: token });
    assert.equal(res.status, 201);
    const me = await call(s.url, 'GET', '/v1/me', { token: res.body.token });
    assert.ok(me.body.orgs.some((o) => o.id === org && o.role === 'member'));
    assert.equal(s.app.mailer.sent.filter((m) => m.to === 'new.hire@example.test' && /already have one/.test(m.text)).length, 0);
  });

  await t.test('the invite is bound to its address', async () => {
    const inv = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'right@example.test', role: 'member' } });
    const res = await register(s, 'wrong@example.test', { invite: inv.body.link.split('#')[1] });
    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'invite_email');
  });

  await t.test('someone who already has an account and holds an invite is told to sign in', async () => {
    const other = (await register(s, 'other@example.test', { invite: (await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'other@example.test', role: 'guest' } })).body.link.split('#')[1] })).body;
    assert.ok(other.token);
    const second = await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Second' } });
    const inv = await call(s.url, 'POST', `/v1/orgs/${second.body.org.id}/invites`, { token: owner.token, body: { email: 'other@example.test', role: 'member' } });
    const res = await register(s, 'other@example.test', { invite: inv.body.link.split('#')[1] });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /sign in/);
    const signin = await call(s.url, 'POST', '/v1/auth/login', { body: { email: 'other@example.test', password: 'correct horse battery' } });
    const acc = await call(s.url, 'POST', '/v1/invites/accept', { token: signin.body.token, body: { token: inv.body.link.split('#')[1] } });
    assert.equal(acc.status, 200);
  });
});
