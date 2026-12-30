// The mail queue. Every message is a row in the `outbox` table first, so a request never waits for SMTP and a restart
// loses nothing. A worker sends due rows and retries with growing delays. A row is queued, sent, failed (with a short
// reason) or logged (log mode: nothing was delivered). The body is erased once a message is sent or has failed for good,
// because it holds a bearer link.
'use strict';
const { uuidv7 } = require('../../shared/ids.cjs');
const { sendMail, SmtpError, headerSafe } = require('./smtp.cjs');

// Wait after the 1st, 2nd, ... failed attempt: 1 minute, 5, 15, 1 hour, 3, 6, 12 (about 22 hours in all), then give up.
const DEFAULT_DELAYS_MS = [60, 300, 900, 3600, 10800, 21600, 43200].map((s) => s * 1000);
const KEEP_DAYS = 30;

function createOutbox(db, options = {}) {
  const mode = options.mode || 'log';
  const delays = options.retryDelaysMs || DEFAULT_DELAYS_MS;
  const maxAttempts = options.maxAttempts || delays.length + 1;
  const clock = options.now || (() => Date.now());
  const sent = []; // memory mode: what would have been delivered
  let timer = null;
  let running = false;
  let again = false;
  let idleWaiters = [];

  const iso = (ms) => new Date(ms).toISOString();

  // Log mode says that a mail would go out and to whom. The text (a bearer link) is printed only on request.
  function logTransport(row) {
    console.log(`[mail] ${row.kind} mail to ${row.to_addr} not sent: MAIL_MODE=log`);
    if (options.logLinks) console.log(`[mail] MAIL_LOG_LINKS is on, text follows\n${row.body_text}`);
    return { logged: true };
  }

  function memoryTransport(row) {
    sent.push({ to: row.to_addr, subject: row.subject, text: row.body_text, html: row.body_html, kind: row.kind, id: row.id });
    return {};
  }

  function smtpTransport(row) {
    return sendMail(options.smtp, { from: options.from, to: row.to_addr, subject: row.subject, text: row.body_text, html: row.body_html });
  }

  const transport = mode === 'smtp' ? smtpTransport : mode === 'memory' ? memoryTransport : logTransport;

  // Adds a message to the queue and starts the worker; returns at once. Never throws: a queue that cannot be written
  // is reported as failed so the caller can tell the admin.
  function enqueue({ to, kind, subject, text, html, orgId = null, ref = null }) {
    const id = uuidv7();
    try {
      const at = iso(clock());
      db.prepare(`insert into outbox (id, org_id, kind, ref_id, to_addr, subject, body_text, body_html, status, attempts, next_attempt_at, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?)`)
        .run(id, orgId, kind, ref, headerSafe(to).slice(0, 320), headerSafe(subject).slice(0, 300), String(text || ''), String(html || ''), at, at);
    } catch (error) {
      console.error('mail queue write failed', error.message);
      return { id: null, status: 'failed' };
    }
    kick();
    return { id, status: status(id) };
  }

  const status = (id) => {
    const row = db.prepare('select status from outbox where id = ?').get(id);
    return row ? row.status : null;
  };

  const short = (error) => headerSafe(error && error.message ? error.message : 'send failed').slice(0, 160);

  function finish(row, result, error) {
    const attempts = row.attempts + 1;
    if (!error) {
      db.prepare("update outbox set status = ?, attempts = ?, sent_at = ?, last_error = null, body_text = '', body_html = '' where id = ?")
        .run(result && result.logged ? 'logged' : 'sent', attempts, iso(clock()), row.id);
      return;
    }
    const permanent = !(error instanceof SmtpError) ? false : error.permanent;
    if (permanent || attempts >= maxAttempts) {
      db.prepare("update outbox set status = 'failed', attempts = ?, last_error = ?, body_text = '', body_html = '' where id = ?").run(attempts, short(error), row.id);
      console.error(`[mail] ${row.kind} mail to ${row.to_addr} failed: ${short(error)}`);
      return;
    }
    const wait = delays[Math.min(attempts - 1, delays.length - 1)];
    db.prepare("update outbox set attempts = ?, last_error = ?, next_attempt_at = ? where id = ?").run(attempts, short(error), iso(clock() + wait), row.id);
  }

  async function run() {
    if (running) { again = true; return; }
    running = true;
    try {
      do {
        again = false;
        const due = db.prepare("select * from outbox where status = 'queued' and next_attempt_at <= ? order by created_at limit 20").all(iso(clock()));
        for (const row of due) {
          if (stopped) break;
          let result;
          let failure = null;
          try {
            result = transport(row);
            if (result && typeof result.then === 'function') result = await result; // log and memory mode finish without waiting
          } catch (error) {
            failure = error;
          }
          finish(row, result, failure);
        }
        if (due.length === 20) again = true;
      } while (again);
    } catch (error) {
      if (!stopped) console.error('mail worker failed', error.message); // after stop() the database may already be closed
    } finally {
      running = false;
      const waiters = idleWaiters;
      idleWaiters = [];
      for (const resolve of waiters) resolve();
    }
    plan();
  }

  function kick() { run(); }

  // Wakes at the next due time; unref'd so the worker never keeps the process alive.
  function plan() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!started) return;
    const next = db.prepare("select min(next_attempt_at) as at from outbox where status = 'queued'").get();
    if (!next || !next.at) return;
    const wait = Math.min(Math.max(Date.parse(next.at) - clock(), 50), 5 * 60000);
    timer = setTimeout(kick, wait);
    timer.unref();
  }

  let started = false;
  let stopped = false;
  function start() {
    started = true;
    stopped = false;
    try { db.prepare('delete from outbox where created_at < ?').run(iso(clock() - KEEP_DAYS * 864e5)); } catch {}
    kick();
  }
  function stop() {
    started = false;
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  // Resolves when the worker has nothing running (tests).
  const idle = () => (running ? new Promise((resolve) => idleWaiters.push(resolve)) : Promise.resolve());

  // What an org admin may see: no bodies, no links.
  function recent(orgId, limit = 50) {
    return db.prepare(`select id, kind, ref_id as ref, to_addr as "to", status, attempts, last_error as error, created_at, sent_at, next_attempt_at
      from outbox where org_id = ? order by created_at desc, id desc limit ?`).all(orgId, Math.min(Math.max(Number(limit) || 50, 1), 200))
      .map((r) => ({ ...r, next_attempt_at: r.status === 'queued' ? r.next_attempt_at : null }));
  }

  return { enqueue, status, recent, start, stop, kick, idle, sent, mode };
}

module.exports = { createOutbox, DEFAULT_DELAYS_MS };
