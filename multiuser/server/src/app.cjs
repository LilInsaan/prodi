// The Prodi sync server: REST for accounts, organisations, members, Teams, invites and grants; the op log (push, pull,
// snapshot); notifications and activity; and a WebSocket that pokes clients when there is something to pull.
'use strict';
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pipeline } = require('node:stream');
const { open } = require('./db.cjs');
const auth = require('./auth.cjs');
const { RateLimiter } = require('./limits.cjs');
const { createMailer } = require('./mailer.cjs');
const { render, pickLang } = require('./mailtemplates.cjs');
const { registerAccountMail } = require('./account-mail.cjs');
const { registerLanding } = require('./landing.cjs');
const { createSync, OpError } = require('./sync.cjs');
const { Access, LEVELS } = require('./perms.cjs');
const { createBlobStore, StoreError, SHA256, MB } = require('./blobs.cjs');
const ws = require('./ws.cjs');
const { createSockets } = require('./sockets.cjs');
const { createSecurity } = require('./security.cjs');
const { createAudit } = require('./audit.cjs');
const hardening = require('./serversec-config.cjs');
const { registerAdmin } = require('./admin.cjs');
const { createQuotas } = require('./quotas.cjs');
const { createMaintenance } = require('./retention.cjs');
const { uuidv7, isUuid } = require('../../shared/ids.cjs');
const { loadRow } = require('../../shared/rows.cjs');

const MAX_BODY = 2 * 1024 * 1024;
const MAX_PUSH_BODY = 8 * 1024 * 1024; // one op can hold two texts of 400,000 characters, each several bytes in JSON
const ROLES = ['owner', 'admin', 'member', 'guest'];

class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
const bad = (code, message) => new HttpError(400, code, message);

function createApp(config = {}) {
  const cfg = {
    dbFile: ':memory:', registration: 'invite', mailMode: 'log', publicUrl: 'http://localhost:8080', trustProxy: false,
    authPerIp: 10, authPerEmail: 5, perToken: 1200, tlsCert: null, tlsKey: null,
    dataDir: null, maxBlobMb: 100, orgQuotaMb: 5120, blobGraceDays: 7, blobIdleMs: 60000, gcIntervalMs: 6 * 3600 * 1000, ...config
  };
  const db = open(cfg.dbFile);
  const sec = hardening.resolve(config);
  const audit = createAudit(db, { retentionDays: sec.auditRetentionDays });
  // Where blobs live: DATA_DIR, else next to the database file; a throwaway folder for an in-memory database (tests).
  let ownedDataDir = null;
  if (!cfg.dataDir) {
    if (cfg.dbFile === ':memory:') cfg.dataDir = ownedDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-blobs-'));
    else cfg.dataDir = path.dirname(cfg.dbFile);
  }
  const maxBlobBytes = Math.floor(cfg.maxBlobMb * MB);
  const blobs = createBlobStore(db, { dataDir: cfg.dataDir, maxBlobBytes, quotaBytes: Math.floor(cfg.orgQuotaMb * MB), graceDays: cfg.blobGraceDays, idleMs: cfg.blobIdleMs });
  const limiter = new RateLimiter();
  const security = createSecurity({ tls: Boolean(cfg.tlsCert), trustProxy: cfg.trustProxy, publicUrl: cfg.publicUrl, allowedOrigins: sec.allowedOrigins });
  auth.kdf.configure({ concurrency: sec.scryptConcurrency, maxQueue: sec.scryptQueue });
  const quotas = createQuotas({ db, limiter, limits: sec.limits, HttpError });
  const maintenance = createMaintenance({ db, audit, retention: sec.retention });
  const mailer = createMailer(db, { mode: cfg.mailMode, ...(cfg.mail || {}) });
  const sockets = createSockets(db, { maxPerUser: sec.maxSocketsPerUser });
  let gcTimer = null;

  const sendTo = (userId, message) => sockets.sendTo(userId, message);
  const membersOf = (orgId) => db.prepare('select user_id from members where org_id = ? and removed_at is null').all(orgId).map((r) => r.user_id);
  const pokeOrg = (orgId, type = 'ops') => { for (const u of membersOf(orgId)) sendTo(u, { type, org: orgId }); };
  const sync = createSync(db, {
    maxBlobBytes,
    onCommit(effects) {
      for (const org of effects.orgs || []) pokeOrg(org, 'ops');
      for (const u of effects.users || []) sendTo(u, { type: 'notifications' });
    }
  });

  const routes = [];
  const route = (method, pattern, handler, opts = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler, ...opts });
  };

  function now() { return new Date().toISOString(); }

  function memberRole(orgId, userId) {
    const row = db.prepare('select role from members where org_id = ? and user_id = ? and removed_at is null').get(orgId, userId);
    return row ? row.role : null;
  }
  function requireRole(orgId, userId, allowed) {
    if (!isUuid(orgId)) throw new HttpError(404, 'not_found');
    const role = memberRole(orgId, userId);
    if (!role) throw new HttpError(404, 'not_found', 'organisation not found');
    if (!allowed.includes(role)) throw new HttpError(403, 'forbidden');
    return role;
  }
  const bumpEpoch = (orgId) => { sync.bumpEpoch(orgId); pokeOrg(orgId, 'org'); };

  function createUser(email, password, name, passwordHash = null) {
    const id = uuidv7();
    const first = !db.prepare('select 1 from users limit 1').get();
    db.prepare('insert into users (id, email, name, password_hash, instance_admin, created_at) values (?, ?, ?, ?, ?, ?)')
      .run(id, email, name, passwordHash || (password ? auth.hashPassword(password) : null), first ? 1 : 0, now());
    const org = uuidv7();
    db.prepare('insert into orgs (id, name, personal, created_by, created_at) values (?, ?, 1, ?, ?)').run(org, 'Personal', id, now());
    db.prepare("insert into members (org_id, user_id, role, joined_at) values (?, ?, 'owner', ?)").run(org, id, now());
    return id;
  }

  function findInvite(token) {
    const row = db.prepare('select * from invites where token_hash = ?').get(auth.hashToken(token));
    if (!row || row.accepted_at || row.revoked_at || Date.parse(row.expires_at) < Date.now()) throw bad('invite_invalid', 'this invite is no longer valid');
    return row;
  }

  // Joins the org with the invited role. Someone who is already a member keeps their role: an invite never changes it.
  // Returns the role the person has afterwards.
  function acceptInvite(invite, userId) {
    const current = memberRole(invite.org_id, userId);
    if (current) {
      db.prepare('update invites set accepted_at = ? where id = ?').run(now(), invite.id);
      return current;
    }
    db.prepare(`insert into members (org_id, user_id, role, joined_at) values (?, ?, ?, ?)
      on conflict (org_id, user_id) do update set role = excluded.role, removed_at = null, joined_at = excluded.joined_at`)
      .run(invite.org_id, userId, invite.role, now());
    db.prepare('update invites set accepted_at = ? where id = ?').run(now(), invite.id);
    bumpEpoch(invite.org_id);
    return invite.role;
  }

  const userView = (u) => ({ id: u.id, email: u.email, name: u.name });

  // Accounts

  route('POST', '/v1/auth/register', async ({ body, ip }) => {
    const email = auth.normalEmail(body.email);
    const name = String(body.name || '').trim().slice(0, 200);
    if (!auth.validEmail(email)) throw bad('invalid', 'email is not valid');
    if (typeof body.password !== 'string' || body.password.length < 10 || body.password.length > 200) throw bad('weak_password', 'use at least 10 characters');
    if (!name) throw bad('invalid', 'name is required');
    // Everything that decides whether this sign-up may go ahead. It runs before hashing (cheap refusals first) and again after, because
    // hashing lets other requests run: two sign-ups for one address, or two for the first account of a fresh server, must not both pass.
    const gate = () => {
      const anyUser = db.prepare('select 1 from users limit 1').get();
      const invite = body.invite ? findInvite(body.invite) : null;
      if (anyUser && cfg.registration !== 'open' && !invite) throw new HttpError(403, 'invite_required', 'sign-up needs an invite');
      if (invite && invite.email !== email) throw new HttpError(403, 'invite_email', 'this invite is for another email address');
      const exists = Boolean(db.prepare('select 1 from users where email = ?').get(email));
      // Someone holding an invite for this address already knows it, so they are told to sign in.
      if (exists && invite) throw new HttpError(409, 'exists', 'an account with this email exists: sign in, then accept the invite');
      return { invite, exists };
    };
    // With open sign-up and no invite the answer must not depend on whether the address has an account: same status and shape as a
    // success, a notice goes to the real owner, and the token is a decoy that is not stored. See README, "Registration and enumeration".
    const duplicate = () => {
      const notify = limiter.hit(`dup-notice:${email}`, 1, 3600000).ok; // one notice an hour per address, so this cannot be used to spam someone
      audit.record({ event: 'auth.register', ip, outcome: 'duplicate', detail: { notified: notify } });
      if (notify) {
        mailer.send({ to: email, kind: 'notice', subject: 'Someone tried to sign up to Prodi with your address',
          text: `Someone tried to create a Prodi account with this email address, but you already have one.\nIf that was you, sign in at ${cfg.publicUrl} instead.\nIf it was not, you can ignore this message: nothing changed.` });
      }
      return { status: 201, body: { token: auth.newToken(), user: { id: uuidv7(), email, name } } };
    };
    let state = gate();
    const hash = await auth.hashPasswordAsync(body.password); // for a duplicate too: the same work, so timing says nothing either
    if (state.exists) return duplicate();
    state = gate();
    if (state.exists) return duplicate();
    const { invite } = state;
    if (invite) quotas.checkMemberRoom(invite.org_id);
    const userId = createUser(email, null, name, hash);
    audit.record({ event: 'auth.register', actor: userId, ip, outcome: 'ok', detail: { invite: Boolean(invite) } });
    if (invite) { acceptInvite(invite, userId); audit.record({ event: 'invite.accept', actor: userId, ip, org: invite.org_id, targetType: 'invite', target: invite.id }); }
    const token = auth.createSession(db, userId, body.device);
    return { status: 201, body: { token, user: userView(db.prepare('select * from users where id = ?').get(userId)) } };
  }, { public: true, authLimited: true });

  route('POST', '/v1/auth/login', async ({ body, ip }) => {
    const email = auth.normalEmail(body.email);
    const user = db.prepare('select * from users where email = ? and disabled_at is null').get(email);
    let ok = await auth.verifyPasswordAsync(String(body.password || ''), user && user.password_hash);
    // Checking takes a moment: the password may have been reset, or the account closed, meanwhile. That ended every session, so none starts here.
    if (ok) ok = Boolean(db.prepare('select 1 from users where id = ? and password_hash = ? and disabled_at is null').get(user.id, user.password_hash));
    if (!user || !ok) {
      audit.record({ event: 'auth.login', actor: user ? user.id : null, ip, outcome: 'fail', detail: user ? {} : { unknownEmail: audit.fingerprint(email) } });
      throw new HttpError(401, 'bad_credentials', 'email or password is wrong');
    }
    audit.record({ event: 'auth.login', actor: user.id, ip, detail: { device: String(body.device || '').slice(0, 80) } });
    return { body: { token: auth.createSession(db, user.id, body.device), user: userView(user) } };
  }, { public: true, authLimited: true, emailLimit: 'failures' });

  route('POST', '/v1/auth/magic', ({ req, body, ip }) => {
    const email = auth.normalEmail(body.email);
    const user = auth.validEmail(email) && db.prepare('select id from users where email = ? and disabled_at is null').get(email);
    if (user) {
      audit.record({ event: 'auth.magic_request', actor: user.id, ip });
      const token = auth.newToken();
      db.prepare('insert into magic_links (token_hash, email, expires_at) values (?, ?, ?)').run(auth.hashToken(token), email, new Date(Date.now() + 15 * 60000).toISOString());
      mailer.send({ to: email, kind: 'magic', ...render('magic', pickLang(body.lang, req.headers['accept-language']), { link: `${cfg.publicUrl}/signin#${token}`, minutes: 15 }) });
    }
    return { status: 202, body: { ok: true } };
  }, { public: true, authLimited: true, emailLimit: 'requests' });

  route('POST', '/v1/auth/magic/verify', ({ body, ip }) => {
    const row = db.prepare('select * from magic_links where token_hash = ?').get(auth.hashToken(body.token));
    if (!row || row.used_at || Date.parse(row.expires_at) < Date.now()) {
      audit.record({ event: 'auth.magic_verify', ip, outcome: 'fail' });
      throw new HttpError(401, 'link_invalid', 'this link is no longer valid');
    }
    db.prepare('update magic_links set used_at = ? where token_hash = ?').run(now(), row.token_hash);
    const user = db.prepare('select * from users where email = ? and disabled_at is null').get(row.email);
    if (!user) throw new HttpError(401, 'link_invalid');
    audit.record({ event: 'auth.magic_verify', actor: user.id, ip });
    return { body: { token: auth.createSession(db, user.id, body.device), user: userView(user) } };
  }, { public: true, authLimited: true });

  route('POST', '/v1/auth/logout', ({ user, ip }) => {
    db.prepare('update sessions set revoked_at = ? where id = ?').run(now(), user.sessionId);
    audit.record({ event: 'auth.logout', actor: user, ip });
    sockets.closeSession(user.id, user.sessionId);
    return { body: { ok: true } };
  });

  registerAccountMail({
    route, db, auth, mailer, limiter, cfg, HttpError, bad, requireRole, audit,
    dropSockets: (userId) => sockets.closeUser(userId)
  });
  registerLanding(route);

  route('GET', '/v1/me', ({ user }) => {
    const orgs = db.prepare('select o.id, o.name, o.personal, m.role from members m join orgs o on o.id = m.org_id where m.user_id = ? and m.removed_at is null order by o.personal desc, o.created_at')
      .all(user.id).map((o) => ({ ...o, personal: Boolean(o.personal) }));
    return { body: { user: userView(user), orgs } };
  });

  route('GET', '/v1/sessions', ({ user }) => ({
    body: { sessions: db.prepare('select id, device, created_at, last_seen_at from sessions where user_id = ? and revoked_at is null order by last_seen_at desc').all(user.id).map((s) => ({ ...s, current: s.id === user.sessionId })) }
  }));

  route('DELETE', '/v1/sessions/:id', ({ user, params, ip }) => {
    const done = db.prepare('update sessions set revoked_at = ? where id = ? and user_id = ? and revoked_at is null').run(now(), params.id, user.id);
    if (done.changes) { audit.record({ event: 'session.revoke', actor: user, ip, targetType: 'session', target: params.id }); sockets.closeSession(user.id, params.id); }
    return { body: { ok: true } };
  });

  // Organisations, members, Teams, invites, grants

  route('POST', '/v1/orgs', ({ user, body, ip }) => {
    const name = String(body.name || '').trim().slice(0, 200);
    if (!name) throw bad('invalid', 'name is required');
    quotas.checkOrgCreate(user.id);
    const id = isUuid(body.id) ? body.id : uuidv7();
    if (db.prepare('select 1 from orgs where id = ?').get(id)) throw new HttpError(409, 'exists', 'an organisation with this id exists');
    db.prepare('insert into orgs (id, name, personal, created_by, created_at) values (?, ?, 0, ?, ?)').run(id, name, user.id, now());
    db.prepare("insert into members (org_id, user_id, role, joined_at) values (?, ?, 'owner', ?)").run(id, user.id, now());
    audit.record({ event: 'org.create', actor: user, ip, org: id, targetType: 'org', target: id });
    return { status: 201, body: { org: { id, name, personal: false, role: 'owner' } } };
  });

  route('GET', '/v1/orgs/:org/directory', ({ user, params }) => {
    const role = requireRole(params.org, user.id, ROLES);
    const members = db.prepare('select u.id, u.name, u.email, m.role from members m join users u on u.id = m.user_id where m.org_id = ? and m.removed_at is null order by u.name').all(params.org);
    const teams = db.prepare('select id, name from teams where org_id = ? and deleted_at is null order by name').all(params.org)
      .map((t) => ({ ...t, members: db.prepare('select user_id from team_members where team_id = ?').all(t.id).map((r) => r.user_id) }));
    const admin = role === 'owner' || role === 'admin';
    const myTeams = teams.filter((t) => t.members.includes(user.id)).map((t) => t.id);
    const grants = db.prepare('select subject_type, subject_id, object_type, object_id, level from grants where org_id = ?').all(params.org)
      .filter((g) => admin || (g.subject_type === 'user' && g.subject_id === user.id) || (g.subject_type === 'team' && myTeams.includes(g.subject_id)));
    const org = db.prepare('select id, name, personal from orgs where id = ?').get(params.org);
    return { body: { org: { ...org, personal: Boolean(org.personal) }, role, members: members.map((m) => (role === 'guest' ? { id: m.id, name: m.name, role: m.role } : m)), teams, grants } };
  });

  route('PATCH', '/v1/orgs/:org/members/:user', ({ user, params, body, ip }) => {
    const myRole = requireRole(params.org, user.id, ['owner', 'admin']);
    const target = memberRole(params.org, params.user);
    if (!target) throw new HttpError(404, 'not_found');
    if (!['admin', 'member', 'guest'].includes(body.role)) throw bad('invalid', 'role must be admin, member or guest');
    if (target === 'owner') throw new HttpError(403, 'forbidden', 'the owner role cannot change');
    if ((body.role === 'admin' || target === 'admin') && myRole !== 'owner') throw new HttpError(403, 'forbidden', 'only the owner manages admins');
    db.prepare('update members set role = ? where org_id = ? and user_id = ?').run(body.role, params.org, params.user);
    audit.record({ event: 'member.role_change', actor: user, ip, org: params.org, targetType: 'user', target: params.user, detail: { from: target, to: body.role } });
    bumpEpoch(params.org);
    return { body: { ok: true } };
  });

  route('DELETE', '/v1/orgs/:org/members/:user', ({ user, params, ip }) => {
    const myRole = requireRole(params.org, user.id, ['owner', 'admin', 'member', 'guest']);
    const target = memberRole(params.org, params.user);
    if (!target) throw new HttpError(404, 'not_found');
    const self = params.user === user.id;
    if (target === 'owner') throw new HttpError(403, 'forbidden', 'the owner cannot leave or be removed');
    if (!self && !(myRole === 'owner' || (myRole === 'admin' && target !== 'admin'))) throw new HttpError(403, 'forbidden');
    db.prepare('update members set removed_at = ? where org_id = ? and user_id = ?').run(now(), params.org, params.user);
    db.prepare('delete from team_members where user_id = ? and team_id in (select id from teams where org_id = ?)').run(params.user, params.org);
    // Nothing given to this person outlives the membership: what was shared with them by name, and invites sent to them earlier.
    db.prepare("delete from grants where org_id = ? and subject_type = 'user' and subject_id = ?").run(params.org, params.user);
    db.prepare('update invites set revoked_at = ? where org_id = ? and email = (select email from users where id = ?) and accepted_at is null and revoked_at is null').run(now(), params.org, params.user);
    audit.record({ event: self ? 'member.leave' : 'member.remove', actor: user, ip, org: params.org, targetType: 'user', target: params.user, detail: { role: target } });
    bumpEpoch(params.org);
    sendTo(params.user, { type: 'org', org: params.org });
    sockets.closeUser(params.user, 4004); // the poke above is delivered first; the client reconnects and learns its new organisations
    return { body: { ok: true } };
  });

  route('POST', '/v1/orgs/:org/invites', ({ req, user, params, body, ip }) => {
    const myRole = requireRole(params.org, user.id, ['owner', 'admin']);
    const org = db.prepare('select * from orgs where id = ?').get(params.org);
    if (org.personal) throw bad('invalid', 'a personal organisation cannot have other members');
    const email = auth.normalEmail(body.email);
    if (!auth.validEmail(email)) throw bad('invalid', 'email is not valid');
    if (!['admin', 'member', 'guest'].includes(body.role)) throw bad('invalid', 'role must be admin, member or guest');
    if (body.role === 'admin' && myRole !== 'owner') throw new HttpError(403, 'forbidden', 'only the owner invites admins');
    const already = db.prepare('select 1 from members m join users u on u.id = m.user_id where m.org_id = ? and u.email = ? and m.removed_at is null').get(params.org, email);
    if (already) throw new HttpError(409, 'already_member', 'that person is already a member of this organisation');
    quotas.checkMemberRoom(params.org, { invite: true });
    const token = auth.newToken();
    const id = uuidv7();
    db.prepare('insert into invites (id, org_id, email, role, token_hash, invited_by, created_at, expires_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, params.org, email, body.role, auth.hashToken(token), user.id, now(), new Date(Date.now() + 7 * 864e5).toISOString());
    audit.record({ event: 'invite.create', actor: user, ip, org: params.org, targetType: 'invite', target: id, detail: { role: body.role } });
    const link = `${cfg.publicUrl}/invite#${token}`;
    const mail = mailer.send({ to: email, kind: 'invite', orgId: params.org, ref: id, ...render('invite', pickLang(body.lang, req.headers['accept-language']), { inviter: user.name, org: org.name, link, days: 7 }) });
    return { status: 201, body: { invite: { id, email, role: body.role }, link, mail_status: mail.status } };
  });

  route('GET', '/v1/orgs/:org/invites', ({ user, params }) => {
    requireRole(params.org, user.id, ['owner', 'admin']);
    return { body: { invites: db.prepare('select id, email, role, created_at, expires_at from invites where org_id = ? and accepted_at is null and revoked_at is null').all(params.org) } };
  });

  route('DELETE', '/v1/orgs/:org/invites/:id', ({ user, params, ip }) => {
    requireRole(params.org, user.id, ['owner', 'admin']);
    const done = db.prepare('update invites set revoked_at = ? where id = ? and org_id = ? and revoked_at is null and accepted_at is null').run(now(), params.id, params.org);
    if (done.changes) audit.record({ event: 'invite.revoke', actor: user, ip, org: params.org, targetType: 'invite', target: params.id });
    return { body: { ok: true } };
  });

  route('POST', '/v1/invites/accept', ({ user, body, ip }) => {
    const invite = findInvite(body.token);
    if (invite.email !== user.email) {
      audit.record({ event: 'invite.accept', actor: user, ip, org: invite.org_id, targetType: 'invite', target: invite.id, outcome: 'denied', detail: { reason: 'other_email' } });
      throw new HttpError(403, 'invite_email', 'this invite is for another email address');
    }
    if (!memberRole(invite.org_id, user.id)) quotas.checkMemberRoom(invite.org_id);
    const role = acceptInvite(invite, user.id);
    audit.record({ event: 'invite.accept', actor: user, ip, org: invite.org_id, targetType: 'invite', target: invite.id, detail: { role } });
    const org = db.prepare('select id, name from orgs where id = ?').get(invite.org_id);
    return { body: { org: { ...org, personal: false, role } } };
  });

  function checkTeamMembers(orgId, members) {
    if (!Array.isArray(members) || members.length > 1000) throw bad('invalid', 'members must be a list');
    for (const m of members) if (!memberRole(orgId, m)) throw bad('invalid', 'every Team member must be in the organisation');
    return [...new Set(members)];
  }

  route('POST', '/v1/orgs/:org/teams', ({ user, params, body, ip }) => {
    requireRole(params.org, user.id, ['owner', 'admin']);
    const name = String(body.name || '').trim().slice(0, 200);
    if (!name) throw bad('invalid', 'name is required');
    const members = checkTeamMembers(params.org, body.members || []);
    const id = uuidv7();
    db.prepare('insert into teams (id, org_id, name, created_at) values (?, ?, ?, ?)').run(id, params.org, name, now());
    for (const m of members) db.prepare('insert into team_members (team_id, user_id) values (?, ?)').run(id, m);
    audit.record({ event: 'team.create', actor: user, ip, org: params.org, targetType: 'team', target: id, detail: { members: members.length } });
    bumpEpoch(params.org);
    return { status: 201, body: { team: { id, name, members } } };
  });

  route('PUT', '/v1/orgs/:org/teams/:team', ({ user, params, body, ip }) => {
    requireRole(params.org, user.id, ['owner', 'admin']);
    if (!db.prepare('select 1 from teams where id = ? and org_id = ? and deleted_at is null').get(params.team, params.org)) throw new HttpError(404, 'not_found');
    const name = body.name ? String(body.name).trim().slice(0, 200) : null;
    if (name === '') throw bad('invalid', 'name is required');
    const members = body.members ? checkTeamMembers(params.org, body.members) : null;
    if (name) db.prepare('update teams set name = ? where id = ?').run(name, params.team);
    if (members) {
      db.prepare('delete from team_members where team_id = ?').run(params.team);
      for (const m of members) db.prepare('insert into team_members (team_id, user_id) values (?, ?)').run(params.team, m);
    }
    audit.record({ event: 'team.update', actor: user, ip, org: params.org, targetType: 'team', target: params.team, detail: { renamed: Boolean(body.name), members: body.members ? body.members.length : null } });
    bumpEpoch(params.org);
    return { body: { ok: true } };
  });

  route('DELETE', '/v1/orgs/:org/teams/:team', ({ user, params, ip }) => {
    requireRole(params.org, user.id, ['owner', 'admin']);
    const done = db.prepare('update teams set deleted_at = ? where id = ? and org_id = ? and deleted_at is null').run(now(), params.team, params.org);
    if (!done.changes) throw new HttpError(404, 'not_found');
    db.prepare("delete from grants where subject_type = 'team' and subject_id = ?").run(params.team);
    audit.record({ event: 'team.delete', actor: user, ip, org: params.org, targetType: 'team', target: params.team });
    bumpEpoch(params.org);
    return { body: { ok: true } };
  });

  route('PUT', '/v1/orgs/:org/grants', ({ user, params, body, ip }) => {
    const myRole = requireRole(params.org, user.id, ['owner', 'admin', 'member']);
    const { subject_type: st, subject_id: sid, object_type: ot, object_id: oid, level } = body;
    if (!['user', 'team'].includes(st) || !isUuid(sid)) throw bad('invalid', 'bad subject');
    if (!['space', 'folder', 'list', 'task', 'page'].includes(ot) || !isUuid(oid)) throw bad('invalid', 'bad object');
    if (!['none', 'view', 'comment', 'edit', 'full'].includes(level)) throw bad('invalid', 'bad level');
    const object = loadRow(db, ot, oid);
    if (!object || object.org_id !== params.org) throw new HttpError(404, 'not_found');
    const access = new Access(db, user.id);
    const mine = access.level(ot, oid);
    if (mine < LEVELS.edit || LEVELS[level] > mine) throw new HttpError(403, 'forbidden', 'you cannot share above your own access');
    if (st === 'user') {
      const subjectRole = memberRole(params.org, sid);
      if (!subjectRole) throw bad('invalid', 'that person is not a member');
      if (subjectRole === 'guest' && ot === 'space') throw bad('invalid', 'guests cannot be given a whole space');
    } else if (!db.prepare('select 1 from teams where id = ? and org_id = ? and deleted_at is null').get(sid, params.org)) throw bad('invalid', 'unknown Team');
    const held = db.prepare('select level from grants where subject_type = ? and subject_id = ? and object_type = ? and object_id = ?').get(st, sid, ot, oid);
    if (held && LEVELS[held.level] > mine) throw new HttpError(403, 'forbidden', 'you cannot change access above your own');
    if (level === 'none') db.prepare('delete from grants where subject_type = ? and subject_id = ? and object_type = ? and object_id = ?').run(st, sid, ot, oid);
    else db.prepare(`insert into grants (org_id, subject_type, subject_id, object_type, object_id, level, granted_by, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)
      on conflict (subject_type, subject_id, object_type, object_id) do update set level = excluded.level, granted_by = excluded.granted_by`)
      .run(params.org, st, sid, ot, oid, level, user.id, now());
    audit.record({ event: 'grant.set', actor: user, ip, org: params.org, targetType: ot, target: oid, detail: { subjectType: st, subject: sid, level } });
    bumpEpoch(params.org);
    return { body: { ok: true, role: myRole } };
  });

  // Sync

  route('POST', '/v1/sync/push', ({ user, body }) => {
    if (!Array.isArray(body.ops) || body.ops.length > 500) throw bad('invalid', 'ops must be a list of at most 500');
    const clientId = typeof body.clientId === 'string' ? body.clientId.slice(0, 64) : null;
    const taken = quotas.takeOps(user.id, body.ops.length);
    if (!taken.ok) throw new HttpError(429, 'ops_rate_limited', 'too many changes in a minute, wait and try again');
    return { body: { results: body.ops.map((op) => quotas.guardOp(op) || sync.push(user, clientId, op)) } };
  }, { maxBody: MAX_PUSH_BODY });

  route('GET', '/v1/sync/pull', ({ user, query }) => {
    const org = query.get('org');
    if (!isUuid(org)) throw bad('invalid', 'org is required');
    const since = Math.max(0, Number.parseInt(query.get('since') || '0', 10) || 0);
    const limit = Math.min(1000, Math.max(1, Number.parseInt(query.get('limit') || '500', 10) || 500));
    const page = sync.pull(user, org, since, limit);
    // Old ops were compacted away since this device last synced, or the device is ahead of this database (an older copy was put back):
    // send it for a fresh snapshot (it compares epochs, and -1 matches none).
    if (since < maintenance.floorOf(org) || since > sync.lastSeq(org)) return { body: { ops: [], next: since, more: false, epoch: -1, resync: true } };
    return { body: page };
  });

  route('GET', '/v1/orgs/:org/snapshot', ({ user, params }) => ({ body: sync.snapshot(user, params.org) }));

  route('GET', '/v1/entities/:entity/:id', ({ user, params }) => ({ body: { row: sync.entity(user, params.entity, params.id) } }));

  // Inbox and history

  route('GET', '/v1/notifications', ({ user, query }) => {
    const unread = query.get('unread') === '1';
    const limit = Math.min(200, Math.max(1, Number.parseInt(query.get('limit') || '50', 10) || 50));
    // Only organisations the person is in now: titles from one they were removed from are not theirs to read any more.
    const mine = 'user_id = ? and org_id in (select org_id from members where user_id = ? and removed_at is null)';
    const rows = db.prepare(`select * from notifications where ${mine} ${unread ? 'and read_at is null' : ''} order by created_at desc, id desc limit ?`).all(user.id, user.id, limit);
    const count = db.prepare(`select count(*) as n from notifications where ${mine} and read_at is null`).get(user.id, user.id).n;
    return { body: { unread: count, notifications: rows.map((n) => ({ ...n, data: JSON.parse(n.data) })) } };
  });

  route('POST', '/v1/notifications/read', ({ user, body }) => {
    if (body.all) db.prepare('update notifications set read_at = ? where user_id = ? and read_at is null').run(now(), user.id);
    else if (Array.isArray(body.ids)) for (const id of body.ids.slice(0, 500)) db.prepare('update notifications set read_at = ? where id = ? and user_id = ?').run(now(), id, user.id);
    else throw bad('invalid', 'send ids or all');
    return { body: { ok: true } };
  });

  route('GET', '/v1/activity', ({ user, query }) => {
    const type = query.get('type');
    const id = query.get('id');
    if (!['space', 'folder', 'list', 'task', 'page'].includes(type) || !isUuid(id)) throw bad('invalid', 'type and id are required');
    const row = loadRow(db, type, id);
    const access = new Access(db, user.id);
    if (!row || !access.role(row.org_id) || access.level(type, id) < LEVELS.view) throw new HttpError(404, 'not_found');
    const rows = db.prepare('select seq, entity_type, entity_id, actor_id, verb, data, at from activity where anchor_type = ? and anchor_id = ? order by id desc limit 500').all(type, id);
    return { body: { activity: rows.map((a) => ({ ...a, data: JSON.parse(a.data) })) } };
  });

  // Attachment files

  const blobUrlParts = (params) => {
    if (!isUuid(params.org)) throw new HttpError(404, 'not_found');
    return params;
  };

  route('PUT', '/v1/orgs/:org/blobs/:sha256', async ({ req, user, params }) => {
    blobUrlParts(params);
    const role = requireRole(params.org, user.id, ROLES);
    if (role === 'guest') throw new HttpError(403, 'forbidden', 'guests cannot upload files');
    const sha = params.sha256;
    if (!SHA256.test(sha)) throw bad('invalid_hash', 'the hash must be 64 lowercase hex characters');
    const header = req.headers['content-length'];
    if (typeof header !== 'string' || !/^\d{1,15}$/.test(header)) throw new HttpError(411, 'length_required', 'Content-Length is required');
    const length = Number(header);
    const have = blobs.stored(params.org, sha);
    if (have) { blobs.touch(params.org, sha); req.resume(); return { body: { sha256: sha, size: have.size, existing: true } }; }
    if (length > maxBlobBytes) throw new HttpError(413, 'too_large', 'file is larger than allowed');
    if (!blobs.get(params.org, sha) && blobs.usage(params.org).blobBytes + length > blobs.quotaBytes) throw new HttpError(413, 'quota_exceeded', 'the organisation storage quota is full');
    const done = await blobs.put(params.org, sha, req, length);
    return done.existing ? { body: { sha256: sha, size: done.size, existing: true } } : { status: 201, body: { sha256: sha, size: done.size } };
  }, { rawBody: true });

  // The download name is ASCII in `filename` and the real name in `filename*` (RFC 6266).
  const dispositionOf = (name) => {
    const ascii = String(name || 'file').replace(/[^\x20-\x7e]|["\\%;]/g, '_');
    return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(String(name || 'file')).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
  };

  // One range, as "bytes=a-b", "bytes=a-" or "bytes=-n". null means ignore the header and send everything.
  function parseRange(header, size) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
    if (!m || (m[1] === '' && m[2] === '')) return null;
    if (m[1] === '') {
      const n = Number(m[2]);
      return n === 0 || size === 0 ? 'unsatisfiable' : { start: Math.max(0, size - n), end: size - 1 };
    }
    const start = Number(m[1]);
    if (m[2] !== '' && Number(m[2]) < start) return null;
    if (start >= size) return 'unsatisfiable';
    return { start, end: m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1) };
  }

  const serveBlob = ({ req, res, user, params }) => {
    const notFound = () => new HttpError(404, 'not_found');
    if (!isUuid(params.org) || !SHA256.test(params.sha256)) throw notFound();
    requireRole(params.org, user.id, ROLES);
    const blob = blobs.get(params.org, params.sha256);
    if (!blob) throw notFound();
    // The caller may read the bytes only if they can view a live attachment row that points at them, by the normal permission rules.
    const access = new Access(db, user.id);
    const rows = db.prepare('select * from attachments where org_id = ? and sha256 = ? and deleted = 0 order by created_at limit 200').all(params.org, params.sha256);
    const row = rows.find((r) => access.canRead('attachment', r));
    if (!row) throw notFound();
    const file = blobs.fileOf(params.org, params.sha256);
    let stat;
    try { stat = fs.statSync(file); } catch { throw notFound(); }
    const size = stat.size;
    const etag = `"${params.sha256}"`;
    const headers = {
      'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': dispositionOf(row.name),
      ETag: etag, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-cache', 'Content-Security-Policy': "default-src 'none'; sandbox"
    };
    if (cfg.tlsCert) headers['Strict-Transport-Security'] = 'max-age=31536000';
    if (String(req.headers['if-none-match'] || '').split(',').some((t) => t.trim() === etag)) { res.writeHead(304, { ETag: etag, 'Cache-Control': headers['Cache-Control'] }); res.end(); return; }
    const range = req.headers.range ? parseRange(req.headers.range, size) : null;
    if (range === 'unsatisfiable') { res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 }); res.end(); return; }
    const start = range ? range.start : 0;
    const end = range ? range.end : size - 1;
    const length = size === 0 ? 0 : end - start + 1;
    res.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': length, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
    if (req.method === 'HEAD' || length === 0) { res.end(); return; }
    const stream = fs.createReadStream(file, { start, end });
    pipeline(stream, res, () => { stream.destroy(); });
  };
  route('GET', '/v1/orgs/:org/blobs/:sha256', serveBlob, { rawBody: true });
  route('HEAD', '/v1/orgs/:org/blobs/:sha256', serveBlob, { rawBody: true });

  route('GET', '/v1/orgs/:org/usage', ({ user, params }) => {
    requireRole(params.org, user.id, ROLES);
    return { body: blobs.usage(params.org) };
  });

  const admin = registerAdmin({ route, db, audit, auth, limiter, HttpError, bad, requireRole, memberRole, sockets, blobs, pokeOrg, bumpEpoch });

  route('GET', '/healthz', () => ({ body: { ok: true } }), { public: true });

  // Plumbing

  function clientIp(req) {
    // Only behind a reverse proxy that you run (TRUST_PROXY): the proxy appends the real client address, so the last entry is the
    // one to believe; earlier entries are whatever the client sent.
    if (cfg.trustProxy && typeof req.headers['x-forwarded-for'] === 'string') {
      const last = req.headers['x-forwarded-for'].split(',').pop().trim().slice(0, 64);
      if (last) return last;
    }
    return req.socket.remoteAddress || 'unknown';
  }

  function readBody(req, max = MAX_BODY) {
    return new Promise((resolve, reject) => {
      if (req.method === 'GET' || req.method === 'DELETE') { req.resume(); resolve({}); return; }
      const type = String(req.headers['content-type'] || '');
      if (!type && !Number(req.headers['content-length'] || 0) && !req.headers['transfer-encoding']) { req.resume(); resolve({}); return; }
      if (!type.startsWith('application/json')) { req.resume(); reject(new HttpError(415, 'unsupported', 'send JSON')); return; }
      const chunks = [];
      let size = 0;
      const timer = setTimeout(() => { reject(new HttpError(408, 'timeout', 'request body too slow')); req.destroy(); }, 30000);
      timer.unref();
      req.on('close', () => clearTimeout(timer));
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > max) { reject(new HttpError(413, 'too_large')); req.pause(); return; } // answered, then the connection is closed
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('object expected');
          resolve(value);
        } catch { reject(bad('invalid_json')); }
      });
      req.on('error', reject);
    });
  }

  function parseUrl(req) {
    try { return new URL(req.url, 'http://local'); } catch { return null; }
  }

  function respond(res, status, body, extra = {}) {
    const text = JSON.stringify({ ...body, serverTime: Date.now() });
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': Buffer.byteLength(text), ...extra };
    if (cfg.tlsCert) headers['Strict-Transport-Security'] = 'max-age=31536000';
    res.writeHead(status, headers);
    res.end(text);
  }

  async function handle(req, res) {
    const url = parseUrl(req);
    if (!url) { req.resume(); return respond(res, 400, { error: 'bad_request' }); }
    const match = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    security.install(req, res, match && match.headers);
    if (req.method === 'OPTIONS') { req.resume(); return security.preflight(req, res); }
    if (!match) return respond(res, 404, { error: 'not_found' });
    const params = {};
    const m = match.re.exec(url.pathname);
    try { match.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); } catch { req.resume(); return respond(res, 400, { error: 'bad_request' }); }
    const ip = clientIp(req);
    let limitHeaders = {};
    let actor = null;
    try {
      const body = match.rawBody ? {} : await readBody(req, match.maxBody);
      let user = null;
      let failKeys = [];
      if (match.authLimited) {
        // Per address: every attempt counts. Per email: sign-in counts only failures (and a success clears them), so a wrong
        // password does not lock the real person out; a wrong password from another address never counts against them.
        const byIp = limiter.hit(`auth-ip:${ip}`, cfg.authPerIp);
        const email = auth.normalEmail(body.email);
        limitHeaders = { 'X-RateLimit-Limit': byIp.limit, 'X-RateLimit-Remaining': byIp.remaining, 'X-RateLimit-Reset': byIp.reset };
        let blocked = !byIp.ok;
        if (email && match.emailLimit === 'requests') blocked = !limiter.hit(`auth-email:${email}`, cfg.authPerEmail).ok || blocked;
        if (email && match.emailLimit === 'failures') {
          failKeys = [[`auth-fail:${email}|${ip}`, cfg.authPerEmail], [`auth-fail:${email}`, cfg.authPerEmail * 10]];
          if (failKeys.some(([key, limit]) => limiter.blocked(key, limit))) blocked = true;
        }
        if (blocked) {
          if (limiter.hit(`audit-rl:${ip}`, 1).ok) audit.record({ event: 'auth.rate_limited', ip, outcome: 'denied', detail: { path: url.pathname } });
          return respond(res, 429, { error: 'rate_limited', message: 'too many attempts, wait a minute' }, limitHeaders);
        }
      }
      if (!match.public) {
        const header = String(req.headers.authorization || '');
        user = header.startsWith('Bearer ') ? auth.authenticate(db, header.slice(7)) : null;
        if (!user) return respond(res, 401, { error: 'unauthorized' });
        actor = user;
        const hit = limiter.hit(`token:${user.sessionId}`, cfg.perToken);
        limitHeaders = { 'X-RateLimit-Limit': hit.limit, 'X-RateLimit-Remaining': hit.remaining, 'X-RateLimit-Reset': hit.reset };
        if (!hit.ok) return respond(res, 429, { error: 'rate_limited' }, limitHeaders);
      }
      let out;
      try {
        out = await match.handler({ req, res, user, body, params, query: url.searchParams, ip });
      } catch (error) {
        if (error instanceof HttpError && error.status === 401 && failKeys.length) for (const [key, limit] of failKeys) limiter.hit(key, limit);
        throw error;
      }
      if (failKeys.length) limiter.forget(failKeys[0][0]);
      if (!out) return undefined; // the handler wrote the response itself (file download)
      return respond(res, out.status || 200, out.body, limitHeaders);
    } catch (error) {
      if (res.headersSent) { res.destroy(); return undefined; }
      // A body refused for size is not read to the end: close the connection instead of draining it.
      const early = error && error.status === 413 ? { Connection: 'close' } : {};
      if ((error instanceof HttpError || error instanceof StoreError) && (['quota_exceeded', 'limit_reached'].includes(error.code) || (error.code === 'too_large' && match.rawBody))) {
        audit.record({ event: 'quota.rejected', actor, ip, org: params.org || null, outcome: 'denied', detail: { code: error.code, route: `${req.method} ${match.re.source.slice(0, 40)}` } });
      }
      if (error instanceof HttpError || error instanceof StoreError) return respond(res, error.status, { error: error.code, message: error.message }, { ...limitHeaders, ...early });
      if (error && error.busy) return respond(res, 503, { error: 'busy', message: error.message }, { ...limitHeaders, 'Retry-After': '2' });
      if (error instanceof OpError) return respond(res, error.code === 'not_found' ? 404 : error.code === 'forbidden' ? 403 : 400, { error: error.code, message: error.message }, limitHeaders);
      console.error('request failed', error);
      return respond(res, 500, { error: 'server_error' }, limitHeaders);
    }
  }

  // Nothing a request does may end the process: whatever escapes the handler is logged and the connection dropped.
  const serve = (req, res) => { handle(req, res).catch((error) => { console.error('request failed', error); res.destroy(); }); };
  const server = cfg.tlsCert
    ? https.createServer({ cert: fs.readFileSync(cfg.tlsCert), key: fs.readFileSync(cfg.tlsKey) }, serve)
    : http.createServer(serve);
  server.headersTimeout = 20000;
  // Uploads can take longer than any fixed time: JSON bodies have their own 30 second timer, blob uploads an idle timer.
  server.requestTimeout = 0;

  // WebSocket: the first message must be {type:"auth", token}. After that the server only sends pokes.
  // http.Server forgets a connection once it is upgraded, so they are kept here and dropped when the server closes.
  const upgraded = new Set();
  server.on('upgrade', (req, stream) => {
    stream.on('error', () => {}); // the peer went away; without a listener this would end the process
    upgraded.add(stream);
    stream.on('close', () => upgraded.delete(stream));
    const url = parseUrl(req);
    if (!url || url.pathname !== '/v1/ws') { ws.refuse(stream, url ? '404 Not Found' : '400 Bad Request'); return; }
    const socket = ws.accept(req, stream);
    if (!socket) return;
    let userId = null;
    const authTimer = setTimeout(() => { if (!userId) socket.close(4001); }, 10000);
    let alive = true;
    const pinger = setInterval(() => { if (!alive) { socket.close(4002); return; } alive = false; socket.ping(); }, 30000);
    socket.on('pong', () => { alive = true; });
    socket.on('message', (text) => {
      alive = true;
      let message;
      try { message = JSON.parse(text); } catch { return; }
      if (!userId && message && message.type === 'auth') {
        const user = auth.authenticate(db, message.token);
        if (!user) { socket.send(JSON.stringify({ type: 'error', error: 'unauthorized' })); socket.close(4001); return; }
        userId = user.id;
        clearTimeout(authTimer);
        sockets.add(userId, user.sessionId, socket);
        socket.send(JSON.stringify({ type: 'ready', serverTime: Date.now() }));
      } else if (message && message.type === 'ping') socket.send(JSON.stringify({ type: 'pong', serverTime: Date.now() }));
    });
    socket.on('close', () => {
      clearTimeout(authTimer);
      clearInterval(pinger);
    });
  });

  return {
    db,
    mailer,
    audit,
    security,
    route, // extension point: add a route (tests, landing pages)
    revokeSessions: admin.revokeSessions,
    sockets,
    server,
    blobs,
    // Blob garbage collection; `nowMs` lets tests move the clock.
    gc: (nowMs = Date.now()) => blobs.gc(nowMs),
    // Retention: trims old ops, activity, notifications, audit entries and dead sessions; `nowMs` lets tests move the clock.
    maintain: (nowMs = Date.now()) => maintenance.run(nowMs),
    listen(port = 0, host = '127.0.0.1') {
      const runGc = () => { try { blobs.gc(); } catch (error) { console.error('blob gc failed', error); } };
      runGc();
      maintenance.start(sec.retention.intervalMs);
      mailer.start();
      gcTimer = setInterval(runGc, cfg.gcIntervalMs);
      gcTimer.unref();
      return new Promise((resolve) => server.listen(port, host, () => resolve(`${cfg.tlsCert ? 'https' : 'http'}://${host}:${server.address().port}`)));
    },
    close() {
      clearInterval(gcTimer);
      mailer.stop();
      limiter.close();
      sockets.closeAll(1001);
      return Promise.resolve(maintenance.stop()).then(() => new Promise((resolve) => {
        server.close(() => {
          try { db.close(); } catch {}
          if (ownedDataDir) fs.rmSync(ownedDataDir, { recursive: true, force: true });
          resolve();
        });
        server.closeAllConnections?.();
        for (const stream of upgraded) stream.destroySoon();
      }));
    }
  };
}

module.exports = { createApp };
