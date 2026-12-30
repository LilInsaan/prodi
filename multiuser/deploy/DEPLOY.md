# Deploy the Prodi team server

For one small team. One machine (a VPS with 1 CPU and 1 GB of RAM is enough), Docker, a DNS name. About 15 minutes.

## What you get

- `prodi`: the sync server (accounts, workspaces, shared lists, attachments, comments, notifications).
- `caddy`: HTTPS with free automatic certificates, in front of the server. The server is not reachable except through it.
- `backup`: a consistent copy of the database and the attachment files every 24 hours, 14 copies kept, each one verified after it is written.

## Steps

1. Get a machine with Docker and the Compose plugin, and a DNS name (for example `prodi.yourcompany.com`) whose A record points at it. Open ports 80 and 443.
2. Put this repository on the machine (`git clone`), then:

```bash
cd multiuser/deploy
cp env.example .env
```

3. Edit `.env`: set `PUBLIC_HOST` to your DNS name, `ACME_EMAIL` to an address of yours, and leave `REGISTRATION=invite`.
4. Start it:

```bash
docker compose up -d
docker compose logs -f prodi
```

5. Open `https://<your name>/healthz`. It should answer `{"ok":true}`.
6. In the Prodi app: Settings, Team, enter the server address `https://<your name>` and create the first account. The first account becomes the instance admin. Everyone else joins through an invitation.

## Email

Until email is set, an invite shows its link to the admin, who sends it by hand. To send real mail, uncomment and fill `MAIL_MODE=smtp`, `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS` in `.env` with the details your mail provider gives you (any provider that offers SMTP works), then `docker compose up -d` again. Set SPF and DKIM for the sender domain at your provider, or the mail lands in spam. Mail is queued and retried for about a day; admins see each message's status (queued, sent, failed) in the invite response and at `GET /v1/orgs/<org>/outbox`. Never put these details anywhere except `.env`.

Password reset: a person who forgot their password opens the reset link from their email in a browser. Invite and sign-in links open a small page that shows the link with a Copy button to paste into Prodi.

## Backups and restore

Backups are in `./backups` (set `BACKUP_PATH` in `.env` to use another disk; copy that folder off the machine regularly, for example to cloud storage: a backup on the same disk does not protect you from losing the machine).

Check the newest backup (also done automatically after each one):

```bash
docker compose exec backup node /deploy/backup.cjs verify
```

Restore (the server must be stopped; the current database is kept aside, never deleted):

```bash
docker compose stop prodi backup
docker compose run --rm --entrypoint node backup /deploy/backup.cjs restore prodi-20261221-081806 --force
docker compose up -d
```

Replace the name with one of the folders in `backups/snapshots/`. Practise a restore once on a spare machine before you need it.

## Updating

```bash
git pull
docker compose build
docker compose up -d
```

The database upgrades itself on start. Take a backup first (`docker compose exec backup node /deploy/backup.cjs backup`).

## Security checklist

- `.env` is private: never commit or share it. The repository ignores it.
- Keep `REGISTRATION=invite` for a company. `open` lets anyone sign up.
- Keep the machine updated; only ports 80 and 443 are open.
- Passwords and session tokens are stored hashed. The database file itself is not encrypted: use an encrypted disk if the machine could be taken.
- Do not run it on plain HTTP. The Prodi app refuses plain `http://` servers except on `localhost`.

## What was tested

The backup, verify and restore tool is tested against a real server data folder (`multiuser/server/test/backup.test.cjs`: backup while running, retention, damaged and missing attachment detection, restore and serving the file again). `docker compose config` accepts the compose file. The images were not built and the stack was not started here (no Docker daemon in the build environment), so run steps 4 and 5 and report what you see before relying on it.
