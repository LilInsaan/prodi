# Prodi server

The self-hostable sync server for Prodi teams: accounts, organisations, members, Teams, invites, permissions, Spaces, Folders,
Lists, tasks, checklists, assignees, watchers, comments with threads and assignment, @mentions, an Inbox, activity history, and
real-time sync. Node 24 and nothing else: no npm packages, no paid services. Design: `../ARCHITECTURE.md`.

## Run it

```bash
# From the folder that holds server/ and shared/
node server/index.cjs                      # http://localhost:8080, data in server/data/
```

With Docker:

```bash
docker build -f server/Dockerfile -t prodi-server .
docker run -d --name prodi -p 8080:8080 -v prodi-data:/data \
  -e PUBLIC_URL=https://prodi.example.com -e TRUST_PROXY=1 prodi-server
```

The first account created on a fresh server becomes the instance admin. After that, people join through invites unless
`REGISTRATION=open`.

## Settings (environment)

| Variable | Default | Meaning |
|---|---|---|
| `PORT`, `HOST` | `8080`, `0.0.0.0` | Where to listen. |
| `DATA_DIR` | `server/data` (`/data` in Docker) | Holds `prodi.sqlite` and the attachment files in `blobs/`. Back this folder up. |
| `PUBLIC_URL` | `http://localhost:PORT` | Used in invite, sign-in and reset links, which open the pages `/invite`, `/signin` and `/reset` on this server. |
| `REGISTRATION` | `invite` | `open` lets anyone sign up. |
| `MAIL_MODE` | `log` | `smtp` delivers mail through the `SMTP_*` settings. `log` delivers nothing and only prints that a mail would go out and to whom (never the link). `memory` is for tests. See Email below. |
| `MAIL_FROM` | unset | The sender, for example `Prodi <prodi@example.com>`. Required with `MAIL_MODE=smtp`. |
| `SMTP_HOST`, `SMTP_PORT` | unset, `587` | The mail server. The port defaults to 465 with `SMTP_SECURE=tls`, 25 with `none`. |
| `SMTP_SECURE` | `starttls` | `starttls` upgrades the connection and refuses a server that does not offer it. `tls` (also `ssl`, `true`) is TLS from the first byte, normally port 465, and is implied by port 465. `none` is plain text, only for a relay on the same machine. |
| `SMTP_USER`, `SMTP_PASS` | unset | Sign-in for the mail server (AUTH PLAIN or LOGIN, whichever it offers; `SMTP_AUTH=PLAIN` or `LOGIN` forces one). A password is never sent without TLS unless the server is on this machine. |
| `SMTP_EHLO_NAME` | host of `PUBLIC_URL` | The name announced in EHLO. |
| `SMTP_CA_FILE` | unset | A PEM file with the certificate authority to trust, for a relay with a private certificate. Certificates are always checked. |
| `SMTP_ALLOW_INVALID_CERT` | off | `1` skips certificate checks. For tests only; the server prints a warning. |
| `MAIL_LOG_LINKS` | off | `1` makes log mode print the whole message, links included. For local development only: invite and reset links are secrets. |
| `TRUST_PROXY` | off | Set `1` behind a reverse proxy you run, so rate limits use the client address the proxy appends to `X-Forwarded-For` (the last entry). Without it the header is ignored. Do not set it when the port is reachable directly. |
| `MAX_BLOB_MB` | `100` | Largest attachment file, per file. Also the largest `size` an `attachment` row may carry. |
| `ORG_QUOTA_MB` | `5120` | Total unique attachment bytes per organisation. |
| `BLOB_GRACE_DAYS` | `7` | How long a file nobody refers to is kept before garbage collection deletes it. |
| `TLS_CERT`, `TLS_KEY` | unset | Paths to a certificate and key to serve HTTPS directly (adds HSTS). |
| `ALLOWED_ORIGINS` | unset (no CORS) | Comma separated exact origins (`https://app.example.com`) that browsers may call from. `*` and `null` are ignored. Answers name the one origin that asked and never allow credentials. |
| `AUDIT_RETENTION_DAYS` | `365` | Audit log entries older than this are deleted. `0` keeps them forever. |
| `MAX_ORGS_PER_USER` | `20` | Organisations one person may own (the personal one does not count). `0` turns any cap below off. |
| `MAX_MEMBERS_PER_ORG` | `500` | Active members plus open invites in one organisation. |
| `MAX_SPACES_PER_ORG` | `200` | Spaces in one organisation. |
| `MAX_ROWS_PER_ORG` | `500000` | Rows (all entity tables, deleted ones included) in one organisation. |
| `OPS_PER_MINUTE` | `6000` | Ops one person may push per minute; over it a push gets `429 ops_rate_limited`. |
| `MAX_SOCKETS_PER_USER` | `10` | Open WebSockets per person; the oldest give way (close code 4008). |
| `OPLOG_RETENTION_DAYS` | `90` | Ops older than this are compacted away (see Retention). `0` keeps all. |
| `ACTIVITY_RETENTION_DAYS`, `NOTIFICATION_RETENTION_DAYS` | `365`, `90` | Older activity and notifications are deleted. `0` keeps all. |
| `SCRYPT_CONCURRENCY`, `SCRYPT_QUEUE` | `2`, `200` | Password hashes that run at once, and how many may wait; beyond that sign-in answers `503 busy` with `Retry-After`. |

## Email

Invites, reset links, sign-in links and the password changed notice go out by email in English, Spanish, Turkish or Arabic (the
`lang` field of the request, else the `Accept-Language` header, else English). Nothing waits for the mail server: each message is written to
an `outbox` table and a worker sends it, retrying after 1 minute, 5, 15, 60, 180, 360 and 720 minutes (8 tries, about 22 hours), so a restart
or an outage loses nothing. A 5xx answer from the mail server (bad address, refused) fails at once without retries. The message body, which holds
a bearer link, is erased as soon as the message is sent or has failed for good. Rows older than 30 days are deleted.

How an admin sees what happened:

- The invite response has `mail_status`: `queued` (on its way), `sent`, `failed` or `logged` (log mode, nothing was delivered). It also still
  returns `link`, so the admin can copy it and send it by hand whatever happens to the mail.
- `GET /v1/orgs/:org/outbox` (owner and admin only) lists recent messages for the organisation with `kind`, `to`, `status`, `attempts`, a short
  `error`, and times. No subject, no body, no link. Each row has `ref`, the invite id.

Setting it up with any provider that offers SMTP (your own server, or a transactional mail service): create an SMTP user for Prodi, publish
SPF and DKIM for the sender domain as the provider describes (otherwise mail lands in spam), then set

```bash
MAIL_MODE=smtp
MAIL_FROM="Prodi <prodi@example.com>"
SMTP_HOST=smtp.example.com
SMTP_PORT=587          # 465 with SMTP_SECURE=tls
SMTP_USER=...          # from the provider
SMTP_PASS=...          # keep it in the container's secret store, not in a file in the repository
```

Restart, invite yourself at a second address and check `GET /v1/orgs/:org/outbox`. The server logs one line per failure (the reason, never the
password or a link). It does no bounce handling: a message the receiving server accepts and later rejects is reported only to `MAIL_FROM`.

The pages the links open are static and tiny (`GET /invite`, `/signin`, `/reset`). The token is in the URL after `#`, which browsers never send,
so it does not appear in any log. `/invite` and `/signin` show the link with a Copy button to paste into Prodi; `/reset` has the new password form.
Their Content-Security-Policy is `default-src 'none'` with the page's one script and one style allowed by hash, `connect-src 'self'` and
`frame-ancestors 'none'`. The Open Prodi button uses the `prodi://` scheme the app registers; the app does not act on invite, sign-in or reset
links yet, so it only brings the app forward.

Passwords:

- `POST /v1/auth/forgot` `{email, lang?}`: always `202 {ok:true}`, whether or not the address has an account, rate limited like sign-in, at most one mail
  a minute per account. The link works once and for 30 minutes; only its hash is stored.
- `POST /v1/auth/reset` `{token, password}`: sets the password (10 to 200 characters), signs the account out everywhere, closes its open
  WebSockets, and sends the notice. `400 reset_invalid` for an unknown, used or expired token.
- `POST /v1/auth/password` `{current, password}` (signed in): `403 wrong_password` unless the current password is right (5 tries a minute); signs out
  the other sessions and sends the notice. `400 no_password` for an account that never had a password: use forgot.

## Audit log

Security events go to the `audit_log` table: time, actor, address (as the `TRUST_PROXY` logic sees it), event, organisation, target, outcome
(`ok`, `fail`, `denied`, `duplicate`) and a few non-secret details. Tokens, passwords and links are never stored; a sign-in for an unknown address
keeps only a short fingerprint of it. Events: `auth.register`, `auth.login`, `auth.logout`, `auth.magic_request`, `auth.magic_verify`, `auth.rate_limited`
(once per address a minute), `session.revoke`, `password.forgot`, `password.reset`, `password.change`, `org.create|rename|transfer|delete`, `invite.create|accept|revoke`,
`member.role_change|remove|leave`, `team.create|update|delete`, `grant.set`, `quota.rejected` (file quota and caps), `user.disable|enable|force_signout|admin_grant|admin_revoke|delete`.

- `GET /v1/orgs/:org/audit` (owner, admin): that organisation's events, newest first, without addresses.
- `GET /v1/admin/audit` (instance admin): everything, with addresses; filters `org`, `actor`.
- Both take `limit` (up to 200), `before` (the `next` of the previous page) and `event` (a prefix such as `invite.`).
- Code that adds a route calls `audit.record({ event, actor, ip, org, targetType, target, outcome, detail })` (`ip` is `ctx.ip`); it never throws.

## Administration

The first account on a fresh server is an instance admin. The flag is read from the database on every call.

- `GET /v1/admin/users?q=&disabled=1&limit=&offset=`: accounts with organisation and session counts. `GET /v1/admin/orgs`: all organisations.
- `POST /v1/admin/users/:id/disable|enable|signout`: disabling ends every session and closes the person's sockets at once.
- `POST /v1/admin/users/:id/admin` `{admin:true|false}`: never removes, disables or deletes the last instance admin (`409 last_admin`).
- `DELETE /v1/admin/users/:id` and `POST /v1/me/delete` `{password}`: delete an account and its personal organisation. `409 owns_orgs` while the person owns an
  organisation: transfer or delete it first. Rows they wrote in shared organisations stay, with their id.
- Organisation owners: `PATCH /v1/orgs/:org` `{name}`, `POST /v1/orgs/:org/transfer` `{user}` (the old owner becomes admin), `DELETE /v1/orgs/:org?confirm=<exact name>`
  (removes everything, files included).
- Removing a member or leaving closes that person's sockets after telling them (`org` poke, close code 4004); the client reconnects.

## Limits and retention

Caps are listed in the settings table and answer `403 limit_reached` with the setting's name (or a rejected op with the same code inside a push).
A background job (at start, then every 6 hours) deletes old activity, notifications, audit entries, ended sessions and used sign-in links, and compacts the op log.
Compaction never touches the entity tables, so snapshots stay exact. Each organisation records the highest deleted op number; a pull with an older cursor gets
`{ops:[], resync:true, epoch:-1}`, which makes the app fetch a fresh snapshot (it keeps changes not yet sent). The newest op of an organisation is always kept.

## Registration and enumeration

With `REGISTRATION=open`, signing up with an address that already has an account answers exactly like a new sign-up (`201`, a token, the name that was sent);
nothing is created, and the real owner gets a short notice mail (at most one an hour). The token is a decoy and is not a session. With an invite the 409
`exists` is kept: only someone holding an invite for that address sees it, and it tells them to sign in and accept. In invite mode every uninvited sign-up gets `403 invite_required`.
Trade-off: without email verification this only hides the difference for one call. Whoever signs up and then calls any endpoint with the token sees a 401 for an existing account.
The proper fix is to create accounts only after a verified link; until then use invite-only sign-up for a company server.

## HTTP headers and CORS

Every response carries `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
`Cache-Control: no-store`, `X-Frame-Options: DENY`; HSTS is added with `TLS_CERT` or, behind `TRUST_PROXY`, when the proxy says `https` or `PUBLIC_URL` is https.
A route overrides any of it with `route(method, path, handler, { headers: {...} })` or by passing headers to `res.writeHead` (the landing pages and file downloads do).
CORS is off unless `ALLOWED_ORIGINS` lists origins; preflights from other origins get `403`.

## Data at rest

`prodi.sqlite` (and its `-wal` and `-shm` files) is created with mode 0600 and `DATA_DIR` and `blobs/` with 0700. Nothing is encrypted by the server: use an encrypted disk or volume
(LUKS, FileVault, your cloud provider's volume encryption) for `DATA_DIR`, and encrypt backups before they leave the machine. Threat notes: `../../docs/SERVER-SECURITY.md`.

## TLS

Run it behind a TLS proxy, or give it a certificate. A Caddy example (automatic certificates):

```
prodi.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

The Prodi app refuses plain `http://` servers except on `localhost`.

## Backups

SQLite in WAL mode. For a consistent copy while running: `sqlite3 /data/prodi.sqlite ".backup /backups/prodi.sqlite"`, or stop the
container and copy the volume.

## API in short

All bodies are JSON. Authenticated calls send `Authorization: Bearer <token>`. Every response carries `serverTime`.

- Accounts: `POST /v1/auth/register`, `/v1/auth/login`, `/v1/auth/magic`, `/v1/auth/magic/verify`, `/v1/auth/forgot`, `/v1/auth/reset`, `/v1/auth/password`, `/v1/auth/logout`; `GET /v1/me`;
  `GET /v1/sessions`, `DELETE /v1/sessions/:id`.
- Organisations: `POST /v1/orgs`; `GET /v1/orgs/:org/directory`; `PATCH|DELETE /v1/orgs/:org`, `POST /v1/orgs/:org/transfer`, `GET /v1/orgs/:org/audit`, `PATCH|DELETE /v1/orgs/:org/members/:user`;
  `POST|GET /v1/orgs/:org/invites`, `DELETE /v1/orgs/:org/invites/:id`, `POST /v1/invites/accept`, `GET /v1/orgs/:org/outbox`;
  `POST /v1/orgs/:org/teams`, `PUT|DELETE /v1/orgs/:org/teams/:team`; `PUT /v1/orgs/:org/grants`.
- Sync: `POST /v1/sync/push`, `GET /v1/sync/pull?org=&since=&limit=`, `GET /v1/orgs/:org/snapshot`, `GET /v1/entities/:entity/:id`.
- Attachment files (any content type, raw body): `PUT /v1/orgs/:org/blobs/:sha256` (needs `Content-Length`; non-guest members; `201 {sha256,size}`,
  or `200 {sha256,size,existing:true}` if the org already has it; `422 hash_mismatch`, `413 too_large`, `413 quota_exceeded`, `411 length_required`,
  `400 invalid_hash`); `GET` and `HEAD /v1/orgs/:org/blobs/:sha256` (bytes as `application/octet-stream` with `Content-Length`, `ETag`,
  `Content-Disposition: attachment`, one `Range: bytes=a-b`; `404` unless the caller can view a live `attachment` row of that org with that hash);
  `GET /v1/orgs/:org/usage` -> `{blobBytes, quotaBytes, blobCount}`.
- Admin (instance admins): `GET /v1/admin/users|orgs|audit`, `POST /v1/admin/users/:id/disable|enable|signout|admin`, `DELETE /v1/admin/users/:id`; `POST /v1/me/delete`.
- Inbox and history: `GET /v1/notifications`, `POST /v1/notifications/read`, `GET /v1/activity?type=&id=`.
- WebSocket `/v1/ws`: send `{"type":"auth","token":"..."}` first; the server then sends `ops`, `notifications` and `org` pokes.
- `GET /healthz`; `GET /invite`, `/signin`, `/reset` (the landing pages, HTML).

Rate limits: sign-in routes 10 per minute per address; a sign-in blocks after 5 failed attempts per minute for one email from one address (a success clears them, and failures from other addresses do not count against it; 50 failures per minute across all addresses also block); other calls 1,200 per minute per session.
Headers `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.

## Attachment files

Files are stored by content: `DATA_DIR/blobs/<org>/<aa>/<bb>/<sha256>`, written to `DATA_DIR/blobs/tmp`, fsynced and renamed into place, with one
`blobs` row per file and organisation. Two organisations never share a file or a quota. An `attachment` row may be created before its file is uploaded
(the app works offline); downloads answer 404 until the file exists. The server validates every `attachment` op: `sha256` is 64 lowercase hex,
`storage_key` must equal it (it is filled in when only the hash is sent), `size` is a whole number up to `MAX_BLOB_MB`, `name` loses control
characters and path separators and is cut to 255 characters, `mime` is at most 127.

Garbage collection runs at start and every 6 hours. It deletes a file once no live attachment row refers to it and it has been unreferenced for
`BLOB_GRACE_DAYS`, plus orphan files with no database row, temp files older than a day and empty folders. Restoring a deleted row after that
needs the file uploaded again. Back up the whole `DATA_DIR`, not only `prodi.sqlite`.

## Tests

```bash
cd server && npm test          # 198 tests (run with Node 24): auth and rate limits, permissions, offline reconcile, mentions and the Inbox, invites, attachment files, audit log, admin, caps, retention, headers and CORS, async hashing, SMTP client against a fake server, mail queue, password reset, landing pages
cd client && npm test          # 8 tests of the app-side modules against a real server
```
