// Bugs found in the 1.6.5 hunt: each test failed before its fix.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const { derivedId } = require('../../shared/ids.cjs');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const linkToken = (mail) => /#([\w-]+)/.exec(mail.text)[1];
const lastMail = (s, to, kind) => [...s.app.mailer.sent].reverse().find((m) => m.to === to && m.kind === kind);

// One raw request, so the path reaches the server exactly as written. Resolves with what came back.
function raw(port, text, ms = 1500) {
  return new Promise((resolve) => {
    let out = '';
    const socket = net.connect(port, '127.0.0.1', () => socket.write(text));
    socket.on('data', (d) => { out += d; });
    socket.on('error', () => resolve(out));
    socket.on('close', () => resolve(out));
    setTimeout(() => { socket.destroy(); resolve(out); }, ms).unref();
  });
}
const upgrade = (target) => `GET ${target} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\n\r\n`;

async function child(t) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-hunt-'));
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'index.cjs')], { env: { ...process.env, DATA_DIR: data, PORT: '0', HOST: '127.0.0.1', REGISTRATION: 'open' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const state = { exited: null };
  proc.on('exit', (code, signal) => { state.exited = { code, signal }; });
  t.after(() => { proc.kill('SIGKILL'); fs.rmSync(data, { recursive: true, force: true }); });
  const url = await new Promise((resolve, reject) => {
    let out = '';
    proc.stdout.on('data', (d) => { out += d; const m = /listening on (http\S+)/.exec(out); if (m) resolve(m[1]); });
    proc.on('exit', () => reject(new Error('server ended')));
  });
  return { proc, state, url, port: Number(new URL(url).port) };
}

test('a malformed address in a request never stops the server', async (t) => {
  const c = await child(t);
  for (const target of ['/v1/sessions/%zz', '//', '/v1/orgs/%E0%A4%A/snapshot']) {
    const got = await raw(c.port, `DELETE ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    await wait(50);
    assert.equal(c.state.exited, null, `${target} ended the server`);
    assert.match(got, /^HTTP\/1\.1 40[04]/, target);
  }
  await raw(c.port, upgrade('//'), 400);
  assert.equal(c.state.exited, null, 'a bad WebSocket address ended the server');
  assert.equal((await call(c.url, 'GET', '/healthz')).status, 200);
});

test('a connection reset while a WebSocket is refused does not stop the server', async (t) => {
  const c = await child(t);
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => {
      const socket = net.connect(c.port, '127.0.0.1', () => { socket.write(upgrade('/nowhere')); setImmediate(() => { socket.resetAndDestroy(); resolve(); }); });
      socket.on('error', () => {});
    });
  }
  await wait(200);
  assert.equal(c.state.exited, null);
  assert.equal((await call(c.url, 'GET', '/healthz')).status, 200);
});

test('the server stops at once even with a silent WebSocket peer that never closes its side', async (t) => {
  const c = await child(t);
  const open = () => new Promise((resolve) => { const s = net.connect({ port: c.port, host: '127.0.0.1', allowHalfOpen: true }, () => s.write(upgrade('/v1/ws'))); s.on('error', () => {}); s.once('data', () => resolve(s)); });
  const sockets = [await open(), await open()];
  const start = Date.now();
  c.proc.kill('SIGTERM');
  while (!c.state.exited && Date.now() - start < 6000) await wait(50);
  for (const s of sockets) s.destroy();
  assert.ok(c.state.exited, 'still running 6 seconds after SIGTERM');
  assert.equal(c.state.exited.code, 0);
});

test('a WebSocket the server closed is dropped and stops taking data', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const port = Number(new URL(s.url).port);
  const peer = await new Promise((resolve) => { const p = net.connect({ port, host: '127.0.0.1', allowHalfOpen: true }, () => p.write(upgrade('/v1/ws'))); p.on('error', () => {}); p.once('data', () => resolve(p)); });
  let closed = false;
  peer.on('close', () => { closed = true; });
  peer.write(Buffer.from([0x81, 0x01, 0x41])); // not masked: the server closes with 1002
  const junk = Buffer.alloc(64 * 1024);
  for (let i = 0; i < 60 && !closed; i += 1) { peer.write(junk); await wait(50); }
  peer.destroy();
  assert.ok(closed, 'the server kept reading from a socket it had closed');
});

test('names every object has are not entities or fields', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Proto');
  const op = opMaker('proto');
  const space = uuidv7();
  const results = await call(s.url, 'POST', '/v1/sync/push', { token: p.token, body: { ops: [
    op(p.personal, 'constructor', uuidv7(), { name: 'x' }), op(p.personal, 'toString', uuidv7(), {}), op(p.personal, 'space', uuidv7(), { name: 'x', constructor: null }), op(p.personal, 'space', space, { name: 'Good' })] } });
  assert.equal(results.status, 200, JSON.stringify(results.body));
  assert.deepEqual(results.body.results.map((r) => r.status), ['rejected', 'rejected', 'rejected', 'applied']);
  assert.equal((await call(s.url, 'GET', `/v1/entities/constructor/${space}`, { token: p.token })).status, 400);
});

test('an organisation id that is taken gives a clear answer', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const a = await newUser(s.url, 'Ana');
  const b = await newUser(s.url, 'Ben');
  const id = uuidv7();
  assert.equal((await call(s.url, 'POST', '/v1/orgs', { token: a.token, body: { id, name: 'Acme' } })).status, 201);
  const again = await call(s.url, 'POST', '/v1/orgs', { token: b.token, body: { id, name: 'Other' } });
  assert.equal(again.status, 409);
  assert.equal((await call(s.url, 'GET', `/v1/orgs/${id}/directory`, { token: b.token })).status, 404);
});

test('someone removed cannot come back with an older invite or their old access', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, owner);
  const invite = async (role) => (await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: ben.email, role } })).body.link.split('#')[1];
  const first = await invite('member');
  const second = await invite('member');
  assert.equal((await call(s.url, 'POST', '/v1/invites/accept', { token: ben.token, body: { token: second } })).status, 200);
  const op = opMaker('own');
  const space = uuidv7(); const list = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'list', list, { space_id: space, name: 'Payroll', private: true })]);
  await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'user', subject_id: ben.user.id, object_type: 'list', object_id: list, level: 'edit' } });
  assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${ben.user.id}`, { token: owner.token })).status, 200);
  const back = await call(s.url, 'POST', '/v1/invites/accept', { token: ben.token, body: { token: first } });
  assert.equal(back.status, 400, 'an invite sent before the removal still worked');
  assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/invites`, { token: owner.token })).body.invites.length, 0);
  // Invited again as a guest: nothing is shared until someone shares it.
  const third = await invite('guest');
  assert.equal((await call(s.url, 'POST', '/v1/invites/accept', { token: ben.token, body: { token: third } })).status, 200);
  assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: ben.token })).body.entities.list.length, 0, 'an access given before the removal came back');
});

test('an admin of one workspace cannot delete the Team access of another', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, owner, [[ben, 'member']]);
  const other = await orgWith(s.url, ben);
  const op = opMaker('own');
  const space = uuidv7(); const list = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'list', list, { space_id: space, name: 'L', private: true })]);
  const team = (await call(s.url, 'POST', `/v1/orgs/${org}/teams`, { token: owner.token, body: { name: 'Design', members: [ben.user.id] } })).body.team.id;
  await call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: 'team', subject_id: team, object_type: 'list', object_id: list, level: 'view' } });
  const del = await call(s.url, 'DELETE', `/v1/orgs/${other}/teams/${team}`, { token: ben.token });
  assert.equal(del.status, 404);
  const grants = (await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: owner.token })).body.grants;
  assert.equal(grants.length, 1, 'the other workspace lost its Team access');
});

test('a Team edit with a bad member changes nothing, and a blank name is refused', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const org = await orgWith(s.url, owner);
  const team = (await call(s.url, 'POST', `/v1/orgs/${org}/teams`, { token: owner.token, body: { name: 'Design' } })).body.team.id;
  assert.equal((await call(s.url, 'PUT', `/v1/orgs/${org}/teams/${team}`, { token: owner.token, body: { name: 'Renamed', members: [uuidv7()] } })).status, 400);
  assert.equal((await call(s.url, 'PUT', `/v1/orgs/${org}/teams/${team}`, { token: owner.token, body: { name: '   ' } })).status, 400);
  assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: owner.token })).body.teams[0].name, 'Design');
});

test('a deleted Team is not notified any more', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, owner, [[ben, 'member']]);
  const op = opMaker('own');
  const space = uuidv7(); const task = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'task', task, { space_id: space, title: 'T' })]);
  const team = (await call(s.url, 'POST', `/v1/orgs/${org}/teams`, { token: owner.token, body: { name: 'Design', members: [ben.user.id] } })).body.team.id;
  await call(s.url, 'DELETE', `/v1/orgs/${org}/teams/${team}`, { token: owner.token });
  await push(s.url, owner.token, [op(org, 'comment', uuidv7(), { target_type: 'task', target_id: task, body: `@[Design](team:${team}) look` })]);
  assert.equal((await call(s.url, 'GET', '/v1/notifications', { token: ben.token })).body.unread, 0);
});

test('a guest never gets a whole space: not after a role change, not through a Team', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, owner, [[ben, 'member']]);
  const op = opMaker('own');
  const space = uuidv7(); const list = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'list', list, { space_id: space, name: 'L' })]);
  const grant = (st, sid) => call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: owner.token, body: { subject_type: st, subject_id: sid, object_type: 'space', object_id: space, level: 'edit' } });
  assert.equal((await grant('user', ben.user.id)).status, 200);
  const team = (await call(s.url, 'POST', `/v1/orgs/${org}/teams`, { token: owner.token, body: { name: 'All', members: [ben.user.id] } })).body.team.id;
  assert.equal((await grant('team', team)).status, 200);
  await call(s.url, 'PATCH', `/v1/orgs/${org}/members/${ben.user.id}`, { token: owner.token, body: { role: 'guest' } });
  const snap = (await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: ben.token })).body.entities;
  assert.equal(snap.space.length + snap.list.length, 0);
});

test('someone with edit cannot lower or remove access above their own', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const ben = await newUser(s.url, 'Ben');
  const cat = await newUser(s.url, 'Cat');
  const org = await orgWith(s.url, owner, [[ben, 'member'], [cat, 'member']]);
  const op = opMaker('own');
  const space = uuidv7(); const list = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'list', list, { space_id: space, name: 'L', private: true })]);
  const grant = (who, sid, level) => call(s.url, 'PUT', `/v1/orgs/${org}/grants`, { token: who.token, body: { subject_type: 'user', subject_id: sid, object_type: 'list', object_id: list, level } });
  await grant(owner, ben.user.id, 'edit');
  await grant(owner, cat.user.id, 'full');
  assert.equal((await grant(ben, cat.user.id, 'view')).status, 403);
  assert.equal((await grant(ben, cat.user.id, 'none')).status, 403);
  assert.equal((await grant(cat, ben.user.id, 'view')).status, 200);
});

test('the person who attached a file cannot change it once they lost access to the task', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, owner, [[ben, 'member']]);
  const op = opMaker('own'); const bop = opMaker('ben');
  const space = uuidv7(); const list = uuidv7(); const task = uuidv7(); const file = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'list', list, { space_id: space, name: 'L' }), op(org, 'task', task, { space_id: space, list_id: list, title: 'T' })]);
  assert.equal((await push(s.url, ben.token, [bop(org, 'attachment', file, { target_type: 'task', target_id: task, name: 'a.txt' })]))[0].status, 'applied');
  await push(s.url, owner.token, [op(org, 'list', list, { private: true })]);
  const [r] = await push(s.url, ben.token, [bop(org, 'attachment', file, { name: 'changed.txt' })]);
  assert.equal(r.code, 'forbidden');
});

test('a task that has subtasks cannot become a subtask', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const op = opMaker('own');
  const org = owner.personal;
  const space = uuidv7(); const a = uuidv7(); const b = uuidv7(); const c = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'task', a, { space_id: space, title: 'A' }), op(org, 'task', b, { space_id: space, parent_id: a, title: 'B' }), op(org, 'task', c, { space_id: space, title: 'C' })]);
  assert.equal((await push(s.url, owner.token, [op(org, 'task', a, { parent_id: c })]))[0].code, 'invalid');
});

test('the Inbox shows nothing of a workspace the person was removed from', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const ben = await newUser(s.url, 'Ben');
  const org = await orgWith(s.url, owner, [[ben, 'member']]);
  const op = opMaker('own');
  const space = uuidv7(); const task = uuidv7();
  await push(s.url, owner.token, [op(org, 'space', space, { name: 'S' }), op(org, 'task', task, { space_id: space, title: 'Secret plan' }), op(org, 'assignment', derivedId('assignment', task, ben.user.id), { task_id: task, user_id: ben.user.id, active: true })]);
  assert.equal((await call(s.url, 'GET', '/v1/notifications', { token: ben.token })).body.unread, 1);
  await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${ben.user.id}`, { token: owner.token });
  const after = (await call(s.url, 'GET', '/v1/notifications', { token: ben.token })).body;
  assert.equal(after.unread, 0);
  assert.ok(!JSON.stringify(after).includes('Secret plan'));
});

test('a busy server does not use up a password reset link', async (t) => {
  const s = await startServer({ scryptQueue: 0 });
  t.after(() => { require('../src/auth.cjs').kdf.configure({ maxQueue: 200 }); return s.close(); });
  const kdf = require('../src/auth.cjs').kdf;
  kdf.configure({ maxQueue: 200 });
  const p = await newUser(s.url, 'Busy');
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } });
  const token = linkToken(lastMail(s, p.email, 'reset'));
  kdf.configure({ maxQueue: 0 });
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'a brand new password' } })).status, 503);
  kdf.configure({ maxQueue: 200 });
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'a brand new password' } })).status, 200);
});

test('two resets with one link at the same moment: one wins', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Twice');
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } });
  const token = linkToken(lastMail(s, p.email, 'reset'));
  const both = await Promise.all(['first new password', 'second new password'].map((password) => call(s.url, 'POST', '/v1/auth/reset', { body: { token, password } })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
});

test('a sign-in with the old password that finishes after a reset is refused', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const auth = require('../src/auth.cjs');
  const p = await newUser(s.url, 'Race');
  const original = auth.verifyPasswordAsync;
  t.after(() => { auth.verifyPasswordAsync = original; });
  auth.verifyPasswordAsync = async (...args) => {
    const ok = await original(...args);
    s.app.db.prepare('update users set password_hash = ? where id = ?').run(auth.hashPassword('the new password'), p.user.id); // the reset lands while scrypt runs
    return ok;
  };
  assert.equal((await call(s.url, 'POST', '/v1/auth/login', { body: { email: p.email, password: 'correct horse battery' } })).status, 401);
});

test('changing the password ends open sign-in links too', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Links');
  await call(s.url, 'POST', '/v1/auth/magic', { body: { email: p.email } });
  const token = linkToken(lastMail(s, p.email, 'magic'));
  assert.equal((await call(s.url, 'POST', '/v1/auth/password', { token: p.token, body: { current: 'correct horse battery', password: 'a brand new password' } })).status, 200);
  assert.equal((await call(s.url, 'POST', '/v1/auth/magic/verify', { body: { token } })).status, 401);
});

test('deleting an account does not let someone try passwords without end', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  await newUser(s.url, 'First');
  const p = await newUser(s.url, 'Guess');
  const codes = [];
  for (let i = 0; i < 7; i += 1) codes.push((await call(s.url, 'POST', '/v1/me/delete', { token: p.token, body: { password: `guess ${i}` } })).status);
  assert.deepEqual(codes, [403, 403, 403, 403, 403, 429, 429]);
});

test('used and expired reset links are cleaned up, live ones stay', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Clean');
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } });
  await s.app.maintain();
  assert.equal(s.app.db.prepare('select count(*) as n from password_resets').get().n, 1);
  await s.app.maintain(Date.now() + 3 * 864e5);
  assert.equal(s.app.db.prepare('select count(*) as n from password_resets').get().n, 0);
});

test('a file lost from the disk is stored again when someone uploads it again', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Heal');
  const body = Buffer.from('the bytes of a file');
  const sha = sha256(body);
  const put = () => fetch(`${s.url}/v1/orgs/${p.personal}/blobs/${sha}`, { method: 'PUT', headers: { Authorization: `Bearer ${p.token}` }, body });
  assert.equal((await put()).status, 201);
  fs.rmSync(s.app.blobs.fileOf(p.personal, sha));
  assert.ok((await put()).ok);
  assert.ok(fs.existsSync(s.app.blobs.fileOf(p.personal, sha)));
  assert.equal(s.app.blobs.usage(p.personal).blobCount, 1);
});

test('after a restore, devices that were ahead of the backup read everything again', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-hunt-restore-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const data = path.join(tmp, 'data'); const dest = path.join(tmp, 'backups'); const restored = path.join(tmp, 'restored'); const copied = path.join(tmp, 'copied');
  fs.mkdirSync(data); fs.mkdirSync(copied);
  const s = await startServer({ dataDir: data, dbFile: path.join(data, 'prodi.sqlite') });
  const p = await newUser(s.url, 'Restore');
  const op = opMaker('rs');
  const space = uuidv7();
  await push(s.url, p.token, [op(p.personal, 'space', space, { name: 'S' })]);
  const tool = path.join(__dirname, '..', '..', 'deploy', 'backup.cjs');
  execFileSync(process.execPath, [tool, 'backup', '--data', data, '--dest', dest], { stdio: 'pipe' });
  for (let i = 0; i < 5; i += 1) await push(s.url, p.token, [op(p.personal, 'space', space, { name: `S${i}` })]);
  const ahead = (await call(s.url, 'GET', `/v1/sync/pull?org=${p.personal}&since=0`, { token: p.token })).body;
  await s.close();
  const name = fs.readdirSync(path.join(dest, 'snapshots'))[0];
  execFileSync(process.execPath, [tool, 'restore', name, '--data', restored, '--dest', dest], { stdio: 'pipe' });
  fs.copyFileSync(path.join(dest, 'snapshots', name, 'prodi.sqlite'), path.join(copied, 'prodi.sqlite')); // the plain copy the README describes
  for (const dir of [restored, copied]) {
    const s2 = await startServer({ dataDir: dir, dbFile: path.join(dir, 'prodi.sqlite') });
    try {
      const page = (await call(s2.url, 'GET', `/v1/sync/pull?org=${p.personal}&since=${ahead.next}`, { token: p.token })).body;
      assert.notEqual(page.epoch, ahead.epoch, `${path.basename(dir)}: the device is not told to read everything again`);
    } finally { await s2.close(); }
  }
});
