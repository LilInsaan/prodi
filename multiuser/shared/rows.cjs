// Reading and writing entity rows in a node:sqlite database. Used by the server and the app, so both store rows the same way.
'use strict';
const { ENTITIES, encodeValue, decodeRow } = require('./registry.cjs');
const { mergeFields } = require('./lww.cjs');

function loadRow(db, entity, id) {
  const def = ENTITIES[entity];
  return decodeRow(entity, db.prepare(`select * from ${def.table} where id = ?`).get(id));
}

// Applies fields with the merge rule and writes the result. meta holds org_id, space_id, created_by, created_at for a new row;
// meta.space_id also updates an existing row's denormalised Space. Returns {created, won, lost, row}.
function applyFields(db, entity, id, fields, stamp, meta) {
  const def = ENTITIES[entity];
  const existing = loadRow(db, entity, id);
  const { won, lost, clocks } = mergeFields(existing || {}, existing ? existing.clocks : {}, fields, stamp);
  if (!existing) {
    const cols = ['id', 'org_id', 'space_id', 'created_by', 'created_at', 'clocks'];
    const vals = [id, meta.org_id, meta.space_id ?? null, meta.created_by ?? null, meta.created_at ?? null, JSON.stringify(clocks)];
    for (const [name, value] of Object.entries(won)) {
      if (name === 'space_id') { vals[2] = value; continue; }
      cols.push(name);
      vals.push(encodeValue(def.fields[name], value));
    }
    db.prepare(`insert into ${def.table} (${cols.join(', ')}) values (${cols.map(() => '?').join(', ')})`).run(...vals);
  } else {
    const sets = ['clocks = ?'];
    const vals = [JSON.stringify(clocks)];
    for (const [name, value] of Object.entries(won)) {
      if (name === 'space_id') continue;
      sets.push(`${name} = ?`);
      vals.push(encodeValue(def.fields[name], value));
    }
    const space = won.space_id !== undefined ? won.space_id : meta.space_id;
    if (space !== undefined && space !== existing.space_id) { sets.push('space_id = ?'); vals.push(space); }
    db.prepare(`update ${def.table} set ${sets.join(', ')} where id = ?`).run(...vals, id);
  }
  return { created: !existing, won, lost, row: loadRow(db, entity, id) };
}

// Merges a whole row from a snapshot (values plus per-field clocks): each field keeps whichever side has the newer clock.
function mergeSnapshotRow(db, entity, remote) {
  const def = ENTITIES[entity];
  const existing = loadRow(db, entity, remote.id);
  const clocks = { ...(existing ? existing.clocks : {}) };
  const values = {};
  for (const name of Object.keys(def.fields)) {
    const rc = remote.clocks && remote.clocks[name];
    if (rc && (!clocks[name] || rc > clocks[name])) { clocks[name] = rc; values[name] = remote[name]; }
  }
  const meta = { org_id: remote.org_id, space_id: remote.space_id, created_by: remote.created_by, created_at: remote.created_at };
  if (!existing) {
    const cols = ['id', 'org_id', 'space_id', 'created_by', 'created_at', 'clocks'];
    const vals = [remote.id, meta.org_id, meta.space_id ?? null, meta.created_by ?? null, meta.created_at ?? null, JSON.stringify(clocks)];
    for (const [name, value] of Object.entries(values)) { if (name === 'space_id') continue; cols.push(name); vals.push(encodeValue(def.fields[name], value)); }
    db.prepare(`insert into ${def.table} (${cols.join(', ')}) values (${cols.map(() => '?').join(', ')})`).run(...vals);
  } else {
    const sets = ['clocks = ?', 'space_id = ?'];
    const vals = [JSON.stringify(clocks), remote.space_id ?? existing.space_id];
    for (const [name, value] of Object.entries(values)) { if (name === 'space_id') continue; sets.push(`${name} = ?`); vals.push(encodeValue(def.fields[name], value)); }
    db.prepare(`update ${def.table} set ${sets.join(', ')} where id = ?`).run(...vals, remote.id);
  }
}

function deleteRow(db, entity, id) {
  db.prepare(`delete from ${ENTITIES[entity].table} where id = ?`).run(id);
}

function transaction(db, fn) {
  db.exec('begin immediate');
  try { const result = fn(); db.exec('commit'); return result; } catch (error) { try { db.exec('rollback'); } catch {} throw error; }
}

module.exports = { loadRow, applyFields, mergeSnapshotRow, deleteRow, transaction };
