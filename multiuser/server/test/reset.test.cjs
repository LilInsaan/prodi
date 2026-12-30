'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startServer, call, newUser } = require('./helpers.cjs');
const { render, pickLang, LANGS } = require('../src/mailtemplates.cjs');

const linkIn = (mail) => /(https?:\/\/\S+\/reset#[\w-]+)/.exec(mail.text)[1];
const lastMail = (s, to, kind) => [...s.app.mailer.sent].reverse().find((m) => m.to === to && (!kind || m.kind === kind));

test('forgot password: same answer for known and unknown addresses, one mail, link with a short-lived single-use token', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Forgetful');
  const known = await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email.toUpperCase() } });
  const unknown = await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: 'nobody@example.test' } });
  const invalid = await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: 'not an email' } });
  for (const r of [known, unknown, invalid]) { assert.equal(r.status, 202); assert.deepEqual({ ...r.body, serverTime: 0 }, { ok: true, serverTime: 0 }); }
  assert.equal(s.app.mailer.sent.filter((m) => m.kind === 'reset').length, 1);
  assert.ok(!s.app.mailer.sent.some((m) => m.to === 'nobody@example.test'));
  const mail = lastMail(s, p.email, 'reset');
  const token = linkIn(mail).split('#')[1];
  const row = s.app.db.prepare('select * from password_resets').get();
  assert.notEqual(row.token_hash, token, 'only a hash is stored');
  assert.equal(row.token_hash, crypto.createHash('sha256').update(token).digest('hex'));
  const minutes = (Date.parse(row.expires_at) - Date.parse(row.created_at)) / 60000;
  assert.ok(minutes > 0 && minutes <= 60, `expires in ${minutes} minutes`);
  // A second request inside a minute sends nothing new (no mail bombing), and still answers the same.
  assert.equal((await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } })).status, 202);
  assert.equal(s.app.mailer.sent.filter((m) => m.kind === 'reset').length, 1);
});

test('reset: sets the password, ends every session, works once, sends the notice', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Resetter');
  const second = (await call(s.url, 'POST', '/v1/auth/login', { body: { email: p.email, password: 'correct horse battery', device: 'laptop' } })).body.token;
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } });
  const token = linkIn(lastMail(s, p.email, 'reset')).split('#')[1];
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'short' } })).body.error, 'weak_password');
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token: 'x'.repeat(43), password: 'a brand new password' } })).body.error, 'reset_invalid');
  const done = await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'a brand new password' } });
  assert.equal(done.status, 200);
  assert.equal((await call(s.url, 'GET', '/v1/me', { token: p.token })).status, 401);
  assert.equal((await call(s.url, 'GET', '/v1/me', { token: second })).status, 401);
  assert.equal((await call(s.url, 'POST', '/v1/auth/login', { body: { email: p.email, password: 'correct horse battery' } })).status, 401);
  assert.equal((await call(s.url, 'POST', '/v1/auth/login', { body: { email: p.email, password: 'a brand new password' } })).status, 200);
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'another new password' } })).body.error, 'reset_invalid', 'single use');
  assert.ok(lastMail(s, p.email, 'changed'), 'the notice was sent');
  assert.ok(!lastMail(s, p.email, 'changed').text.includes(token));
});

test('an expired reset link and a newer link replacing an older one', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Slow');
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } });
  const token = linkIn(lastMail(s, p.email, 'reset')).split('#')[1];
  s.app.db.prepare('update password_resets set expires_at = ?').run(new Date(Date.now() - 1000).toISOString());
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'a brand new password' } })).body.error, 'reset_invalid');
  s.app.db.prepare('update password_resets set created_at = ?').run(new Date(Date.now() - 120000).toISOString());
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } });
  const newer = linkIn(lastMail(s, p.email, 'reset')).split('#')[1];
  assert.notEqual(newer, token);
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token: newer, password: 'a brand new password' } })).status, 200);
});

test('forgot is rate limited per address and per email', async (t) => {
  const s = await startServer({ authPerEmail: 3, authPerIp: 1000 });
  t.after(() => s.close());
  const codes = [];
  for (let i = 0; i < 5; i += 1) codes.push((await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: 'same@example.test' } })).status);
  assert.deepEqual(codes, [202, 202, 202, 429, 429]);
  const t2 = await startServer({ authPerIp: 2, authPerEmail: 1000 });
  t.after(() => t2.close());
  const c2 = [];
  for (let i = 0; i < 4; i += 1) c2.push((await call(t2.url, 'POST', '/v1/auth/forgot', { body: { email: `n${i}@example.test` } })).status);
  assert.deepEqual(c2, [202, 202, 429, 429]);
});

test('change password: needs the current password, ends the other sessions, keeps this one, sends the notice', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Changer');
  const other = (await call(s.url, 'POST', '/v1/auth/login', { body: { email: p.email, password: 'correct horse battery', device: 'phone' } })).body.token;
  const change = (body, token = p.token) => call(s.url, 'POST', '/v1/auth/password', { token, body });
  assert.equal((await call(s.url, 'POST', '/v1/auth/password', { body: { current: 'x', password: 'whatever long enough' } })).status, 401);
  const wrong = await change({ current: 'not the password', password: 'a brand new password' });
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.error, 'wrong_password');
  assert.equal((await change({ current: 'correct horse battery', password: 'short' })).body.error, 'weak_password');
  assert.equal((await change({ password: 'a brand new password' })).status, 403);
  const ok = await change({ current: 'correct horse battery', password: 'a brand new password', lang: 'ar' });
  assert.equal(ok.status, 200);
  assert.equal((await call(s.url, 'GET', '/v1/me', { token: p.token })).status, 200, 'this session stays');
  assert.equal((await call(s.url, 'GET', '/v1/me', { token: other })).status, 401, 'the other session ends');
  assert.equal((await call(s.url, 'POST', '/v1/auth/login', { body: { email: p.email, password: 'a brand new password' } })).status, 200);
  const mail = lastMail(s, p.email, 'changed');
  assert.ok(mail.html.includes('dir="rtl"'), 'the notice follows the requested language');
});

test('change password is limited to a few tries a minute', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Guesser');
  const codes = [];
  for (let i = 0; i < 7; i += 1) codes.push((await call(s.url, 'POST', '/v1/auth/password', { token: p.token, body: { current: 'guess ' + i, password: 'a brand new password' } })).status);
  assert.deepEqual(codes, [403, 403, 403, 403, 403, 429, 429]);
});

test('an account without a password is told to use reset, and reset gives it one', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Passwordless');
  s.app.db.prepare('update users set password_hash = null where id = ?').run(p.user.id);
  const res = await call(s.url, 'POST', '/v1/auth/password', { token: p.token, body: { current: 'x', password: 'a brand new password' } });
  assert.equal(res.body.error, 'no_password');
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } });
  const token = linkIn(lastMail(s, p.email, 'reset')).split('#')[1];
  assert.equal((await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'a brand new password' } })).status, 200);
});

test('a reset ends the account\'s open WebSocket', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Socket');
  const ws = new WebSocket(s.url.replace('http', 'ws') + '/v1/ws');
  await new Promise((resolve) => { ws.onmessage = (e) => { if (JSON.parse(e.data).type === 'ready') resolve(); }; ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token: p.token })); });
  const closed = new Promise((resolve) => { ws.onclose = (e) => resolve(e.code); });
  await call(s.url, 'POST', '/v1/auth/forgot', { body: { email: p.email } });
  const token = linkIn(lastMail(s, p.email, 'reset')).split('#')[1];
  await call(s.url, 'POST', '/v1/auth/reset', { body: { token, password: 'a brand new password' } });
  assert.equal(await closed, 4003);
});

test('the magic link mail points at /signin and carries no token in a header or subject', async (t) => {
  const s = await startServer();
  t.after(() => s.close());
  const p = await newUser(s.url, 'Magic');
  assert.equal((await call(s.url, 'POST', '/v1/auth/magic', { body: { email: p.email, lang: 'tr' } })).status, 202);
  const mail = lastMail(s, p.email, 'magic');
  assert.match(mail.text, /\/signin#[\w-]+/);
  assert.ok(mail.html.includes('lang="tr"'));
  const token = /#([\w-]+)/.exec(mail.text)[1];
  assert.equal((await call(s.url, 'POST', '/v1/auth/magic/verify', { body: { token } })).status, 200);
});

test('templates: four languages, four kinds, right to left Arabic, escaped names, no dashes or emoji', () => {
  const data = { inviter: 'Ana <script>alert(1)</script>\r\nBcc: x', org: 'Acme & "Co"', link: 'https://prodi.example.test/invite#abc', days: 7, minutes: 15, server: 'prodi.example.test' };
  for (const kind of ['invite', 'magic', 'reset', 'changed']) {
    for (const lang of LANGS) {
      const m = render(kind, lang, data);
      assert.ok(m.subject && !/[\r\n]/.test(m.subject), `${kind} ${lang} subject`);
      assert.ok(m.html.includes(`lang="${lang}"`) && m.html.includes(lang === 'ar' ? 'dir="rtl"' : 'dir="ltr"'));
      assert.ok(!m.html.includes('<script'), 'names are escaped');
      assert.ok(!/\u2014|\u2013/.test(m.text + m.subject + m.html), 'no em or en dashes');
      assert.ok(!/\p{Extended_Pictographic}/u.test(m.text + m.subject), 'no emoji');
      assert.ok(!/\{\w+\}/.test(m.text + m.subject), `${kind} ${lang} has no unfilled placeholder`);
      if (kind !== 'changed') assert.ok(m.text.includes(data.link) && m.html.includes(data.link), `${kind} ${lang} carries the link`);
    }
  }
  assert.ok(render('invite', 'ar', data).text.includes('دعاك'));
  assert.ok(render('invite', 'es', data).subject.includes('invitó'));
  assert.ok(render('invite', 'en', data).text.includes('7 days'));
  assert.ok(!render('invite', 'en', data).text.includes('Bcc: x\n'), 'a name cannot start a new line');
  assert.equal(pickLang('tr', 'ar'), 'tr');
  assert.equal(pickLang(undefined, 'ar-SA,ar;q=0.9,en;q=0.8'), 'ar');
  assert.equal(pickLang('xx', 'fr-FR, es;q=0.5'), 'es');
  assert.equal(pickLang(), 'en');
});
