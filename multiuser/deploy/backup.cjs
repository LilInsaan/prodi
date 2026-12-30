#!/usr/bin/env node
'use strict';
// Backup and restore for the Prodi server. Node 24 only, no packages (the server image has no sqlite3 command).
//
//   node backup.cjs backup  [--data DIR] [--dest DIR] [--keep N]   one backup now
//   node backup.cjs loop    [--data DIR] [--dest DIR] [--keep N] [--every HOURS]   a backup now, then every N hours (the compose "backup" service)
//   node backup.cjs verify  [--dest DIR] [BACKUP_NAME]            check the newest (or named) backup: database integrity, every attachment file present and its hash correct
//   node backup.cjs restore BACKUP_NAME [--data DIR] [--dest DIR] [--force]   put a backup back (the server must be stopped)
//
// Defaults come from the environment: DATA_DIR (default /data), BACKUP_DIR (default /backups), BACKUP_KEEP (default 14), BACKUP_EVERY_HOURS (default 24).
// Layout of the backup folder:
//   snapshots/prodi-YYYYMMDD-HHMMSS/prodi.sqlite and MANIFEST.json   one consistent copy of the database (VACUUM INTO, safe while the server runs)
//   blobs/<org>/<aa>/<bb>/<sha256>                                  attachment files; names are their content hashes, so each is copied once and never changes
// Old snapshots beyond --keep are removed. Attachment files stay (they are shared by all snapshots); the server's own garbage collection decides what is unused.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const args = process.argv.slice(2);
const cmd = args.shift();
const opt = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const v = args[i + 1]; args.splice(i, 2); return v; };
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const DATA = path.resolve(opt('--data', process.env.DATA_DIR || '/data'));
const DEST = path.resolve(opt('--dest', process.env.BACKUP_DIR || '/backups'));
const KEEP = Math.max(1, Number(opt('--keep', process.env.BACKUP_KEEP || 14)) || 14);
const EVERY = Math.max(0.01, Number(opt('--every', process.env.BACKUP_EVERY_HOURS || 24)) || 24);
const FORCE = flag('--force');

const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
const log = (...a) => console.log(new Date().toISOString(), ...a);
const sha256File = (f) => { const h = crypto.createHash('sha256'); const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(1 << 20); let n; while ((n = fs.readSync(fd, b, 0, b.length, null)) > 0) h.update(b.subarray(0, n)); fs.closeSync(fd); return h.digest('hex'); };

function* walkBlobs(root) {
  if (!fs.existsSync(root)) return;
  for (const org of fs.readdirSync(root)) {
    if (org === 'tmp') continue;
    for (const a of safeDir(path.join(root, org))) for (const b of safeDir(path.join(root, org, a))) for (const f of safeDir(path.join(root, org, a, b))) yield [org, a, b, f];
  }
}
function safeDir(d) { try { return fs.readdirSync(d); } catch { return []; } }

function backupOnce() {
  const dbFile = path.join(DATA, 'prodi.sqlite');
  if (!fs.existsSync(dbFile)) throw new Error('no database at ' + dbFile);
  const name = 'prodi-' + stamp();
  const snap = path.join(DEST, 'snapshots', name);
  fs.mkdirSync(snap, { recursive: true, mode: 0o700 });
  const out = path.join(snap, 'prodi.sqlite');
  const db = new DatabaseSync(dbFile);
  db.exec('pragma busy_timeout = 10000;');
  db.exec(`vacuum into '${out.replace(/'/g, "''")}'`);
  db.close();
  fs.chmodSync(out, 0o600);
  const chk = new DatabaseSync(out); const ok = chk.prepare('pragma integrity_check').get().integrity_check; chk.close();
  if (ok !== 'ok') throw new Error('integrity_check failed on the new snapshot: ' + ok);
  // Attachment files: copy the ones the backup does not have yet.
  let copied = 0, total = 0, bytes = 0;
  const src = path.join(DATA, 'blobs'), dst = path.join(DEST, 'blobs');
  for (const [org, a, b, f] of walkBlobs(src)) {
    total++;
    const to = path.join(dst, org, a, b, f);
    if (fs.existsSync(to)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    const part = to + '.part';
    fs.copyFileSync(path.join(src, org, a, b, f), part);
    fs.renameSync(part, to);
    copied++; bytes += fs.statSync(to).size;
  }
  const manifest = { name, createdAt: new Date().toISOString(), databaseSha256: sha256File(out), blobFiles: total, blobFilesCopied: copied, blobBytesCopied: bytes };
  fs.writeFileSync(path.join(snap, 'MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n');
  // Retention for snapshots.
  const all = safeDir(path.join(DEST, 'snapshots')).filter((n) => /^prodi-\d{8}-\d{6}$/.test(n)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP))) { fs.rmSync(path.join(DEST, 'snapshots', old), { recursive: true, force: true }); log('removed old snapshot', old); }
  log('backup', name, 'database ok,', total, 'attachment files,', copied, 'new');
  return name;
}

function newest() { const all = safeDir(path.join(DEST, 'snapshots')).filter((n) => /^prodi-\d{8}-\d{6}$/.test(n)).sort(); return all[all.length - 1]; }

function verify(name) {
  name = name || newest();
  if (!name) throw new Error('no backups in ' + DEST);
  if (!/^prodi-\d{8}-\d{6}$/.test(name)) throw new Error('bad backup name');
  const snap = path.join(DEST, 'snapshots', name);
  const file = path.join(snap, 'prodi.sqlite');
  const m = JSON.parse(fs.readFileSync(path.join(snap, 'MANIFEST.json'), 'utf8'));
  if (sha256File(file) !== m.databaseSha256) throw new Error('database file does not match its manifest');
  const db = new DatabaseSync(file, { readOnly: true });
  const ok = db.prepare('pragma integrity_check').get().integrity_check;
  if (ok !== 'ok') throw new Error('integrity_check: ' + ok);
  let rows = []; try { rows = db.prepare('select org_id, sha256 from blobs').all(); } catch { rows = []; }
  db.close();
  let missing = 0, bad = 0;
  for (const r of rows) {
    const f = path.join(DEST, 'blobs', r.org_id, r.sha256.slice(0, 2), r.sha256.slice(2, 4), r.sha256);
    if (!fs.existsSync(f)) { missing++; continue; }
    if (sha256File(f) !== r.sha256) bad++;
  }
  if (missing || bad) throw new Error(`attachments: ${missing} missing, ${bad} with a wrong hash (of ${rows.length})`);
  log('verify', name, 'ok:', rows.length, 'attachment files present and correct');
  return name;
}

function restore(name) {
  if (!name) throw new Error('give the backup name (see the folders in ' + path.join(DEST, 'snapshots') + ')');
  verify(name);
  fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
  const target = path.join(DATA, 'prodi.sqlite');
  if (fs.existsSync(target)) {
    if (!FORCE) throw new Error(target + ' exists. Stop the server and run again with --force (the current database is kept as prodi.sqlite.before-restore-*).');
    const aside = target + '.before-restore-' + stamp();
    fs.renameSync(target, aside);
    for (const ext of ['-wal', '-shm']) if (fs.existsSync(target + ext)) fs.renameSync(target + ext, aside + ext);
    log('kept the current database as', aside);
  }
  fs.copyFileSync(path.join(DEST, 'snapshots', name, 'prodi.sqlite'), target);
  fs.chmodSync(target, 0o600);
  // Devices that synced after this backup are ahead of it: a new epoch per restore makes every one of them read everything again.
  const db = new DatabaseSync(target);
  db.prepare('update orgs set access_epoch = access_epoch + ?').run(Math.floor(Date.now() / 1000));
  db.close();
  let n = 0;
  const src = path.join(DEST, 'blobs'), dst = path.join(DATA, 'blobs');
  for (const [org, a, b, f] of walkBlobs(src)) {
    if (f.endsWith('.part')) continue;
    const to = path.join(dst, org, a, b, f);
    if (fs.existsSync(to)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
    fs.copyFileSync(path.join(src, org, a, b, f), to); n++;
  }
  fs.mkdirSync(path.join(dst, 'tmp'), { recursive: true, mode: 0o700 });
  log('restored', name, 'into', DATA, '(' + n + ' attachment files copied). Start the server again.');
}

try {
  if (cmd === 'backup') { const n = backupOnce(); verify(n); }
  else if (cmd === 'verify') verify(args[0]);
  else if (cmd === 'restore') restore(args[0]);
  else if (cmd === 'loop') {
    const run = () => { try { verify(backupOnce()); } catch (e) { log('BACKUP FAILED:', e.message); } };
    run(); setInterval(run, EVERY * 3600 * 1000);
  } else { console.error('usage: node backup.cjs backup|loop|verify|restore ...  (see the top of this file)'); process.exit(2); }
} catch (e) { console.error('ERROR:', e.message); process.exit(1); }
