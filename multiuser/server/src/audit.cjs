// The audit log: a table of security events (who, from where, what, to what, with what result). It is separate from `activity`,
// which records content changes. Nothing secret goes in: tokens, passwords and links are never passed, and `detail` is scrubbed anyway.
//
//   audit.record({ event: 'password.change', actor: user, ip, org, targetType: 'user', target: user.id, outcome: 'ok', detail: { sessionsRevoked: 3 } })
//
// `record` never throws: a failing audit write is logged and the request carries on. `actor` is a user object, a user id or null.
// `ip` is the address the trusted-proxy logic decided on (ctx.ip in a route handler).
'use strict';

const SECRET_KEY = /token|password|passwd|secret|authorization|cookie|key|link|hash|bearer|credential/i;
const LOOKS_LIKE_TOKEN = /^[A-Za-z0-9_\-+/=]{32,}$/;
const MAX_DETAIL = 1000;

function scrub(detail) {
  if (!detail || typeof detail !== 'object' || Array.isArray(detail)) return {};
  const out = {};
  for (const [key, value] of Object.entries(detail).slice(0, 20)) {
    if (SECRET_KEY.test(key)) continue;
    if (typeof value === 'string') out[key.slice(0, 40)] = LOOKS_LIKE_TOKEN.test(value) && !/^[0-9a-f-]{32,40}$/.test(value) ? '[redacted]' : value.slice(0, 200);
    else if (typeof value === 'number' || typeof value === 'boolean' || value === null) out[key.slice(0, 40)] = value;
  }
  const text = JSON.stringify(out);
  return text.length > MAX_DETAIL ? { truncated: true } : out;
}

function createAudit(db, { retentionDays = 365 } = {}) {
  const insert = db.prepare('insert into audit_log (at, actor_id, ip, event, org_id, target_type, target_id, outcome, detail) values (?, ?, ?, ?, ?, ?, ?, ?, ?)');

  function record({ event, actor = null, ip = null, org = null, targetType = null, target = null, outcome = 'ok', detail = {} }) {
    try {
      const actorId = actor && typeof actor === 'object' ? actor.id : actor;
      insert.run(new Date().toISOString(), actorId || null, ip ? String(ip).slice(0, 64) : null, String(event).slice(0, 60), org || null,
        targetType ? String(targetType).slice(0, 30) : null, target ? String(target).slice(0, 100) : null, String(outcome).slice(0, 20), JSON.stringify(scrub(detail)));
    } catch (error) {
      console.error('audit write failed', error.message);
    }
  }

  // A short stable stand-in for an address someone typed that has no account: lets an admin see the same address failing
  // repeatedly without the log holding strings people sometimes type into the wrong box.
  const fingerprint = (value) => require('node:crypto').createHash('sha256').update(String(value)).digest('hex').slice(0, 10);

  // Newest first. `before` is an id cursor; `org` limits to one organisation's events; `ip` is shown only to instance admins.
  function list({ org = null, before = null, limit = 50, event = null, actor = null, withIp = false } = {}) {
    const where = [];
    const args = [];
    if (org) { where.push('a.org_id = ?'); args.push(org); }
    if (before) { where.push('a.id < ?'); args.push(Number(before)); }
    if (event) { where.push('a.event like ?'); args.push(`${String(event).replace(/[%_\\]/g, '')}%`); }
    if (actor) { where.push('a.actor_id = ?'); args.push(actor); }
    const size = Math.min(200, Math.max(1, Number(limit) || 50));
    const rows = db.prepare(`select a.*, u.name as actor_name from audit_log a left join users u on u.id = a.actor_id
      ${where.length ? 'where ' + where.join(' and ') : ''} order by a.id desc limit ?`).all(...args, size + 1);
    const page = rows.slice(0, size).map((r) => ({
      id: r.id, at: r.at, actor: r.actor_id, actorName: r.actor_name || null, ...(withIp ? { ip: r.ip } : {}), event: r.event, org: r.org_id,
      targetType: r.target_type, target: r.target_id, outcome: r.outcome, detail: JSON.parse(r.detail)
    }));
    return { events: page, next: rows.length > size ? page[page.length - 1].id : null };
  }

  function prune(nowMs = Date.now()) {
    if (!retentionDays) return 0;
    const cutoff = new Date(nowMs - retentionDays * 864e5).toISOString();
    return Number(db.prepare('delete from audit_log where at < ?').run(cutoff).changes);
  }

  return { record, list, prune, fingerprint, retentionDays };
}

module.exports = { createAudit, scrub };
