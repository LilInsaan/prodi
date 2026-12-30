// Routes for operators and owners: the audit log (per organisation for owners and admins, the whole instance for instance
// admins), user management (instance admins), organisation rename, ownership transfer and delete (owners), deleting your own account.
// Registered by createApp, which hands over its helpers.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { ENTITIES } = require('../../shared/registry.cjs');
const { transaction } = require('../../shared/rows.cjs');
const { isUuid } = require('../../shared/ids.cjs');

const like = (text) => `%${String(text).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const intParam = (value, fallback, min, max) => Math.min(max, Math.max(min, Number.parseInt(value, 10) || fallback));

function registerAdmin(ctx) {
  const { route, db, audit, auth, limiter, HttpError, bad, requireRole, memberRole, sockets, blobs, pokeOrg, bumpEpoch } = ctx;
  const now = () => new Date().toISOString();

  const isInstanceAdmin = (userId) => {
    // Read from the database, not from the session object, so a revoked admin loses access at once.
    const row = db.prepare('select instance_admin from users where id = ? and disabled_at is null').get(userId);
    return Boolean(row && row.instance_admin === 1);
  };
  const requireInstanceAdmin = (user) => { if (!isInstanceAdmin(user.id)) throw new HttpError(403, 'forbidden', 'instance admins only'); };
  const activeAdmins = () => Number(db.prepare('select count(*) as n from users where instance_admin = 1 and disabled_at is null').get().n);
  const targetUser = (id) => {
    const row = isUuid(id) ? db.prepare('select * from users where id = ?').get(id) : null;
    if (!row) throw new HttpError(404, 'not_found', 'no such user');
    return row;
  };
  const guardLastAdmin = (target, what) => {
    if (target.instance_admin === 1 && !target.disabled_at && activeAdmins() <= 1) throw new HttpError(409, 'last_admin', `that is the only instance admin: make another one before you ${what}`);
  };

  // Ends every session of a user (or all but one) and closes their sockets. Other routes (password change and reset) call this too.
  function revokeSessions(userId, { except = null } = {}) {
    const done = except
      ? db.prepare('update sessions set revoked_at = ? where user_id = ? and revoked_at is null and id != ?').run(now(), userId, except)
      : db.prepare('update sessions set revoked_at = ? where user_id = ? and revoked_at is null').run(now(), userId);
    if (except) sockets.closeUserExcept(userId, except); else sockets.closeUser(userId);
    return Number(done.changes);
  }

  // Removes an organisation and everything in it, including its files. Returns the ids of its former members.
  function deleteOrgData(orgId) {
    const members = db.prepare('select user_id from members where org_id = ? and removed_at is null').all(orgId).map((r) => r.user_id);
    transaction(db, () => {
      for (const def of Object.values(ENTITIES)) db.prepare(`delete from ${def.table} where org_id = ?`).run(orgId);
      db.prepare('delete from team_members where team_id in (select id from teams where org_id = ?)').run(orgId);
      for (const table of ['teams', 'members', 'invites', 'grants', 'mentions', 'notifications', 'activity', 'ops', 'blobs']) db.prepare(`delete from ${table} where org_id = ?`).run(orgId);
      db.prepare('delete from orgs where id = ?').run(orgId);
    });
    try { fs.rmSync(path.join(blobs.root, orgId), { recursive: true, force: true }); } catch (error) { console.error('could not remove files of a deleted organisation', error.message); }
    return members;
  }

  function ownedOrgs(userId) {
    return db.prepare(`select o.id, o.name from members m join orgs o on o.id = m.org_id
      where m.user_id = ? and m.role = 'owner' and m.removed_at is null and o.personal = 0 order by o.created_at`).all(userId);
  }

  // Deletes the account. Refuses while the person owns an organisation (transfer or delete it first) and for the last instance admin.
  function deleteUser(target) {
    const owned = ownedOrgs(target.id);
    if (owned.length) throw new HttpError(409, 'owns_orgs', `transfer or delete these organisations first: ${owned.map((o) => o.name).join(', ').slice(0, 200)}`);
    guardLastAdmin(target, 'delete this account');
    const others = db.prepare('select org_id from members where user_id = ? and removed_at is null').all(target.id).map((r) => r.org_id);
    const personal = db.prepare('select id from orgs where personal = 1 and created_by = ?').all(target.id).map((r) => r.id);
    sockets.closeUser(target.id);
    transaction(db, () => {
      db.prepare('delete from sessions where user_id = ?').run(target.id);
      db.prepare('delete from team_members where user_id = ?').run(target.id);
      db.prepare('delete from notifications where user_id = ?').run(target.id);
      db.prepare("delete from grants where subject_type = 'user' and subject_id = ?").run(target.id);
      db.prepare('delete from magic_links where email = ?').run(target.email);
      db.prepare('delete from invites where email = ? and accepted_at is null').run(target.email);
      db.prepare('delete from members where user_id = ? and org_id not in (select id from orgs where personal = 1 and created_by = ?)').run(target.id, target.id);
      db.prepare('delete from users where id = ?').run(target.id);
    });
    for (const id of personal) deleteOrgData(id);
    for (const org of others) if (!personal.includes(org)) bumpEpoch(org);
  }

  // Audit log

  const page = (query) => ({
    before: query.get('before') && /^\d{1,15}$/.test(query.get('before')) ? query.get('before') : null,
    limit: query.get('limit'), event: query.get('event') ? query.get('event').slice(0, 60) : null
  });

  // Owners and admins of an organisation read its events (no addresses: those are for instance admins).
  route('GET', '/v1/orgs/:org/audit', ({ user, params, query }) => {
    requireRole(params.org, user.id, ['owner', 'admin']);
    return { body: audit.list({ org: params.org, ...page(query) }) };
  });

  route('GET', '/v1/admin/audit', ({ user, query }) => {
    requireInstanceAdmin(user);
    return { body: audit.list({ org: query.get('org') || null, actor: query.get('actor') || null, withIp: true, ...page(query) }) };
  });

  // Users (instance admins)

  const userRow = (u) => ({ id: u.id, email: u.email, name: u.name, instanceAdmin: u.instance_admin === 1, disabled: Boolean(u.disabled_at), disabledAt: u.disabled_at, createdAt: u.created_at,
    orgs: Number(u.orgs), sessions: Number(u.sessions), lastSeenAt: u.last_seen_at });

  route('GET', '/v1/admin/users', ({ user, query }) => {
    requireInstanceAdmin(user);
    const where = [];
    const args = [];
    const q = (query.get('q') || '').trim().slice(0, 100);
    if (q) { where.push("(u.email like ? escape '\\' or u.name like ? escape '\\')"); args.push(like(q), like(q)); }
    if (query.get('disabled') === '1') where.push('u.disabled_at is not null');
    const clause = where.length ? `where ${where.join(' and ')}` : '';
    const limit = intParam(query.get('limit'), 50, 1, 200);
    const offset = intParam(query.get('offset'), 0, 0, 1e9);
    const total = Number(db.prepare(`select count(*) as n from users u ${clause}`).get(...args).n);
    const rows = db.prepare(`select u.*,
      (select count(*) from members m join orgs o on o.id = m.org_id where m.user_id = u.id and m.removed_at is null and o.personal = 0) as orgs,
      (select count(*) from sessions s where s.user_id = u.id and s.revoked_at is null and s.expires_at > ?) as sessions,
      (select max(s.last_seen_at) from sessions s where s.user_id = u.id) as last_seen_at
      from users u ${clause} order by u.created_at, u.id limit ? offset ?`).all(now(), ...args, limit, offset);
    return { body: { users: rows.map(userRow), total } };
  });

  route('POST', '/v1/admin/users/:id/disable', ({ user, params, ip }) => {
    requireInstanceAdmin(user);
    const target = targetUser(params.id);
    if (target.disabled_at) return { body: { ok: true, sessionsRevoked: 0 } };
    guardLastAdmin(target, 'disable this account');
    db.prepare('update users set disabled_at = ? where id = ?').run(now(), target.id);
    const revoked = revokeSessions(target.id);
    audit.record({ event: 'user.disable', actor: user, ip, targetType: 'user', target: target.id, detail: { sessionsRevoked: revoked } });
    return { body: { ok: true, sessionsRevoked: revoked } };
  });

  route('POST', '/v1/admin/users/:id/enable', ({ user, params, ip }) => {
    requireInstanceAdmin(user);
    const target = targetUser(params.id);
    db.prepare('update users set disabled_at = null where id = ?').run(target.id);
    if (target.disabled_at) audit.record({ event: 'user.enable', actor: user, ip, targetType: 'user', target: target.id });
    return { body: { ok: true } };
  });

  route('POST', '/v1/admin/users/:id/signout', ({ user, params, ip }) => {
    requireInstanceAdmin(user);
    const target = targetUser(params.id);
    const revoked = revokeSessions(target.id);
    audit.record({ event: 'user.force_signout', actor: user, ip, targetType: 'user', target: target.id, detail: { sessionsRevoked: revoked } });
    return { body: { ok: true, sessionsRevoked: revoked } };
  });

  route('POST', '/v1/admin/users/:id/admin', ({ user, params, body, ip }) => {
    requireInstanceAdmin(user);
    if (typeof body.admin !== 'boolean') throw bad('invalid', 'admin must be true or false');
    const target = targetUser(params.id);
    if (body.admin) {
      if (target.disabled_at) throw new HttpError(409, 'disabled', 'enable this account first');
    } else if (target.instance_admin === 1) guardLastAdmin(target, 'remove its admin rights');
    db.prepare('update users set instance_admin = ? where id = ?').run(body.admin ? 1 : 0, target.id);
    if ((target.instance_admin === 1) !== body.admin) audit.record({ event: body.admin ? 'user.admin_grant' : 'user.admin_revoke', actor: user, ip, targetType: 'user', target: target.id });
    return { body: { ok: true } };
  });

  route('DELETE', '/v1/admin/users/:id', ({ user, params, ip }) => {
    requireInstanceAdmin(user);
    const target = targetUser(params.id);
    deleteUser(target);
    audit.record({ event: 'user.delete', actor: user, ip, targetType: 'user', target: target.id, detail: { self: target.id === user.id } });
    return { body: { ok: true } };
  });

  route('GET', '/v1/admin/orgs', ({ user, query }) => {
    requireInstanceAdmin(user);
    const limit = intParam(query.get('limit'), 50, 1, 200);
    const offset = intParam(query.get('offset'), 0, 0, 1e9);
    const total = Number(db.prepare('select count(*) as n from orgs where personal = 0').get().n);
    const orgs = db.prepare(`select o.id, o.name, o.created_at,
      (select u.email from members m join users u on u.id = m.user_id where m.org_id = o.id and m.role = 'owner' and m.removed_at is null limit 1) as owner,
      (select count(*) from members m where m.org_id = o.id and m.removed_at is null) as members,
      (select coalesce(sum(size), 0) from blobs b where b.org_id = o.id) as blob_bytes
      from orgs o where o.personal = 0 order by o.created_at, o.id limit ? offset ?`).all(limit, offset)
      .map((o) => ({ id: o.id, name: o.name, createdAt: o.created_at, owner: o.owner, members: Number(o.members), blobBytes: Number(o.blob_bytes) }));
    return { body: { orgs, total } };
  });

  // Your own account

  route('POST', '/v1/me/delete', async ({ user, body, ip }) => {
    if (!limiter.hit(`medelete:${user.id}`, 5).ok) throw new HttpError(429, 'rate_limited', 'too many attempts, wait a minute');
    const row = db.prepare('select * from users where id = ?').get(user.id);
    if (!await auth.verifyPasswordAsync(String(body.password || ''), row.password_hash)) {
      audit.record({ event: 'user.delete', actor: user, ip, targetType: 'user', target: user.id, outcome: 'fail', detail: { self: true, reason: 'bad_password' } });
      throw new HttpError(403, 'bad_credentials', 'the password is wrong');
    }
    deleteUser(row);
    audit.record({ event: 'user.delete', actor: user, ip, targetType: 'user', target: user.id, detail: { self: true } });
    return { body: { ok: true } };
  });

  // Organisations: rename, transfer, delete (owner only)

  const ownedOrg = (orgId, user) => {
    requireRole(orgId, user.id, ['owner']);
    const org = db.prepare('select * from orgs where id = ?').get(orgId);
    if (org.personal) throw bad('invalid', 'a personal organisation cannot be changed this way');
    return org;
  };

  route('PATCH', '/v1/orgs/:org', ({ user, params, body, ip }) => {
    const org = ownedOrg(params.org, user);
    const name = String(body.name || '').trim().slice(0, 200);
    if (!name) throw bad('invalid', 'name is required');
    db.prepare('update orgs set name = ? where id = ?').run(name, org.id);
    audit.record({ event: 'org.rename', actor: user, ip, org: org.id, targetType: 'org', target: org.id });
    pokeOrg(org.id, 'org');
    return { body: { org: { id: org.id, name, personal: false, role: 'owner' } } };
  });

  route('POST', '/v1/orgs/:org/transfer', ({ user, params, body, ip }) => {
    const org = ownedOrg(params.org, user);
    if (!isUuid(body.user) || body.user === user.id) throw bad('invalid', 'name another member');
    const role = memberRole(org.id, body.user);
    if (!role) throw bad('invalid', 'that person is not a member');
    if (role === 'guest') throw bad('invalid', 'a guest cannot own an organisation');
    transaction(db, () => {
      db.prepare("update members set role = 'owner' where org_id = ? and user_id = ?").run(org.id, body.user);
      db.prepare("update members set role = 'admin' where org_id = ? and user_id = ?").run(org.id, user.id);
    });
    audit.record({ event: 'org.transfer', actor: user, ip, org: org.id, targetType: 'user', target: body.user, detail: { from: user.id } });
    bumpEpoch(org.id);
    return { body: { ok: true } };
  });

  // DELETE has no body here, so the confirmation is the exact organisation name in the query: ?confirm=Name
  route('DELETE', '/v1/orgs/:org', ({ user, params, query, ip }) => {
    const org = ownedOrg(params.org, user);
    if (query.get('confirm') !== org.name) throw bad('confirm_required', 'repeat the organisation name in ?confirm= to delete it');
    const members = deleteOrgData(org.id);
    audit.record({ event: 'org.delete', actor: user, ip, org: org.id, targetType: 'org', target: org.id, detail: { members: members.length } });
    for (const m of members) sockets.sendTo(m, { type: 'org', org: org.id });
    return { body: { ok: true } };
  });

  return { revokeSessions, deleteOrgData, isInstanceAdmin };
}

module.exports = { registerAdmin };
