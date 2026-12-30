# Server security notes

Scope: `multiuser/server`. Settings and routes are in `multiuser/server/README.md`.

## What the server defends against, and how

| Threat | Defence |
|---|---|
| Stolen database file or backup | Passwords are scrypt hashes, tokens are stored as SHA-256. Files are mode 0600/0700. Content is not encrypted: use disk or volume encryption and encrypt backups. |
| Password guessing and lockout of others | Sign-in limits per address and per email plus address, counting only failures; hashing runs off the event loop, at most 2 at a time, queue of 200, then `503 busy`. |
| Account enumeration | Login, magic link and forgot password answer alike for known and unknown emails. Open sign-up answers a duplicate like a new account (decoy token, notice to the owner). See the trade-off in the README. |
| A removed or disabled person keeps access | Disable, force sign-out, session revoke, logout and password change close the matching sockets at once; removal from an organisation closes the person's sockets; a 30 second sweep closes any socket whose session ended by another path. Ops are authorised per call anyway. |
| Insider abuse and incident review | Audit log of sign-ins, failures, sessions, role and grant changes, invites, removals, admin actions, password events and quota refusals, with the address. Org admins read their organisation's events, instance admins everything. Retention 365 days by default. |
| Resource exhaustion by one account | Caps on organisations, members, spaces, rows, ops per minute and sockets per person; body, field, file and org storage limits; env settings with safe defaults. |
| Unbounded growth | Retention job for the op log, activity, notifications, audit entries, ended sessions and links. Op compaction forces stale devices to resync instead of losing data. |
| Browser based attacks on the API | CSP `default-src 'none'`, `frame-ancestors 'none'`, no sniffing, no referrer, no store, HSTS over TLS. CORS is off unless `ALLOWED_ORIGINS` names origins, never `*`, never credentials. Auth is a bearer header, so cookies and CSRF do not apply. |
| Last admin locked out | Cannot remove, disable or delete the last instance admin. |

## Operating notes

- Behind a proxy set `TRUST_PROXY=1` and bind the server to loopback or a private network so `X-Forwarded-For` cannot be forged; the audit log and rate limits use the last hop.
- The audit log holds addresses and ids: personal data. Keep `AUDIT_RETENTION_DAYS` as short as your policy allows, and restrict who is an instance admin.
- Deleting an account removes the personal organisation and the person's sessions, memberships and notifications. Content they wrote in shared organisations stays, tagged with their id (which no longer resolves to a name). Audit rows keep the id.
- Migrations added here are 4 (audit_log) and 5 (ops_floor and retention indexes); the email work holds 3.

## What remains open

- No email verification before an account exists, so open sign-up can still be probed with one extra call (use invite-only for a company). Nobody proves they own an address in open mode.
- Rate limits, sockets and the row-count cache live in memory: they reset on restart and are per process (one server only).
- The audit log is in the same database as the data; an attacker with write access to the file can edit it. Ship it to an external log if that matters.
- The audit log is not capped by size, only by age; a flood of failed sign-ins from many addresses grows it (each address is limited to 10 attempts a minute).
- A retried push of an op older than the retention window is applied again (rows merge by clock, so the result is the same, but the activity feed shows it).
- Deleted rows (tombstones) and old blobs of live organisations are not purged; `MAX_ROWS_PER_ORG` counts them.
- Per-op caps run at push time and are approximate (the row count is cached for 10 seconds), and a rejected create makes the app drop its local copy of that row; the app does not yet show a clear message for `limit_reached`.
- The app does not yet handle the open sign-up decoy: after a duplicate sign-up its token fails with 401 on the first call.
- WebSocket handshakes do not check `Origin`; they are authenticated by the first message token, so this is low risk.
- The instance admin routes have no UI. No two-factor sign-in, no sign-in alerts by mail, no IP allow-list.
- SQLite is single writer and every request runs on one thread: a very large organisation snapshot still blocks the loop for its duration.
