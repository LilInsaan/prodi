// Wide checks over every route, every entity and awkward moments: who may do what, odd values, stopping in the middle of writes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { startServer, call, newUser, opMaker, push, orgWith, uuidv7 } = require('./helpers.cjs');
const { ENTITIES } = require('../../shared/registry.cjs');
const { derivedId } = require('../../shared/ids.cjs');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const statuses = (results) => results.map((r) => r.status);
const put = (url, token, org, bytes, sha = sha256(bytes)) => fetch(`${url}/v1/orgs/${org}/blobs/${sha}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: bytes });

// One of everything in a workspace, made by its owner.
async function world(url, owner, org, make) {
  const id = Object.fromEntries(['space', 'folder', 'list', 'task', 'checklist_item', 'comment', 'page', 'attachment'].map((k) => [k, uuidv7()]));
  id.assignment = derivedId('assignment', id.task, owner.user.id);
  id.watcher = derivedId('watcher', id.task, owner.user.id);
  const create = {
    space: { name: 'S' }, folder: { space_id: id.space, name: 'F' }, list: { space_id: id.space, name: 'L' },
    task: { space_id: id.space, list_id: id.list, title: 'T' }, checklist_item: { task_id: id.task, title: 'C' },
    assignment: { task_id: id.task, user_id: owner.user.id, active: true }, watcher: { task_id: id.task, user_id: owner.user.id, active: true },
    comment: { target_type: 'task', target_id: id.task, body: 'hi' }, page: { space_id: id.space, title: 'P' },
    attachment: { target_type: 'task', target_id: id.task, name: 'a.txt', size: 1, sha256: sha256('a') }
  };
  const res = await push(url, owner.token, Object.entries(create).map(([k, f]) => make(org, k, id[k], f)));
  assert.deepEqual([...new Set(statuses(res))], ['applied'], JSON.stringify(res));
  return { id, create };
}
const change = { space: { name: 'x' }, folder: { name: 'x' }, list: { name: 'x' }, task: { title: 'x' }, checklist_item: { title: 'x' }, assignment: { active: false }, watcher: { active: false }, comment: { body: 'x' }, page: { title: 'x' }, attachment: { name: 'x' } };

test('every op type: outsiders, guests, removed people and signed-out callers change nothing', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const [owner, guest, gone, outsider] = [await newUser(s.url, 'Owner'), await newUser(s.url, 'Guest'), await newUser(s.url, 'Gone'), await newUser(s.url, 'Outsider')];
  const org = await orgWith(s.url, owner, [[guest, 'guest'], [gone, 'member']]);
  const { id, create } = await world(s.url, owner, org, opMaker('own'));
  assert.equal((await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${gone.user.id}`, { token: owner.token })).status, 200);
  const before = JSON.stringify((await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: owner.token })).body.entities);
  for (const who of [guest, gone, outsider]) {
    const make = opMaker('x' + who.user.id.slice(-6));
    const fresh = (k) => (k === 'assignment' || k === 'watcher' ? derivedId(k, id.task, who.user.id) : uuidv7());
    const ops = Object.keys(create).flatMap((k) => [
      make(org, k, id[k], change[k]),
      ...('deleted' in ENTITIES[k].fields ? [make(org, k, id[k], { deleted: true })] : []),
      make(org, k, fresh(k), k === 'assignment' || k === 'watcher' ? { ...create[k], user_id: who.user.id } : create[k]),
      // The same rows named through the person's own workspace.
      make(who.personal, k, id[k], change[k]),
      make(who.personal, k, fresh(k), k === 'space' ? { name: 'mine' } : create[k])
    ]);
    const res = await push(s.url, who.token, ops);
    res.forEach((r, i) => {
      const op = ops[i];
      if (op.org === who.personal && op.entity === 'space' && op.fields.name === 'mine') return;
      assert.equal(r.status, 'rejected', `${who.user.name} ${op.entity} ${JSON.stringify(op.fields)} ${JSON.stringify(r)}`);
    });
    for (const k of Object.keys(create)) assert.notEqual((await call(s.url, 'GET', `/v1/entities/${k}/${id[k]}`, { token: who.token })).status, 200, `${who.user.name} reads ${k}`);
  }
  assert.equal(JSON.stringify((await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: owner.token })).body.entities), before);
});

test('every route: a signed-out caller, an outsider and someone removed get nothing of a workspace', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const [owner, member, gone, outsider] = [await newUser(s.url, 'Owner'), await newUser(s.url, 'Member'), await newUser(s.url, 'Gone'), await newUser(s.url, 'Outsider')];
  const org = await orgWith(s.url, owner, [[member, 'member'], [gone, 'admin']]);
  const { id } = await world(s.url, owner, org, opMaker('own'));
  const team = (await call(s.url, 'POST', `/v1/orgs/${org}/teams`, { token: owner.token, body: { name: 'T', members: [member.user.id] } })).body.team;
  const inv = (await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'new@example.test', role: 'member' } })).body.invite;
  assert.ok(team && inv);
  await put(s.url, owner.token, org, Buffer.from('a'));
  await call(s.url, 'DELETE', `/v1/orgs/${org}/members/${gone.user.id}`, { token: owner.token });
  const grant = { subject: `user:${outsider.user.id}`, subjectId: outsider.user.id, targetType: 'space', targetId: id.space, level: 'full' };
  const admin = [
    ['PATCH', `/v1/orgs/${org}/members/${member.user.id}`, { role: 'guest' }], ['DELETE', `/v1/orgs/${org}/members/${owner.user.id}`],
    ['POST', `/v1/orgs/${org}/invites`, { email: 'z@example.test', role: 'member' }], ['GET', `/v1/orgs/${org}/invites`], ['DELETE', `/v1/orgs/${org}/invites/${inv.id}`],
    ['POST', `/v1/orgs/${org}/teams`, { name: 'X', members: [] }], ['PUT', `/v1/orgs/${org}/teams/${team.id}`, { name: 'X', members: [] }], ['DELETE', `/v1/orgs/${org}/teams/${team.id}`],
    ['PATCH', `/v1/orgs/${org}`, { name: 'X' }], ['DELETE', `/v1/orgs/${org}`, { password: 'correct horse battery', name: 'Acme' }], ['POST', `/v1/orgs/${org}/transfer`, { userId: outsider.user.id }],
    ['GET', `/v1/orgs/${org}/audit`], ['GET', `/v1/orgs/${org}/outbox`]
  ];
  const any = [['GET', `/v1/orgs/${org}/directory`], ['PUT', `/v1/orgs/${org}/grants`, grant], ['GET', `/v1/orgs/${org}/snapshot`], ['GET', `/v1/sync/pull?org=${org}&since=0`],
    ['GET', `/v1/activity?org=${org}`], ['GET', `/v1/activity?target=${id.task}&org=${org}`], ['GET', `/v1/orgs/${org}/usage`]];
  for (const [who, token, routes] of [['signed out', null, [...any, ...admin]], ['outsider', outsider.token, [...any, ...admin]], ['removed', gone.token, [...any, ...admin]], ['member', member.token, admin]]) {
    for (const [method, target, body] of routes) {
      const r = await call(s.url, method, target, { token, body });
      assert.ok(r.status >= 400 && r.status < 500, `${who} ${method} ${target}: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
    }
    if (who !== 'member') assert.ok((await fetch(`${s.url}/v1/orgs/${org}/blobs/${sha256('a')}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })).status >= 400, `${who} downloads`);
    if (who !== 'member') assert.ok((await put(s.url, token || 'none', org, Buffer.from('evil'))).status >= 400, `${who} uploads`);
  }
  const dir = (await call(s.url, 'GET', `/v1/orgs/${org}/directory`, { token: owner.token })).body;
  assert.equal(dir.members.find((m) => m.id === member.user.id || m.userId === member.user.id || m.user_id === member.user.id).role, 'member');
});

test('odd values in ops are answered one by one and never stop a batch', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const org = await orgWith(s.url, owner);
  const make = opMaker('fuzz');
  const { id } = await world(s.url, owner, org, make);
  const odd = [null, true, 0, -1, 1e308, '', 'x', '\u0000', '\ud800', "'; --", [], {}, [null], { a: { b: [] } }, uuidv7(), '2026-99-99', '99:99', 'x'.repeat(5000)];
  for (const [entity, def] of Object.entries(ENTITIES)) {
    const ops = Object.keys(def.fields).flatMap((f) => odd.map((v) => make(org, entity, id[entity] || uuidv7(), { [f]: v })));
    for (let i = 0; i < ops.length; i += 100) {
      const r = await call(s.url, 'POST', '/v1/sync/push', { token: owner.token, body: { clientId: 'f', ops: ops.slice(i, i + 100) } });
      assert.equal(r.status, 200, `${entity}: ${JSON.stringify(r.body).slice(0, 200)}`);
      assert.equal(r.body.results.length, Math.min(100, ops.length - i));
    }
  }
  const base = make(org, 'task', id.task, { title: 'ok' });
  const broken = [null, 1, 'x', [], {}, ...['id', 'org', 'entity', 'eid', 'kind', 'fields', 'hlc'].flatMap((k) => [null, 1, [], {}, '__proto__', 'x'.repeat(300)].map((v) => ({ ...base, id: uuidv7(), [k]: v })))];
  const r = await call(s.url, 'POST', '/v1/sync/push', { token: owner.token, body: { clientId: 'f', ops: [...broken, base] } });
  assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 200));
  assert.equal(r.body.results.at(-1).status, 'applied');
  assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/snapshot`, { token: owner.token })).status, 200);
});

test('a date or time that does not exist is refused, so no teammate gets one', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const org = await orgWith(s.url, owner);
  const make = opMaker('dat');
  const { id } = await world(s.url, owner, org, make);
  const res = await push(s.url, owner.token, [{ due_date: '2026-99-99' }, { due_date: '2026-02-30' }, { start_date: '0000-00-00' }, { due_time: '99:99' }, { start_time: '24:00' }, { due_date: '2028-02-29', due_time: '23:59', start_time: '00:00' }].map((f) => make(org, 'task', id.task, f)));
  assert.deepEqual(statuses(res), ['rejected', 'rejected', 'rejected', 'rejected', 'rejected', 'applied']);
});

test('delete against edit: whichever order they arrive in, both servers end the same', async (t) => {
  const ends = [];
  for (const order of [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0]]) {
    const s = await startServer();
    const owner = await newUser(s.url, 'Owner');
    const org = await orgWith(s.url, owner);
    const { id } = await world(s.url, owner, org, opMaker('own'));
    const make = opMaker('dev');
    const ops = [make(org, 'task', id.task, { title: 'edit before' }), make(org, 'task', id.task, { deleted: true }), make(org, 'task', id.task, { title: 'edit after' })];
    for (const i of order) assert.equal((await push(s.url, owner.token, [ops[i]]))[0].status !== undefined, true);
    const row = s.app.db.prepare('select title, deleted from tasks where id = ?').get(id.task);
    ends.push(`${row.title}|${row.deleted}`);
    await s.close();
  }
  assert.equal(new Set(ends).size, 1, JSON.stringify(ends));
});

test('uploads that race for the last of the quota: only what fits is kept', async (t) => {
  const s = await startServer({ orgQuotaMb: 1 });
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Owner');
  const org = await orgWith(s.url, owner);
  const files = Array.from({ length: 6 }, () => crypto.randomBytes(400 * 1024));
  const codes = (await Promise.all(files.map((f) => put(s.url, owner.token, org, f)))).map((r) => r.status);
  assert.equal(codes.filter((c) => c < 300).length, 2, JSON.stringify(codes));
  assert.equal(codes.filter((c) => c === 413).length, 4, JSON.stringify(codes));
  const usage = (await call(s.url, 'GET', `/v1/orgs/${org}/usage`, { token: owner.token })).body;
  assert.equal(usage.blobBytes, 2 * 400 * 1024);
});

test('stopping in the middle of writes: a clean end, a sound database, and nothing confirmed is lost', async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-stop-'));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'index.cjs')], { env: { ...process.env, DATA_DIR: data, PORT: '0', HOST: '127.0.0.1', REGISTRATION: 'open' }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => proc.kill('SIGKILL'));
  let errors = '';
  proc.stderr.on('data', (d) => { errors += d; });
  const ended = new Promise((r) => proc.on('exit', (code, signal) => r({ code, signal })));
  const url = await new Promise((r) => { let out = ''; proc.stdout.on('data', (d) => { out += d; const m = /listening on (http\S+)/.exec(out); if (m) r(m[1]); }); });
  const owner = await newUser(url, 'Owner');
  const org = await orgWith(url, owner);
  const make = opMaker('stp');
  const { id } = await world(url, owner, org, make);
  const confirmed = [];
  let running = true;
  const writer = async () => { while (running) { const op = make(org, 'task', uuidv7(), { space_id: id.space, title: 'n' }); try { const r = await push(url, owner.token, [op]); if (r && r[0].status === 'applied') confirmed.push(op.eid); } catch { return; } } };
  const jobs = [writer(), writer(), writer()];
  for (let i = 0; i < 200 && confirmed.length < 6; i += 1) await wait(50); // on a busy Mac the first writes take a while
  for (let i = 0; i < 6; i += 1) {
    jobs.push(call(url, 'POST', '/v1/auth/login', { body: { email: owner.email, password: 'correct horse battery' } }).catch(() => {}));
    jobs.push(call(url, 'POST', '/v1/auth/register', { body: { email: `s${i}@example.test`, password: 'correct horse battery', name: 'S' } }).catch(() => {}));
    jobs.push(put(url, owner.token, org, crypto.randomBytes(3e6)).catch(() => {}));
  }
  await wait(30);
  proc.kill('SIGTERM');
  const end = await Promise.race([ended, wait(8000).then(() => 'still running')]);
  running = false;
  await Promise.all(jobs);
  assert.deepEqual(end, { code: 0, signal: null }, errors);
  assert.equal(errors.replace(/.*(ExperimentalWarning|--trace-warnings).*\n?/g, '').trim(), '', errors);
  const db = new DatabaseSync(path.join(data, 'prodi.sqlite'));
  assert.equal(db.prepare('pragma integrity_check').get().integrity_check, 'ok');
  assert.ok(confirmed.length > 5, `only ${confirmed.length} confirmed before the stop`);
  for (const eid of confirmed) assert.ok(db.prepare('select 1 from tasks where id = ?').get(eid), `confirmed task ${eid} is missing, ${confirmed.length} were confirmed`);
  db.close();
});
