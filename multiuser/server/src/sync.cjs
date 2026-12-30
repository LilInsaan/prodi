// The op log: validating, authorising and applying ops, their side effects (watchers, mentions, notifications, activity),
// and reading them back (pull, snapshot). Everything runs synchronously inside one SQLite transaction per op.
'use strict';
const { ENTITIES, validateFields, effectiveStatuses, decodeRow } = require('../../shared/registry.cjs');
const { loadRow, applyFields, transaction } = require('../../shared/rows.cjs');
const { isUuid, uuidv7, derivedId } = require('../../shared/ids.cjs');
const { parse: parseStamp, Clock } = require('../../shared/hlc.cjs');
const { parseMentions } = require('../../shared/mentions.cjs');
const { Access, LEVELS } = require('./perms.cjs');
const { SHA256, cleanName } = require('./blobs.cjs');

const MAX_FUTURE_MS = 120000;
const LOCATION_FIELDS = ['space_id', 'folder_id', 'list_id', 'parent_id', 'private'];
const TEXT_FIELDS = { task: ['title', 'notes', 'notes_html'], comment: ['body', 'body_html'], page: ['title', 'html', 'text'] };
const MENTION_FIELDS = { task: ['notes', 'notes_html'], comment: ['body', 'body_html'], page: ['html', 'text'] };
const STATUS_ONLY = new Set(['status', 'status_group', 'done_at']);

class OpError extends Error {
  constructor(code, message) { super(message || code); this.code = code; }
}
const fail = (code, message) => { throw new OpError(code, message); };

function createSync(db, { onCommit = () => {}, maxBlobBytes = 100 * 1048576 } = {}) {
  const serverClock = new Clock('server');

  // Applies one op from a client. Returns {status, seq} or {status:'rejected', code, message}.
  function push(user, clientId, op) {
    try {
      const result = transaction(db, () => applyClientOp(user, clientId, op));
      onCommit(result.effects);
      return { id: op.id, status: result.status, seq: result.seq };
    } catch (error) {
      if (error instanceof OpError) return { id: op && op.id, status: 'rejected', code: error.code, message: error.message };
      throw error;
    }
  }

  function applyClientOp(user, clientId, op) {
    if (!op || typeof op !== 'object') fail('invalid', 'op must be an object');
    if (!isUuid(op.id) || !isUuid(op.org) || !isUuid(op.eid)) fail('invalid', 'bad ids');
    const dup = db.prepare('select seq from ops where id = ?').get(op.id);
    if (dup) return { status: 'duplicate', seq: dup.seq, effects: {} };
    const def = ENTITIES[op.entity];
    if (!def) fail('invalid', 'unknown entity');
    if (op.kind !== 'set') fail('invalid', 'unknown kind');
    const stamp = parseStamp(op.hlc);
    if (!stamp) fail('invalid', 'bad clock');
    if (stamp.ms > Date.now() + MAX_FUTURE_MS) fail('clock_skew', 'clock is ahead of the server');
    const checked = validateFields(op.entity, op.fields);
    if (!checked.ok) fail('invalid', checked.error);
    const fields = checked.fields;
    const access = new Access(db, user.id);
    const role = access.role(op.org);
    if (!role) fail('forbidden', 'not a member of this organisation');

    const existing = loadRow(db, op.entity, op.eid);
    if (op.entity === 'attachment') cleanAttachment(fields, existing);
    if (existing && existing.org_id !== op.org) fail('forbidden', 'entity belongs to another organisation');
    if (!existing) for (const name of def.create) if (fields[name] === undefined || fields[name] === null) fail('invalid', `missing ${name}`);
    if (existing && fields.space_id === null) fail('invalid', 'space_id cannot be cleared');
    if (existing) for (const name of def.immutable) if (fields[name] !== undefined && fields[name] !== existing[name]) fail('invalid', `${name} cannot change`);
    const next = { ...(existing || {}), ...fields };
    if (def.derived && op.eid !== derivedId(def.derived, next.task_id, next.user_id)) fail('invalid', 'id must be derived from task and user');

    const location = resolveLocation(access, op.org, op.entity, op.eid, next, existing);
    authorise(access, user, role, op.org, op.entity, existing, next, fields, location);
    if (op.entity === 'task' && fields.status_group !== undefined && fields.status === undefined) fail('invalid', 'status_group follows status');
    if (op.entity === 'task' && fields.status !== undefined) {
      const status = effectiveStatuses(location.space, location.list).find((s) => s.id === fields.status);
      if (fields.status !== null && !status) fail('invalid', 'unknown status for this location');
      fields.status_group = status ? status.group : null;
    }
    return record(user.id, clientId, op, fields, location, existing);
  }

  // Attachment metadata is checked and cleaned here, so nothing the server later turns into a path or a header is free text:
  // sha256 is 64 lowercase hex, storage_key is exactly the sha256 (it is filled in when an op sets only the hash), size is a whole
  // number up to the file limit, the name has no control characters or separators and fits 255 characters, mime fits 127.
  function cleanAttachment(fields, existing) {
    if (fields.name !== undefined) {
      if (fields.name === null) fail('invalid', 'name cannot be empty');
      fields.name = cleanName(fields.name);
    }
    if (fields.mime !== undefined && fields.mime !== null && (fields.mime.length > 127 || /[\u0000-\u001f\u007f]/.test(fields.mime))) fail('invalid', 'mime is too long or has control characters');
    if (fields.size !== undefined && fields.size !== null && fields.size > maxBlobBytes) fail('invalid', 'size is above the file size limit');
    if (fields.sha256 !== undefined && fields.sha256 !== null && !SHA256.test(fields.sha256)) fail('invalid', 'sha256 must be 64 lowercase hex characters');
    const sha = fields.sha256 !== undefined ? fields.sha256 : existing ? existing.sha256 : null;
    if (fields.storage_key !== undefined) {
      if (fields.storage_key !== sha) fail('invalid', 'storage_key must be the sha256');
    } else if (fields.sha256 !== undefined) fields.storage_key = fields.sha256;
  }

  // Where a row lives: its Space and, for checks, its container rows. Also checks references stay inside one org and Space.
  function resolveLocation(access, orgId, entity, id, next, existing) {
    const get = (type, refId) => {
      if (!refId) return null;
      const row = loadRow(db, type, refId);
      if (!row || row.org_id !== orgId) fail('not_found', `${type} not found`);
      return row;
    };
    const out = { spaceId: null, space: null, list: null, anchor: null, container: null };
    if (entity === 'pref') return out;
    if (entity === 'space') { out.spaceId = id; out.space = next; out.anchor = { type: 'space', id }; return out; }
    if (['folder', 'list', 'task', 'page'].includes(entity)) {
      out.space = get('space', next.space_id);
      out.spaceId = out.space.id;
      const folder = get('folder', next.folder_id);
      if (folder && folder.space_id !== out.spaceId) fail('invalid', 'folder is in another space');
      const list = get('list', next.list_id);
      if (list && list.space_id !== out.spaceId) fail('invalid', 'list is in another space');
      out.list = entity === 'list' ? next : list;
      if (entity === 'task' && next.parent_id) {
        if (next.parent_id === id) fail('invalid', 'a task cannot be its own parent');
        const parent = get('task', next.parent_id);
        if (parent.parent_id) fail('invalid', 'subtasks have one level');
        if (parent.space_id !== out.spaceId) fail('invalid', 'parent is in another space');
        if ((!existing || existing.parent_id !== next.parent_id) && db.prepare('select 1 from tasks where parent_id = ? and deleted = 0 limit 1').get(id)) fail('invalid', 'subtasks have one level');
        out.container = { type: 'task', id: parent.id };
      } else if (list) out.container = { type: 'list', id: list.id };
      else if (folder) out.container = { type: 'folder', id: folder.id };
      else out.container = { type: 'space', id: out.spaceId };
      out.anchor = { type: entity, id };
      return out;
    }
    let target;
    if (['checklist_item', 'assignment', 'watcher'].includes(entity)) target = { type: 'task', row: get('task', next.task_id) };
    else if (entity === 'comment') target = { type: next.target_type, row: get(next.target_type, next.target_id) };
    else if (entity === 'attachment') {
      target = { type: next.target_type, row: get(next.target_type, next.target_id) };
      if (target.type === 'comment') target = { type: target.row.target_type, row: get(target.row.target_type, target.row.target_id) };
    }
    out.spaceId = target.row.space_id;
    out.anchor = { type: target.type, id: target.row.id };
    out.target = target.row;
    if (target.type === 'task') out.list = target.row.list_id ? loadRow(db, 'list', target.row.list_id) : null;
    return out;
  }

  function authorise(access, user, role, orgId, entity, existing, next, fields, location) {
    const names = Object.keys(fields);
    const need = (anchor, level, what) => { if (access.level(anchor.type, anchor.id) < level) fail('forbidden', what || 'not allowed'); };
    const touches = (...list) => list.some((n) => names.includes(n));
    switch (entity) {
      case 'pref': {
        const personal = db.prepare('select personal, created_by from orgs where id = ?').get(orgId);
        if (!personal || !personal.personal || personal.created_by !== user.id) fail('forbidden', 'preferences live in your personal organisation');
        if (existing && existing.created_by !== user.id) fail('forbidden');
        return;
      }
      case 'space':
        if (!existing) { if (!['owner', 'admin', 'member'].includes(role)) fail('forbidden', 'guests cannot create spaces'); return; }
        need({ type: 'space', id: existing.id }, touches('deleted', 'private', 'statuses') ? LEVELS.full : LEVELS.edit);
        return;
      case 'folder': case 'list': case 'task': case 'page': {
        if (!existing) { need(location.container, LEVELS.edit, 'needs edit on the location'); return; }
        const anchor = { type: entity, id: existing.id };
        if (entity === 'task' && names.every((n) => STATUS_ONLY.has(n))) {
          const assigned = db.prepare('select 1 from assignments where task_id = ? and user_id = ? and active = 1').get(existing.id, user.id);
          need(anchor, assigned ? LEVELS.comment : LEVELS.edit);
          return;
        }
        need(anchor, touches('deleted', 'private', 'statuses') ? LEVELS.full : LEVELS.edit);
        if (LOCATION_FIELDS.slice(0, 4).some((n) => names.includes(n) && fields[n] !== existing[n])) need(location.container, LEVELS.edit, 'needs edit on the new location');
        return;
      }
      case 'checklist_item':
        need(location.anchor, LEVELS.edit);
        if (fields.assignee_id) needsView(access, orgId, location.anchor, fields.assignee_id);
        return;
      case 'assignment':
        need(location.anchor, LEVELS.edit);
        if (next.active) needsView(access, orgId, location.anchor, next.user_id);
        return;
      case 'watcher':
        need(location.anchor, next.user_id === user.id ? LEVELS.view : LEVELS.edit);
        if (next.active && next.user_id !== user.id) needsView(access, orgId, location.anchor, next.user_id);
        return;
      case 'comment': {
        need(location.anchor, LEVELS.comment, 'needs comment access');
        if (!existing && next.parent_id) {
          const parent = loadRow(db, 'comment', next.parent_id);
          if (!parent || parent.target_id !== next.target_id || parent.parent_id) fail('invalid', 'replies have one level, on the same item');
        }
        if (existing) {
          const author = existing.created_by === user.id;
          if (touches('body', 'body_html', 'edited_at') && !author) fail('forbidden', 'only the author edits a comment');
          if (touches('deleted') && !author) need(location.anchor, LEVELS.full);
          if (touches('assignee_id') && !author) need(location.anchor, LEVELS.edit);
          if (touches('resolved_at') && !author && existing.assignee_id !== user.id && !access.inTeam(orgId, existing.assignee_id)) need(location.anchor, LEVELS.edit);
        }
        if (fields.assignee_id) {
          const team = db.prepare('select id from teams where id = ? and org_id = ? and deleted_at is null').get(fields.assignee_id, orgId);
          if (!team) needsView(access, orgId, location.anchor, fields.assignee_id);
        }
        return;
      }
      case 'attachment':
        if (!existing) need(location.anchor, LEVELS.edit);
        else need(location.anchor, existing.created_by === user.id ? LEVELS.view : LEVELS.full);
        return;
      default:
        fail('invalid');
    }
  }

  function needsView(access, orgId, anchor, userId) {
    if (!access.role(orgId, userId)) fail('invalid', 'that person is not a member');
    if (access.level(anchor.type, anchor.id, userId) < LEVELS.view) fail('invalid', 'that person cannot see this item');
  }

  // Writes the row, the op, the activity and the effects. Returns {status, seq, effects}.
  function record(actorId, clientId, op, fields, location, existing, internal = false) {
    if (op.entity === 'pref' && op.eid !== derivedId('pref', actorId, fields.key ?? (existing && existing.key))) fail('invalid', 'preference id must be derived');
    const now = new Date().toISOString();
    const meta = { org_id: op.org, space_id: location.spaceId, created_by: actorId, created_at: now };
    const applied = applyFields(db, op.entity, op.eid, fields, op.hlc, meta);
    const anchor = location.anchor || { type: 'pref', id: op.eid };
    const info = db.prepare('insert into ops (id, org_id, space_id, entity, entity_id, anchor_type, anchor_id, actor_id, client_id, hlc, kind, data, received_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(op.id, op.org, applied.row.space_id, op.entity, op.eid, anchor.type, anchor.id, actorId, clientId || null, op.hlc, 'set', JSON.stringify(fields), now);
    const seq = Number(info.lastInsertRowid);
    const effects = { orgs: new Set([op.org]), users: new Set(), epoch: false };
    const verb = applied.created ? 'created' : applied.won.deleted === true ? 'deleted' : applied.won.deleted === false && existing && existing.deleted ? 'restored' : 'updated';
    if (applied.created || Object.keys(applied.won).length) activity(seq, op, anchor, applied.row.space_id, actorId, verb, trimmed(applied.won), now);
    const lostText = Object.fromEntries(Object.entries(applied.lost).filter(([k]) => (TEXT_FIELDS[op.entity] || []).includes(k)));
    if (Object.keys(lostText).length) activity(seq, op, anchor, applied.row.space_id, actorId, 'conflict', trimmed(lostText), now);
    if (existing && op.entity !== 'pref' && LOCATION_FIELDS.some((n) => applied.won[n] !== undefined && applied.won[n] !== existing[n])) effects.epoch = true;
    if (!internal) sideEffects(actorId, op, applied, existing, location, effects, now);
    if (effects.epoch) db.prepare('update orgs set access_epoch = access_epoch + 1 where id = ?').run(op.org);
    return { status: 'applied', seq, effects };
  }

  function activity(seq, op, anchor, spaceId, actorId, verb, data, now) {
    db.prepare('insert into activity (seq, org_id, space_id, entity_type, entity_id, anchor_type, anchor_id, actor_id, verb, data, at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(seq, op.org, spaceId, op.entity, op.eid, anchor.type, anchor.id, actorId, verb, JSON.stringify(data), now);
  }

  const trimmed = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === 'string' && v.length > 20000 ? v.slice(0, 20000) : v]));

  // Server-made ops (auto watchers), recorded like any other so every device converges on them.
  function serverOp(actorId, orgId, entity, eid, fields) {
    const op = { id: uuidv7(), org: orgId, entity, eid, kind: 'set', fields, hlc: serverClock.now() };
    const next = { ...(loadRow(db, entity, eid) || {}), ...fields };
    const access = new Access(db, actorId);
    return record(actorId, 'server', op, fields, resolveLocation(access, orgId, entity, eid, next, loadRow(db, entity, eid)), loadRow(db, entity, eid), true);
  }

  function watch(actorId, orgId, taskId, userId, effects) {
    const id = derivedId('watcher', taskId, userId);
    const row = loadRow(db, 'watcher', id);
    if (row) return; // already watching, or chose to stop watching: respect it
    if (new Access(db, userId).level('task', taskId) < LEVELS.view) return;
    serverOp(actorId, orgId, 'watcher', id, { task_id: taskId, user_id: userId, active: true });
    effects.orgs.add(orgId);
  }

  function notifyEnabled(userId, kind) {
    const pref = loadRow(db, 'pref', derivedId('pref', userId, 'notify'));
    return !(pref && !pref.deleted && pref.value && pref.value[kind] === false);
  }

  function notify(effects, recipients, actorId, orgId, kind, entityType, entityId, data, anchor, now) {
    for (const userId of new Set(recipients)) {
      if (!userId || userId === actorId || !notifyEnabled(userId, kind)) continue;
      const access = new Access(db, userId);
      if (!access.role(orgId) || access.level(anchor.type, anchor.id) < LEVELS.view) continue;
      db.prepare('insert into notifications (id, user_id, org_id, kind, entity_type, entity_id, actor_id, data, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(uuidv7(), userId, orgId, kind, entityType, entityId, actorId, JSON.stringify(data), now);
      effects.users.add(userId);
    }
  }

  const watchersOf = (taskId) => db.prepare('select user_id from watchers where task_id = ? and active = 1').all(taskId).map((r) => r.user_id);
  const teamMembers = (teamId) => db.prepare('select user_id from team_members where team_id = ?').all(teamId).map((r) => r.user_id);
  const expand = (orgId, id) => (db.prepare('select 1 from teams where id = ? and org_id = ? and deleted_at is null').get(id, orgId) ? teamMembers(id) : [id]);

  function sideEffects(actorId, op, applied, existing, location, effects, now) {
    const { row, won, created } = applied;
    const org = op.org;
    const anchor = location.anchor;
    const titleOf = (task) => (task && task.title ? String(task.title).slice(0, 200) : '');
    if (op.entity === 'task' && created) watch(actorId, org, row.id, actorId, effects);
    if (op.entity === 'assignment' && won.active === true && !(existing && existing.active)) {
      watch(actorId, org, row.task_id, row.user_id, effects);
      notify(effects, [row.user_id], actorId, org, 'assigned', 'task', row.task_id, { title: titleOf(location.target) }, anchor, now);
    }
    if (op.entity === 'task' && won.status_group === 'closed' && (!existing || existing.status_group !== 'closed')) {
      notify(effects, watchersOf(row.id), actorId, org, 'closed', 'task', row.id, { title: titleOf(row) }, anchor, now);
    }
    if (op.entity === 'comment') {
      const onTask = row.target_type === 'task';
      if (created) {
        if (onTask) watch(actorId, org, row.target_id, actorId, effects);
        const mentioned = new Set(parseMentions(row.body, row.body_html).flatMap((m) => expand(org, m.id)));
        const audience = onTask ? watchersOf(row.target_id) : [location.target.created_by];
        if (row.parent_id) { const parent = loadRow(db, 'comment', row.parent_id); if (parent) audience.push(parent.created_by); }
        notify(effects, audience.filter((u) => !mentioned.has(u)), actorId, org, 'comment', row.target_type, row.target_id, { comment: row.id }, anchor, now);
      }
      if (won.assignee_id && (!existing || existing.assignee_id !== won.assignee_id)) {
        const people = expand(org, won.assignee_id);
        if (onTask) for (const u of people) watch(actorId, org, row.target_id, u, effects);
        notify(effects, people, actorId, org, 'comment_assigned', row.target_type, row.target_id, { comment: row.id }, anchor, now);
      }
      if (won.resolved_at && existing && !existing.resolved_at) {
        notify(effects, [row.created_by], actorId, org, 'comment_resolved', row.target_type, row.target_id, { comment: row.id }, anchor, now);
      }
    }
    const mentionFields = MENTION_FIELDS[op.entity];
    if (mentionFields && mentionFields.some((f) => won[f] !== undefined)) {
      const found = parseMentions(...mentionFields.map((f) => row[f]));
      const before = db.prepare('select target_type, target_id from mentions where source_type = ? and source_id = ?').all(op.entity, row.id);
      const key = (m) => `${m.type || m.target_type}:${m.id || m.target_id}`;
      const had = new Set(before.map(key));
      const now2 = new Set(found.map(key));
      for (const m of before) if (!now2.has(key(m))) db.prepare('delete from mentions where source_type = ? and source_id = ? and target_type = ? and target_id = ?').run(op.entity, row.id, m.target_type, m.target_id);
      const fresh = found.filter((m) => !had.has(key(m)));
      const recipients = [];
      for (const m of fresh) {
        if (m.type === 'team' && !db.prepare('select 1 from teams where id = ? and org_id = ? and deleted_at is null').get(m.id, org)) continue;
        db.prepare('insert or ignore into mentions (id, org_id, source_type, source_id, target_type, target_id, created_at) values (?, ?, ?, ?, ?, ?, ?)').run(uuidv7(), org, op.entity, row.id, m.type, m.id, now);
        recipients.push(...(m.type === 'team' ? teamMembers(m.id) : [m.id]));
      }
      const taskId = op.entity === 'task' ? row.id : op.entity === 'comment' && row.target_type === 'task' ? row.target_id : null;
      for (const u of recipients) if (taskId && u !== actorId) watch(actorId, org, taskId, u, effects);
      const target = op.entity === 'comment' ? { type: row.target_type, id: row.target_id } : { type: op.entity, id: row.id };
      notify(effects, recipients, actorId, org, 'mentioned', target.type, target.id, { source: op.entity, sourceId: row.id }, anchor, now);
    }
  }

  // Ops after `since` that the user may read now, in order.
  function pull(user, orgId, since, limit) {
    const access = new Access(db, user.id);
    if (!access.role(orgId)) throw new OpError('forbidden', 'not a member');
    const rows = db.prepare('select * from ops where org_id = ? and seq > ? order by seq limit ?').all(orgId, since, limit + 1);
    const more = rows.length > limit;
    const page = rows.slice(0, limit);
    const ops = [];
    for (const r of page) {
      const readable = r.entity === 'pref' ? r.actor_id === user.id : access.level(r.anchor_type, r.anchor_id) >= LEVELS.view;
      if (readable) ops.push({ seq: r.seq, id: r.id, org: r.org_id, entity: r.entity, eid: r.entity_id, kind: r.kind, fields: JSON.parse(r.data), hlc: r.hlc, actor: r.actor_id, space: r.space_id });
    }
    const next = page.length ? page[page.length - 1].seq : since;
    return { ops, next, more, epoch: epochOf(orgId) };
  }

  const lastSeq = (orgId) => (db.prepare('select max(seq) as seq from ops where org_id = ?').get(orgId) || {}).seq || 0;
  const epochOf = (orgId) => (db.prepare('select access_epoch from orgs where id = ?').get(orgId) || { access_epoch: 0 }).access_epoch;

  // Every row of the org the user may read, with clocks, and the sequence number they reflect.
  function snapshot(user, orgId) {
    const access = new Access(db, user.id);
    if (!access.role(orgId)) throw new OpError('forbidden', 'not a member');
    db.exec('begin');
    try {
      const seq = lastSeq(orgId);
      const entities = {};
      for (const [name, def] of Object.entries(ENTITIES)) {
        const raws = db.prepare(`select * from ${def.table} where org_id = ?`).all(orgId);
        entities[name] = raws.map((raw) => decodeRow(name, raw)).filter((row) => access.canRead(name, row));
      }
      const epoch = epochOf(orgId);
      db.exec('commit');
      return { seq, epoch, entities };
    } catch (error) {
      db.exec('rollback');
      throw error;
    }
  }

  function entity(user, name, id) {
    if (!ENTITIES[name] || !isUuid(id)) throw new OpError('invalid', 'bad entity');
    const row = loadRow(db, name, id);
    const access = new Access(db, user.id);
    if (!row || !access.role(row.org_id) || !access.canRead(name, row)) throw new OpError('not_found', 'not found');
    return row;
  }

  return { push, pull, snapshot, entity, lastSeq, OpError, bumpEpoch: (orgId) => db.prepare('update orgs set access_epoch = access_epoch + 1 where id = ?').run(orgId) };
}

module.exports = { createSync, OpError };
