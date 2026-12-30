'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const { derivedId } = require('../../shared/ids.cjs');
const { mentionText } = require('../../shared/mentions.cjs');

test('mentions, assignments, comments and the Inbox', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const lead = await newUser(s.url, 'Lead');
  const dev = await newUser(s.url, 'Dev');
  const qa = await newUser(s.url, 'Qa');
  const guest = await newUser(s.url, 'Visitor');
  const org = await orgWith(s.url, lead, [[dev, 'member'], [qa, 'member'], [guest, 'guest']]);
  const op = opMaker('lead');
  const devOp = opMaker('dev');
  const space = uuidv7();
  const task = uuidv7();
  await push(s.url, lead.token, [op(org, 'space', space, { name: 'Eng' }), op(org, 'task', task, { space_id: space, title: 'Fix login' })]);
  const inbox = async (who) => (await call(s.url, 'GET', '/v1/notifications', { token: who.token })).body;

  await t.test('a mention in a comment notifies the person mentioned', async () => {
    const body = `Can you check this ${mentionText('user', dev.user.id, 'Dev')}?`;
    assert.equal((await push(s.url, lead.token, [op(org, 'comment', uuidv7(), { target_type: 'task', target_id: task, body })]))[0].status, 'applied');
    const box = await inbox(dev);
    assert.equal(box.unread, 1);
    assert.equal(box.notifications[0].kind, 'mentioned');
    assert.equal(box.notifications[0].entity_id, task);
    assert.equal(box.notifications[0].actor_id, lead.user.id);
    assert.equal((await inbox(lead)).unread, 0, 'nobody is notified of their own action');
    const watcher = s.app.db.prepare('select active from watchers where id = ?').get(derivedId('watcher', task, dev.user.id));
    assert.equal(watcher.active, 1, 'the person mentioned starts watching');
  });

  await t.test('a mention in task notes, in HTML, notifies once', async () => {
    const html = `<p>Pairing with <span data-mention="user:${qa.user.id}">@Qa</span></p>`;
    await push(s.url, lead.token, [op(org, 'task', task, { notes_html: html })]);
    await push(s.url, lead.token, [op(org, 'task', task, { notes_html: html + '<p>more</p>' })]);
    const box = await inbox(qa);
    assert.equal(box.notifications.filter((n) => n.kind === 'mentioned').length, 1);
  });

  await t.test('people who cannot see the item are not notified', async () => {
    const body = `FYI ${mentionText('user', guest.user.id, 'Visitor')}`;
    await push(s.url, lead.token, [op(org, 'comment', uuidv7(), { target_type: 'task', target_id: task, body })]);
    assert.equal((await inbox(guest)).unread, 0);
  });

  await t.test('assigning notifies the assignee; a new comment notifies watchers', async () => {
    await push(s.url, lead.token, [op(org, 'assignment', derivedId('assignment', task, qa.user.id), { task_id: task, user_id: qa.user.id, active: true })]);
    const box = await inbox(qa);
    assert.ok(box.notifications.some((n) => n.kind === 'assigned' && n.entity_id === task));
    const before = (await inbox(lead)).unread;
    await push(s.url, dev.token, [devOp(org, 'comment', uuidv7(), { target_type: 'task', target_id: task, body: 'Fixed on my side' })]);
    assert.equal((await inbox(lead)).unread, before + 1, 'the creator watches and hears about the comment');
    assert.ok((await inbox(qa)).notifications.some((n) => n.kind === 'comment'));
  });

  await t.test('a Team mention reaches every Team member', async () => {
    const team = (await call(s.url, 'POST', `/v1/orgs/${org}/teams`, { token: lead.token, body: { name: 'Backend', members: [dev.user.id, qa.user.id] } })).body.team;
    const devBefore = (await inbox(dev)).notifications.filter((n) => n.kind === 'mentioned').length;
    await push(s.url, lead.token, [op(org, 'comment', uuidv7(), { target_type: 'task', target_id: task, body: `Ping ${mentionText('team', team.id, 'Backend')}` })]);
    assert.equal((await inbox(dev)).notifications.filter((n) => n.kind === 'mentioned').length, devBefore + 1);
  });

  await t.test('assigned comments notify on assign and on resolve', async () => {
    const comment = uuidv7();
    await push(s.url, lead.token, [op(org, 'comment', comment, { target_type: 'task', target_id: task, body: 'Please add a test', assignee_id: dev.user.id })]);
    assert.ok((await inbox(dev)).notifications.some((n) => n.kind === 'comment_assigned' && n.data.comment === comment));
    assert.equal((await push(s.url, dev.token, [devOp(org, 'comment', comment, { resolved_at: new Date().toISOString() })]))[0].status, 'applied');
    assert.ok((await inbox(lead)).notifications.some((n) => n.kind === 'comment_resolved'));
    assert.equal((await push(s.url, dev.token, [devOp(org, 'comment', comment, { body: 'Rewritten by someone else' })]))[0].code, 'forbidden');
  });

  await t.test('closing a watched task notifies watchers; preferences can turn a kind off', async () => {
    const qaPersonal = qa.personal;
    const qaOp = opMaker('qa');
    await push(s.url, qa.token, [qaOp(qaPersonal, 'pref', derivedId('pref', qa.user.id, 'notify'), { key: 'notify', value: { closed: false } })]);
    await push(s.url, lead.token, [op(org, 'task', task, { status: 'complete', done_at: new Date().toISOString() })]);
    assert.ok((await inbox(dev)).notifications.some((n) => n.kind === 'closed'));
    assert.ok(!(await inbox(qa)).notifications.some((n) => n.kind === 'closed'));
  });

  await t.test('marking read', async () => {
    await call(s.url, 'POST', '/v1/notifications/read', { token: dev.token, body: { all: true } });
    assert.equal((await inbox(dev)).unread, 0);
  });

  await t.test('activity history lists every change', async () => {
    const history = (await call(s.url, 'GET', `/v1/activity?type=task&id=${task}`, { token: lead.token })).body.activity;
    assert.ok(history.some((h) => h.verb === 'created' && h.entity_type === 'task'));
    assert.ok(history.some((h) => h.entity_type === 'comment'));
    assert.ok(history.some((h) => h.data.status === 'complete'));
  });
});
