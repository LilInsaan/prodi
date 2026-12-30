// Caps on what one person or organisation can create: organisations per person, members, spaces and rows per organisation, and ops per
// minute per person. Every cap has an environment setting (see serversec-config.cjs); 0 turns a cap off. A refusal is a clear 4xx
// (`limit_reached`, 403, naming the limit and the setting) or, for a single op inside a push, a rejected result with the same code.
'use strict';
const { ENTITIES } = require('../../shared/registry.cjs');
const { loadRow } = require('../../shared/rows.cjs');
const { isUuid } = require('../../shared/ids.cjs');

const ROW_CACHE_MS = 10000;

function createQuotas({ db, limiter, limits, HttpError }) {
  const over = (what, max, setting) => new HttpError(403, 'limit_reached', `this server allows at most ${max} ${what} (${setting})`);

  function checkOrgCreate(userId) {
    const max = limits.maxOrgsPerUser;
    if (!max) return;
    const n = db.prepare(`select count(*) as n from members m join orgs o on o.id = m.org_id
      where m.user_id = ? and m.role = 'owner' and m.removed_at is null and o.personal = 0`).get(userId).n;
    if (Number(n) >= max) throw over('organisations per person', max, 'MAX_ORGS_PER_USER');
  }

  // Room for one more member: active members plus invites still open (an invite is a promise of a seat).
  function checkMemberRoom(orgId, { invite = false } = {}) {
    const max = limits.maxMembersPerOrg;
    if (!max) return;
    const members = Number(db.prepare('select count(*) as n from members where org_id = ? and removed_at is null').get(orgId).n);
    const open = invite ? Number(db.prepare("select count(*) as n from invites where org_id = ? and accepted_at is null and revoked_at is null and expires_at > ?").get(orgId, new Date().toISOString()).n) : 0;
    if (members + open >= max) throw over('members (including open invites) per organisation', max, 'MAX_MEMBERS_PER_ORG');
  }

  // Rows of all entity tables in one organisation, counted at most every few seconds and bumped by each create in between.
  const rowCache = new Map();
  function rowCount(orgId, nowMs = Date.now()) {
    const hit = rowCache.get(orgId);
    if (hit && nowMs - hit.at < ROW_CACHE_MS) return hit;
    let n = 0;
    for (const def of Object.values(ENTITIES)) n += Number(db.prepare(`select count(*) as n from ${def.table} where org_id = ?`).get(orgId).n);
    const fresh = { n, at: nowMs };
    rowCache.set(orgId, fresh);
    return fresh;
  }
  const spaceCount = (orgId) => Number(db.prepare('select count(*) as n from spaces where org_id = ? and deleted = 0').get(orgId).n);

  // Called for each op before it reaches the sync engine. Returns a rejected result for an op that would create too much, else null.
  // Ops that change existing rows, duplicates (retries) and ops the sync engine will refuse anyway are never held back here.
  function guardOp(op) {
    if (!op || typeof op !== 'object' || !ENTITIES[op.entity] || !isUuid(op.org) || !isUuid(op.eid) || !isUuid(op.id)) return null;
    if (!limits.maxRowsPerOrg && !limits.maxSpacesPerOrg) return null;
    if (db.prepare('select 1 from ops where id = ?').get(op.id)) return null;
    if (loadRow(db, op.entity, op.eid)) return null;
    if (!db.prepare('select 1 from members where org_id = ? and removed_at is null limit 1').get(op.org)) return null;
    const reject = (message) => ({ id: op.id, status: 'rejected', code: 'limit_reached', message });
    if (op.entity === 'space' && limits.maxSpacesPerOrg && spaceCount(op.org) >= limits.maxSpacesPerOrg) {
      return reject(`this organisation already has the most spaces the server allows (${limits.maxSpacesPerOrg}, MAX_SPACES_PER_ORG)`);
    }
    if (limits.maxRowsPerOrg) {
      const counted = rowCount(op.org);
      if (counted.n >= limits.maxRowsPerOrg) return reject(`this organisation already has the most rows the server allows (${limits.maxRowsPerOrg}, MAX_ROWS_PER_ORG)`);
      counted.n += 1;
    }
    return null;
  }

  // Counts `n` ops against the person's minute. false means over the limit: the whole push is refused with 429.
  function takeOps(userId, n) {
    if (!limits.opsPerMinute || n <= 0) return { ok: true };
    return limiter.hit(`ops:${userId}`, limits.opsPerMinute, 60000, n);
  }

  return { checkOrgCreate, checkMemberRoom, guardOp, takeOps, rowCount };
}

module.exports = { createQuotas };
