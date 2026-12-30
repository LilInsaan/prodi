# Prodi multi-user architecture

Status: decided, 2 December 2026. Every choice below is final for phase 1; open points are
listed at the end with the phase that settles them.

## 1. Goals and rules

- Prodi becomes a company workspace in the ClickUp mould: organisations, Spaces, Folders, Lists, tasks, people, Teams, permissions,
  comments, mentions, an Inbox and activity history, synced in real time between members.
- Offline first. The app reads and writes a local SQLite database only; the network never blocks a click. Everything synced is
  readable and editable offline, and merges on reconnect.
- Self-hostable with no paid services: one Node process, SQLite by default, one Docker image.
- One engine: the same entity registry, ids, clocks and merge rule run on the server and in the app (`shared/`).
- Security: hashed passwords (scrypt), opaque session tokens stored hashed, rate limits on auth, parameterised SQL only, and
  authorisation checked on every operation on the server. The server never trusts the client's view of permissions.

## 2. Ids and clocks

- Every entity id is a UUIDv7 string (time ordered, 128 bits, valid Postgres `uuid`), generated on the device that creates it, so
  offline creation needs no server round trip. Ops have their own UUIDv7 ids, which make pushes idempotent.
- Ids that must converge when two devices create "the same" thing derive from their parts with a name-based UUID (version 8,
  SHA-256 of the parts): an assignment is `derived("assignment", taskId, userId)`, a watcher `derived("watcher", taskId, userId)`, a
  preference `derived("pref", userId, key)`. Two people assigning the same person offline produce one row.
- Legacy Prodi ids: task, list and checklist ids that are already UUIDs (Prodi uses `crypto.randomUUID()`) are kept. Older
  `id...` ids become `derived("legacy", userId, kind, oldId)`, so a re-run of the migration produces the same ids and the server
  drops the duplicates.
- Clock: a hybrid logical clock string per device, `MMMMMMMMMMMMMMM-CCCCC-node` (15-digit wall milliseconds, 5-digit counter,
  device id). Strings compare lexicographically, so "newer" is plain string comparison and ties break on the device id. The server
  rejects ops stamped more than 2 minutes in its future (code `clock_skew`); every response carries `serverTime`, which the client
  feeds into its clock.

## 3. Entities

Server-authoritative (changed through REST by admins, read by everyone through `/v1/me` and `/v1/orgs/:id/directory`):

| Entity | Fields | Notes |
|---|---|---|
| user | id, email (unique, lower case), name, password_hash, created_at, disabled_at | One account across organisations. |
| session | id, user_id, token_hash, device, created_at, last_seen_at, expires_at, revoked_at | 90-day sliding expiry. |
| org | id, name, personal, created_by, created_at | "Workspace". Each user owns one personal org. |
| member | org_id, user_id, role (owner, admin, member, guest), access_epoch, joined_at, removed_at | One owner per org. |
| team | id, org_id, name | Teams are user groups. |
| team_member | team_id, user_id | |
| invite | id, org_id, email, role, token_hash, invited_by, created_at, expires_at, accepted_at, revoked_at | 7-day link. |
| grant | org_id, subject_type (user, team), subject_id, object_type (space, folder, list, task, page), object_id, level | view, comment, edit, full. |

Synced through the op log (client may write; the server checks each op):

| Entity | Fields (op fields in snake_case) | Parent and location |
|---|---|---|
| space | name, color, private, statuses (json), rank, deleted | org |
| folder | space_id, name, color, private, rank, deleted | space |
| list | space_id, folder_id, name, color, private, statuses (json or null = inherit), rank, deleted | space, optional folder |
| task | space_id, list_id, parent_id, title, notes, notes_html, status, status_group, done_at, priority, start_date, start_time, due_date, due_time, time_estimate, tags (json), repeat (json), rank, private, extra (json), deleted | space, optional list, optional parent task (one level) |
| checklist_item | task_id, title, done, assignee_id, rank, deleted | task |
| assignment | task_id, user_id, active | task; id derived |
| watcher | task_id, user_id, active | task; id derived |
| comment | target_type (task, page), target_id, parent_id, body, body_html, assignee_id, resolved_at, edited_at, deleted | target; one reply level |
| page | space_id, folder_id, list_id, title, html, text, private, rank, deleted | Scratchbook page in a location |
| attachment | target_type, target_id, name, mime, size, sha256, storage_key, deleted | metadata only in phase 1 |
| pref | key, value (json), deleted | personal org, private to its user; id derived |

Every synced row also carries `org_id`, a denormalised `space_id`, `created_by`, `created_at` and `clocks` (json map field to clock).
`deleted` is a field like any other: deleting is a tombstone, restoring is setting it back.

Derived on the server (never written by clients):

| Entity | Fields |
|---|---|
| mention | id, org_id, source_type, source_id, target_type (user, team), target_id, created_at |
| notification | id, user_id, org_id, kind, entity_type, entity_id, actor_id, data (json), created_at, read_at |
| activity | id, seq, org_id, space_id, entity_type, entity_id, anchor_type, anchor_id, actor_id, verb, data (json), at |
| op | seq, id, org_id, space_id, entity, entity_id, anchor_type, anchor_id, actor_id, client_id, hlc, kind, data (json), relocated, received_at |

CRM records: phase 6 moves CRM contacts, companies and deals into the op log as entities `crm_contact`, `crm_company`, `crm_deal`,
`crm_activity`, each with `org_id`, a `space_id` (a CRM Space per org) and the existing `owner_id`, so CRM records follow the same
permissions, sync and history. Until then the CRM stays local in `crm.sqlite`, unchanged.

Statuses: `space.statuses` is a list of `{id, name, color, group}` where group is `not_started`, `active`, `done` or `closed`;
a List may override it. New Spaces get To do (not started), In progress (active), Complete (closed). Prodi's checkbox maps to the
status groups: checking sets the first closed status, unchecking the first not started status. "Done" for Today, Rewards and stats
means `status_group` is `closed`. The server fills `status_group` from the location's statuses whenever an op sets `status`.

## 4. Permissions

Org roles: owner and admin have full access to everything in the org (a self-hosted company owns its data). Members have full
access to everything public. Guests see only what is granted to them (never a whole Space).

Levels: none < view < comment < edit < full. Effective level of a user on an object, walking from the object up its chain
(subtask uses its parent task, then task, list, folder, space):

1. Owner or admin: full.
2. At each level, most specific first: the creator of that object gets full; else a grant to the user wins; else the highest grant
   to any of the user's Teams; else, if the object is private, the answer is none and the walk stops.
3. Past the Space: members get full, guests none.

What each operation needs (server, on every op):

| Operation | Needs |
|---|---|
| Read anything | view on its anchor (task, page, list, folder or space) |
| Create a Space | member role or above |
| Create a folder, list, task or page | edit on the location it goes into; moving needs edit on both sides |
| Change fields | edit on the object |
| Change `status` or `done_at` | edit, or comment when the user is an assignee |
| Delete, restore, change `private` or `statuses` | full on the object |
| Checklist items | edit on the task |
| Assign someone | edit on the task; the assignee must have view |
| Watch | self: view; someone else: edit |
| Comment | comment on the target; edit the body: author only; resolve: author, assignee or edit; delete: author or full |
| Preferences | own only |
| Invite, change roles, remove members | admin; only the owner can make or remove an admin |
| Grants | edit on the object, never above your own level; guests cannot grant; guests cannot be granted a Space |

Every grant, role, Team, membership, move or privacy change increments the org's `access_epoch`. The client sees a new epoch in its next
pull and re-reads a full snapshot, dropping rows it may no longer see.

## 5. Sync protocol

Op (wire format, JSON):

```
{ "id": "<uuidv7>", "org": "<org id>", "entity": "task", "eid": "<entity id>", "kind": "set",
  "fields": { "title": "Write brief", "status": "doing" }, "hlc": "001764633600000-00000-dev1" }
```

- One kind in phase 1: `set` (create when the row does not exist, otherwise update). Deleting sets `deleted: true`.
  Phase 3 adds `text` (a Yjs update for a rich-text field).
- Merge: per-field last writer wins by clock. A field changes only when the op's clock is newer than that field's stored clock.
  Server and client run the same `mergeFields` from `shared/lww.cjs`, so applying the same set of ops in any order gives the same row.
- Deletion is a sticky tombstone: concurrent edits do not undo it (they change other fields); only an explicit restore does.
- Sets (assignees, watchers) are rows with derived ids and an `active` field, which makes them last-writer-wins element sets.
- Order is a fractional `rank` string per sibling list.
- Rich text in phase 1: last writer wins on the whole field, and nothing is lost: every applied version is in the activity table,
  and a stale text value that loses is written there as a `conflict` entry the UI can offer to restore. Phase 3 switches
  `notes_html` and page `html` to Yjs documents (the server stores and relays opaque updates; it does not need Yjs).

Endpoints:

- `POST /v1/sync/push {clientId, ops:[...]}`: applied in order, each in its own transaction. Result per op: `applied` with its
  server sequence number, `duplicate` (already seen, with its seq) or `rejected` with a code (`forbidden`, `invalid`, `not_found`,
  `clock_skew`). Batches up to 500 ops.
- `GET /v1/sync/pull?org=&since=&limit=`: ops with seq greater than `since`, in order, filtered to what the user may read now, plus
  `{next, more, epoch}`. Moving a folder, list, task or page (Space, folder, list or parent changes) or changing `private` also
  increments the access epoch, so every member re-reads a snapshot: rows they can no longer see disappear, rows they can now see
  arrive with their children.
- `GET /v1/orgs/:id/snapshot`: every readable row with its clocks and the current sequence number, read in one transaction. Used on
  first sync, after an epoch change, and to recover from a rejected op.
- `GET /v1/entities/:entity/:id`: one row, for recovery after a rejection.
- WebSocket `/v1/ws`: the client sends `{type:"auth", token}` first (tokens are never in URLs). The server then sends small pokes:
  `{type:"ops", org, seq}`, `{type:"notifications"}`, `{type:"org", org}` (members, Teams or grants changed). The client answers a
  poke with a pull. Pull is the only way data arrives, so a lost poke costs latency, never data. Ping every 30 s.

Server-side effects of an op (same transaction): the op row with its sequence number; an activity row; watcher ops for the creator,
assignees, commenters, people assigned a comment and people mentioned (recorded as ordinary ops so every device converges);
mentions parsed from `notes`, `notes_html`, comment `body`/`body_html` and page `html`/`text`; notifications.

Mentions syntax: plain text `@[Name](user:<uuid>)` or `@[Name](team:<uuid>)`; HTML `<span data-mention="user:<uuid>">`.
Only people (or Team members) who can view the item are notified; others are ignored, which avoids leaking titles.

Inbox triggers (each switchable in prefs `notify`): `assigned`, `mentioned`, `comment_assigned`, `comment` (new comment or reply
on a watched task or page), `comment_resolved` (to whoever assigned it), `closed` (a watched task reaches a closed status).
The actor is never notified of their own action.

Offline queue (client): every local change is applied to the local store at once and appended to the outbox in the same SQLite
transaction. The sync engine pushes the outbox in order, removes acknowledged ops, and on `rejected` removes the op, logs it in
`rejected_ops` and reloads that entity from the server, so the local row returns to the truth.

## 6. Auth

- Email and password: scrypt (N=16384, r=8, p=1, 64-byte key, 16-byte salt) via `node:crypto`, compared with `timingSafeEqual`.
  Minimum 10 characters.
- Magic link: `POST /v1/auth/magic` always answers 202 (no account enumeration); the link token is 32 random bytes, stored hashed,
  valid 15 minutes, single use. Delivery goes through a queue in the
  database (`MAIL_MODE=smtp` with a built-in SMTP client, `log` by default, which never prints the link); see `server/README.md`, Email.
  Password reset (`/v1/auth/forgot`, `/v1/auth/reset`) and change (`/v1/auth/password`) use the same token and queue helpers.
- Sessions: 32 random bytes as base64url, stored as SHA-256, sent as `Authorization: Bearer`. 90-day sliding expiry, listable and
  revocable per device. OAuth (Google, Microsoft, generic OIDC) in phase 5 issues the same sessions.
- Registration: the first account on a fresh server is created freely and becomes the instance admin; after that,
  `REGISTRATION=invite` (default) only allows sign-up through an invite link, `open` allows anyone.
- Rate limits: auth routes 10 per minute per IP and 5 per minute per email; everything else 1,200 per minute per token. Responses
  carry `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`; overflow answers 429.
- On the Mac the session token is stored with Electron `safeStorage` (Keychain-backed), in the same `secrets.json` that
  `secret:get`/`secret:set` already use, under the name `sync.token`. It never reaches the page.

## 7. Server stack

- Node 24, no npm dependencies: `node:http`, `node:sqlite`, `node:crypto`, and a small RFC 6455 WebSocket server in
  `server/src/ws.cjs`. Nothing to compile, nothing to audit beyond the repo.
- SQLite in WAL mode by default (`DATA_DIR/prodi.sqlite`), schema in numbered migrations applied once. Data access goes through
  `server/src/db.cjs` only; Postgres arrives in phase 7 as a second adapter behind the same calls (the SQL uses only syntax both
  share: `on conflict`, `returning`, text ids, json as text).
- One Docker image (`node:24-alpine`), one volume for `DATA_DIR`, port 8080, runs as a non-root user.
- Transport security: the server speaks HTTP behind a TLS reverse proxy (Caddy example in the README), or HTTPS itself when
  `TLS_CERT` and `TLS_KEY` are set. With TLS it sends HSTS. The app refuses `http://` servers except `localhost` and `127.0.0.1`.
  Request bodies are capped at 2 MB, JSON only; responses set `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

## 8. Migration of today's single-user data

On first sign-in, the main process reads `prodi.json` and turns it into ops for the user's personal org:

- One Space "Personal" (statuses To do, In progress, Complete). Prodi lists become Lists in it, keeping ids, names, colours, order.
- Each task becomes a task: `title`, `notes`, `notes_html`, `listId` to `list_id` (null stays null: the Space's personal tasks),
  `date`/`time` to `start_date`/`start_time`, `deadline`/`deadlineTime` to `due_date`/`due_time`, `priority`, `tags`, `repeat`,
  `order` to `rank`, `done`/`doneAt` to status Complete or To do and `done_at`. Unknown task keys (for example `crm`,
  `repeatNextId`) go into `extra` so nothing is lost. Checklist items become checklist items.
- The Scratchbook main page and every `settings.scratchPages` tab become pages in the Personal Space.
- Settings, timer, sessions, rewards and chats stay local in `prodi.json` in phase 1 (personal, device-centred data). Phase 2
  syncs a whitelist of settings as `pref` rows.
- All ops are stamped with one clock and deterministic op ids (derived from entity id and field set), so the migration can run again
  safely; the server answers `duplicate`.

## 9. Client changes

New main-process modules (in `source/app/sync/`, copied from this folder's `client/` and `shared/`):

- `store.cjs`: local SQLite (`sync.sqlite` in Prodi's data folder) with the same entity tables as the server, plus `outbox`,
  `meta` (device id, clock, user, cursors, epochs), `members` cache and `rejected_ops`. `applyLocal`, `applyRemote`, `applySnapshot`,
  queries.
- `api.cjs`: HTTP calls with the bearer token.
- `sync.cjs`: the sync engine: WebSocket with reconnect and exponential backoff (1 s doubling to 60 s, with jitter), pull on poke
  and on a 5-minute safety timer, push when the outbox is not empty, events `changed`, `status`, `notifications`.
- `docbridge.cjs`: turns a Prodi document change into ops (`diffDocument(prev, next)`) and turns the store back into the
  document's `tasks` and `lists` (`materialize`). The migration (`migrate`, `migrationChanges`) is the Personal Space plus
  `diffDocument(empty, doc)`, with op ids derived from content and a `migrated:<org>` flag so it runs once.
- Clock correction: every response carries `serverTime`; the store keeps the offset when the Mac's clock is more than 30 s off,
  stamps with corrected time, and re-stamps a queued op the server refused as `clock_skew`.

The renderer keeps working unchanged at first: `document:save` still arrives in main.js; main.js keeps writing `prodi.json`, and
when sync is on it also calls `docbridge.diffDocument(previous, incoming)` and `store.applyLocal(ops)`. When remote ops change tasks
or lists, main.js rebuilds those keys with `materialize`, bumps `updatedAt` and sends the existing `document:changed`. Shared
features (assignees, watchers, comments, Inbox, members) reach the page through a new `sync:*` IPC namespace. INTEGRATION.md has the
exact steps.

## 10. Phases

1. Foundation (this delivery): shared engine, server with auth, orgs, members, Teams, invites, grants, Spaces, Folders, Lists, tasks,
   checklists, assignments, watchers, comments with threads and assignment, mentions, notifications, activity, op-log sync and
   WebSocket push, Docker image; client store, op queue, sync engine, migration and document bridge. Tested; not wired into the app.
2. Wiring: sign in, migration on first sign-in, two-way bridge with `prodi.json`, sync status in Settings, pref sync.
3. Sharing UI: Spaces in the sidebar, members page, invites, assignee picker, watchers, comments panel with @mention, Board and
   Calendar views, Me mode; Yjs for notes and pages.
4. Inbox and notifications UI; dependencies; time estimate and focus sessions as tracked time; custom fields per Space.
5. Presence, OAuth, webhooks with HMAC secrets, email digest.
6. CRM in the op log.
7. Postgres adapter, op-log compaction (snapshot plus tail), attachment blob storage.
