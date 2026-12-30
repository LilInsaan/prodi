// Multi-user sync in the main process: sign-in, the local store (sync.sqlite), the sync engine, and the sync: IPC namespace.
// Opt-in: with nobody signed in nothing here runs. No file is opened, no timer is set, no connection is made until sign-in
// (or until a saved session is found at start). The page's document stays the model: every document:save goes through
// onSave (the only write path), and remote changes come back as a new document through replaceDocument.
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const TOKEN = 'sync.token';
const ROLES = ['admin', 'member', 'guest'];
const LEVELS = ['none', 'view', 'comment', 'edit', 'full'];
const OBJECTS = ['space', 'folder', 'list', 'task', 'page'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const str = (value, max = 400) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const uuid = (value) => (typeof value === 'string' && UUID.test(value) ? value : null);
// An invite link (https://server/invite#token) or the bare token.
const inviteToken = (value) => { const s = str(value, 2000); const i = s.lastIndexOf('#'); return (i >= 0 ? s.slice(i + 1) : s).trim(); };

// The page only ever sees an error code, never a message or a stack.
function codeOf(error) {
  if (!error) return 'unknown';
  if (error.code && typeof error.code === 'string' && /^[a-z_]{2,40}$/.test(error.code)) return error.code;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'timeout';
  if (error instanceof TypeError) return 'network';
  return 'unknown';
}

function registerSync({ ipcMain, userData, readSecret, writeSecret, tokenInStore, getDocument, replaceDocument, broadcast }) {
  const bridge = () => require('./client/docbridge.cjs');
  const file = path.join(userData, 'sync.sqlite');
  let store = null;
  let api = null;
  let engine = null;
  let lastError = null;
  let viewTimer = null;
  let blobs = null;
  let sweepTimer = null;
  let sweeping = false;
  const attachDir = path.join(userData, 'Attachments');

  // The session token lives in the keychain (secrets.json). Only a test copy on throwaway data keeps it in sync.sqlite.
  const readToken = () => (tokenInStore ? (fs.existsSync(file) ? openStore().get('session_token', '') : '') : readSecret(TOKEN));
  const writeToken = (value) => { if (!tokenInStore) return writeSecret(TOKEN, value); if (store) store.set('session_token', value); return true; };
  const event = (type, payload) => broadcast('sync:event', { type, payload });

  function state() {
    return {
      signedIn: Boolean(engine),
      status: engine ? engine.status : 'off',
      pending: store ? store.pendingCount() : 0,
      lastError,
      user: store && engine ? store.get('user') : null,
      server: store ? store.get('server') : null,
      orgs: store && engine ? store.get('orgs', []) : []
    };
  }
  let lastSent = '';
  const pushState = () => {
    const s = state();
    const text = JSON.stringify(s);
    if (text === lastSent) return;
    lastSent = text;
    event('state', s);
  };

  function openStore() {
    if (store) return store;
    const { LocalStore } = require('./client/store.cjs');
    store = new LocalStore(file);
    store.on('changed', (change) => { if (change.source !== 'local') scheduleView(); });
    store.on('queued', pushState);
    store.on('rejected', ({ op }) => {
      const row = op.entity === 'task' ? store.row('task', op.eid) : null;
      event('rejected', { entity: op.entity, title: row ? row.title : null });
    });
    return store;
  }

  function closeStore() {
    if (!store) return;
    try { store.close(); } catch {}
    store = null;
  }

  // Who and where: the personal organisation and the Space of every shared workspace. Null until the first sign-in finished.
  function context() {
    if (!store || !engine) return null;
    const userId = store.get('user_id');
    const orgs = store.get('orgs', []);
    const personal = orgs.find((o) => o.personal);
    if (!userId || !personal || !store.get(`migrated:${personal.id}`)) return null;
    const workspaces = {};
    for (const o of orgs) if (!o.personal) workspaces[o.id] = bridge().workspaceSpace(store, o.id);
    return { userId, org: personal.id, spaceId: bridge().personalSpaceId(userId), workspaces };
  }

  // Remote changes (and moves between organisations) rebuild the document's tasks, lists and comments from the store.
  function rebuildView() {
    clearTimeout(viewTimer);
    viewTimer = null;
    const ctx = context();
    const doc = getDocument();
    if (!ctx || !doc) return;
    const b = bridge();
    replaceDocument(b.mergeView(doc, b.materializeAll(store, ctx), store.docIndex(), { pathOf: downloadedFile }));
    scheduleSweep();
  }
  // A shared file this Mac already has (fetched earlier) is named by its content hash in the Attachments folder.
  function downloadedFile(sha256) {
    if (!/^[0-9a-f]{64}$/.test(sha256)) return null;
    const file = path.join(attachDir, sha256);
    try { return fs.statSync(file).isFile() ? { path: file, url: pathToFileURL(file).href } : null; } catch { return null; }
  }

  function scheduleView() {
    if (viewTimer) return;
    viewTimer = setTimeout(rebuildView, 120);
  }

  function start(token) {
    openStore();
    const { Api } = require('./client/api.cjs');
    const { SyncEngine } = require('./client/sync.cjs');
    api = new Api(store.get('server'), { token });
    engine = new SyncEngine({ store, api });
    const { Blobs } = require('./blobs.cjs');
    const mine = api;
    blobs = new Blobs({ db: store.db, dir: attachDir, getServer: () => (api === mine ? { base: api.base, token: api.token } : null) });
    blobs.on('state', (snapshot) => event('blobs', snapshot));
    blobs.on('downloaded', () => scheduleView());
    engine.on('status', pushState);
    engine.on('synced', () => { if (lastError && lastError !== 'items_skipped') lastError = null; pushState(); if (blobs) blobs.kick(true); });
    engine.on('live', () => { if (blobs) blobs.kick(true); });
    engine.on('failed', (error) => {
      lastError = codeOf(error);
      if (error && (error.status === 401 || error.code === 'unauthorized')) { stop({ keepError: true }); lastError = 'session_ended'; }
      pushState();
    });
    engine.on('orgs', () => { scheduleView(); pushState(); });
    engine.on('org', () => { event('org'); pushState(); });
    engine.on('notifications', () => event('notifications'));
    engine.start();
    blobs.kick();
    scheduleSweep(1500);
    pushState();
  }

  // Files on tasks in shared lists that the store has no attachment row for yet (attached before this version, or while signed out):
  // old ones are hashed in the background (streamed, one at a time), the hash is written into the document, and the rows and
  // uploads follow. Idempotent: rows that exist are skipped. Runs after start, after a save that moved a list, and after a rebuild.
  function scheduleSweep(ms = 600) {
    if (sweepTimer || !engine) return;
    sweepTimer = setTimeout(() => { sweepTimer = null; sweep().catch((error) => console.error('attachment sweep', error.message)); }, ms);
    sweepTimer.unref?.();
  }
  const hashFailed = new Set();
  async function sweep() {
    if (sweeping || !engine || !blobs) return;
    sweeping = true;
    const mineEngine = engine;
    try {
      for (let round = 0; round < 20 && engine === mineEngine; round += 1) {
        const ctx = context();
        const doc = getDocument();
        if (!ctx || !doc) return;
        const b = bridge();
        const { changes, unhashed } = b.attachmentSweep(doc, { org: ctx.org, workspaces: ctx.workspaces, index: store.docIndex() });
        const byOrg = new Map();
        for (const c of changes) { if (!byOrg.has(c.org)) byOrg.set(c.org, []); byOrg.get(c.org).push({ entity: c.entity, eid: c.eid, fields: c.fields }); }
        for (const [org, list] of byOrg) store.change(org, list);
        for (const c of changes) if (c.upload) blobs.enqueue({ org: c.org, ...c.upload });
        const todo = unhashed.filter((u) => !hashFailed.has(u.path));
        if (!todo.length) return;
        const { hashFile } = require('./blobs.cjs');
        const { attachSource } = require('../attach-copy');
        const found = new Map();
        for (const u of todo) {
          const source = attachSource(attachDir, u.path);
          try { if (!source) throw new Error('gone'); found.set(u.path, await hashFile(source)); } catch { hashFailed.add(u.path); }
          if (engine !== mineEngine) return;
        }
        if (!found.size) return;
        const current = getDocument();
        const patched = (current.tasks || []).map((t) => (Array.isArray(t.attachments) && t.attachments.some((a) => a && found.has(a.path) && !a.sha256)
          ? { ...t, attachments: t.attachments.map((a) => (a && found.has(a.path) && !a.sha256 ? { ...a, sha256: found.get(a.path) } : a)) } : t));
        replaceDocument({ ...current, tasks: patched, updatedAt: Math.max(Date.now(), (Number(current.updatedAt) || 0) + 1) });
      }
    } finally { sweeping = false; }
  }

  // The parts of the document that sync. Kept at sign-out, so the next sign-in can tell what was changed in between.
  const syncedPart = (doc) => {
    const { taskComments, scratchTabs, scratchPages } = doc.settings || {};
    return { tasks: doc.tasks, lists: doc.lists, scratchbook: doc.scratchbook, scratchbookHtml: doc.scratchbookHtml, settings: { taskComments, scratchTabs, scratchPages } };
  };

  // Stops syncing and forgets the session. sync.sqlite stays, so signing in again does not download everything again.
  function stop({ keepError } = {}) {
    if (engine) engine.stop();
    engine = null;
    api = null;
    clearTimeout(viewTimer);
    clearTimeout(sweepTimer);
    viewTimer = null;
    sweepTimer = null;
    if (blobs) { blobs.close(); blobs = null; event('blobs', { up: {}, down: {} }); }
    writeToken('');
    const doc = getDocument();
    if (doc) {
      const next = bridge().withoutWorkspaces(doc);
      if (next !== doc) replaceDocument(next);
      if (store) store.set('left_doc', syncedPart(next));
    }
    closeStore();
    if (!keepError) lastError = null;
    lastSent = '';
    pushState();
  }

  // At app start: resume a saved session. No session, nothing happens.
  function boot() {
    if (!fs.existsSync(file)) return;
    const token = readToken();
    if (!token) { closeStore(); return; }
    try { start(token); } catch (error) { lastError = codeOf(error); console.error('sync start', error.message); }
  }

  // The only write path: the difference between the saved document and the new one becomes queued ops.
  function onSave(prev, next) {
    if (!engine || !prev || !next) return;
    const ctx = context();
    if (!ctx) return;
    try {
      const result = bridge().applyDocument(store, prev, next, { ...ctx, index: store.docIndex() });
      if (result.skipped) lastError = 'items_skipped';
      if (blobs) for (const u of result.uploads) blobs.enqueue(u);
      if (result.moved) setImmediate(rebuildView);
      scheduleSweep(1200);
    } catch (error) {
      lastError = codeOf(error);
      console.error('sync save', error.message);
      pushState();
    }
  }

  function need() {
    if (!engine || !api) { const e = new Error('signed out'); e.code = 'signed_out'; throw e; }
  }
  const orgOf = (body) => {
    const org = uuid(body.org);
    if (!org || !store.get('orgs', []).some((o) => o.id === org)) { const e = new Error('org'); e.code = 'not_found'; throw e; }
    return org;
  };

  async function signIn(body) {
    const { Api, checkServerUrl } = require('./client/api.cjs');
    let server;
    try { server = checkServerUrl(str(body.server, 300)); } catch { const e = new Error('server'); e.code = 'bad_server'; throw e; }
    const email = str(body.email, 320);
    const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
    const invite = body.invite ? inviteToken(body.invite) : '';
    const anon = new Api(server);
    const device = 'Prodi for Mac';
    const res = body.create
      ? await anon.register(email, password, str(body.name, 200), device, invite || undefined)
      : await anon.login(email, password, device);
    const authed = new Api(server, { token: res.token });
    if (!body.create && invite) await authed.acceptInvite(invite);
    const me = await authed.me();
    if (engine) stop();
    openStore();
    if (store.get('user_id') && store.get('user_id') !== res.user.id) {
      // Another account used this Mac before: start from an empty local store.
      closeStore();
      for (const f of [file, file + '-wal', file + '-shm']) fs.rmSync(f, { force: true });
      openStore();
    }
    if (!writeToken(res.token)) { const e = new Error('keychain'); e.code = 'no_keychain'; throw e; }
    store.set('server', server);
    store.set('user', res.user);
    store.set('user_id', res.user.id);
    store.set('orgs', me.orgs);
    const personal = me.orgs.find((o) => o.personal);
    const doc = getDocument();
    if (personal && doc) {
      bridge().migrate(store, doc, { userId: res.user.id, orgId: personal.id });
      const left = store.get('left_doc');
      if (left) bridge().applyDocument(store, left, doc, { userId: res.user.id, org: personal.id, spaceId: bridge().personalSpaceId(res.user.id), workspaces: {}, index: store.docIndex() });
    }
    store.set('left_doc', null);
    lastError = null;
    start(res.token);
    return state();
  }

  async function createWorkspace(body) {
    need();
    const name = str(body.name, 200);
    if (!name) { const e = new Error('name'); e.code = 'invalid'; throw e; }
    const { org } = await api.createOrg(name);
    const { DEFAULT_STATUSES } = require('./shared/registry.cjs');
    store.change(org.id, [{ entity: 'space', eid: bridge().workspaceSpaceId(org.id), fields: { name, statuses: DEFAULT_STATUSES, rank: '0' } }]);
    store.set('orgs', [...store.get('orgs', []), org]);
    engine.orgsFresh = false;
    await engine.syncNow();
    return { org };
  }

  // Notifications with the task's document id and title, so the Inbox can name and open it.
  async function notifications(body) {
    need();
    const res = await api.notifications(Boolean(body.unread));
    const index = store.docIndex();
    const docIdOf = new Map([...index.task.entries()].map(([docId, place]) => [place.eid, docId]));
    for (const n of res.notifications) {
      if (n.entity_type !== 'task') continue;
      const row = store.row('task', n.entity_id);
      n.task = { id: docIdOf.get(n.entity_id) || null, title: row ? row.title : (n.data && n.data.title) || null };
    }
    return res;
  }

  const hash = (value) => (typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) ? value : null);
  const handlers = {
    state: async () => state(),
    // Attachment files: what is going up or coming down, Retry, fetch a teammate's file to this Mac, cancel, and the storage used.
    blobs: async () => (blobs ? blobs.snapshot() : { up: {}, down: {} }),
    blobRetry: async (body) => { need(); return { ok: Boolean(hash(body.sha256) && blobs.retry(body.sha256)) }; },
    blobFetch: async (body) => {
      need();
      if (!hash(body.sha256)) return { error: 'invalid' };
      const { path: file } = await blobs.fetch({ org: orgOf(body), sha256: body.sha256, size: body.size });
      return { path: file, url: pathToFileURL(file).href };
    },
    blobCancel: async (body) => { need(); return { ok: Boolean(hash(body.sha256) && blobs.cancelFetch(body.sha256)) }; },
    usage: async (body) => { need(); return api.usage(orgOf(body)); },
    signIn,
    signOut: async () => {
      if (api) { const a = api; a.logout().catch(() => {}); }
      stop();
      return state();
    },
    syncNow: async () => { need(); await engine.syncNow(); return state(); },
    directory: async (body) => { need(); return api.directory(orgOf(body)); },
    notifications,
    markRead: async (body) => {
      need();
      const ids = body.ids === 'all' ? 'all' : Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === 'string').slice(0, 500) : [];
      return api.markRead(ids);
    },
    activity: async (body) => { need(); if (!OBJECTS.includes(body.type) || !uuid(body.id)) return { activity: [] }; return api.activity(body.type, body.id); },
    createWorkspace,
    invite: async (body) => { need(); const role = ROLES.includes(body.role) ? body.role : 'member'; return api.invite(orgOf(body), str(body.email, 320), role); },
    invites: async (body) => { need(); return api.invites(orgOf(body)); },
    revokeInvite: async (body) => { need(); return api.revokeInvite(orgOf(body), str(body.id, 64)); },
    acceptInvite: async (body) => {
      need();
      const res = await api.acceptInvite(inviteToken(body.token));
      engine.orgsFresh = false;
      await engine.syncNow();
      return res;
    },
    setRole: async (body) => { need(); return api.setRole(orgOf(body), uuid(body.user), ROLES.includes(body.role) ? body.role : 'member'); },
    removeMember: async (body) => { need(); return api.removeMember(orgOf(body), uuid(body.user)); },
    grant: async (body) => {
      need();
      const g = body.grant || {};
      if (!['user', 'team'].includes(g.subject_type) || !OBJECTS.includes(g.object_type) || !LEVELS.includes(g.level)) return { error: 'invalid' };
      return api.grant(orgOf(body), { subject_type: g.subject_type, subject_id: uuid(g.subject_id), object_type: g.object_type, object_id: uuid(g.object_id), level: g.level });
    },
    // The store id of a list or task the document names, for grants and history.
    placeOf: async (body) => {
      need();
      const index = store.docIndex();
      if (body.kind === 'task') { const p = index.task.get(String(body.id)); return p ? { id: p.eid, org: p.org } : { id: null }; }
      const id = String(body.id);
      return index.list.has(id) ? { id, org: index.list.get(id) } : { id: null };
    }
  };

  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle('sync:' + name, async (_event, body) => {
      try {
        const out = await fn(body && typeof body === 'object' ? body : {});
        return out === undefined ? { ok: true } : out;
      } catch (error) {
        return { error: codeOf(error) };
      }
    });
  }

  return {
    boot,
    onSave,
    close: () => { if (engine) engine.stop(); engine = null; clearTimeout(viewTimer); clearTimeout(sweepTimer); if (blobs) blobs.close(); blobs = null; closeStore(); }
  };
}

module.exports = { registerSync };
