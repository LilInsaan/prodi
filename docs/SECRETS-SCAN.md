# Secrets and personal data scan

`tools/scan-secrets.mjs` checks that nothing private is published: API keys, tokens, passwords, personal data and metadata in pictures
and sounds. It has no dependencies (Node 18 or newer). CI runs it as the `secrets` job on every push and pull request.

## What is scanned

- Every file git tracks, plus untracked files that are not ignored. Text files line by line, binary files by the printable strings inside.
- Pictures and sounds, including the ones embedded as base64 in `index.html` and the `mod-xmas-*.js` data files: PNG text and EXIF
  chunks, JPEG EXIF, XMP and comments, WebP EXIF and XMP, MP3 ID3 tags (any frame except the encoder name), WAV info chunks and the PNGs
  inside `.icns` files.
- With `--history`: every line ever added in any commit of any ref, and the author and committer lines.
- With a folder argument: an extracted app, for example the shipped `app.asar` unpacked with `asar extract`.

## What it looks for

| Rule | Finds |
|---|---|
| `anthropic-key`, `openai-key`, `elevenlabs-key`, `xi-api-key-value`, `github-token`, `aws-access-key`, `google-api-key`, `slack-token`, `stripe-key`, `clickup-token`, `webhook-url` | Keys and tokens of known providers |
| `jwt`, `private-key-block`, `bearer-literal`, `credentials-in-url` | Tokens, key blocks, `Bearer` values, `user:password@host` addresses (connection strings) |
| `secret-assignment`, `high-entropy-string` | `password = "..."` style assignments and random-looking strings of 32 or more characters |
| `email-address`, `phone-number`, `linkedin-profile` | Personal contact data (example.com, example.org, example.net and `.test` addresses are fine) |
| `home-path`, `machine-name`, `ip-address` | `/Users/<name>`, `C:\Users\<name>`, Mac host names ending in .local, public IP addresses |
| `signing-identity` | Certificate fingerprints and `Developer ID Application: Name (TEAMID)` |
| `clickup-ids` | ClickUp workspace links and ids |
| `debug-log-secret` | a log call that prints a token, password or key |
| `forbidden-file` | `.env*`, `Prodi data*.json`, `prodi.json`, `secrets.json`, `mcp-auth.json`, `*.sqlite`, `*.pem`, `*.p12`, `Backups/`, `Attachments/` and so on |
| `user-data-export` | A JSON file shaped like an export of tasks or lists |
| `deny-word` | Private names (company, client, computer account). Stored only as SHA-256 hashes in `scan-allow.json` |
| `media-metadata` | Metadata in pictures and sounds, see above |

## Run it

```bash
node tools/scan-secrets.mjs                       # the tracked tree
node tools/scan-secrets.mjs --history             # plus all of git history
node tools/scan-secrets.mjs /path/to/asar-out     # plus an extracted app.asar (or any folder)
node tools/scan-secrets.mjs --show                # print whole matches instead of the first 4 characters (local use only)
node tools/scan-secrets.mjs --hash "some word"    # prints the SHA-256 for a new deny word
node tools/scan-secrets.mjs --deny-file words.txt # extra deny words in plain text, one per line (keep that file out of git)
```

Output lines are `path:line  rule  first-4-characters`. The exit code is 1 when anything is found. Never paste a full secret into an
issue, a log or the allowlist.

To check the shipped app: `npx @electron/asar extract Prodi.app/Contents/Resources/app.asar /tmp/asar-out`, then run the scanner with
`/tmp/asar-out`.

## Fixing a finding

Remove the value or replace it with an obvious placeholder (`user@example.com`, `YOUR_KEY_HERE`, a made-up number). A real key that was ever
committed must also be revoked at the provider, because it stays in history.

## The allowlist

`tools/scan-allow.json` holds what the scanner is told to accept:

- `entries`: one object per harmless match, all three fields required.
  - `rule`: the rule name from the table.
  - `path`: a glob (`*` inside one folder, `**` across folders) relative to the repository root. An entry also covers the same path in history
    and in an extracted folder (`app/index.html` for the asar).
  - `contains` (optional): text the matched value must contain, so one entry cannot hide a second, different finding in the same file.
  - `reason`: why this is safe. Entries without a reason make the scanner stop with an error.
- `emailDomains` and `emails`: domains and addresses that are always fine.
- `denyWordHashes`: SHA-256 of lower-case words that must never appear (get it with `--hash`). The word itself is not stored.
- `ignorePaths`: globs the scanner skips entirely. Use sparingly; prefer an entry.

Example:

```json
{ "rule": "phone-number", "path": "docs/**", "contains": "+1 555 0100", "reason": "Made-up number in an example" }
```

## Before publishing

1. `node tools/scan-secrets.mjs --history` passes.
2. Rebuild the app, extract its `app.asar` and scan that too.
3. If history ever held a real secret, publish from a fresh history and revoke the secret.
