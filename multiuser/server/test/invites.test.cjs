'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser } = require('./helpers.cjs');

test('invites', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Founder');
  const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Studio' } })).body.org.id;
  const invite = (email, role = 'member', token = owner.token) => call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token, body: { email, role } });
  const tokenOf = (res) => res.body.link.split('#')[1];

  await t.test('an invite emails a link that adds the person with the chosen role', async () => {
    const joiner = await newUser(s.url, 'Joiner');
    const res = await invite(joiner.email, 'member');
    assert.equal(res.status, 201);
    assert.ok(s.app.mailer.sent.some((m) => m.to === joiner.email && m.text.includes(res.body.link)));
    const epoch = s.app.db.prepare('select access_epoch from orgs where id = ?').get(org).access_epoch;
    const acc = await call(s.url, 'POST', '/v1/invites/accept', { token: joiner.token, body: { token: tokenOf(res) } });
    assert.equal(acc.status, 200);
    assert.equal(acc.body.org.role, 'member');
    const dir = await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: joiner.token });
    assert.ok(dir.body.members.some((m) => m.id === joiner.user.id && m.role === 'member'));
    assert.ok(s.app.db.prepare('select access_epoch from orgs where id = ?').get(org).access_epoch > epoch);
    assert.equal((await call(s.url, 'POST', '/v1/invites/accept', { token: joiner.token, body: { token: tokenOf(res) } })).status, 400, 'single use');
  });

  await t.test('an invite only works for its own email', async () => {
    const intended = await newUser(s.url, 'Intended');
    const other = await newUser(s.url, 'Other');
    const res = await invite(intended.email);
    const wrong = await call(s.url, 'POST', '/v1/invites/accept', { token: other.token, body: { token: tokenOf(res) } });
    assert.equal(wrong.status, 403);
    assert.equal(wrong.body.error, 'invite_email');
  });

  await t.test('revoked and unknown invites fail', async () => {
    const p = await newUser(s.url, 'Revoked');
    const res = await invite(p.email);
    await call(s.url, 'DELETE', `/v1/orgs/${org}/invites/${res.body.invite.id}`, { token: owner.token });
    assert.equal((await call(s.url, 'POST', '/v1/invites/accept', { token: p.token, body: { token: tokenOf(res) } })).status, 400);
    assert.equal((await call(s.url, 'POST', '/v1/invites/accept', { token: p.token, body: { token: 'x'.repeat(43) } })).status, 400);
  });

  await t.test('only the owner invites admins; members cannot invite; personal orgs take nobody', async () => {
    const admin = await newUser(s.url, 'Admin');
    const res = await invite(admin.email, 'admin');
    assert.equal(res.status, 201);
    await call(s.url, 'POST', '/v1/invites/accept', { token: admin.token, body: { token: tokenOf(res) } });
    assert.equal((await invite('someone@example.test', 'admin', admin.token)).status, 403);
    assert.equal((await invite('someone@example.test', 'guest', admin.token)).status, 201);
    assert.equal((await call(s.url, 'POST', `/v1/orgs/${owner.personal}/invites`, { token: owner.token, body: { email: 'a@example.test', role: 'member' } })).status, 400);
  });

  await t.test('sign-up through an invite on an invite-only server', async () => {
    const closed = await startServer({ registration: 'invite' });
    try {
      const first = (await call(closed.url, 'POST', '/v1/auth/register', { body: { email: 'boss@example.test', password: 'correct horse battery', name: 'Boss' } })).body;
      const o = (await call(closed.url, 'POST', '/v1/orgs', { token: first.token, body: { name: 'Closed' } })).body.org.id;
      const inv = await call(closed.url, 'POST', `/v1/orgs/${o}/invites`, { token: first.token, body: { email: 'new@example.test', role: 'guest' } });
      const token = inv.body.link.split('#')[1];
      const wrongEmail = await call(closed.url, 'POST', '/v1/auth/register', { body: { email: 'else@example.test', password: 'correct horse battery', name: 'Else', invite: token } });
      assert.equal(wrongEmail.status, 403);
      const reg = await call(closed.url, 'POST', '/v1/auth/register', { body: { email: 'new@example.test', password: 'correct horse battery', name: 'New', invite: token } });
      assert.equal(reg.status, 201);
      const me = await call(closed.url, 'GET', '/v1/me', { token: reg.body.token });
      assert.ok(me.body.orgs.some((x) => x.id === o && x.role === 'guest'));
    } finally {
      await closed.close();
    }
  });

  await t.test('an invite to someone who is already a member is refused and changes nothing', async () => {
    const res = await invite(owner.email, 'guest');
    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'already_member');
    assert.equal((await invite(owner.email.toUpperCase(), 'guest')).status, 409, 'the address match ignores case');
    const dir = await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: owner.token });
    assert.equal(dir.body.members.find((m) => m.id === owner.user.id).role, 'owner');
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: owner.token })).status, 200);
  });

  await t.test('accepting an older invite never changes the role of someone who is already in', async () => {
    const p = await newUser(s.url, 'Early');
    const first = await invite(p.email, 'guest');
    const second = await invite(p.email, 'member');
    assert.equal((await call(s.url, 'POST', '/v1/invites/accept', { token: p.token, body: { token: tokenOf(first) } })).body.org.role, 'guest');
    const late = await call(s.url, 'POST', '/v1/invites/accept', { token: p.token, body: { token: tokenOf(second) } });
    assert.equal(late.status, 200);
    assert.equal(late.body.org.role, 'guest', 'the role they already have stays');
    const dir = await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: owner.token });
    assert.equal(dir.body.members.find((m) => m.id === p.user.id).role, 'guest');
  });

  await t.test('someone who left can be invited again', async () => {
    const p = await newUser(s.url, 'Back');
    const res = await invite(p.email);
    await call(s.url, 'POST', '/v1/invites/accept', { token: p.token, body: { token: tokenOf(res) } });
    await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${p.user.id}`, { token: owner.token });
    const again = await invite(p.email, 'guest');
    assert.equal(again.status, 201);
    assert.equal((await call(s.url, 'POST', '/v1/invites/accept', { token: p.token, body: { token: tokenOf(again) } })).body.org.role, 'guest');
  });

  await t.test('removing a member ends their access', async () => {
    const leaver = await newUser(s.url, 'Leaver');
    const res = await invite(leaver.email);
    await call(s.url, 'POST', '/v1/invites/accept', { token: leaver.token, body: { token: tokenOf(res) } });
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: leaver.token })).status, 200);
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${leaver.user.id}`, { token: owner.token })).status, 200);
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: leaver.token })).status, 403);
  });
});
