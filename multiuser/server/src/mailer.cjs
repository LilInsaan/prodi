// Mail settings and the mailer the app uses. MAIL_MODE: "log" (default; prints that a mail would go out, never the link),
// "smtp" (real delivery through SMTP_*) or "memory" (tests: messages are kept in `sent`). Sending goes through the queue
// in outbox.cjs, so callers never wait for SMTP.
'use strict';
const fs = require('node:fs');
const { createOutbox } = require('./outbox.cjs');

const truthy = (value) => ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase());

// Reads the mail settings from the environment. Throws a plain message when MAIL_MODE=smtp is not fully set.
function mailConfigFromEnv(env = process.env, publicUrl = '') {
  const mode = String(env.MAIL_MODE || 'log').trim().toLowerCase();
  if (!['log', 'smtp', 'memory'].includes(mode)) throw new Error(`MAIL_MODE must be log, smtp or memory (got "${mode}")`);
  const config = { mode, logLinks: truthy(env.MAIL_LOG_LINKS), from: String(env.MAIL_FROM || '').trim() };
  if (mode !== 'smtp') return config;
  if (!env.SMTP_HOST) throw new Error('MAIL_MODE=smtp needs SMTP_HOST');
  if (!config.from) throw new Error('MAIL_MODE=smtp needs MAIL_FROM, for example "Prodi <prodi@example.com>"');
  const secureValue = String(env.SMTP_SECURE || '').trim().toLowerCase();
  const port = Number(env.SMTP_PORT) || (['tls', 'ssl', 'true', '1', 'yes'].includes(secureValue) ? 465 : secureValue === 'none' ? 25 : 587);
  // SMTP_SECURE: tls (also ssl, true, 1) is TLS from the first byte, usually port 465; starttls is the default and upgrades
  // the connection; none is plain text, for a relay on the same machine only. Port 465 alone implies tls.
  let secure = 'starttls';
  if (['tls', 'ssl', 'true', '1', 'yes'].includes(secureValue)) secure = 'tls';
  else if (['none', 'false', '0', 'no', 'off'].includes(secureValue)) secure = 'none';
  else if (!secureValue && port === 465) secure = 'tls';
  let host = '';
  try { host = new URL(publicUrl).hostname; } catch {}
  config.smtp = {
    host: String(env.SMTP_HOST).trim(),
    port,
    secure,
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    authMethod: env.SMTP_AUTH || '',
    ehloName: env.SMTP_EHLO_NAME || (host && !/^(localhost|\[.*\]|[\d.]+)$/.test(host) ? host : 'localhost'),
    ca: env.SMTP_CA_FILE ? fs.readFileSync(env.SMTP_CA_FILE) : undefined,
    // Only for tests and throwaway relays. Certificates are checked unless this is set.
    rejectUnauthorized: !truthy(env.SMTP_ALLOW_INVALID_CERT)
  };
  if (!config.smtp.rejectUnauthorized) console.warn('SMTP_ALLOW_INVALID_CERT is on: the mail server certificate is not checked. Use it for tests only.');
  return config;
}

// db: the server database (has the outbox table). settings: the object mailConfigFromEnv returns (tests pass their own).
function createMailer(db, settings = {}) {
  const outbox = createOutbox(db, settings);
  return {
    mode: outbox.mode,
    // Messages "delivered" in memory mode: { to, subject, text, html, kind }.
    sent: outbox.sent,
    // Queues a message and returns { id, status } at once. message: { to, kind, subject, text, html, orgId, ref }.
    send: (message) => outbox.enqueue(message),
    status: outbox.status,
    recent: outbox.recent,
    start: outbox.start,
    stop: outbox.stop,
    idle: outbox.idle
  };
}

module.exports = { createMailer, mailConfigFromEnv };
