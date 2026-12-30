'use strict';
// Tamper-evident audit log, kept in the main process.
//
// Every entry carries an HMAC over its own fields and the HMAC of the entry before it. The key is 32 random bytes sealed with the
// Mac keychain (safeStorage), so someone who can edit files in the data folder but cannot use the keychain can neither change an
// entry nor write a believable one. A small sealed "head" file records how many entries exist and the last HMAC, so cutting the
// end off the log is noticed too. What it cannot stop: someone who can put back an older, matching copy of both files, or who
// can run code as the signed-in user and ask the keychain. This is evidence, not a lock.
//
// No Electron import: the caller passes safeStorage, so the module is unit-tested with a plain fake.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_ENTRIES = 20000;
const KEEP_AFTER_TRIM = 15000;
const LIMITS = { actor: 40, actorId: 120, tool: 120, tier: 20, decision: 40, detail: 240, trigger: 120, grant: 80, phash: 64 };

function createAuditLog({ dir, safeStorage, now = () => Date.now() }) {
  const logFile = path.join(dir, 'audit.log');
  const keyFile = path.join(dir, 'audit-key');
  const headFile = path.join(dir, 'audit-head');
  const importedFile = path.join(dir, 'audit-imported');
  let keyCache = null;
  let state = null; // { n, mac, baseN, baseMac }

  const canSeal = () => { try { return !!(safeStorage && safeStorage.isEncryptionAvailable()); } catch { return false; } };

  function readKey() {
    if (keyCache) return keyCache;
    let raw = null;
    try { raw = fs.readFileSync(keyFile, 'utf8').trim(); } catch {}
    if (raw) {
      try {
        if (raw.startsWith('s:')) keyCache = Buffer.from(safeStorage.decryptString(Buffer.from(raw.slice(2), 'base64')), 'hex');
        else if (raw.startsWith('p:')) keyCache = Buffer.from(raw.slice(2), 'hex');
      } catch { keyCache = null; }
      if (keyCache && keyCache.length === 32) return keyCache;
      keyCache = null;
      return null; // an existing key we cannot read: do not replace it, the log would stop verifying
    }
    const fresh = crypto.randomBytes(32);
    const sealed = canSeal();
    const value = sealed ? 's:' + safeStorage.encryptString(fresh.toString('hex')).toString('base64') : 'p:' + fresh.toString('hex');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(keyFile, value, { mode: 0o600 });
    keyCache = fresh;
    return keyCache;
  }
  const keySealed = () => { try { return fs.readFileSync(keyFile, 'utf8').startsWith('s:'); } catch { return false; } };
  const hmac = (text) => crypto.createHmac('sha256', readKey()).update(text).digest('hex');

  const clip = (value, max) => String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').slice(0, max);
  const body = (e) => JSON.stringify([e.n, e.at, e.actor, e.actorId, e.tool, e.tier, e.decision, e.detail, e.trigger, e.grant, e.pseq, e.phash, e.prev]);

  function headTag(h) { return hmac('head|' + h.n + '|' + h.mac + '|' + h.baseN + '|' + h.baseMac); }
  function writeHead(h) {
    const out = { n: h.n, mac: h.mac, baseN: h.baseN, baseMac: h.baseMac, tag: headTag(h) };
    const temp = headFile + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(out), { mode: 0o600 });
    fs.renameSync(temp, headFile);
  }
  function readHead() {
    try {
      const h = JSON.parse(fs.readFileSync(headFile, 'utf8'));
      if (h && Number.isFinite(h.n) && typeof h.mac === 'string' && typeof h.tag === 'string') return h;
    } catch {}
    return null;
  }
  function readLines() {
    let text = '';
    try { text = fs.readFileSync(logFile, 'utf8'); } catch { return { entries: [], bad: 0 }; }
    const entries = [];
    let bad = 0;
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try { const e = JSON.parse(line); if (e && typeof e === 'object') entries.push(e); else bad += 1; } catch { bad += 1; }
    }
    return { entries, bad };
  }

  // The chain, checked from the base the head file records.
  function verifyChain() {
    if (!readKey()) return { ok: false, reason: 'key' };
    const { entries, bad } = readLines();
    const head = readHead();
    if (!entries.length && !head) return { ok: true, count: 0 };
    if (!head) return { ok: false, reason: 'head', at: entries.length ? entries[0].n : 0 };
    if (headTag(head) !== head.tag) return { ok: false, reason: 'head', at: 0 };
    if (bad) return { ok: false, reason: 'format', at: 0 };
    let prev = head.baseMac;
    let expected = head.baseN + 1;
    for (const e of entries) {
      if (e.n !== expected || e.prev !== prev) return { ok: false, reason: 'chain', at: e.n };
      const mac = hmac(body(e));
      if (typeof e.mac !== 'string' || mac !== e.mac) return { ok: false, reason: 'entry', at: e.n };
      prev = e.mac;
      expected += 1;
    }
    if (head.n !== expected - 1 || head.mac !== prev) return { ok: false, reason: 'tail', at: head.n };
    return { ok: true, count: entries.length, entries };
  }

  function load() {
    if (state) return state;
    const head = readHead();
    const { entries } = readLines();
    if (head && entries.length) {
      const last = entries[entries.length - 1];
      state = { n: last.n, mac: last.mac, baseN: head.baseN, baseMac: head.baseMac };
    } else if (head) state = { n: head.n, mac: head.mac, baseN: head.baseN, baseMac: head.baseMac };
    else state = { n: 0, mac: 'start', baseN: 0, baseMac: 'start' };
    return state;
  }

  function trimIfLong() {
    const { entries } = readLines();
    if (entries.length <= MAX_ENTRIES) return;
    const drop = entries.length - KEEP_AFTER_TRIM;
    const kept = entries.slice(drop);
    const baseEntry = entries[drop - 1];
    const temp = logFile + '.tmp';
    fs.writeFileSync(temp, kept.map((e) => JSON.stringify(e)).join('\n') + '\n', { mode: 0o600 });
    fs.renameSync(temp, logFile);
    state.baseN = baseEntry.n;
    state.baseMac = baseEntry.mac;
    writeHead(state);
  }

  function appendOne(input) {
    if (!readKey()) return null;
    const s = load();
    const e = {
      n: s.n + 1, at: now(),
      actor: clip(input.actor || 'spark', LIMITS.actor), actorId: clip(input.actorId, LIMITS.actorId), tool: clip(input.tool, LIMITS.tool),
      tier: clip(input.tier, LIMITS.tier), decision: clip(input.decision, LIMITS.decision), detail: clip(input.detail, LIMITS.detail),
      trigger: clip(input.trigger, LIMITS.trigger), grant: clip(input.grant, LIMITS.grant),
      pseq: Number.isFinite(input.pseq) ? Math.floor(input.pseq) : 0, phash: clip(input.phash, LIMITS.phash), prev: s.mac,
    };
    if (Number.isFinite(input.at) && input.imported) e.at = Math.floor(input.at); // history carried over keeps its own time
    e.mac = hmac(body(e));
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(logFile, JSON.stringify(e) + '\n', { mode: 0o600 });
    s.n = e.n; s.mac = e.mac;
    writeHead(s);
    return e;
  }

  return {
    append(input) {
      try { const e = appendOne(input || {}); if (e && e.n % 500 === 0) trimIfLong(); return e; } catch { return null; }
    },
    // Newest first, like the page shows it.
    list(limit = 600) {
      const { entries } = readLines();
      return entries.slice(-Math.max(1, Math.min(limit, 5000))).reverse();
    },
    // Entries the page already kept in its document, moved in once (oldest first). Refused when the log has entries or an import happened.
    importLegacy(list) {
      try {
        if (fs.existsSync(importedFile)) return { ok: false, reason: 'done' };
        if (!readKey()) return { ok: false, reason: 'key' };
        if (load().n > 0) { fs.writeFileSync(importedFile, '1', { mode: 0o600 }); return { ok: false, reason: 'not-empty' }; }
        let count = 0;
        for (const item of (Array.isArray(list) ? list : []).slice(-600)) {
          if (!item || typeof item !== 'object') continue;
          if (appendOne({ ...item, pseq: item.seq, phash: item.hash, imported: true })) count += 1;
        }
        fs.writeFileSync(importedFile, '1', { mode: 0o600 });
        return { ok: true, count };
      } catch { return { ok: false, reason: 'error' }; }
    },
    // The page sends what its document holds; every one of those entries must match one the main process signed.
    verify(pageEntries) {
      const chain = verifyChain();
      if (!chain.ok) return { ok: false, at: chain.at || 0, reason: chain.reason };
      if (Array.isArray(pageEntries) && pageEntries.length) {
        const seen = new Map();
        for (const e of chain.entries || []) if (e.phash) seen.set(e.phash, e);
        for (const item of pageEntries.slice(0, 1000)) {
          const match = item && seen.get(String(item.hash));
          if (!match || match.pseq !== item.seq || match.actor !== clip(item.actor, LIMITS.actor) || match.tool !== clip(item.tool, LIMITS.tool) || match.decision !== clip(item.decision, LIMITS.decision)) {
            return { ok: false, at: item && Number.isFinite(item.seq) ? item.seq : 0, reason: 'page' };
          }
        }
      }
      return { ok: true, count: chain.count, sealed: keySealed() };
    },
    _paths: { logFile, keyFile, headFile },
  };
}

module.exports = { createAuditLog, MAX_ENTRIES };
