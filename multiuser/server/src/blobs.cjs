// The attachment file store: content-addressed files on disk, one tree per organisation, with a per-org byte quota, atomic
// writes (temp file, fsync, rename), and garbage collection of files no live attachment row refers to any more.
//
//   DATA_DIR/blobs/<org>/<aa>/<bb>/<sha256>     the files (aa, bb = the first two byte pairs of the hash)
//   DATA_DIR/blobs/tmp/<random>                 uploads in flight
//
// Different organisations never share a file or a quota, even for identical bytes.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SHA256 = /^[0-9a-f]{64}$/;
const MB = 1024 * 1024;
const DAY = 864e5;

class StoreError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩﻿]/g;

// A file name that is safe to store, show and put in a header: no control characters, no path separators, at most 255 characters.
function cleanName(value) {
  const text = String(value).replace(CONTROL, '').replace(/[/\\]/g, '_').trim();
  const chars = Array.from(text).slice(0, 255).join('').trim();
  return chars === '' || /^\.+$/.test(chars) ? 'file' : chars;
}

function createBlobStore(db, { dataDir, maxBlobBytes, quotaBytes, graceDays, idleMs = 60000 }) {
  const root = path.join(dataDir, 'blobs');
  const tmpDir = path.join(root, 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true, mode: 0o700 });

  const fileOf = (org, sha) => path.join(root, org, sha.slice(0, 2), sha.slice(2, 4), sha);
  const get = (org, sha) => db.prepare('select org_id, sha256, size, created_at, last_ref_at from blobs where org_id = ? and sha256 = ?').get(org, sha);
  // The row, only when its file is really there: one lost from the disk (a restore without its files) is taken again when it is sent again.
  const stored = (org, sha) => { const row = get(org, sha); return row && fs.existsSync(fileOf(org, sha)) ? row : undefined; };
  const usage = (org) => {
    const r = db.prepare('select coalesce(sum(size), 0) as bytes, count(*) as n from blobs where org_id = ?').get(org);
    return { blobBytes: Number(r.bytes), quotaBytes, blobCount: Number(r.n) };
  };
  const touch = (org, sha, at = new Date().toISOString()) => db.prepare('update blobs set last_ref_at = ? where org_id = ? and sha256 = ? and last_ref_at < ?').run(at, org, sha, at);
  const rmQuiet = (file) => { try { fs.rmSync(file, { force: true }); } catch { /* best effort */ } };

  function syncDir(dir) {
    try { const fd = fs.openSync(dir, 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } } catch { /* not supported everywhere */ }
  }

  // Streams a request body to a temp file while hashing it. Resolves with {size, digest, tmp}. Rejects with a StoreError.
  // The body is never buffered whole; the file is fsynced before the promise resolves.
  function receive(req, declared) {
    return new Promise((resolve, reject) => {
      const tmp = path.join(tmpDir, crypto.randomBytes(16).toString('hex'));
      const hash = crypto.createHash('sha256');
      const out = fs.createWriteStream(tmp, { flags: 'wx', mode: 0o600, flush: true });
      const socket = req.socket;
      let size = 0;
      let settled = false;
      let ended = false;
      const cleanup = () => {
        req.removeListener('data', onData); req.removeListener('end', onEnd); req.removeListener('close', onClose);
        req.removeListener('error', fail); out.removeListener('error', fail);
        if (socket) { socket.removeListener('timeout', onTimeout); socket.setTimeout(0); }
      };
      const fail = (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        req.pause();
        // The file is opened asynchronously: remove it (and answer) only once the stream has really closed, or it could be created
        // after the removal and be left behind.
        const finish = () => { rmQuiet(tmp); reject(error instanceof StoreError ? error : new StoreError(400, 'upload_failed', 'the upload did not complete')); };
        if (out.closed) finish(); else { out.once('close', finish); out.destroy(); }
      };
      const onTimeout = () => fail(new StoreError(408, 'timeout', 'the upload stalled'));
      const onData = (chunk) => {
        if (settled) return;
        size += chunk.length;
        if (size > maxBlobBytes || size > declared) { fail(new StoreError(413, 'too_large', 'file is larger than allowed')); return; }
        hash.update(chunk);
        if (!out.write(chunk)) { req.pause(); out.once('drain', () => { if (!settled) req.resume(); }); }
      };
      const onEnd = () => { ended = true; out.end(); };
      const onClose = () => { if (!req.complete && !ended) fail(new StoreError(400, 'aborted', 'upload aborted')); };
      out.on('close', () => {
        if (settled || !ended) return;
        settled = true;
        cleanup();
        if (size !== declared) { rmQuiet(tmp); reject(new StoreError(400, 'incomplete', 'body is shorter than Content-Length')); return; }
        resolve({ size, digest: hash.digest('hex'), tmp });
      });
      out.on('error', fail);
      req.on('data', onData);
      req.on('end', onEnd);
      req.on('close', onClose);
      req.on('error', fail);
      if (socket && idleMs) { socket.setTimeout(idleMs); socket.on('timeout', onTimeout); }
    });
  }

  // Stores an uploaded body as the org's blob `sha`. Resolves {sha256, size, existing}.
  async function put(org, sha, req, declared) {
    const got = await receive(req, declared);
    try {
      if (got.digest !== sha) throw new StoreError(422, 'hash_mismatch', 'the bytes do not match the hash in the URL');
      // From here to the insert nothing awaits, so two uploads of one blob cannot both pass the quota check.
      const have = stored(org, sha);
      if (have) { touch(org, sha); rmQuiet(got.tmp); return { sha256: sha, size: have.size, existing: true }; }
      const lost = Boolean(get(org, sha)); // counted already, only its file is gone
      if (!lost && usage(org).blobBytes + got.size > quotaBytes) throw new StoreError(413, 'quota_exceeded', 'the organisation storage quota is full');
      const file = fileOf(org, sha);
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      fs.renameSync(got.tmp, file);
      syncDir(path.dirname(file));
      const at = new Date().toISOString();
      if (lost) { touch(org, sha, at); return { sha256: sha, size: got.size, existing: false }; }
      db.prepare('insert into blobs (org_id, sha256, size, created_at, last_ref_at) values (?, ?, ?, ?, ?)').run(org, sha, got.size, at, at);
      return { sha256: sha, size: got.size, existing: false };
    } catch (error) {
      rmQuiet(got.tmp);
      throw error;
    }
  }

  function removeEmptyDirs(dir, keep) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
    let empty = true;
    for (const e of entries) {
      if (e.isDirectory() && removeEmptyDirs(path.join(dir, e.name), false)) continue;
      empty = false;
    }
    if (empty && !keep) { try { fs.rmdirSync(dir); return true; } catch { return false; } }
    return empty;
  }

  // Deletes blobs no live attachment row refers to once they have been unreferenced for graceDays, orphan files with no database
  // row, stale temp files (older than a day) and empty directories. Referenced blobs get last_ref_at moved up to `nowMs`, so the
  // grace period counts from the last time a live row pointed at them. Synchronous on purpose: it never races an upload.
  function gc(nowMs = Date.now()) {
    const at = new Date(nowMs).toISOString();
    const cutoffMs = nowMs - graceDays * DAY;
    const cutoff = new Date(cutoffMs).toISOString();
    const result = { deleted: 0, bytes: 0, orphans: 0, tmp: 0 };
    const live = db.prepare('select 1 from attachments where org_id = ? and sha256 = ? and deleted = 0 limit 1');
    for (const b of db.prepare('select org_id, sha256, size, last_ref_at from blobs').all()) {
      if (live.get(b.org_id, b.sha256)) { touch(b.org_id, b.sha256, at); continue; }
      if (b.last_ref_at >= cutoff) continue;
      rmQuiet(fileOf(b.org_id, b.sha256));
      db.prepare('delete from blobs where org_id = ? and sha256 = ?').run(b.org_id, b.sha256);
      result.deleted += 1;
      result.bytes += Number(b.size);
    }
    for (const entry of fs.readdirSync(tmpDir, { withFileTypes: true })) {
      const file = path.join(tmpDir, entry.name);
      try { if (fs.statSync(file).mtimeMs < nowMs - DAY) { fs.rmSync(file, { recursive: true, force: true }); result.tmp += 1; } } catch { /* gone already */ }
    }
    for (const orgEntry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!orgEntry.isDirectory() || orgEntry.name === 'tmp') continue;
      const orgDir = path.join(root, orgEntry.name);
      for (const a of fs.readdirSync(orgDir, { withFileTypes: true })) {
        if (!a.isDirectory()) continue;
        for (const b of fs.readdirSync(path.join(orgDir, a.name), { withFileTypes: true })) {
          if (!b.isDirectory()) continue;
          const dir = path.join(orgDir, a.name, b.name);
          for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
            const file = path.join(dir, f.name);
            if (SHA256.test(f.name) && f.isFile() && get(orgEntry.name, f.name)) continue;
            try { if (fs.statSync(file).mtimeMs < cutoffMs) { fs.rmSync(file, { recursive: true, force: true }); result.orphans += 1; } } catch { /* gone */ }
          }
        }
      }
      removeEmptyDirs(orgDir, false);
    }
    return result;
  }

  return { root, tmpDir, fileOf, get, stored, usage, touch, put, gc, maxBlobBytes, quotaBytes };
}

module.exports = { createBlobStore, StoreError, SHA256, cleanName, MB };
