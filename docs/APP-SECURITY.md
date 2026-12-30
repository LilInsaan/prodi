# Prodi app security review (main process, preload, connector, MCP host, CLI, CRM, sync)

Scope: `source/app` (main.js, start.js, preload.js, ai-proxy.js, connector-server.js, connector-tools.js, mcp-host.js, attach-copy.js,
spell.js, cli/prodi.js, crm/, sync/) and the page code that decides what Spark, agents and connected apps may do. Written for an
open source release: assume the attacker reads this code. No secrets or personal data appear here. File:line references are to the
tree at version 1.6.1; the "Status" column says what this branch did about it.

Severity: High = an attacker with no local access can read secrets or make the app act for them. Medium = needs a trick the user can
be led into, or a local foothold, and has real impact. Low = hardening or small impact. Info = checked, holds.

## 1. How the app is put together (what was mapped)

| Area | Finding | Where |
|---|---|---|
| Windows | `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity` left at its default (on), no `webview`, no `nodeIntegrationInSubFrames`. Four windows (main, notch, widget, quick add) load the same file with a `surface` query. | main.js:624-632 |
| Navigation | `will-navigate`, `will-redirect` and `will-frame-navigate` refuse anything but the page itself; `window.open` is denied and only `https:` and `mailto:` go to `shell.openExternal`. `will-attach-webview` is blocked. Permissions: notifications, clipboard write, fonts, microphone (audio only). | main.js:1441-1460, 1493-1494 |
| IPC sender check | `start.js` wraps `ipcMain.handle` and `ipcMain.on` before any module registers, so every channel (main, connector, MCP, CRM, sync, spell, AI proxy) accepts only a top frame whose URL is the packed `app/index.html`. | start.js:8-24 |
| CSP | `default-src 'none'`, script hashes only (no `unsafe-inline` for scripts), `connect-src` two API hosts, `img-src data: blob:`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`. `style-src 'unsafe-inline'` stays (React inline styles; no external loads are possible, so CSS cannot exfiltrate). | index.html meta, source/csp.cjs |
| Preload | `contextBridge` exposes named functions only. Sync channels go through an allow list. | preload.js |
| External open | `shell.openExternal` only after the scheme check (main.js:603, 1446, 1454); MCP sign-in opens a URL that passed `prodiSafeAddress` (https or localhost). | mcp-host.js:288 |
| Child processes | `xattr` (fixed path and arguments), `osascript` (fixed scripts), `shortcuts run` (fixed names), `id -F`, the packed `prodi-listen` helper (locale from a fixed list), MCP stdio servers (see 4). No `shell: true` anywhere. | main.js:37, 123, 463, 760, 1127; crm/register.cjs:19 |
| Paths from the page | Attachments: `attach:*` resolve inside the Attachments folder (`prodiAttachInside`, `attachSource` with `realpath`); names are cleaned (`attachFileName`); `attach:restore` and `attach:save` build names without separators. `file:export` and `file:import` always go through a native dialog. Sync blobs are named by a validated SHA-256. | main.js:38-104, 166-188, 1226-1240; attach-copy.js; sync/blobs.cjs:114-150 |
| Protocol handler | `prodi://` (add, focus, open, assistant). Delivered to the page from `open-url` and `second-instance`. | main.js:1376-1390; page `KL()` |
| Debug port | A packed app refuses `--remote-debugging-port` and `--inspect` unless a throwaway data folder is set; `DAYBOOK_TESTING` only works unpacked. | main.js:480-490 |
| Local connector | Binds `127.0.0.1` only; bearer token (256 bit, in safeStorage, constant-time compare); `Host` must be loopback with the exact port (DNS rebinding); any `Origin` header is refused (browsers); 1 MB body, 60 failed attempts per 10 s; read only by default; `delete_task` asks in the UI. | connector-server.js:127-160 |
| CLI | `prodi` talks to the connector on `127.0.0.1` with a token from `~/.prodi/cli/config.json` (mode 0600, folder 0700). No socket, no extra port. | cli/prodi.js, main.js:191-214 |
| MCP host | Stdio command runs only after a native confirmation dialog whenever command, args, env or folder change; `DYLD_*`, `LD_*`, `NODE_OPTIONS` and similar are dropped; HTTP servers must be https (or localhost); OAuth with PKCE, `state` checked, loopback callback; env and headers sealed with safeStorage. | mcp-host.js:399-420, 499-525 |
| CRM | SQL is parameterised; the few built strings (sort and filter columns, statistics fragments) come from allow lists or sanitised keys. Backups use `vacuum into` with an internal name. | crm/crm.cjs:394, 449-508; crm/stats.cjs:19-30 |
| Sync client | https required (http only for localhost); session token in safeStorage under a `sync.` name the page cannot read; the page only sees error codes. | sync/client/api.cjs:7-12; sync/register.cjs:44; main.js:1434 |
| Import and export | Import keeps AI provider and address, MCP, Safety, the audit log and run history as they are on this Mac; agents arrive switched off, asking first, without reach. | page `pM()` |

## 2. Findings

| ID | Severity | Finding | Where | Status |
|---|---|---|---|---|
| S1 | High | AI keys are stored in the keychain but `secret:get` hands the plain key to the page, which keeps it in memory and builds the `Authorization` header itself. Anything that runs in the page (a rendering bug, a future XSS, a bad import) can read and send it. | main.js:1435; page `Hc`, `XL`, `Uy` | Fixed: the page only sees a placeholder; the main process swaps in the key, only for the provider's own host (ai-proxy.js). |
| S2 | High | Prompt injection through task text. Text from a shared list, a comment, a link-created task or an MCP result reaches Spark, agents (`task_added` puts the new task's title straight into the agent's prompt) and connected apps. Default Safety lets low and medium actions (create, change, complete tasks, change settings) run without asking, and an MCP tool the server marks read-only never asks. | page `prodiPolicy`, `prodiGuardedRun`, agent triggers, connector call handler | Fixed: runs that touch untrusted text are tainted and every change asks (see section 3). |
| S3 | Medium | The audit log is a SHA-256 chain computed in the page and stored in `prodi.json`. Anyone who can edit the file can rewrite history and recompute the chain; it is also in every backup and export. | page `prodiAudit`, `prodiVerifyAudit` | Fixed: the log lives in the main process, each entry carries an HMAC with a key in safeStorage, a sealed head record catches a cut tail. |
| S4 | Medium | Import accepted `voiceBase` and `aiProtocol` from the file. `voiceBase` is the address speech goes to and the AI key travelled with it, so a crafted "backup" could send the key to another host. Import and export also carried every `prodi.*` page storage entry, including `prodi.aiKey.*` (sealed key blobs in the web build). | page `pM()`, export function | Fixed: both are kept as on this Mac; key entries are never exported or imported; keys are only attached for the provider's own host. |
| S5 | Medium | `attach:open` used a deny list of file types: `.html`, `.htm`, `.svg`, macro Office files and others opened in their app. Files fetched from a teammate carried no quarantine flag, so Gatekeeper did not check them. | main.js:61, 46 | Fixed: longer list, quarantine on the named link. |
| S6 | Medium | A connected app (Claude Desktop, Cursor, the CLI) that reads a task from a shared list and then writes was never gated: the grant lives for one call and nothing links the read to the write. | page connector handler | Fixed: per client taint for 10 minutes after it read shared text; changes then ask in Prodi. |
| S7 | Medium | MCP tools: the `readOnlyHint` that decides "no confirmation" comes from the server itself. A malicious or compromised server can mark a destructive tool read-only. | mcp-host.js:186; page `prodiPolicy` | Left. The user chose to connect that server; after reading shared text, every external tool asks, read-only or not. Documented for the owner. |
| S8 | Low | `prodi://add` from any web page creates a task. Not dangerous alone, but it is an injection channel. | main.js:1381; page `KL()` | Fixed: such tasks count as untrusted text (taint) but the link keeps working. |
| S9 | Low | `ai:request` is an open relay for the page to any https host or localhost, with caller headers. Needed because the owner picks the service. The CSP already stops the page itself from connecting elsewhere. | ai-proxy.js:30-60 | Left, by design. Keys no longer travel in page-built headers (S1). |
| S10 | Low | `connector:token` and `cli:install` give the connector token to the page. Needed by Settings. | connector-server.js:224 | Left. |
| S11 | Low | `prodiAttachInside` uses `path.resolve` without `realpath` (a symlink planted inside Attachments could point out). Needs local write access to that folder. | main.js:38 | Left; the download paths use `realpath`. |
| S12 | Low | The CLI launcher falls back to `ELECTRON_RUN_AS_NODE`, which the packed app's fuse disables, so without Node installed `prodi` opens the app instead of running. A functional gap, not a hole. | main.js:208 | Left; Node is needed for the CLI. |
| S13 | Low | Page can save any document object and read files through the dialogs it opens itself; `file:import` reads a whole file into memory. | main.js:1168, 1234 | Left; the page is trusted and the dialogs need the person. |
| S14 | Low | CRM records and notes are treated as the user's own text. Records imported from CSV or filled from an email connector are not marked untrusted. | crm/, page `prodiCrmRun` | Left; documented. MCP results taint the run anyway. |
| S15 | Info | Connector rate limit counts only failed sign-ins, so a stranger cannot lock the real app out; the token has 256 bits. | connector-server.js:143 | Holds. |
| S16 | Info | Sync remote `extra` is spread into local tasks; attachments paths are dropped and files are named by hash, so a teammate cannot point the app at a local path. | sync/client/docbridge.cjs:348 | Holds. |
| S17 | Info | Markdown in Spark answers is rendered as text with React; only `https?://` text becomes a link, and a click goes through `will-navigate` to the browser. | page `prodiMarkdown22` | Holds. |

Counts: High 2, Medium 5, Low 7 (S8 to S14), Info 3. Fixed: S1 to S6 and S8. Left: S7, S9 to S14.

## 3. What the three open items became

**(b) Keys.** Provider keys are stored once, in `secrets.json` under `prodi.aiKey.<provider>`, sealed with safeStorage. `secret:get` now
returns the placeholder `prodi-key:<provider>` (never the key) and `secret:set` takes a new key. The page builds its request with the
placeholder; `ai-proxy.js` swaps it for the real key, only when the request goes to that provider's own host (or any host the owner
typed, for the "other service" and local providers). The old unencrypted localStorage keys are still moved into the keychain once, as
before. A key never appears in `prodi.json`, in the daily backups, in an export or in the page's memory after saving.

**(c) Audit log.** `audit-log.js` (main process) keeps `Audit/audit.log`, one JSON line per entry: number, time, actor, tool, tier,
decision, detail, the page's own sequence and hash, and `mac = HMAC-SHA256(key, entry fields + previous mac)`. The key is 32 random bytes in
`Audit/audit-key`, sealed with safeStorage. `Audit/audit-head` records the newest number and mac and is itself tagged with the key, so a
cut tail, a deleted log or a rewritten head is noticed. The page still writes its own list into `prodi.json` (the Settings table reads it) and
sends every entry to the main process through `audit:append`. "Check the log" calls `audit:verify` with what the document holds: the signed chain
must be intact, and every entry in the document must match one the main process signed, so editing `prodi.json` to hide, change or invent a line
is noticed. Entries the document held before this version move into the signed log once (`audit:import`, only when their own chain is intact).
Limits: someone who can put back an older matching copy of the whole `Audit` folder, or who runs code as the signed-in user and can use the
keychain, is not stopped; a line deleted from the document alone (without the signed log) is not flagged, the signed log still has it (`audit:list`).
Without a keychain (some test machines) the key is stored plain and the check says so.

**(a) Prompt injection.** Untrusted text is: tasks in lists shared with a team (`list.workspace`), tasks created from a `prodi://` link or from an
imported file (`task.untrusted`), and the results of other apps' tools (MCP). A run (one Spark answer, one agent run, one connected app) is
tainted when its prompt or any tool result it has read mentions such a task (by id), or after any other app's tool result. A tainted run never
changes anything without a yes in the existing approval dialog: levels set to Allow become Ask, "Always allow" is not offered, the dialog says why,
and the audit entry notes it. With shared text read, other apps' tools ask too, even when the server calls them read-only; after another app's
result, tools that change things ask even when the person once chose "Always allow" for them. A background agent never opens a dialog: those calls
are queued as proposals for approval, as before. A connected app that read shared text is marked for 10 minutes, so its later writes ask. High
risk actions keep asking, and the "critical" size limit still blocks. Model output cannot change Safety, switch agents on, change the AI address
or add MCP servers (`change_setting` reaches only a short list of harmless keys; `create_agent`, `update_agent` and `run_agent` are high and ask;
there is no tool that edits MCP). Not marked: your own Scratchbook, CRM records (CRM tools are high risk and ask anyway) and tasks a tainted run
created after you approved them.

Tests: `node "test scripts/sec-keys.test.cjs"`, `sec-audit.test.cjs`, `sec-attach.test.cjs` (no Electron), and real-app checks on a fresh profile started
with `DAYBOOK_TESTING=1`: `s-sec-keys.mjs`, `s-sec-audit.mjs`, `s-sec-taint.mjs` (a fake local service plays the model; no real key anywhere).
Not covered by a session check: the connector's per client marking, agent triggers and another app's results (they share the same code path as
the covered Spark case).

## 4. Not verified here

macOS keychain behaviour (`safeStorage` on Linux uses a plain fallback in test copies), Gatekeeper and quarantine, the native MCP
confirmation dialog, the real `osascript` and `shortcuts` helpers, notarisation.
