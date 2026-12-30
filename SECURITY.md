# Security policy

## Report a problem

Please do not open a public issue for a security problem. Use GitHub's private reporting instead: on the repository page choose Security, then "Report a vulnerability". Say what you found, how to repeat it, and which version. You will get an answer within a few days.

## What counts

The Mac app (the main process, the bridge, attachments, the local connector, Spark and its tools) and the team server in `multiuser/server`. Things like: reading or writing files outside the app's folders, running commands, leaking AI keys or sign-in tokens, a shared task that makes Spark act without the user's approval, a member reading another organisation's data, bypassing the sign-in limits.

## What Prodi already does

- The app window loads only Prodi's own page and every message from it is checked.
- Secrets (AI keys, sign-in tokens) are kept in the macOS keychain through Electron's safe storage.
- The page has a strict Content-Security-Policy with no inline scripts.
- Passwords and session tokens on the server are stored hashed; every sync operation is checked on the server.
- The repository is scanned for keys and personal data on every push (`tools/scan-secrets.mjs`).

## Known limits

- The app is signed ad hoc and not notarized (no paid Apple certificate). Check downloads with the `.sha256` file.
- See `docs/SERVER-SECURITY.md` and `docs/APP-SECURITY.md`, when present, for what remains open.
