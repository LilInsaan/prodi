// File bytes for attachments, between this Mac and the team server (PUT and GET /v1/orgs/:org/blobs/:sha256).
// Main process only. Two jobs:
//  - the upload queue: a table in the sync database (so it survives a restart), one row per (organisation, content hash), retried with
//    backoff, streamed from disk, paused while signed out or offline. It never blocks the page: everything here is asynchronous.
//  - download on demand: a file that arrived as a row from a teammate is fetched to <Attachments>/<sha256> when asked for, hashed on
//    the way, and renamed into place only when the hash matches.
// The only files written are inside the Attachments folder (`dir`), named by a hash this module validated.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { attachSource } = require('../attach-copy');

const SHA256 = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_FILE = 50 * 1024 * 1024;

class BlobError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status || 0; }
}

const isAbort = (error) => error && (error.name === 'AbortError' || error.code === 'ABORT_ERR');

function hashFile(file, signal) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const input = fs.createReadStream(file, { signal });
    input.on('data', (chunk) => hash.update(chunk));
    input.on('error', reject);
    input.on('end', () => resolve(hash.digest('hex')));
  });
}

// One request. Resolves with the response (not read yet) as soon as its head arrives; rejects on a network failure or abort.
function open(method, url, { headers = {}, body = null, signal, timeoutMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, { method, headers, agent: false }, (res) => { settled = true; resolve(res); });
    const fail = (error) => { if (settled) return; settled = true; reject(error); };
    req.setTimeout(timeoutMs, () => { const e = new Error('timeout'); e.code = 'ETIMEDOUT'; req.destroy(e); });
    req.on('error', (error) => { if (signal && signal.aborted) { const e = new Error('aborted'); e.name = 'AbortError'; fail(e); } else fail(error); });
    if (signal) {
      const onAbort = () => req.destroy(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
      req.on('close', () => signal.removeEventListener('abort', onAbort));
    }
    if (body) {
      body.on('error', (error) => req.destroy(error));
      body.pipe(req);
    } else req.end();
  });
}

async function readJson(res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res) { size += chunk.length; if (size > 65536) break; chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return {}; }
}

// What an answer means for a transfer: {code} when it is final (the person has to act), {retry: true} when trying again may work.
function judge(status, body) {
  const code = body && typeof body.error === 'string' ? body.error : '';
  if (status === 401) return { code: 'signed_out', pause: true };
  if (status === 403) return { code: 'forbidden' };
  if (status === 404) return { code: 'not_found' };
  if (status === 413) return { code: code === 'quota_exceeded' ? 'quota' : 'too_large' };
  if (status === 422) return { code: 'hash_mismatch' };
  if (status === 429 || status === 408) return { retry: true, free: true };
  if (status >= 500 || status === 0) return { retry: true };
  return { code: code || 'failed' };
}

const urlFor = (server, org, sha256) => `${server.base}/v1/orgs/${org}/blobs/${sha256}`;
const authHeaders = (server) => ({ Authorization: `Bearer ${server.token}` });

// Sends one file. Resolves {existing} when the server had it. Throws BlobError (code: signed_out, forbidden, not_found, too_large,
// quota, hash_mismatch, network, server, failed, canceled).
async function uploadBlob({ server, org, sha256, file, size, signal, onProgress }) {
  const url = urlFor(server, org, sha256);
  try {
    const head = await open('HEAD', url, { headers: authHeaders(server), signal });
    head.resume();
    if (head.statusCode === 200) return { existing: true };
    if (head.statusCode !== 404) {
      const verdict = judge(head.statusCode, {});
      if (verdict.code) throw Object.assign(new BlobError(verdict.code, head.statusCode), { pause: Boolean(verdict.pause) });
      throw Object.assign(new BlobError('server', head.statusCode), { free: Boolean(verdict.free) });
    }
    let sent = 0;
    const input = fs.createReadStream(file);
    input.on('data', (chunk) => { sent += chunk.length; if (onProgress) onProgress(sent); });
    const res = await open('PUT', url, { headers: { ...authHeaders(server), 'Content-Type': 'application/octet-stream', 'Content-Length': String(size) }, body: input, signal, timeoutMs: 60000 });
    input.destroy();
    const body = await readJson(res);
    if (res.statusCode === 200 || res.statusCode === 201) return { existing: res.statusCode === 200 || Boolean(body.existing) };
    const verdict = judge(res.statusCode, body);
    if (verdict.code) throw Object.assign(new BlobError(verdict.code, res.statusCode), { pause: Boolean(verdict.pause) });
    throw Object.assign(new BlobError('server', res.statusCode), { free: Boolean(verdict.free) });
  } catch (error) {
    if (error instanceof BlobError) throw error;
    if (isAbort(error)) throw new BlobError('canceled');
    if (error && error.code === 'ENOENT') throw new BlobError('file_missing');
    throw new BlobError('network');
  }
}

// Fetches one blob to <dir>/<sha256>, checking its hash, and returns the final path. A file already there is trusted (it was
// checked when it was written).
async function downloadBlob({ server, org, sha256, size, dir, signal, onProgress }) {
  if (!SHA256.test(sha256) || !UUID.test(org)) throw new BlobError('failed');
  const final = path.join(dir, sha256);
  try { if (fs.statSync(final).isFile()) return { path: final, cached: true }; } catch {}
  fs.mkdirSync(dir, { recursive: true });
  const part = path.join(dir, `${sha256}.${crypto.randomBytes(4).toString('hex')}.part`);
  let out = null;
  try {
    const res = await open('GET', urlFor(server, org, sha256), { headers: authHeaders(server), signal, timeoutMs: 60000 });
    if (res.statusCode !== 200) {
      const body = await readJson(res);
      const verdict = judge(res.statusCode, body);
      if (res.statusCode === 404) throw new BlobError('not_uploaded', 404);
      if (res.statusCode === 507 || (res.statusCode === 403 && body.error === 'quota_exceeded')) throw new BlobError('quota', res.statusCode);
      throw new BlobError(verdict.code || 'server', res.statusCode);
    }
    const length = Number(res.headers['content-length']);
    if (Number.isFinite(size) && size > 0 && Number.isFinite(length) && length !== size) throw new BlobError('hash_mismatch', 200);
    const hash = crypto.createHash('sha256');
    let received = 0;
    out = fs.createWriteStream(part, { flags: 'wx', mode: 0o600 });
    await new Promise((resolve, reject) => {
      res.on('data', (chunk) => { hash.update(chunk); received += chunk.length; if (received > MAX_FILE * 2) res.destroy(new BlobError('too_large')); if (onProgress) onProgress(received); });
      res.on('error', reject);
      res.on('aborted', () => reject(new Error('aborted')));
      out.on('error', reject);
      out.on('finish', resolve);
      res.pipe(out);
    });
    if (hash.digest('hex') !== sha256) throw new BlobError('hash_mismatch', 200);
    fs.renameSync(part, final);
    return { path: final, cached: false };
  } catch (error) {
    try { if (out) out.destroy(); } catch {}
    try { fs.rmSync(part, { force: true }); } catch {}
    if (error instanceof BlobError) throw error;
    if (isAbort(error) || (signal && signal.aborted)) throw new BlobError('canceled');
    if (error && ['ENOSPC', 'EACCES', 'EROFS', 'EEXIST'].includes(error.code)) throw new BlobError('disk');
    throw new BlobError('network');
  }
}

class Blobs extends EventEmitter {
  // db: the sync database (node:sqlite). getServer(): {base, token} while signed in, else null. dir: the Attachments folder.
  constructor({ db, getServer, dir, backoffMin = 2000, backoffMax = 10 * 60000, maxAttempts = 6, concurrency = 2, now = () => Date.now() }) {
    super();
    this.db = db;
    this.getServer = getServer;
    this.dir = dir;
    this.backoffMin = backoffMin;
    this.backoffMax = backoffMax;
    this.maxAttempts = maxAttempts;
    this.concurrency = concurrency;
    this.now = now;
    this.active = new Map();      // `${org}:${sha}` -> {controller, sent}
    this.downloads = new Map();   // sha256 -> {org, size, controller, received, promise}
    this.failedDownloads = new Map(); // sha256 -> error code, until asked for again
    this.netFails = 0;
    this.timer = null;
    this.stopped = false;
    this.lastEmit = 0;
    this.emitTimer = null;
    db.exec(`create table if not exists blob_uploads (
      org_id text not null, sha256 text not null, path text not null, size integer not null,
      state text not null default 'pending', attempts integer not null default 0, next_at integer not null default 0,
      error text, created_at integer not null, updated_at integer not null, primary key (org_id, sha256))`);
    // A restart interrupts uploads half way: they start again (the server keeps nothing of a partial body).
    db.prepare("update blob_uploads set state = 'pending' where state = 'uploading'").run();
    db.prepare("delete from blob_uploads where state = 'done' and updated_at < ?").run(this.now() - 30 * 86400000);
  }

  rows(where = '', ...args) { return this.db.prepare(`select * from blob_uploads ${where}`).all(...args); }

  // Puts a file in the queue. One that waits is left alone; one that failed is tried again, and so is one already sent: the server may
  // have cleaned it up since (nothing pointed at it), and when it still has the file it says so before any bytes go.
  enqueue({ org, sha256, path: file, size }) {
    if (!UUID.test(org) || !SHA256.test(sha256) || typeof file !== 'string' || !file) return false;
    const t = this.now();
    const have = this.db.prepare('select state from blob_uploads where org_id = ? and sha256 = ?').get(org, sha256);
    if (!have) this.db.prepare("insert into blob_uploads (org_id, sha256, path, size, state, created_at, updated_at) values (?, ?, ?, ?, 'pending', ?, ?)").run(org, sha256, file, Number(size) || 0, t, t);
    else if (have.state === 'failed' || have.state === 'done') this.db.prepare("update blob_uploads set state = 'pending', attempts = 0, next_at = 0, error = null, path = ?, updated_at = ? where org_id = ? and sha256 = ?").run(file, t, org, sha256);
    else return true;
    this.changed();
    this.kick();
    return true;
  }

  // The person pressed Retry (or the file came back).
  retry(sha256) {
    if (!SHA256.test(sha256)) return false;
    const n = this.db.prepare("update blob_uploads set state = 'pending', attempts = 0, next_at = 0, error = null, updated_at = ? where sha256 = ? and state = 'failed'").run(this.now(), sha256).changes;
    if (n) { this.changed(); this.kick(); }
    return n > 0;
  }

  // Everything the page needs to draw: files going up (not the finished ones) and files coming down.
  snapshot() {
    const up = {};
    for (const r of this.rows("where state != 'done'")) {
      const live = this.active.get(`${r.org_id}:${r.sha256}`);
      up[r.sha256] = { state: r.state, size: r.size, sent: live ? live.sent : 0, error: r.error || null };
    }
    const down = {};
    for (const [sha, d] of this.downloads) down[sha] = { state: 'downloading', size: d.size, received: d.received };
    for (const [sha, code] of this.failedDownloads) if (!down[sha]) down[sha] = { state: 'failed', error: code };
    return { up, down };
  }

  summary() {
    const count = (state) => this.db.prepare('select count(*) as n from blob_uploads where state = ?').get(state).n;
    return { pending: count('pending') + count('uploading'), failed: count('failed') };
  }

  // Tells listeners (about 4 times a second at most) that something changed.
  changed() {
    const wait = 250 - (Date.now() - this.lastEmit);
    if (wait <= 0) { this.lastEmit = Date.now(); this.emit('state', this.snapshot()); return; }
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => { this.emitTimer = null; this.lastEmit = Date.now(); this.emit('state', this.snapshot()); }, wait);
    this.emitTimer.unref?.();
  }

  backoff(n) {
    const base = Math.min(this.backoffMax, this.backoffMin * 2 ** Math.min(n, 16));
    return Math.round(base / 2 + Math.random() * base / 2);
  }

  // Starts as many queued uploads as there is room for. Does nothing while signed out. Calling it often is fine.
  // soon: also tries what was waiting for its backoff (the connection came back).
  kick(soon = false) {
    if (this.stopped) return;
    if (soon) this.db.prepare("update blob_uploads set next_at = 0 where state = 'pending'").run();
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.getServer()) return;
    const t = this.now();
    while (this.active.size < this.concurrency) {
      const item = this.db.prepare("select * from blob_uploads where state = 'pending' and next_at <= ? order by created_at limit 1").get(t);
      if (!item) break;
      this.run(item);
    }
    const next = this.db.prepare("select min(next_at) as at from blob_uploads where state = 'pending'").get().at;
    if (next !== null && next !== undefined && this.active.size < this.concurrency) {
      this.timer = setTimeout(() => this.kick(), Math.max(50, next - this.now()));
      this.timer.unref?.();
    }
  }

  setState(item, state, extra = {}) {
    this.db.prepare('update blob_uploads set state = ?, attempts = ?, next_at = ?, error = ?, updated_at = ? where org_id = ? and sha256 = ?')
      .run(state, extra.attempts ?? item.attempts, extra.next_at ?? 0, extra.error ?? null, this.now(), item.org_id, item.sha256);
  }

  async run(item) {
    const key = `${item.org_id}:${item.sha256}`;
    const server = this.getServer();
    if (!server) return;
    const source = attachSource(this.dir, item.path);
    if (!source) { this.db.prepare('delete from blob_uploads where org_id = ? and sha256 = ?').run(item.org_id, item.sha256); this.changed(); this.kick(); return; }
    let size = item.size;
    try { size = fs.statSync(source).size; } catch {}
    if (size > MAX_FILE) { this.setState(item, 'failed', { error: 'too_large' }); this.changed(); return; }
    const entry = { controller: new AbortController(), sent: 0 };
    this.active.set(key, entry);
    this.setState(item, 'uploading');
    this.changed();
    try {
      await uploadBlob({ server, org: item.org_id, sha256: item.sha256, file: source, size, signal: entry.controller.signal, onProgress: (n) => { entry.sent = n; this.changed(); } });
      this.netFails = 0;
      this.setState(item, 'done', { attempts: item.attempts });
    } catch (error) {
      const code = error instanceof BlobError ? error.code : 'network';
      if (code === 'file_missing') this.db.prepare('delete from blob_uploads where org_id = ? and sha256 = ?').run(item.org_id, item.sha256);
      else if (code === 'canceled') this.setState(item, 'pending'); // paused by sign-out: no attempt used
      else if (code === 'signed_out' || error.pause) {
        // The server did not accept the session: wait (the sync engine ends the session if it really is over), no attempt used.
        this.netFails += 1;
        this.setState(item, 'pending', { next_at: this.now() + this.backoff(this.netFails), error: 'signed_out' });
      }
      else if (code === 'network') {
        // Offline or the server is away: wait, and do not count it against the file.
        this.netFails += 1;
        this.setState(item, 'pending', { next_at: this.now() + this.backoff(this.netFails), error: 'offline' });
      } else if (code === 'server') {
        const attempts = item.attempts + (error.free ? 0 : 1);
        if (attempts >= this.maxAttempts) this.setState(item, 'failed', { attempts, error: 'server' });
        else this.setState(item, 'pending', { attempts, next_at: this.now() + this.backoff(attempts), error: 'server' });
      } else this.setState(item, 'failed', { error: code });
    } finally {
      this.active.delete(key);
      this.changed();
      this.kick();
    }
  }

  // Signed out (or about to be): stop what is running. The rows stay and go on when someone signs in.
  pause() {
    clearTimeout(this.timer);
    this.timer = null;
    for (const entry of this.active.values()) entry.controller.abort();
    for (const d of this.downloads.values()) d.controller.abort();
  }

  // Fetches a file that came from a teammate. Resolves {path}. Asking again while it runs joins the same download.
  fetch({ org, sha256, size }) {
    if (!UUID.test(org) || !SHA256.test(sha256)) return Promise.reject(new BlobError('failed'));
    const running = this.downloads.get(sha256);
    if (running) return running.promise;
    const server = this.getServer();
    if (!server) return Promise.reject(new BlobError('signed_out'));
    this.failedDownloads.delete(sha256);
    const d = { org, size: Number(size) || 0, controller: new AbortController(), received: 0 };
    this.downloads.set(sha256, d);
    this.changed();
    d.promise = downloadBlob({ server, org, sha256, size: d.size, dir: this.dir, signal: d.controller.signal, onProgress: (n) => { d.received = n; this.changed(); } })
      .then((done) => { this.emit('downloaded', { sha256, path: done.path }); return done; },
        (error) => { if (error.code !== 'canceled') this.failedDownloads.set(sha256, error.code); throw error; })
      .finally(() => { this.downloads.delete(sha256); this.changed(); });
    d.promise.catch(() => {});
    return d.promise;
  }

  cancelFetch(sha256) {
    const d = this.downloads.get(sha256);
    if (d) d.controller.abort();
    this.failedDownloads.delete(sha256);
    return Boolean(d);
  }

  clearFailed(sha256) { if (this.failedDownloads.delete(sha256)) this.changed(); }

  close() {
    this.stopped = true;
    this.pause();
    clearTimeout(this.emitTimer);
  }
}

module.exports = { Blobs, BlobError, uploadBlob, downloadBlob, hashFile, SHA256, MAX_FILE };
