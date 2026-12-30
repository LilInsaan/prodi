// A small SMTP client with no dependencies: EHLO, STARTTLS or implicit TLS, AUTH PLAIN and LOGIN, one message with a
// text and an HTML part (UTF-8, quoted-printable), dot-stuffing, timeouts. Certificates are verified unless the config
// says otherwise. Nothing here logs: command lines carry credentials, so no transcript is ever kept.
'use strict';
const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');
const { domainToASCII } = require('node:url');

class SmtpError extends Error {
  // permanent: retrying will not help (a 5xx reply, a bad address). Anything else may work later.
  constructor(message, { permanent = false, code = null, stage = null } = {}) {
    super(message);
    this.name = 'SmtpError';
    this.permanent = permanent;
    this.code = code;
    this.stage = stage;
  }
}

const CRLF = '\r\n';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');

// Header values never carry line breaks or other control characters, so nothing a person typed can add a header.
const headerSafe = (value) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();

function rfcDate(date = new Date()) {
  return `${DAYS[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} +0000`;
}

// RFC 2047 encoded words ("=?UTF-8?B?...?=", each at most 75 characters), folded onto continuation lines.
function encodeWords(value) {
  const text = headerSafe(value);
  if (/^[\x20-\x7e]*$/.test(text) && text.length <= 72 && !text.includes('=?')) return text;
  const words = [];
  let chunk = [];
  let bytes = 0;
  const flush = () => { if (chunk.length) words.push(`=?UTF-8?B?${Buffer.from(chunk.join(''), 'utf8').toString('base64')}?=`); chunk = []; bytes = 0; };
  for (const ch of text) { // by code point, so a character is never split between two words
    const n = Buffer.byteLength(ch, 'utf8');
    if (bytes + n > 42) flush();
    chunk.push(ch);
    bytes += n;
  }
  flush();
  return words.join(CRLF + ' ');
}

// The envelope address from "name@host" or "Name <name@host>"; null when it is not a plain mailbox.
function parseAddress(value) {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f\u2028\u2029]/.test(value)) return null; // a line break is refused, never quietly removed
  const text = value.trim();
  const angle = /^(.*)<([^<>]*)>$/.exec(text);
  const addr = (angle ? angle[2] : text).trim();
  const name = angle ? angle[1].trim().replace(/^"(.*)"$/, '$1') : '';
  const at = addr.lastIndexOf('@');
  if (at < 1) return null;
  const local = addr.slice(0, at);
  const domain = domainToASCII(addr.slice(at + 1));
  if (!domain || !/^[^\s<>()[\]\\,;:"@]{1,64}$/.test(local) || !/^[A-Za-z0-9.-]{1,253}$/.test(domain) || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return null;
  return { name, address: `${local}@${domain}`, utf8: /[^\x20-\x7e]/.test(local) };
}

function mailbox({ name, address }) {
  if (!name) return `<${address}>`;
  const shown = /^[\x20-\x7e]*$/.test(name) ? `"${name.replace(/["\\]/g, '\\$&')}"` : encodeWords(name);
  return `${shown} <${address}>`;
}

// Quoted-printable (RFC 2045) of UTF-8 text with CRLF line breaks and lines of at most 76 characters.
function qpEncode(text) {
  const out = [];
  for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const bytes = Buffer.from(line, 'utf8');
    let current = '';
    bytes.forEach((b, i) => {
      const keep = (b >= 33 && b <= 126 && b !== 61) || ((b === 32 || b === 9) && i < bytes.length - 1);
      const token = keep ? String.fromCharCode(b) : `=${b.toString(16).toUpperCase().padStart(2, '0')}`;
      if (current.length + token.length > 75) { out.push(current + '='); current = ''; }
      current += token;
    });
    out.push(current);
  }
  return out.join(CRLF);
}

// The whole message as a string with CRLF line ends, no dot-stuffing yet.
function buildMessage({ from, to, subject, text, html, messageId, date, headers = {} }) {
  const sender = typeof from === 'string' ? parseAddress(from) : from;
  const rcpt = typeof to === 'string' ? parseAddress(to) : to;
  if (!sender || !rcpt) throw new SmtpError('bad address', { permanent: true, stage: 'message' });
  const boundary = `=_prodi_${crypto.randomBytes(12).toString('hex')}`;
  const id = messageId || `<${crypto.randomBytes(16).toString('hex')}@${sender.address.split('@')[1]}>`;
  const lines = [
    `Date: ${date || rfcDate()}`,
    `From: ${mailbox(sender)}`,
    `To: ${mailbox({ name: '', address: rcpt.address })}`,
    `Subject: ${encodeWords(subject)}`,
    `Message-ID: ${headerSafe(id)}`,
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated'
  ];
  for (const [key, value] of Object.entries(headers)) if (/^[A-Za-z][A-Za-z0-9-]*$/.test(key)) lines.push(`${key}: ${encodeWords(value)}`);
  const part = (type, body) => [`--${boundary}`, `Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: quoted-printable', '', qpEncode(body)].join(CRLF);
  if (html) {
    lines.push(`Content-Type: multipart/alternative;${CRLF} boundary="${boundary}"`, '', part('text/plain', text || ''), part('text/html', html), `--${boundary}--`, '');
  } else {
    lines.push('Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '', qpEncode(text || ''), '');
  }
  return lines.join(CRLF);
}

// Dot-stuffing and the end-of-data marker (RFC 5321 4.5.2).
const dataBlock = (message) => message.replace(/\r\n?|\n/g, CRLF).replace(/^\./gm, '..').replace(/(\r\n)?$/, CRLF) + '.' + CRLF;

// One reply at a time from the socket; multi-line replies ("250-...") are joined.
class Connection {
  constructor(socket, timeoutMs) {
    this.timeoutMs = timeoutMs;
    this.buffer = '';
    this.replies = [];
    this.partial = [];
    this.waiter = null;
    this.failure = null;
    this.attach(socket);
  }

  attach(socket) {
    this.socket = socket;
    this.onData = (chunk) => {
      this.buffer += chunk.toString('latin1');
      let at;
      while ((at = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, at).replace(/\r$/, '');
        this.buffer = this.buffer.slice(at + 1);
        const m = /^(\d{3})([ -]?)(.*)$/.exec(line);
        if (!m) { this.fail(new SmtpError('malformed reply from the server', { stage: 'reply' })); return; }
        this.partial.push(m[3]);
        if (m[2] !== '-') { this.replies.push({ code: Number(m[1]), lines: this.partial }); this.partial = []; this.wake(); }
      }
      if (this.buffer.length > 65536) this.fail(new SmtpError('reply too long', { stage: 'reply' }));
    };
    this.onError = (error) => this.fail(error);
    this.onClose = () => this.fail(new SmtpError('connection closed by the server', { stage: 'connection' }));
    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('close', this.onClose);
  }

  detach() {
    this.socket.removeListener('data', this.onData);
    this.socket.removeListener('error', this.onError);
    this.socket.removeListener('close', this.onClose);
  }

  fail(error) {
    if (!this.failure) this.failure = error;
    this.wake();
  }

  wake() {
    const waiter = this.waiter;
    if (!waiter) return;
    if (this.replies.length) { this.waiter = null; clearTimeout(waiter.timer); waiter.resolve(this.replies.shift()); }
    else if (this.failure) { this.waiter = null; clearTimeout(waiter.timer); waiter.reject(this.failure); }
  }

  read(stage) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiter = null;
        reject(new SmtpError(`timed out waiting for the server (${stage})`, { stage }));
      }, this.timeoutMs);
      this.waiter = { resolve, reject, timer };
      this.wake();
    });
  }

  // Sends a line (or raw data) and returns the reply; `ok` lists the reply codes that count as success.
  async command(line, ok, stage) {
    this.socket.write(line);
    return this.expect(ok, stage);
  }

  async expect(ok, stage) {
    const reply = await this.read(stage);
    if (!ok.includes(reply.code)) {
      const text = headerSafe(reply.lines.join(' ')).slice(0, 160);
      throw new SmtpError(`smtp ${reply.code} ${text}`.trim(), { permanent: reply.code >= 500, code: reply.code, stage });
    }
    return reply;
  }

  // After STARTTLS: the server must not have sent anything beyond its 220 (a known injection attack), then the
  // same socket is wrapped in TLS and certificate checks run.
  upgrade(tlsOptions) {
    if (this.buffer.length || this.replies.length) throw new SmtpError('unexpected data before TLS', { stage: 'starttls' });
    this.detach();
    return new Promise((resolve, reject) => {
      const secure = tls.connect({ ...tlsOptions, socket: this.socket });
      const timer = setTimeout(() => { secure.destroy(); reject(new SmtpError('TLS handshake timed out', { stage: 'starttls' })); }, this.timeoutMs);
      secure.once('secureConnect', () => { clearTimeout(timer); this.attach(secure); resolve(); });
      secure.once('error', (error) => { clearTimeout(timer); reject(new SmtpError(`TLS failed: ${headerSafe(error.message).slice(0, 120)}`, { stage: 'starttls' })); });
    });
  }

  close() { try { this.socket.destroy(); } catch {} }
}

const isLoopback = (host) => host === 'localhost' || host === '::1' || /^127\./.test(host);

function connect(config, timeoutMs) {
  const tlsOptions = {
    host: config.host,
    port: config.port,
    rejectUnauthorized: config.rejectUnauthorized !== false,
    ca: config.ca || undefined,
    minVersion: 'TLSv1.2'
  };
  const servername = config.servername || (net.isIP(config.host) ? undefined : config.host);
  if (servername) tlsOptions.servername = servername;
  return new Promise((resolve, reject) => {
    const socket = config.secure === 'tls' ? tls.connect(tlsOptions) : net.connect({ host: config.host, port: config.port });
    const timer = setTimeout(() => { socket.destroy(); reject(new SmtpError('timed out connecting', { stage: 'connect' })); }, timeoutMs);
    socket.once(config.secure === 'tls' ? 'secureConnect' : 'connect', () => { clearTimeout(timer); socket.removeAllListeners('error'); resolve(socket); });
    socket.once('error', (error) => { clearTimeout(timer); reject(new SmtpError(`could not connect: ${headerSafe(error.message).slice(0, 120)}`, { stage: 'connect' })); });
  });
}

const authLine = (...parts) => Buffer.from(parts.join('\u0000'), 'utf8').toString('base64');

// Sends one message. config: { host, port, secure: 'starttls' | 'tls' | 'none', user, pass, authMethod, ehloName,
// rejectUnauthorized, ca, servername, timeoutMs, totalTimeoutMs }. message: { from, to, subject, text, html }.
async function sendMail(config, message) {
  const timeoutMs = config.timeoutMs || 30000;
  const secure = config.secure || (Number(config.port) === 465 ? 'tls' : 'starttls');
  const cfg = { ...config, secure, port: Number(config.port) || (secure === 'tls' ? 465 : 587) };
  const sender = parseAddress(message.from);
  const rcpt = parseAddress(message.to);
  if (!sender) throw new SmtpError('the From address is not valid', { permanent: true, stage: 'message' });
  if (!rcpt) throw new SmtpError('the recipient address is not valid', { permanent: true, stage: 'message' });
  const raw = buildMessage({ ...message, from: sender, to: rcpt });
  const ehloName = /^[A-Za-z0-9.-]{1,253}$/.test(cfg.ehloName || '') ? cfg.ehloName : 'localhost';
  let conn = null;
  const deadline = setTimeout(() => conn && conn.close(), config.totalTimeoutMs || 120000);
  try {
    const socket = await connect(cfg, timeoutMs);
    conn = new Connection(socket, timeoutMs);
    await conn.expect([220], 'greeting');
    let extensions = new Map();
    const ehlo = async () => {
      let reply;
      try {
        reply = await conn.command(`EHLO ${ehloName}${CRLF}`, [250], 'ehlo');
      } catch (error) {
        if (error.code !== 502 && error.code !== 500 && error.code !== 501) throw error;
        reply = await conn.command(`HELO ${ehloName}${CRLF}`, [250], 'helo');
        reply = { lines: [reply.lines[0]] };
      }
      extensions = new Map();
      for (const line of reply.lines.slice(1)) {
        const [name, ...rest] = line.trim().split(/[ =]+/);
        if (name) extensions.set(name.toUpperCase(), rest.map((x) => x.toUpperCase()));
      }
    };
    await ehlo();
    const tlsOptions = {
      rejectUnauthorized: cfg.rejectUnauthorized !== false,
      ca: cfg.ca || undefined,
      minVersion: 'TLSv1.2',
      ...(cfg.servername || !net.isIP(cfg.host) ? { servername: cfg.servername || cfg.host } : {})
    };
    let encrypted = secure === 'tls';
    if (secure === 'starttls') {
      if (!extensions.has('STARTTLS')) throw new SmtpError('the server does not offer STARTTLS', { permanent: true, stage: 'starttls' });
      await conn.command(`STARTTLS${CRLF}`, [220], 'starttls');
      await conn.upgrade(tlsOptions);
      encrypted = true;
      await ehlo();
    }
    if (cfg.user) {
      if (!encrypted && !isLoopback(cfg.host)) throw new SmtpError('refusing to send a password without TLS', { permanent: true, stage: 'auth' });
      const offered = extensions.get('AUTH') || [];
      const method = cfg.authMethod ? String(cfg.authMethod).toUpperCase() : (offered.includes('PLAIN') || !offered.length ? 'PLAIN' : offered.includes('LOGIN') ? 'LOGIN' : '');
      if (!extensions.has('AUTH')) throw new SmtpError('the server does not offer authentication', { permanent: true, stage: 'auth' });
      if (method === 'PLAIN' && offered.includes('PLAIN')) {
        await conn.command(`AUTH PLAIN ${authLine('', cfg.user, cfg.pass || '')}${CRLF}`, [235], 'auth');
      } else if (method === 'LOGIN' && offered.includes('LOGIN')) {
        await conn.command(`AUTH LOGIN${CRLF}`, [334], 'auth');
        await conn.command(`${Buffer.from(cfg.user, 'utf8').toString('base64')}${CRLF}`, [334], 'auth');
        await conn.command(`${Buffer.from(cfg.pass || '', 'utf8').toString('base64')}${CRLF}`, [235], 'auth');
      } else {
        throw new SmtpError('no supported sign-in method (PLAIN or LOGIN)', { permanent: true, stage: 'auth' });
      }
    }
    const utf8 = sender.utf8 || rcpt.utf8;
    if (utf8 && !extensions.has('SMTPUTF8')) throw new SmtpError('the server cannot take this address (no SMTPUTF8)', { permanent: true, stage: 'mail' });
    await conn.command(`MAIL FROM:<${sender.address}>${utf8 ? ' SMTPUTF8' : ''}${CRLF}`, [250], 'mail');
    await conn.command(`RCPT TO:<${rcpt.address}>${CRLF}`, [250, 251], 'rcpt');
    await conn.command(`DATA${CRLF}`, [354], 'data');
    const done = await conn.command(dataBlock(raw), [250], 'data');
    // Say goodbye and wait briefly for the answer; the message is already accepted, so a failure here changes nothing.
    await Promise.race([conn.command(`QUIT${CRLF}`, [221], 'quit').catch(() => null), new Promise((resolve) => setTimeout(resolve, 1500).unref())]);
    return { response: headerSafe(done.lines.join(' ')).slice(0, 200) };
  } catch (error) {
    if (error instanceof SmtpError) throw error;
    throw new SmtpError(headerSafe(error.message).slice(0, 160) || 'smtp failed', { stage: 'unknown' });
  } finally {
    clearTimeout(deadline);
    if (conn) { conn.waiter = null; setTimeout(() => conn.close(), 200).unref(); }
  }
}

module.exports = { sendMail, buildMessage, qpEncode, encodeWords, parseAddress, dataBlock, rfcDate, SmtpError, headerSafe };
