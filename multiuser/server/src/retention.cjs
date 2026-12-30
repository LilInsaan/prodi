// Keeps the database from growing forever: trims the op log, activity, notifications, audit log and dead sessions and links.
//
// Op log compaction keeps the sync correct. The snapshot reads the entity tables, never the op log, so deleting old ops cannot change it.
// A device that last synced before the oldest kept op would miss changes, so each organisation records `ops_floor` (the highest
// deleted seq) and a pull whose cursor is below it is answered with `resync: true` and an epoch no client has, which makes the
// client fetch a fresh snapshot (its unsent changes are kept by the client's merge). The newest op of an organisation is never deleted,
// so a snapshot's `seq` stays meaningful. Retried pushes of an op older than the window are applied again, which is harmless: rows merge by clock.
'use strict';

const CHUNK = 2000;
const DAY = 864e5;
const tick = () => new Promise((resolve) => setImmediate(resolve));

function createMaintenance({ db, audit, retention, auditRetentionDays }) {
  const cutoffIso = (nowMs, days) => new Date(nowMs - days * DAY).toISOString();

  // Deletes in chunks and yields between them so a big first run does not freeze the server.
  async function chunked(sql, ...args) {
    let total = 0;
    for (;;) {
      const n = Number(db.prepare(sql).run(...args).changes);
      total += n;
      if (n < CHUNK) return total;
      await tick();
    }
  }

  async function compactOps(nowMs) {
    if (!retention.opsDays) return 0;
    const cutoff = cutoffIso(nowMs, retention.opsDays);
    let total = 0;
    const orgs = db.prepare('select distinct org_id from ops where received_at < ?').all(cutoff).map((r) => r.org_id);
    for (const org of orgs) {
      const latest = Number(db.prepare('select max(seq) as seq from ops where org_id = ?').get(org).seq);
      const top = db.prepare('select max(seq) as seq from ops where org_id = ? and received_at < ? and seq < ?').get(org, cutoff, latest).seq;
      if (top === null || top === undefined) continue;
      db.prepare('update orgs set ops_floor = max(ops_floor, ?) where id = ?').run(Number(top), org);
      total += await chunked('delete from ops where seq in (select seq from ops where org_id = ? and received_at < ? and seq < ? limit ' + CHUNK + ')', org, cutoff, latest);
    }
    return total;
  }

  async function run(nowMs = Date.now()) {
    const out = { ops: 0, activity: 0, notifications: 0, sessions: 0, magicLinks: 0, passwordResets: 0, invites: 0, audit: 0 };
    out.ops = await compactOps(nowMs);
    if (retention.activityDays) out.activity = await chunked(`delete from activity where id in (select id from activity where at < ? limit ${CHUNK})`, cutoffIso(nowMs, retention.activityDays));
    if (retention.notificationDays) out.notifications = await chunked(`delete from notifications where id in (select id from notifications where created_at < ? limit ${CHUNK})`, cutoffIso(nowMs, retention.notificationDays));
    // Sessions that ended (revoked, or expired) a month ago, used or expired sign-in links, and invites that ended a month ago.
    const month = cutoffIso(nowMs, 30);
    out.sessions = Number(db.prepare('delete from sessions where coalesce(revoked_at, expires_at) < ? and (revoked_at is not null or expires_at < ?)').run(month, month).changes);
    out.magicLinks = Number(db.prepare('delete from magic_links where expires_at < ?').run(cutoffIso(nowMs, 1)).changes);
    out.passwordResets = Number(db.prepare('delete from password_resets where expires_at < ?').run(cutoffIso(nowMs, 1)).changes);
    out.invites = Number(db.prepare('delete from invites where coalesce(revoked_at, accepted_at, expires_at) < ?').run(month).changes);
    out.audit = audit.prune(nowMs);
    return out;
  }

  // The floor for one organisation: a pull cursor below it needs a new snapshot.
  const floorOf = (orgId) => (db.prepare('select ops_floor from orgs where id = ?').get(orgId) || { ops_floor: 0 }).ops_floor;

  let timer = null;
  let first = null;
  let running = Promise.resolve();
  function start(intervalMs) {
    const go = () => { running = run().catch((error) => console.error('maintenance failed', error.message)); };
    first = setTimeout(go, 1000);
    first.unref();
    timer = setInterval(go, intervalMs);
    timer.unref();
  }
  const stop = () => { clearTimeout(first); clearInterval(timer); return running; };

  return { run, floorOf, start, stop };
}

module.exports = { createMaintenance };
