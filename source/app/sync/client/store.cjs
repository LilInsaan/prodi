// The app's local database (sync.sqlite): the same entity tables as the server, the outbox of ops not yet acknowledged,
// and sync state. Every local change is applied and queued in one transaction, so the app never waits for the network.
'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { ENTITIES, entityTablesSql, validateFields, effectiveStatuses, decodeRow } = require('../shared/registry.cjs');
const { loadRow, applyFields, mergeSnapshotRow, deleteRow, transaction } = require('../shared/rows.cjs');
const { Clock, make, parse: parseStamp } = require('../shared/hlc.cjs');
const { uuidv7 } = require('../shared/ids.cjs');

const migrations = [
  () => `
  create table meta (key text primary key, value text);
  create table outbox (seq integer primary key autoincrement, op_id text not null unique, org_id text not null, entity text not null,
    entity_id text not null, op text not null, created_at text not null);
  create table rejected_ops (op_id text primary key, op text not null, code text, message text, at text not null);
  create table directory (org_id text primary key, data text not null);
  ${entityTablesSql()}
  `
];

class LocalStore extends EventEmitter {
  constructor(file) {
    super();
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    this.db.exec('pragma journal_mode = wal; pragma busy_timeout = 5000;');
    this.db.exec('create table if not exists schema_version (version integer not null)');
    let row = this.db.prepare('select version from schema_version').get();
    if (!row) { this.db.prepare('insert into schema_version (version) values (0)').run(); row = { version: 0 }; }
    for (let v = row.version; v < migrations.length; v += 1) {
      transaction(this.db, () => { this.db.exec(migrations[v]()); this.db.prepare('update schema_version set version = ?').run(v + 1); });
    }
    let device = this.get('device');
    if (!device) { device = crypto.randomBytes(9).toString('base64url'); this.set('device', device); }
    this.device = device;
    this.clock = new Clock(device, this.get('clock'));
    this.offset = this.get('clock_offset', 0);
    this.index = null;
    this.on('changed', () => { this.index = null; });
  }

  // Where the document's items live now, for the document bridge: task document id -> {eid, org} (live rows), list id -> org
  // (live rows), every id the store has ever held (so an item the store never saw is told apart from one deleted elsewhere),
  // and the aliases left by moves between organisations. Cached until the next change.
  docIndex() {
    if (this.index) return this.index;
    const task = new Map();
    const known = new Set();
    for (const r of this.db.prepare("select id, org_id, deleted, json_extract(extra, '$.legacyId') as legacy from tasks").all()) {
      const docId = r.legacy != null ? String(r.legacy) : r.id;
      known.add(docId);
      if (!r.deleted) task.set(docId, { eid: r.id, org: r.org_id });
    }
    const list = new Map();
    for (const r of this.db.prepare('select id, org_id, deleted from lists').all()) { known.add(r.id); if (!r.deleted) list.set(r.id, r.org_id); }
    for (const r of this.db.prepare('select id from comments').all()) known.add(r.id);
    for (const r of this.db.prepare('select id from attachments').all()) known.add(r.id);
    this.index = { task, list, known, alias: new Map(Object.entries(this.get('aliases', {}))) };
    return this.index;
  }

  // Records that rows moved to new ids (a list or task moved to another organisation), so a save that still carries the old
  // ids finds the new rows.
  addAliases(pairs) {
    if (!pairs.length) return;
    const all = { ...this.get('aliases', {}) };
    for (const [from, to] of pairs) all[from] = to;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 5000))) delete all[k];
    this.set('aliases', all);
    this.index = null;
  }

  // Wall time corrected by the server's clock, so a Mac whose clock runs fast still stamps sensible times.
  now() { return Date.now() + this.offset; }

  setServerTime(serverMs) {
    const offset = serverMs - Date.now();
    this.offset = Math.abs(offset) > 30000 ? offset : 0;
    this.set('clock_offset', this.offset);
    const last = parseStamp(this.clock.last());
    if (last && last.ms > this.now() + 60000) this.clock = new Clock(this.device, make(this.now(), 0, this.device));
    this.clock.receive(this.now());
  }

  // Gives a queued op a fresh stamp (after the server said its stamp was in the future) and re-applies its fields with it.
  restamp(opId) {
    transaction(this.db, () => {
      const row = this.db.prepare('select op from outbox where op_id = ?').get(opId);
      if (!row) return;
      const op = JSON.parse(row.op);
      op.hlc = this.clock.now(this.now());
      const def = ENTITIES[op.entity];
      const current = loadRow(this.db, op.entity, op.eid);
      if (current) {
        const clocks = current.clocks;
        for (const f of Object.keys(op.fields)) if (clocks[f] && clocks[f] > op.hlc) delete clocks[f];
        this.db.prepare(`update ${def.table} set clocks = ? where id = ?`).run(JSON.stringify(clocks), op.eid);
      }
      applyFields(this.db, op.entity, op.eid, op.fields, op.hlc, { org_id: op.org, space_id: this.spaceFor(op.entity, op.eid, op.fields), created_by: this.userId, created_at: new Date().toISOString() });
      this.db.prepare('update outbox set op = ? where op_id = ?').run(JSON.stringify(op), opId);
    });
    this.set('clock', this.clock.last());
  }

  get(key, fallback = null) {
    const row = this.db.prepare('select value from meta where key = ?').get(key);
    return row ? JSON.parse(row.value) : fallback;
  }

  set(key, value) {
    this.db.prepare('insert into meta (key, value) values (?, ?) on conflict (key) do update set value = excluded.value').run(key, JSON.stringify(value));
  }

  get userId() { return this.get('user_id'); }

  // The Space a row lives in, from its own fields or its parent row (the server does the same and is authoritative).
  spaceFor(entity, eid, fields) {
    const existing = loadRow(this.db, entity, eid);
    if (entity === 'space') return eid;
    if (fields.space_id) return fields.space_id;
    if (existing) return existing.space_id;
    const parent = (type, id) => (id ? loadRow(this.db, type, id) : null);
    if (['checklist_item', 'assignment', 'watcher'].includes(entity)) return (parent('task', fields.task_id) || {}).space_id ?? null;
    if (entity === 'comment' || entity === 'attachment') {
      let target = parent(fields.target_type, fields.target_id);
      if (target && fields.target_type === 'comment') target = parent(target.target_type, target.target_id);
      return (target || {}).space_id ?? null;
    }
    return null;
  }

  // Applies local changes and queues them as ops. changes: [{entity, eid, fields, opId?}]. Returns the ops.
  change(orgId, changes) {
    const ops = transaction(this.db, () => changes.map((c) => {
      const checked = validateFields(c.entity, c.fields);
      if (!checked.ok) throw new Error(checked.error);
      const fields = checked.fields;
      if (c.entity === 'task' && fields.status !== undefined && fields.status_group === undefined) fields.status_group = this.statusGroup(c.eid, fields);
      // Newer than what it replaces, also when that was written by a Mac whose clock runs ahead of this one.
      const current = loadRow(this.db, c.entity, c.eid);
      if (current) for (const f of Object.keys(fields)) if (current.clocks[f]) this.clock.receive(current.clocks[f]);
      const op = { id: c.opId || uuidv7(), org: orgId, entity: c.entity, eid: c.eid, kind: 'set', fields, hlc: this.clock.now(this.now()) };
      applyFields(this.db, c.entity, c.eid, fields, op.hlc, { org_id: orgId, space_id: this.spaceFor(c.entity, c.eid, fields), created_by: this.userId, created_at: new Date().toISOString() });
      this.db.prepare('insert or ignore into outbox (op_id, org_id, entity, entity_id, op, created_at) values (?, ?, ?, ?, ?, ?)')
        .run(op.id, orgId, op.entity, op.eid, JSON.stringify(op), new Date().toISOString());
      return op;
    }));
    this.set('clock', this.clock.last());
    this.emit('changed', { source: 'local', entities: [...new Set(ops.map((o) => o.entity))], orgs: [orgId] });
    this.emit('queued');
    return ops;
  }

  statusGroup(taskId, fields) {
    const task = { ...(loadRow(this.db, 'task', taskId) || {}), ...fields };
    const space = task.space_id ? loadRow(this.db, 'space', task.space_id) : null;
    const list = task.list_id ? loadRow(this.db, 'list', task.list_id) : null;
    const status = effectiveStatuses(space, list).find((s) => s.id === task.status);
    return status ? status.group : null;
  }

  // Ops pulled from the server, in order. Our own ops come back too; applying them again changes nothing.
  applyRemote(ops) {
    if (!ops.length) return;
    transaction(this.db, () => {
      for (const op of ops) {
        if (!ENTITIES[op.entity]) continue;
        this.clock.receive(op.hlc);
        applyFields(this.db, op.entity, op.eid, op.fields, op.hlc, { org_id: op.org, space_id: op.space ?? null, created_by: op.actor, created_at: null });
      }
    });
    this.set('clock', this.clock.last());
    this.emit('changed', { source: 'remote', entities: [...new Set(ops.map((o) => o.entity))], orgs: [...new Set(ops.map((o) => o.org))] });
  }

  // A full snapshot: merge every row by clocks, then drop local rows the server no longer shows us (unless still queued).
  applySnapshot(orgId, snapshot) {
    transaction(this.db, () => {
      const pending = new Set(this.db.prepare('select entity_id from outbox where org_id = ?').all(orgId).map((r) => r.entity_id));
      for (const [entity, def] of Object.entries(ENTITIES)) {
        const rows = (snapshot.entities && snapshot.entities[entity]) || [];
        const keep = new Set(rows.map((r) => r.id));
        for (const row of rows) mergeSnapshotRow(this.db, entity, row);
        for (const { id } of this.db.prepare(`select id from ${def.table} where org_id = ?`).all(orgId)) {
          if (!keep.has(id) && !pending.has(id)) deleteRow(this.db, entity, id);
        }
      }
      this.set(`cursor:${orgId}`, snapshot.seq);
      this.set(`epoch:${orgId}`, snapshot.epoch);
    });
    this.emit('changed', { source: 'snapshot', entities: Object.keys(ENTITIES), orgs: [orgId] });
  }

  // Replaces one row with the server's version (after the server rejected a local change), or removes it.
  replaceRow(entity, id, row) {
    transaction(this.db, () => {
      deleteRow(this.db, entity, id);
      if (row) mergeSnapshotRow(this.db, entity, row);
    });
    this.emit('changed', { source: 'repair', entities: [entity], orgs: row ? [row.org_id] : [] });
  }

  pending(limit = 200) {
    return this.db.prepare('select seq, op from outbox order by seq limit ?').all(limit).map((r) => ({ seq: r.seq, op: JSON.parse(r.op) }));
  }

  pendingCount() { return this.db.prepare('select count(*) as n from outbox').get().n; }

  acknowledge(opIds) {
    transaction(this.db, () => { for (const id of opIds) this.db.prepare('delete from outbox where op_id = ?').run(id); });
  }

  reject(op, code, message) {
    transaction(this.db, () => {
      this.db.prepare('delete from outbox where op_id = ?').run(op.id);
      this.db.prepare('insert or replace into rejected_ops (op_id, op, code, message, at) values (?, ?, ?, ?, ?)').run(op.id, JSON.stringify(op), code || null, message || null, new Date().toISOString());
    });
    this.emit('rejected', { op, code, message });
  }

  row(entity, id) { return loadRow(this.db, entity, id); }

  rows(entity, orgId, { includeDeleted = false } = {}) {
    const def = ENTITIES[entity];
    const hasDeleted = 'deleted' in def.fields;
    return this.db.prepare(`select * from ${def.table} where org_id = ?${hasDeleted && !includeDeleted ? ' and deleted = 0' : ''}`).all(orgId).map((raw) => decodeRow(entity, raw));
  }

  close() { this.db.close(); }
}

module.exports = { LocalStore };
