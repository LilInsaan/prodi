// Test helpers: a server on a free port and a tiny HTTP client that speaks its API.
'use strict';
const { createApp } = require('../src/app.cjs');
const { uuidv7 } = require('../../shared/ids.cjs');
const { Clock } = require('../../shared/hlc.cjs');

async function startServer(options = {}) {
  const app = createApp({ registration: 'open', mailMode: 'memory', authPerIp: 1000, authPerEmail: 1000, ...options });
  const url = await app.listen(0);
  return { app, url, close: () => app.close() };
}

async function call(url, method, path, { token, body } = {}) {
  const res = await fetch(url + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json(), headers: res.headers };
}

let counter = 0;
async function newUser(url, name = 'Person') {
  counter += 1;
  const email = `${name.toLowerCase().replace(/\s+/g, '.')}.${counter}.${Date.now()}@example.test`;
  const res = await call(url, 'POST', '/v1/auth/register', { body: { email, password: 'correct horse battery', name } });
  if (res.status !== 201) throw new Error('register failed ' + JSON.stringify(res.body));
  const me = await call(url, 'GET', '/v1/me', { token: res.body.token });
  return { token: res.body.token, user: res.body.user, email, personal: me.body.orgs.find((o) => o.personal).id };
}

// Makes ops with a device clock, like a client would.
function opMaker(node) {
  const clock = new Clock(node);
  return (org, entity, eid, fields) => ({ id: uuidv7(), org, entity, eid, kind: 'set', fields, hlc: clock.now() });
}

async function push(url, token, ops) {
  const res = await call(url, 'POST', '/v1/sync/push', { token, body: { clientId: 'test', ops } });
  return res.body.results;
}

// Creates an org with the owner, invites people with roles and has them accept. Returns the org id.
async function orgWith(url, owner, others = []) {
  const res = await call(url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Acme' } });
  const org = res.body.org.id;
  for (const [person, role] of others) {
    const inv = await call(url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: person.email, role } });
    const token = inv.body.link.split('#')[1];
    const acc = await call(url, 'POST', '/v1/invites/accept', { token: person.token, body: { token } });
    if (acc.status !== 200) throw new Error('accept failed ' + JSON.stringify(acc.body));
  }
  return org;
}

module.exports = { startServer, call, newUser, opMaker, push, orgWith, uuidv7 };
