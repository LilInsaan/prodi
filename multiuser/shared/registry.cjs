// The entity registry: every synced entity, its fields, their types, which fields a create needs and which never change.
// The server and the app both build their tables from it (entityTablesSql) and validate ops with it (validateFields).
// Adding a field later: add it here with `since: N` and add the matching "alter table" in both migration lists.
'use strict';
const { isUuid } = require('./ids.cjs');

const str = (max) => ({ t: 'str', max });
const html = { t: 'str', max: 400000 };
const bool = { t: 'bool' };
const id = { t: 'id' };
const json = (max = 20000) => ({ t: 'json', max });
const date = { t: 'date' };
const time = { t: 'time' };
const ts = { t: 'ts' };
const rank = str(64);
const enumOf = (...values) => ({ t: 'enum', values });

const PRIORITIES = ['none', 'low', 'normal', 'medium', 'high', 'urgent'];
const STATUS_GROUPS = ['not_started', 'active', 'done', 'closed'];
const DEFAULT_STATUSES = [
  { id: 'todo', name: 'To do', color: '#8A8F98', group: 'not_started' },
  { id: 'doing', name: 'In progress', color: '#3D9BE0', group: 'active' },
  { id: 'complete', name: 'Complete', color: '#0B7A54', group: 'closed' }
];

const ENTITIES = {
  space: {
    table: 'spaces',
    fields: { name: str(200), color: str(32), private: bool, statuses: json(8000), rank, deleted: bool },
    create: ['name'], immutable: []
  },
  folder: {
    table: 'folders',
    fields: { space_id: id, name: str(200), color: str(32), private: bool, rank, deleted: bool },
    create: ['space_id', 'name'], immutable: []
  },
  list: {
    table: 'lists',
    fields: { space_id: id, folder_id: id, name: str(200), color: str(32), private: bool, statuses: json(8000), rank, deleted: bool },
    create: ['space_id', 'name'], immutable: []
  },
  task: {
    table: 'tasks',
    fields: {
      space_id: id, list_id: id, parent_id: id, title: str(4000), notes: html, notes_html: html, status: str(64),
      status_group: enumOf(...STATUS_GROUPS), done_at: ts, priority: enumOf(...PRIORITIES), start_date: date, start_time: time,
      due_date: date, due_time: time, time_estimate: { t: 'int', min: 0, max: 1000000 }, tags: json(4000), repeat: json(2000),
      rank, private: bool, extra: json(20000), deleted: bool
    },
    create: ['space_id'], immutable: []
  },
  checklist_item: {
    table: 'checklist_items',
    fields: { task_id: id, title: str(4000), done: bool, assignee_id: id, rank, deleted: bool },
    create: ['task_id'], immutable: ['task_id']
  },
  assignment: {
    table: 'assignments',
    fields: { task_id: id, user_id: id, active: bool },
    create: ['task_id', 'user_id'], immutable: ['task_id', 'user_id'], derived: 'assignment'
  },
  watcher: {
    table: 'watchers',
    fields: { task_id: id, user_id: id, active: bool },
    create: ['task_id', 'user_id'], immutable: ['task_id', 'user_id'], derived: 'watcher'
  },
  comment: {
    table: 'comments',
    fields: {
      target_type: enumOf('task', 'page'), target_id: id, parent_id: id, body: html, body_html: html, assignee_id: id,
      resolved_at: ts, edited_at: ts, extra: json(4000), deleted: bool
    },
    create: ['target_type', 'target_id', 'body'], immutable: ['target_type', 'target_id', 'parent_id']
  },
  page: {
    table: 'pages',
    fields: { space_id: id, folder_id: id, list_id: id, title: str(500), html, text: html, private: bool, rank, deleted: bool },
    create: ['space_id'], immutable: []
  },
  attachment: {
    table: 'attachments',
    fields: {
      target_type: enumOf('task', 'page', 'comment'), target_id: id, name: str(500), mime: str(200),
      size: { t: 'int', min: 0, max: 1e12 }, sha256: str(64), storage_key: str(500), deleted: bool
    },
    create: ['target_type', 'target_id', 'name'], immutable: ['target_type', 'target_id']
  },
  pref: {
    table: 'prefs',
    fields: { key: str(200), value: json(200000), deleted: bool },
    create: ['key'], immutable: ['key']
  }
};

// Looked up with names that come from outside: without a prototype, "constructor" and the like are unknown, not a function.
for (const def of Object.values(ENTITIES)) Object.setPrototypeOf(def.fields, null);
Object.setPrototypeOf(ENTITIES, null);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
// A day that exists: the app would show "Invalid Date" for 2026-02-30 or worse on every teammate's Mac.
const realDate = (value) => { const at = new Date(value + 'T00:00:00Z'); return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value) && !value.startsWith('0000'); };
const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

// Checks one value against its type. Null clears any field except a bool (which becomes false).
function checkValue(type, value) {
  if (value === null || value === undefined) return type.t === 'bool' ? { ok: true, value: false } : { ok: true, value: null };
  switch (type.t) {
    case 'str': return typeof value === 'string' && value.length <= type.max ? { ok: true, value } : { ok: false };
    case 'bool': return typeof value === 'boolean' ? { ok: true, value } : { ok: false };
    case 'id': return isUuid(value) ? { ok: true, value } : { ok: false };
    case 'int': return Number.isInteger(value) && value >= type.min && value <= type.max ? { ok: true, value } : { ok: false };
    case 'date': return typeof value === 'string' && DATE.test(value) && realDate(value) ? { ok: true, value } : { ok: false };
    case 'time': return typeof value === 'string' && TIME.test(value) ? { ok: true, value } : { ok: false };
    case 'ts': return typeof value === 'string' && TS.test(value) && !Number.isNaN(Date.parse(value)) ? { ok: true, value } : { ok: false };
    case 'enum': return type.values.includes(value) ? { ok: true, value } : { ok: false };
    case 'json': {
      if (typeof value !== 'object') return { ok: false };
      const text = JSON.stringify(value);
      return text.length <= type.max ? { ok: true, value } : { ok: false };
    }
    default: return { ok: false };
  }
}

function validStatuses(list) {
  return Array.isArray(list) && list.length > 0 && list.length <= 30 && list.every((s) => s && typeof s === 'object'
    && typeof s.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s.id) && typeof s.name === 'string' && s.name.length <= 100
    && STATUS_GROUPS.includes(s.group)) && new Set(list.map((s) => s.id)).size === list.length
    && list.some((s) => s.group === 'closed');
}

// Validates an op's fields for an entity. Returns {ok, fields} with normalised values, or {ok:false, error}.
function validateFields(entity, fields) {
  const def = ENTITIES[entity];
  if (!def) return { ok: false, error: 'unknown entity' };
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return { ok: false, error: 'fields must be an object' };
  const out = {};
  for (const [name, value] of Object.entries(fields)) {
    const type = def.fields[name];
    if (!type) return { ok: false, error: `unknown field ${entity}.${name}` };
    const checked = checkValue(type, value);
    if (!checked.ok) return { ok: false, error: `bad value for ${entity}.${name}` };
    out[name] = checked.value;
  }
  if (out.statuses && !validStatuses(out.statuses)) return { ok: false, error: 'bad statuses' };
  return { ok: true, fields: out };
}

// SQL encoding: booleans as 0/1, json as text. Decoding reverses it.
function encodeValue(type, value) {
  if (value === null || value === undefined) return type.t === 'bool' ? 0 : null;
  if (type.t === 'bool') return value ? 1 : 0;
  if (type.t === 'json') return JSON.stringify(value);
  return value;
}
function decodeValue(type, value) {
  if (value === null || value === undefined) return type.t === 'bool' ? false : null;
  if (type.t === 'bool') return Boolean(value);
  if (type.t === 'json') { try { return JSON.parse(value); } catch { return null; } }
  return value;
}

function decodeRow(entity, raw) {
  if (!raw) return null;
  const def = ENTITIES[entity];
  const row = { id: raw.id, org_id: raw.org_id, space_id: raw.space_id, created_by: raw.created_by, created_at: raw.created_at };
  for (const [name, type] of Object.entries(def.fields)) row[name] = decodeValue(type, raw[name]);
  row.clocks = JSON.parse(raw.clocks || '{}');
  return row;
}

// The entity tables, identical in the server's and the app's databases. space_id is kept on every row (denormalised) so access
// checks and pulls filter without joins.
function entityTablesSql() {
  return Object.values(ENTITIES).map((def) => {
    const cols = Object.entries(def.fields)
      .filter(([name]) => name !== 'space_id')
      .map(([name, type]) => `${name} ${type.t === 'bool' || type.t === 'int' ? 'integer' : 'text'}${type.t === 'bool' ? ' not null default 0' : ''}`);
    return `create table ${def.table} (id text primary key, org_id text not null, space_id text, ${cols.join(', ')}, `
      + `created_by text, created_at text, clocks text not null default '{}');\n`
      + `create index ${def.table}_org on ${def.table}(org_id, space_id);`;
  }).join('\n') + `
create index tasks_list on tasks(list_id);
create index tasks_parent on tasks(parent_id);
create index checklist_task on checklist_items(task_id);
create index assignments_task on assignments(task_id);
create index assignments_user on assignments(user_id);
create index watchers_task on watchers(task_id);
create index comments_target on comments(target_type, target_id);
create index lists_folder on lists(folder_id);
`;
}

// Effective statuses for a task's location: the List's own, else the Space's, else the defaults.
function effectiveStatuses(space, list) {
  if (list && Array.isArray(list.statuses) && list.statuses.length) return list.statuses;
  if (space && Array.isArray(space.statuses) && space.statuses.length) return space.statuses;
  return DEFAULT_STATUSES;
}

module.exports = {
  ENTITIES, PRIORITIES, STATUS_GROUPS, DEFAULT_STATUSES, validateFields, encodeValue, decodeValue, decodeRow, entityTablesSql,
  effectiveStatuses, validStatuses
};
