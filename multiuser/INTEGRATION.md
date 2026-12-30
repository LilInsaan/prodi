# Wiring multi-user sync into Prodi

Exact steps to connect the tested modules in this folder to the Prodi app. Nothing here has been applied to the app yet. Line
numbers refer to Prodi 1.4 `main.js` as read on 2026-12-02 and will drift; search for the quoted code instead.

Design reference: `ARCHITECTURE.md` (sections 5, 8 and 9).

## 1. Copy the modules

```
source/app/sync/shared/   <- agents/multiuser/shared/*.cjs      (ids, hlc, lww, mentions, registry, rows)
source/app/sync/client/   <- agents/multiuser/client/*.cjs      (store, api, sync, docbridge)
```

The client modules require `../shared/...`, so keep the two folders side by side. They need Node 24 built-ins only
(`node:sqlite`, `node:crypto`, global `fetch` and `WebSocket`); Electron's bundled Node must be 22.5 or later for `node:sqlite`.
Check `process.versions.node` in the packaged app before shipping. Add both folders to the packaged files list (asar).

## 2. Main process (main.js)

### 2.1 Start-up, inside `app.whenReady()` next to `registerCrm(...)`

```js
const { LocalStore } = require('./sync/client/store.cjs');
const { Api, ApiError } = require('./sync/client/api.cjs');
const { SyncEngine } = require('./sync/client/sync.cjs');
const docbridge = require('./sync/client/docbridge.cjs');

const syncStore = new LocalStore(path.join(app.getPath('userData'), 'sync.sqlite'));
let syncApi = null, syncEngine = null, syncCtx = null;   // syncCtx = { userId, orgId (personal org), spaceId }

async function startSync() {
  const server = syncStore.meta('server');                 // https://... chosen at sign-in
  const token = readSecret('sync.token');                   // existing safeStorage helper behind 'secret:get'
  if (!server || !token) return;
  syncApi = new Api(server, { token });
  const me = await syncApi.me();
  syncCtx = { userId: me.user.id, orgId: syncStore.meta('personalOrg'), spaceId: docbridge.personalSpaceId(me.user.id) };
  syncEngine = new SyncEngine({ store: syncStore, api: syncApi });
  for (const ev of ['status', 'synced', 'failed', 'orgs', 'live', 'notifications', 'org'])
    syncEngine.on(ev, (payload) => sendToWindows('sync:event', { type: ev, payload: ev === 'failed' ? String(payload?.message || payload) : payload }));
  syncStore.on('rejected', (r) => sendToWindows('sync:event', { type: 'rejected', payload: r }));
  syncStore.on('changed', onSyncChanged);
  syncEngine.start();
}
startSync().catch((e) => console.error('sync start', e.message));
```

`readSecret` is the function body already used by the `secret:get` handler (safeStorage in `secrets.json`, around line 1316).
Move that body into a named function and call it from both places; do not duplicate it. `sendToWindows` is the loop that
sends `document:changed` today; reuse it.

### 2.2 Outgoing: `document:save`

In the existing `ipcMain.on('document:save', ...)` handler, after the `updatedAt` guard accepts the incoming document and before
`documentState` is replaced:

```js
if (syncCtx) {
  const changes = docbridge.diffDocument(documentState, incoming, syncCtx);
  if (changes.length) syncStore.change(syncCtx.orgId, changes);   // queues ops; the engine pushes them
}
```

This is the only write path. The renderer keeps saving whole documents exactly as now; the bridge turns the difference into
field-level ops. Do not add a second save path for shared lists.

### 2.3 Incoming: remote changes into the document

```js
function onSyncChanged({ source, orgs }) {
  if (source === 'local' || !syncCtx) return;            // local edits are already in documentState
  const { tasks, lists } = docbridge.materialize(syncStore, syncCtx.orgId);
  documentState = { ...documentState, tasks, lists, updatedAt: new Date().toISOString() };
  persistDocument(documentState);                          // the existing write-to-disk function
  sendToWindows('document:changed', documentState);
}
```

Shared org lists (orgs other than the personal one) are not folded into the document. The renderer reads them through
`sync:rows` (below), so the personal document stays the single source for the personal space and the store is the single
source for team spaces.

### 2.4 First sign-in and migration

`sync:signIn` (below) does, in order: `Api.login` or `Api.register`, save the token with the secret helper under `sync.token`,
`syncStore.meta('server', url)`, create or find the personal org (`createOrg('Personal')`, saved as `meta('personalOrg')`), then
`docbridge.migrate(syncStore, documentState, { userId, orgId })`, then `startSync()`. `migrate` is idempotent (flag
`migrated:<org>`). Legacy list and checklist ids become derived UUIDs; the original id stays in `extra.legacyId`, and
`materialize` returns the new ids, so the next `document:changed` carries them. Settings, sessions and anything outside
tasks, lists and Scratchbook pages stay local in this phase.

### 2.5 IPC handlers (one `sync:` namespace, all behind the existing `prodiTrusted` sender check in start.js)

| Channel | Body |
|---|---|
| `sync:signIn` `{server, email, password, name?, invite?}` | section 2.4; returns `{user, orgs}` |
| `sync:signOut` | `syncApi.logout()`, `syncEngine.stop()`, clear `sync.token`; keeps `sync.sqlite` |
| `sync:status` | `{ signedIn, status: syncEngine.status, pending: syncStore.pendingCount(), lastError }` |
| `sync:me` | `syncApi.me()` |
| `sync:directory` `{org}` | `syncApi.directory(org)`: members, teams, invites; feeds the assignee picker and @mention list |
| `sync:rows` `{entity, org}` | `syncStore.rows(entity, org)` |
| `sync:change` `{org, changes}` | `syncStore.change(org, changes)`; used for shared-space edits, assignments, watchers, comments |
| `sync:invite` `{org, email, role}` | `syncApi.invite(...)`; returns `{invite, link}` |
| `sync:acceptInvite` `{token}` | `syncApi.acceptInvite(token)` then `syncEngine.syncNow()` |
| `sync:grant` `{org, grant}` | `syncApi.grant(org, grant)` |
| `sync:notifications` `{unread}` / `sync:markRead` `{ids or 'all'}` | Inbox |
| `sync:activity` `{type, id}` | task history |

Translate `ApiError` into `{ error: code }` so the renderer never sees stack traces. Validate `server` with
`checkServerUrl` (https, or http on localhost only).

## 3. Preload (preload.js)

Add two members to `prodiBridge`, matching the existing `crmCall` shape:

```js
syncCall: (channel, body) => ipcRenderer.invoke(`sync:${channel}`, body),
onSyncEvent: (fn) => { const h = (_e, m) => fn(m); ipcRenderer.on('sync:event', h); return () => ipcRenderer.off('sync:event', h); },
```

Allow-list the channel names from the table above; reject anything else in the preload.

## 4. Renderer (new module `source/crm-page/mod-sync.js`, loaded like the other `mod-*` files)

Do not edit `index.html` whole; it is 8 MB. Hook in through the module loader.

1. Account panel in Settings: server URL, email, password, sign in, sign out, status dot (`sync:status` plus `onSyncEvent`
   `status`), pending count, last error.
2. Assignee picker on the task detail: avatars from `sync:directory`; picking writes
   `{entity:'assignment', eid: derived, fields:{task_id, user_id}}` through `sync:change` (removing sets `deleted: true`).
   Guests appear only for lists they were granted.
3. @mention: on `@` in task notes, comments and Scratchbook pages, filter the directory; insert `mentionText('user', id, name)`
   in plain text or `<span data-mention="user:<id>">@Name</span>` in HTML. The server parses both and notifies.
4. Comments panel under a task: rows from `sync:rows {entity:'comment'}` filtered by `task_id`, one reply level, "assign
   comment" and "resolve" toggles.
5. Members page (admins): members with role dropdowns, Teams, pending invites with copy-link, grant editor per Space, Folder or
   List with levels view, comment, edit, full, and a private toggle.
6. Inbox: bell with unread count (refresh on `notifications` events), list grouped by task, mark read, open task.
7. Rejections: on `rejected` events show one quiet toast ("You no longer have edit access to <task>"); the store has already
   restored the server's copy.

## 5. Server

Deploy `server/` per `server/README.md` (Docker or plain `node server/index.cjs`) behind TLS. The first account is instance
admin; set `PUBLIC_URL` so invite links resolve.

## 6. Checks after wiring

- `cd server && npm test` and `cd client && npm test` still pass after the copy (paths unchanged inside the modules).
- Sign in on two machines against one server, edit the same task offline on both, reconnect: both converge, and the task
  history shows a `conflict` entry when text fields collided.
- Remove a member from a list: their app drops the list on the next sync (access epoch).
