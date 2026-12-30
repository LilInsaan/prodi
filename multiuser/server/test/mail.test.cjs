'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { startServer, call, newUser } = require('./helpers.cjs');
const { startFakeSmtp } = require('./fake-smtp.cjs');
const { mailConfigFromEnv } = require('../src/mailer.cjs');

const until = async (check, ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 15));
  }
};
const FAST = [20, 40, 60, 80, 100, 120, 140];
const smtpMail = (smtp, extra = {}) => ({ mail: { mode: 'smtp', from: 'Prodi <prodi@example.test>', smtp: { host: '127.0.0.1', port: smtp.port, secure: 'none', user: 'mailer', pass: 'secret-pass-123', timeoutMs: 400 }, retryDelaysMs: FAST, ...extra } });
const tokenOf = (res) => res.body.link.split('#')[1];

async function setup(t, smtpOptions, appOptions = {}, mailExtra = {}) {
  const smtp = await startFakeSmtp({ auth: { user: 'mailer', pass: 'secret-pass-123' }, ...smtpOptions });
  const s = await startServer({ ...smtpMail(smtp, mailExtra), ...appOptions });
  t.after(async () => { await s.close(); await smtp.close(); });
  const owner = await newUser(s.url, 'Founder');
  const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Studio' } })).body.org.id;
  const invite = (email, extra = {}) => call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email, role: 'member', ...extra } });
  const outbox = () => call(s.url, 'GET', `/v1/orgs/${org}/outbox`, { token: owner.token });
  return { smtp, s, owner, org, invite, outbox };
}

test('an invite answers at once with the link and a queued mail, and the mail arrives over SMTP', async (t) => {
  const { smtp, invite, outbox } = await setup(t);
  const res = await invite('new.person@example.test', { lang: 'es' });
  assert.equal(res.status, 201);
  assert.ok(res.body.link.includes('/invite#'));
  assert.equal(res.body.mail_status, 'queued');
  await until(() => smtp.messages.length === 1);
  const s = smtp.sessions[0];
  assert.equal(s.authed, 'mailer');
  assert.ok(s.commands.includes('RCPT TO:<new.person@example.test>'));
  assert.ok(s.data.includes(`${res.body.link.split('#')[0]}#`) || /=\r?\n/.test(s.data));
  const flat = s.data.replace(/=\r\n/g, '').replace(/=3D/g, '=');
  assert.ok(flat.includes(res.body.link), 'the link is in the message');
  assert.match(flat, /Content-Type: text\/html/);
  const list = await until(async () => { const o = await outbox(); return o.body.messages[0].status === 'sent' ? o : null; });
  const [row] = list.body.messages;
  assert.equal(row.kind, 'invite');
  assert.equal(row.to, 'new.person@example.test');
  assert.equal(row.attempts, 1);
  assert.equal(row.ref, res.body.invite.id);
});

test('the admin list shows no bodies, subjects or tokens, and only owners and admins can read it', async (t) => {
  const { s, owner, org, invite, outbox } = await setup(t);
  const res = await invite('listed@example.test');
  await until(async () => (await outbox()).body.messages[0].status === 'sent');
  const listing = await outbox();
  const text = JSON.stringify(listing.body);
  assert.ok(!text.includes(tokenOf(res)));
  assert.ok(!/subject|body|html|link/i.test(Object.keys(listing.body.messages[0]).join(',')));
  const member = await newUser(s.url, 'Member');
  const guest = await newUser(s.url, 'Guest');
  for (const [person, role] of [[member, 'member'], [guest, 'guest']]) {
    const inv = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: person.email, role } });
    await call(s.url, 'POST', '/v1/invites/accept', { token: person.token, body: { token: tokenOf(inv) } });
    assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/outbox`, { token: person.token })).status, 403);
  }
  const outsider = await newUser(s.url, 'Outsider');
  assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/outbox`, { token: outsider.token })).status, 404);
  assert.equal((await call(s.url, 'GET', `/v1/orgs/${org}/outbox`)).status, 401);
  const row = s.app.db.prepare('select body_text, body_html from outbox where to_addr = ?').get('listed@example.test');
  assert.deepEqual({ ...row }, { body_text: '', body_html: '' }, 'the bearer link is erased once the mail is sent');
});

test('a temporary failure is retried with growing waits until it works', async (t) => {
  const { smtp, s, invite, outbox } = await setup(t, { failFirst: 2 });
  const res = await invite('retry@example.test');
  assert.equal(res.status, 201);
  const done = await until(async () => { const o = await outbox(); return o.body.messages[0].status === 'sent' ? o : null; });
  assert.equal(done.body.messages[0].attempts, 3);
  assert.equal(smtp.messages.length, 1, 'delivered once');
  assert.equal(smtp.sessions.length, 3);
  assert.equal(s.app.db.prepare('select last_error from outbox').get().last_error, null);
});

test('a permanent refusal fails at once with a short reason and is not retried', async (t) => {
  const { smtp, invite, outbox } = await setup(t, { rcpt: '550 5.1.1 mailbox unavailable' });
  const res = await invite('nobody@example.test');
  assert.equal(res.status, 201, 'the invite itself still exists and its link still works');
  assert.ok(res.body.link);
  const failed = await until(async () => { const o = await outbox(); return o.body.messages[0].status === 'failed' ? o : null; });
  assert.equal(failed.body.messages[0].error, 'smtp 550 5.1.1 mailbox unavailable');
  assert.equal(failed.body.messages[0].attempts, 1);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(smtp.sessions.length, 1);
});

test('a server that is down is retried a few times, then reported as failed, and the password is never printed', async (t) => {
  const smtp = await startFakeSmtp();
  const port = smtp.port;
  await smtp.close();
  const logged = [];
  const originals = { log: console.log, error: console.error, warn: console.warn };
  for (const k of Object.keys(originals)) console[k] = (...a) => logged.push(a.join(' '));
  const s = await startServer({ mail: { mode: 'smtp', from: 'prodi@example.test', smtp: { host: '127.0.0.1', port, secure: 'none', user: 'mailer', pass: 'secret-pass-123', timeoutMs: 300 }, retryDelaysMs: [20, 20], maxAttempts: 3 } });
  try {
    const owner = await newUser(s.url, 'Founder');
    const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Studio' } })).body.org.id;
    const res = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'down@example.test', role: 'member' } });
    assert.equal(res.body.mail_status, 'queued');
    const failed = await until(async () => { const o = await call(s.url, 'GET', `/v1/orgs/${org}/outbox`, { token: owner.token }); return o.body.messages[0].status === 'failed' ? o : null; });
    assert.equal(failed.body.messages[0].attempts, 3);
    assert.match(failed.body.messages[0].error, /could not connect/);
    assert.ok(failed.body.messages[0].error.length <= 160);
  } finally {
    Object.assign(console, originals);
    await s.close();
  }
  const everything = logged.join('\n');
  assert.ok(!everything.includes('secret-pass-123'), 'no credentials in the log');
  assert.ok(!/#[A-Za-z0-9_-]{40,}/.test(everything), 'no bearer links in the log');
});

test('a hung mail server never holds up the request', async (t) => {
  const { invite } = await setup(t, { hang: true });
  const started = Date.now();
  const res = await invite('slow@example.test');
  assert.equal(res.status, 201);
  assert.ok(Date.now() - started < 1000);
  assert.equal(res.body.mail_status, 'queued');
});

test('the queue survives a restart', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-q-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'prodi.sqlite');
  const dead = await startFakeSmtp();
  const deadPort = dead.port;
  await dead.close();
  let first = await startServer({ dbFile: file, dataDir: dir, mail: { mode: 'smtp', from: 'prodi@example.test', smtp: { host: '127.0.0.1', port: deadPort, secure: 'none', timeoutMs: 300 }, retryDelaysMs: [3600000] } });
  const owner = await newUser(first.url, 'Founder');
  const org = (await call(first.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Studio' } })).body.org.id;
  await call(first.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'later@example.test', role: 'member' } });
  await until(() => first.app.db.prepare('select attempts from outbox').get().attempts === 1);
  await first.close();
  // An hour passes while the server is off.
  const raw = new DatabaseSync(file);
  raw.prepare('update outbox set next_attempt_at = ?').run(new Date(Date.now() - 1000).toISOString());
  raw.close();
  const smtp = await startFakeSmtp();
  t.after(() => smtp.close());
  const second = await startServer({ dbFile: file, dataDir: dir, ...smtpMail(smtp) , mail: { mode: 'smtp', from: 'prodi@example.test', smtp: { host: '127.0.0.1', port: smtp.port, secure: 'none', timeoutMs: 400 }, retryDelaysMs: FAST } });
  t.after(() => second.close());
  await until(() => smtp.messages.length === 1);
  assert.ok(smtp.sessions[0].commands.includes('RCPT TO:<later@example.test>'));
  await until(() => second.app.db.prepare('select status from outbox').get().status === 'sent');
});

test('log mode says that a mail would go out and to whom, never the link; MAIL_LOG_LINKS shows it', async (t) => {
  const run = async (mail) => {
    const lines = [];
    const original = console.log;
    console.log = (...a) => lines.push(a.join(' '));
    const s = await startServer({ mailMode: 'log', mail });
    try {
      const owner = await newUser(s.url, 'Founder');
      const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Studio' } })).body.org.id;
      const res = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'logged@example.test', role: 'member' } });
      const ob = await call(s.url, 'GET', `/v1/orgs/${org}/outbox`, { token: owner.token });
      return { res, lines: lines.join('\n'), ob };
    } finally { console.log = original; await s.close(); }
  };
  const quiet = await run({ mode: 'log' });
  assert.match(quiet.lines, /invite mail to logged@example\.test not sent/);
  assert.ok(!quiet.lines.includes(tokenOf(quiet.res)));
  assert.equal(quiet.res.body.mail_status, 'logged');
  assert.equal(quiet.ob.body.messages[0].status, 'logged');
  assert.equal(quiet.ob.body.mode, 'log');
  const loud = await run({ mode: 'log', logLinks: true });
  assert.ok(loud.lines.includes(tokenOf(loud.res)));
});

test('memory mode keeps the finished message for tests', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const owner = await newUser(s.url, 'Founder');
  const org = (await call(s.url, 'POST', '/v1/orgs', { token: owner.token, body: { name: 'Studio' } })).body.org.id;
  const res = await call(s.url, 'POST', `/v1/orgs/${org}/invites`, { token: owner.token, body: { email: 'mem@example.test', role: 'member' } });
  assert.equal(res.body.mail_status, 'sent');
  const m = s.app.mailer.sent.find((x) => x.to === 'mem@example.test');
  assert.equal(m.kind, 'invite');
  assert.ok(m.text.includes(res.body.link) && m.html.includes('<html'));
});

test('mail settings from the environment', () => {
  assert.deepEqual(mailConfigFromEnv({}), { mode: 'log', logLinks: false, from: '' });
  assert.equal(mailConfigFromEnv({ MAIL_LOG_LINKS: '1' }).logLinks, true);
  assert.throws(() => mailConfigFromEnv({ MAIL_MODE: 'sendmail' }), /MAIL_MODE must be/);
  assert.throws(() => mailConfigFromEnv({ MAIL_MODE: 'smtp', MAIL_FROM: 'a@example.test' }), /SMTP_HOST/);
  assert.throws(() => mailConfigFromEnv({ MAIL_MODE: 'smtp', SMTP_HOST: 'smtp.example.test' }), /MAIL_FROM/);
  const base = { MAIL_MODE: 'smtp', SMTP_HOST: 'smtp.example.test', MAIL_FROM: 'Prodi <prodi@example.test>' };
  const a = mailConfigFromEnv(base, 'https://prodi.example.test').smtp;
  assert.deepEqual([a.port, a.secure, a.rejectUnauthorized, a.ehloName], [587, 'starttls', true, 'prodi.example.test']);
  const b = mailConfigFromEnv({ ...base, SMTP_PORT: '465' }).smtp;
  assert.deepEqual([b.port, b.secure], [465, 'tls']);
  const c = mailConfigFromEnv({ ...base, SMTP_SECURE: 'true' }).smtp;
  assert.deepEqual([c.port, c.secure], [465, 'tls']);
  const d = mailConfigFromEnv({ ...base, SMTP_SECURE: 'none', SMTP_USER: 'u', SMTP_PASS: 'p' }, 'http://localhost:8080').smtp;
  assert.deepEqual([d.port, d.secure, d.user, d.pass, d.ehloName], [25, 'none', 'u', 'p', 'localhost']);
});
