// The sync engine: pushes the outbox, pulls ops per organisation, re-reads a snapshot when access changed, listens on the
// WebSocket for pokes, and reconnects with exponential backoff. One run at a time; requests made during a run are merged.
'use strict';
const { EventEmitter } = require('node:events');

const BACKOFF_MIN = 1000;
const BACKOFF_MAX = 60000;
const SAFETY_PULL_MS = 5 * 60000;
const PUSH_BYTES = 1.5 * 1024 * 1024; // the server reads at most 2 MB, except for one op that is larger by itself

class SyncEngine extends EventEmitter {
  constructor({ store, api, WebSocketImpl = globalThis.WebSocket, backoffMin = BACKOFF_MIN, backoffMax = BACKOFF_MAX, pushDelayMs = 300 }) {
    super();
    this.store = store;
    this.api = api;
    this.WebSocket = WebSocketImpl;
    this.backoffMin = backoffMin;
    this.backoffMax = backoffMax;
    this.pushDelayMs = pushDelayMs;
    this.failures = 0;
    this.running = null;
    this.again = false;
    this.stopped = true; // not listening (no WebSocket, no timers) until start()
    this.closed = false; // after stop(), nothing runs any more
    this.timers = new Map(); // what waits, by name: one of each at a time
    this.socket = null;
    this.status = 'offline';
    this.api.onServerTime = (ms) => this.store.setServerTime(ms);
    this.onQueued = () => this.later('push', this.pushDelayMs);
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.store.on('queued', this.onQueued);
    this.connect();
    this.syncNow();
    this.safety = setInterval(() => this.syncNow(), SAFETY_PULL_MS);
    this.safety.unref?.();
  }

  stop() {
    this.stopped = true;
    this.closed = true;
    this.store.off('queued', this.onQueued);
    clearInterval(this.safety);
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    if (this.socket) { try { this.socket.close(); } catch {} this.socket = null; }
    this.setStatus('offline');
  }

  setStatus(status) {
    if (status === this.status) return;
    this.status = status;
    this.emit('status', status);
  }

  later(key, ms, fn = () => this.syncNow()) {
    if (this.closed || this.timers.has(key)) return;
    const timer = setTimeout(() => { this.timers.delete(key); fn(); }, ms);
    timer.unref?.();
    this.timers.set(key, timer);
  }

  backoff() {
    const base = Math.min(this.backoffMax, this.backoffMin * 2 ** Math.min(this.failures, 16));
    return Math.round(base / 2 + Math.random() * base / 2);
  }

  // One sync run: push everything queued, then pull every organisation. Resolves when done; never throws.
  syncNow() {
    if (this.closed) return Promise.resolve(false);
    if (this.running) { this.again = true; return this.running; }
    this.running = (async () => {
      try {
        this.setStatus('syncing');
        await this.refreshOrgs();
        await this.pushAll();
        for (const org of this.store.get('orgs', [])) {
          try { await this.pullOrg(org.id); } catch (error) {
            if (error.status !== 403 && error.status !== 404) throw error;
            // Not a member any more (removed while this Mac was offline): the other organisations go on.
            await this.refreshOrgs(true);
            if (this.store.get('orgs', []).some((o) => o.id === org.id)) throw error;
          }
        }
        this.failures = 0;
        this.setStatus('online');
        this.emit('synced');
        return true;
      } catch (error) {
        if (this.closed) return false; // signed out meanwhile: this says nothing about the session after it
        this.failures += 1;
        this.setStatus('offline');
        this.lastError = error;
        this.emit('failed', error);
        this.later('retry', this.backoff());
        return false;
      } finally {
        this.running = null;
        if (this.again && !this.closed) { this.again = false; this.syncNow(); }
      }
    })();
    return this.running;
  }

  async refreshOrgs(force = false) {
    if (!force && this.store.get('orgs') && this.orgsFresh) return;
    const me = await this.api.me();
    this.store.set('user_id', me.user.id);
    this.store.set('orgs', me.orgs);
    this.orgsFresh = true;
    this.emit('orgs', me.orgs);
  }

  async pushAll() {
    for (let round = 0; round < 1000; round += 1) {
      const queued = this.store.pending(200);
      if (!queued.length) return;
      let bytes = 0;
      const batch = queued.filter((b, i) => { bytes += Buffer.byteLength(JSON.stringify(b.op)); return i === 0 || bytes <= PUSH_BYTES; });
      const { results } = await this.api.push(this.store.device, batch.map((b) => b.op));
      const done = [];
      for (let i = 0; i < results.length; i += 1) {
        const r = results[i];
        const op = batch[i].op;
        if (r.status === 'applied' || r.status === 'duplicate') done.push(op.id);
        else if (r.code === 'clock_skew') this.store.restamp(op.id); // pushed again by the next loop with a corrected stamp
        else {
          const row = await this.authoritative(op.entity, op.eid); // first: without an answer the op stays queued and is refused again
          this.store.reject(op, r.code, r.message);
          this.store.replaceRow(op.entity, op.eid, row);
        }
      }
      this.store.acknowledge(done);
    }
  }

  // The server's version of a row, or null when it has none this person may see.
  async authoritative(entity, id) {
    try {
      return (await this.api.entity(entity, id)).row;
    } catch (error) {
      if (error.status === 404 || error.status === 403) return null;
      throw error;
    }
  }

  async pullOrg(orgId) {
    let since = this.store.get(`cursor:${orgId}`, null);
    if (since === null) return this.snapshot(orgId);
    for (;;) {
      const page = await this.api.pull(orgId, since);
      if (page.epoch !== this.store.get(`epoch:${orgId}`, 0)) return this.snapshot(orgId);
      this.store.applyRemote(page.ops);
      since = page.next;
      this.store.set(`cursor:${orgId}`, since);
      if (!page.more) return;
    }
  }

  async snapshot(orgId) {
    const snap = await this.api.snapshot(orgId);
    this.store.applySnapshot(orgId, snap);
  }

  connect() {
    if (this.stopped || !this.WebSocket) return;
    let socket;
    try { socket = new this.WebSocket(this.api.wsUrl()); } catch { this.later('ws', this.backoff(), () => this.connect()); return; }
    this.socket = socket;
    let ready = false;
    socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'auth', token: this.api.token })));
    socket.addEventListener('message', (event) => {
      let m;
      try { m = JSON.parse(event.data); } catch { return; }
      if (m.type === 'ready') { ready = true; this.wsFailures = 0; this.orgsFresh = false; /* joined or removed while away */ this.emit('live'); this.syncNow(); }
      else if (m.type === 'ops') this.syncNow();
      else if (m.type === 'notifications') this.emit('notifications');
      else if (m.type === 'org') { this.orgsFresh = false; this.emit('org', m.org); this.syncNow(); }
    });
    socket.addEventListener('close', () => {
      if (this.socket === socket) this.socket = null;
      if (this.stopped) return;
      this.wsFailures = ready ? 0 : (this.wsFailures || 0) + 1;
      const base = Math.min(this.backoffMax, this.backoffMin * 2 ** Math.min(this.wsFailures, 16));
      this.later('ws', Math.round(base / 2 + Math.random() * base / 2), () => this.connect());
    });
    socket.addEventListener('error', () => {});
  }
}

module.exports = { SyncEngine };
