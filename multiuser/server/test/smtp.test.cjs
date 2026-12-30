'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sendMail, buildMessage, qpEncode, encodeWords, dataBlock, parseAddress, SmtpError } = require('../src/smtp.cjs');
const { startFakeSmtp, makeCert } = require('./fake-smtp.cjs');

const cert = makeCert();
const noTls = cert ? false : 'openssl is not available';

const qpDecode = (text) => Buffer.from(text.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString('utf8');
const decodeWords = (value) => value.replace(/\?=\s+(?==\?UTF-8)/g, '?=').replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, b) => Buffer.from(b, 'base64').toString('utf8'));
function parse(raw) {
  const [head, ...rest] = raw.split('\r\n\r\n');
  const headers = {};
  for (const line of head.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) { const i = line.indexOf(':'); headers[line.slice(0, i).toLowerCase()] = line.slice(i + 1).trim(); }
  return { headers, body: rest.join('\r\n\r\n') };
}
const base = { from: 'Prodi <prodi@example.test>', to: 'person@example.test', subject: 'Hello', text: 'Plain body', html: '<p>Html body</p>' };

test('the exact commands of a plain session, with headers and both parts', async (t) => {
  const smtp = await startFakeSmtp();
  t.after(() => smtp.close());
  await sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'none', ehloName: 'prodi.example.test' }, base);
  const s = smtp.sessions[0];
  assert.deepEqual(s.commands, ['EHLO prodi.example.test', 'MAIL FROM:<prodi@example.test>', 'RCPT TO:<person@example.test>', 'DATA', 'QUIT']);
  const { headers, body } = parse(s.data);
  assert.equal(headers.from, '"Prodi" <prodi@example.test>');
  assert.equal(headers.to, '<person@example.test>');
  assert.equal(headers.subject, 'Hello');
  assert.match(headers.date, /^[A-Z][a-z]{2}, \d{1,2} [A-Z][a-z]{2} \d{4} \d\d:\d\d:\d\d \+0000$/);
  assert.match(headers['message-id'], /^<[0-9a-f]{32}@example\.test>$/);
  assert.equal(headers['mime-version'], '1.0');
  assert.match(headers['content-type'], /^multipart\/alternative; boundary="[^"]+"$/);
  for (const line of s.data.split('\r\n\r\n')[0].split('\r\n')) assert.ok(line.length <= 78, line);
  const boundary = /boundary="([^"]+)"/.exec(headers['content-type'])[1];
  const parts = body.split(`--${boundary}`).slice(1, -1).map((p) => p.replace(/^\r\n/, ''));
  assert.equal(parts.length, 2);
  assert.match(parts[0], /^Content-Type: text\/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nPlain body/);
  assert.match(parts[1], /^Content-Type: text\/html; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n<p>Html body<\/p>/);
  assert.ok(body.trimEnd().endsWith(`--${boundary}--`));
});

test('the UTF-8 subject and body survive, lines stay short', async (t) => {
  const smtp = await startFakeSmtp();
  t.after(() => smtp.close());
  const subject = 'دعاك Adam إلى مساحة العمل في Prodi، تفاصيل طويلة لاختبار تقسيم الكلمات المشفرة عبر عدة أسطر';
  const text = 'مرحبا بك\nCafé ñandú çağrı ' + 'x'.repeat(200) + '\nend';
  await sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'none' }, { ...base, subject, text, html: '<p dir="rtl">مرحبا</p>' });
  const raw = smtp.sessions[0].data;
  for (const line of raw.split('\r\n')) assert.ok(line.length <= 78, `line too long: ${line.length}`);
  const { headers, body } = parse(raw);
  assert.ok(/^[\x20-\x7e]*$/.test(headers.subject), 'subject is ASCII on the wire');
  assert.equal(decodeWords(headers.subject), subject);
  const plain = body.split('\r\n\r\n')[1].split('\r\n--')[0];
  assert.equal(qpDecode(plain).replace(/\r\n/g, '\n').trimEnd(), text);
  assert.ok(/<p dir="rtl">/.test(qpDecode(body.split('Content-Type: text/html')[1])));
});

test('encoded words are at most 75 characters and never split a character', () => {
  const value = '😀'.repeat(30) + 'é'.repeat(40);
  const out = encodeWords(value);
  for (const word of out.split('\r\n ')) { assert.ok(word.length <= 75, word.length); assert.match(word, /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/); }
  assert.equal(decodeWords(out), value);
});

test('dot-stuffing: lines that start with a dot are doubled and the end marker is last', async (t) => {
  const smtp = await startFakeSmtp();
  t.after(() => smtp.close());
  const text = 'first\n.hidden line\n.\n..two dots\nlast';
  await sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'none' }, { ...base, text, html: '' });
  const s = smtp.sessions[0];
  assert.match(s.dataRaw, /\r\n\.\.hidden line\r\n\.\.\r\n\.\.\.two dots\r\n/);
  assert.equal(qpDecode(s.data.split('\r\n\r\n').slice(1).join('\r\n\r\n')).replace(/\r\n/g, '\n').trimEnd(), text, 'the receiver gets the original text back');
  assert.equal(dataBlock('a\r\n.b\r\n'), 'a\r\n..b\r\n.\r\n');
  assert.equal(dataBlock('a\r\nb'), 'a\r\nb\r\n.\r\n');
});

test('header injection through subject and recipient is impossible', async (t) => {
  const smtp = await startFakeSmtp();
  t.after(() => smtp.close());
  await sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'none' }, { ...base, subject: 'Hi\r\nBcc: attacker@example.test\r\nX-Evil: 1', html: '' });
  const { headers } = parse(smtp.sessions[0].data);
  assert.equal(headers.bcc, undefined);
  assert.equal(headers['x-evil'], undefined);
  assert.ok(headers.subject.includes('Bcc: attacker@example.test'), 'the text stays inside the subject line');
  for (const bad of ['a@example.test\r\nRCPT TO:<b@example.test>', 'a@example.test>\r\nBcc: x@example.test', 'two@example.test, other@example.test', 'no-at-sign', 'a b@example.test']) {
    await assert.rejects(sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'none' }, { ...base, to: bad }), (e) => e instanceof SmtpError && e.permanent);
  }
  assert.equal(smtp.sessions.length, 1, 'bad addresses never reach the server');
  assert.equal(parseAddress('Prodi <a@example.test>').address, 'a@example.test');
  assert.ok(!buildMessage({ ...base, subject: 'x\ny' }).includes('\ny'.replace('\n', '\r\n') + 'y\r\n'));
});

test('AUTH PLAIN and AUTH LOGIN send the credentials as the server expects', async (t) => {
  const smtp = await startFakeSmtp({ auth: { user: 'mailer', pass: 'p@ss word' } });
  t.after(() => smtp.close());
  const config = { host: '127.0.0.1', port: smtp.port, secure: 'none', user: 'mailer', pass: 'p@ss word' };
  await sendMail(config, base);
  assert.deepEqual(smtp.sessions[0].plain, { user: 'mailer', pass: 'p@ss word' });
  assert.equal(smtp.sessions[0].authed, 'mailer');
  await sendMail({ ...config, authMethod: 'LOGIN' }, base);
  assert.equal(smtp.sessions[1].authed, 'mailer');
  assert.equal(smtp.sessions[1].loginPass, 'p@ss word');
  await assert.rejects(sendMail({ ...config, pass: 'wrong' }, base), (e) => e.permanent && e.code === 535 && !e.message.includes('wrong'));
  const only = await startFakeSmtp({ auth: { user: 'u', pass: 'p' }, methods: ['LOGIN'] });
  t.after(() => only.close());
  await sendMail({ host: '127.0.0.1', port: only.port, secure: 'none', user: 'u', pass: 'p' }, base);
  assert.equal(only.sessions[0].authed, 'u', 'falls back to LOGIN when PLAIN is not offered');
});

test('STARTTLS: upgrades, asks again with EHLO, then authenticates over TLS', { skip: noTls }, async (t) => {
  const smtp = await startFakeSmtp({ mode: 'starttls', cert, auth: { user: 'u', pass: 'p' } });
  t.after(() => smtp.close());
  await sendMail({ host: 'localhost', port: smtp.port, secure: 'starttls', user: 'u', pass: 'p', ca: cert.cert, ehloName: 'prodi.example.test' }, { ...base, subject: 'Über' });
  const s = smtp.sessions[0];
  assert.deepEqual(s.commands, ['EHLO prodi.example.test', 'STARTTLS', 'EHLO prodi.example.test', 'AUTH PLAIN [credentials]', 'MAIL FROM:<prodi@example.test>', 'RCPT TO:<person@example.test>', 'DATA', 'QUIT']);
  assert.equal(s.tls, true);
  assert.equal(s.sawPasswordInPlain, false);
});

test('certificates are verified: an unknown CA and a wrong name both fail, the escape hatch is explicit', { skip: noTls }, async (t) => {
  const smtp = await startFakeSmtp({ mode: 'starttls', cert });
  const implicit = await startFakeSmtp({ mode: 'implicit', cert });
  const other = makeCert('DNS:mail.example.invalid');
  const wrongName = await startFakeSmtp({ mode: 'starttls', cert: other });
  t.after(() => Promise.all([smtp.close(), implicit.close(), wrongName.close()]));
  await assert.rejects(sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'starttls' }, base), /TLS failed/);
  await assert.rejects(sendMail({ host: '127.0.0.1', port: implicit.port, secure: 'tls' }, base), /could not connect/);
  await assert.rejects(sendMail({ host: '127.0.0.1', port: wrongName.port, secure: 'starttls', ca: other.cert }, base), /TLS failed/);
  assert.equal(smtp.messages.length, 0);
  await sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'starttls', rejectUnauthorized: false }, base);
  assert.equal(smtp.messages.length, 1);
});

test('implicit TLS on its own port', { skip: noTls }, async (t) => {
  const smtp = await startFakeSmtp({ mode: 'implicit', cert, auth: { user: 'u', pass: 'p' } });
  t.after(() => smtp.close());
  await sendMail({ host: 'localhost', port: smtp.port, secure: 'tls', user: 'u', pass: 'p', ca: cert.cert, ehloName: 'x.example.test' }, base);
  const s = smtp.sessions[0];
  assert.equal(s.tls, true);
  assert.equal(s.commands[0], 'EHLO x.example.test');
  assert.ok(!s.commands.includes('STARTTLS'));
  assert.equal(s.authed, 'u');
});

test('a server without STARTTLS is refused when TLS is required, and no password goes out in plain text', async (t) => {
  const smtp = await startFakeSmtp({ auth: { user: 'u', pass: 'p' } });
  t.after(() => smtp.close());
  await assert.rejects(sendMail({ host: '127.0.0.1', port: smtp.port, secure: 'starttls', user: 'u', pass: 'p' }, base), (e) => e.permanent && /STARTTLS/.test(e.message));
  assert.equal(smtp.sessions[0].sawPasswordInPlain, false);
  assert.equal(smtp.messages.length, 0);
});

test('failures: 4xx is temporary, 5xx is permanent, silence times out, a closed port is temporary', async (t) => {
  const busy = await startFakeSmtp({ failFirst: 1 });
  const refuse = await startFakeSmtp({ rcpt: '550 5.1.1 no such mailbox' });
  const silent = await startFakeSmtp({ hang: true });
  t.after(() => Promise.all([busy.close(), refuse.close(), silent.close()]));
  const cfg = (s) => ({ host: '127.0.0.1', port: s.port, secure: 'none', timeoutMs: 300 });
  await assert.rejects(sendMail(cfg(busy), base), (e) => !e.permanent && e.code === 451);
  await sendMail(cfg(busy), base);
  await assert.rejects(sendMail(cfg(refuse), base), (e) => e.permanent && e.code === 550 && e.message === 'smtp 550 5.1.1 no such mailbox');
  await assert.rejects(sendMail(cfg(silent), base), (e) => !e.permanent && /timed out/.test(e.message));
  const closed = await startFakeSmtp();
  const { port } = closed;
  await closed.close();
  await assert.rejects(sendMail({ host: '127.0.0.1', port, secure: 'none' }, base), (e) => !e.permanent && /could not connect/.test(e.message));
});

test('quoted-printable keeps equals signs and trailing spaces exact', () => {
  assert.equal(qpDecode(qpEncode('a=b \nc\t\n é')), 'a=b \nc\t\n é'.replace(/\n/g, '\r\n'));
  assert.equal(qpEncode('x=1'), 'x=3D1');
  assert.ok(qpEncode('word ' + 'y'.repeat(100)).split('\r\n').every((l) => l.length <= 76));
});
