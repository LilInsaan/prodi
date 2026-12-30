'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const { connect } = require('./sec-helpers.cjs');

test('sockets follow access', async (t) => {
  const s = await startServer({ maxSocketsPerUser: 3 });
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const member = await newUser(s.url, 'Member');
  const stay = await newUser(s.url, 'Stay');
  const org = await orgWith(s.url, owner, [[member, 'member'], [stay, 'member']]);
  const op = opMaker('ws');

  await t.test('a removed member gets the news, then the socket closes, and no more pokes arrive', async () => {
    const gone = await connect(s.url, member.token);
    const kept = await connect(s.url, stay.token);
    assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${member.user.id}`, { token: owner.token })).status, 200);
    assert.equal((await gone.next('org')).org, org, 'told first, so the client refreshes its organisations');
    assert.equal(await gone.whenClosed(), 4004);
    assert.equal(s.app.sockets.count(member.user.id), 0);
    // later changes in the org poke the remaining member only
    await kept.next('org'); // the epoch bump from the removal
    const before = gone.messages.length;
    await push(s.url, owner.token, [op(org, 'space', uuidv7(), { name: 'After' })]);
    assert.equal((await kept.next('ops')).org, org);
    assert.equal(gone.messages.length, before, 'nothing reaches the removed member');
    kept.close();
  });

  await t.test('leaving an organisation yourself also ends your sockets', async () => {
    const inv = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: member.email, role: 'member' } });
    await call(s.url, 'POST', '/v1/invites/accept', { token: member.token, body: { token: inv.body.link.split('#')[1] } });
    const live = await connect(s.url, member.token);
    await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${member.user.id}`, { token: member.token });
    assert.equal(await live.whenClosed(), 4004);
  });

  await t.test('sign-out and session revoke close that session socket only', async () => {
    const a = await newUser(s.url, 'Two');
    const other = (await call(s.url, 'POST', '/v1/auth/login', { body: { email: a.email, password: 'correct horse battery' } })).body.token;
    const first = await connect(s.url, a.token);
    const second = await connect(s.url, other);
    const sessions = (await call(s.url, 'GET', '/v1/sessions', { token: a.token })).body.sessions;
    await call(s.url, 'DELETE', `/v1/sessions/${sessions.find((x) => !x.current).id}`, { token: a.token });
    assert.equal(await second.whenClosed(), 4003);
    assert.equal(first.closed, null);
    await call(s.url, 'POST', '/v1/auth/logout', { token: a.token });
    assert.equal(await first.whenClosed(), 4003);
  });

  await t.test('there is a cap per user: the oldest sockets give way', async () => {
    const a = await newUser(s.url, 'Many');
    const sockets = [];
    for (let i = 0; i < 3; i += 1) sockets.push(await connect(s.url, a.token));
    assert.equal(s.app.sockets.count(a.user.id), 3);
    const fourth = await connect(s.url, a.token);
    assert.equal(await sockets[0].whenClosed(), 4008);
    assert.equal(s.app.sockets.count(a.user.id), 3);
    assert.equal(sockets[1].closed, null);
    assert.equal(fourth.closed, null);
    // other users are unaffected by this user's sockets
    const b = await connect(s.url, owner.token);
    assert.equal(b.closed, null);
    for (const x of [...sockets, fourth, b]) x.close();
  });

  await t.test('the backstop sweep closes sockets whose session ended by another path', async () => {
    const a = await newUser(s.url, 'Sweep');
    const live = await connect(s.url, a.token);
    s.app.db.prepare('update sessions set revoked_at = ? where user_id = ?').run(new Date().toISOString(), a.user.id);
    assert.equal(s.app.sockets.sweep(), 1);
    assert.equal(await live.whenClosed(), 4003);
    const b = await newUser(s.url, 'Sweep2');
    const second = await connect(s.url, b.token);
    s.app.db.prepare('update users set disabled_at = ? where id = ?').run(new Date().toISOString(), b.user.id);
    assert.equal(s.app.sockets.sweep(), 1);
    assert.equal(await second.whenClosed(), 4003);
  });
});
