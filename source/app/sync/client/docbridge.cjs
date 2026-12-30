// The bridge between Prodi's single document (prodi.json: tasks, lists, task comments, Scratchbook) and the synced store.
// The document stays the page's only model: the page saves whole documents, applyDocument turns the difference into entity
// changes (routed to the organisation each item lives in), and materializeAll + mergeView turn the store back into the
// document's keys. Shared lists carry `workspace: <org id>`; moving a list into or out of a workspace moves its tasks with it.
// The migration of an existing document is diffDocument(empty, document) plus the Personal Space, applied once.
'use strict';
const { isUuid, derivedId } = require('../shared/ids.cjs');
const { validateFields, DEFAULT_STATUSES, PRIORITIES } = require('../shared/registry.cjs');
const { same } = require('../shared/lww.cjs');

// Task keys the bridge maps to columns or rows. Every other key goes into `extra`, so nothing in the document is lost.
// `attachments` is mapped to attachment rows (shared lists only) and never copied into extra: its entries carry paths on this Mac.
const MAPPED = new Set(['id', 'title', 'notes', 'notesHtml', 'listId', 'date', 'time', 'deadline', 'deadlineTime', 'priority', 'tags',
  'repeat', 'order', 'done', 'doneAt', 'checklist', 'assignees', 'attachments']);
const EXTRA_MAX = 19000;

const legacyId = (userId, kind, id) => (isUuid(id) ? id : derivedId('legacy', userId, kind, String(id)));
const personalSpaceId = (userId) => derivedId('legacy', userId, 'space', 'personal');
const workspaceSpaceId = (orgId) => derivedId('workspace-space', orgId);
const scratchPageId = (userId, tabId) => derivedId('legacy', userId, 'page', String(tabId));
const movedId = (eid, orgId) => derivedId('move', eid, String(orgId));
const assignmentId = (taskId, userId) => derivedId('assignment', taskId, userId);
// An attachment row is named by what it is attached to and the file's content, so the same file on the same task is one row on
// every device, and attaching it twice does not make two.
const SHA256 = /^[0-9a-f]{64}$/;
const attachmentId = (targetId, sha256) => derivedId('attachment', targetId, sha256);
const arr = (value) => (Array.isArray(value) ? value : []);

// Keeps a value only when the registry accepts it for that field; otherwise null (and the raw value stays in extra).
function fit(entity, field, value) {
  if (value === undefined) return null;
  const r = validateFields(entity, { [field]: value });
  return r.ok ? r.fields[field] : null;
}

// A file block in notes and pages names the file on this Mac (data-path). That place means nothing elsewhere and is nobody else's
// business, so it is taken out of what syncs, and put back from the local copy when the store's text comes in (by the block's id).
const DIV = /<div(?:\s+[\w-]+(?:="[^"]*")?)*\s*>/g;
const blocks = (html, fn) => html.replace(DIV, (tag) => (/\sdata-prodi-file\b/.test(tag) ? fn(tag, (/\sdata-id="([^"]*)"/.exec(tag) || [])[1]) : tag));
const withoutPaths = (html) => (html.includes('data-prodi-file') ? blocks(html, (tag) => tag.replace(/\sdata-path="[^"]*"/, '')) : html);
function withPaths(html, local) {
  if (typeof html !== 'string' || typeof local !== 'string' || !html.includes('data-prodi-file')) return html;
  const known = new Map();
  blocks(local, (tag, id) => { const p = /\sdata-path="[^"]*"/.exec(tag); if (id && p) known.set(id, p[0]); return tag; });
  return blocks(html, (tag, id) => (known.has(id) && !/\sdata-path=/.test(tag) ? tag.replace(/(\sdata-name="[^"]*"|\sdata-id="[^"]*")(?!.*\sdata-name=)/, (m) => m + known.get(id)) : tag));
}

const rankOf = (order) => (Number.isFinite(order) ? String(order) : null);
const orderOf = (rank, fallback) => (rank !== null && rank !== undefined && Number.isFinite(Number(rank)) ? Number(rank) : fallback);

// Drops the largest keys of extra until it fits the column. The local document keeps them (mergeView overlays the store).
function fitExtra(extra) {
  if (JSON.stringify(extra).length <= EXTRA_MAX) return extra;
  const out = { ...extra };
  const keys = Object.keys(out).filter((k) => k !== 'legacyId').sort((a, b) => JSON.stringify(out[b]).length - JSON.stringify(out[a]).length);
  for (const k of keys) { delete out[k]; if (JSON.stringify(out).length <= EXTRA_MAX) break; }
  return out;
}

// place: {eid, spaceId, listId} where the task lives.
function taskFields(task, place) {
  const extra = {};
  for (const [k, v] of Object.entries(task)) if (!MAPPED.has(k) && v !== undefined) extra[k] = v;
  if (task.id != null && place.eid !== String(task.id)) extra.legacyId = String(task.id);
  const fields = {
    space_id: place.spaceId,
    list_id: place.listId,
    title: fit('task', 'title', String(task.title ?? '')),
    notes: fit('task', 'notes', String(task.notes ?? '')),
    notes_html: fit('task', 'notes_html', typeof task.notesHtml === 'string' ? withoutPaths(task.notesHtml) : ''),
    start_date: fit('task', 'start_date', task.date),
    start_time: fit('task', 'start_time', task.time),
    due_date: fit('task', 'due_date', task.deadline),
    due_time: fit('task', 'due_time', task.deadlineTime),
    priority: PRIORITIES.includes(task.priority) ? task.priority : 'none',
    tags: Array.isArray(task.tags) ? task.tags.map(String) : [],
    repeat: task.repeat && typeof task.repeat === 'object' ? task.repeat : null,
    rank: rankOf(task.order),
    status: task.done ? 'complete' : 'todo',
    status_group: task.done ? 'closed' : 'not_started',
    done_at: fit('task', 'done_at', task.doneAt),
    extra
  };
  // Values the columns could not hold stay in extra under their document names.
  for (const [field, key] of [['start_date', 'date'], ['start_time', 'time'], ['due_date', 'deadline'], ['due_time', 'deadlineTime'], ['done_at', 'doneAt']]) {
    if (fields[field] === null && task[key] != null) extra[key] = task[key];
  }
  if (!PRIORITIES.includes(task.priority) && task.priority != null) extra.priority = task.priority;
  fields.extra = fitExtra(extra);
  return fields;
}

const listFields = (list, spaceId) => ({ space_id: spaceId, name: String(list.name ?? '').slice(0, 200), color: fit('list', 'color', list.color), private: Boolean(list.private), rank: rankOf(list.order) });

// The attachment rows a task's document entries stand for: Map(row id -> {fields, path}). An entry without a content hash cannot
// be shared yet (the app hashes old files in the background) and is left out.
function attachmentRows(task, targetId) {
  const out = new Map();
  for (const a of arr(task && task.attachments)) {
    if (!a || typeof a.sha256 !== 'string' || !SHA256.test(a.sha256)) continue;
    const size = Number.isInteger(a.size) && a.size >= 0 ? a.size : 0;
    out.set(attachmentId(targetId, a.sha256), {
      path: typeof a.path === 'string' ? a.path : '',
      fields: { target_type: 'task', target_id: targetId, name: String(a.name || 'file').slice(0, 500), mime: String(a.type || '').slice(0, 200) || null, size, sha256: a.sha256, storage_key: a.sha256 }
    });
  }
  return out;
}
const sameFields = (a, b) => Object.keys(b).every((k) => same(a[k], b[k]));
// Changes that make the rows of `next` out of the rows of `before` (null: none yet). Uploads lists the local files behind new rows.
function attachmentChanges(org, before, next) {
  const out = [];
  for (const [eid, row] of next) {
    const was = before ? before.get(eid) : null;
    if (was && sameFields(was.fields, row.fields)) continue;
    out.push({ org, entity: 'attachment', eid, fields: { ...row.fields, deleted: false }, ...(row.path ? { upload: { path: row.path, sha256: row.fields.sha256, size: row.fields.size } } : {}) });
  }
  if (before) for (const eid of before.keys()) if (!next.has(eid)) out.push({ org, entity: 'attachment', eid, fields: { deleted: true } });
  return out;
}

const checklistFields = (item, taskId, index) => ({ task_id: taskId, title: String(item.title ?? '').slice(0, 4000), done: Boolean(item.done), rank: String(index) });

// A task comment of the page (settings.taskComments[taskId][n]: {id, text, at, parentId, resolved, resolvedAt, editedAt,
// reactions, files}). Files are paths on this Mac and stay local.
function commentFields(c, taskId, parentId) {
  const extra = {};
  if (typeof c.at === 'string') extra.at = c.at;
  if (Array.isArray(c.reactions) && c.reactions.length) extra.reactions = c.reactions.slice(0, 40).map(String);
  const resolvedAt = c.resolved ? fit('comment', 'resolved_at', c.resolvedAt) ?? fit('comment', 'resolved_at', c.at) : null;
  if (c.resolved && !resolvedAt) extra.resolved = true;
  return {
    target_type: 'task', target_id: taskId, parent_id: parentId,
    body: fit('comment', 'body', String(c.text ?? '')) ?? '',
    resolved_at: resolvedAt, edited_at: fit('comment', 'edited_at', c.editedAt), extra
  };
}

function pagesOf(doc, ctx) {
  const out = new Map();
  if (typeof doc.scratchbook === 'string' || typeof doc.scratchbookHtml === 'string') {
    out.set(scratchPageId(ctx.userId, 'main'), { space_id: ctx.spaceId, title: 'Scratchbook', html: fit('page', 'html', withoutPaths(String(doc.scratchbookHtml ?? ''))), text: fit('page', 'text', doc.scratchbook ?? ''), rank: '0' });
  }
  const settings = doc.settings || {};
  const tabs = Array.isArray(settings.scratchTabs) ? settings.scratchTabs.filter((t) => t && t.id && t.id !== 'main') : [];
  const pages = settings.scratchPages && typeof settings.scratchPages === 'object' ? settings.scratchPages : {};
  tabs.forEach((tab, i) => {
    const page = pages[tab.id] || {};
    out.set(scratchPageId(ctx.userId, tab.id), { space_id: ctx.spaceId, title: fit('page', 'title', String(tab.name || '')), html: fit('page', 'html', withoutPaths(String(page.html ?? ''))), text: fit('page', 'text', page.text ?? ''), rank: String(i + 1) });
  });
  return out;
}

// Only the fields that differ, so an unchanged item produces no change.
function changedFields(before, after) {
  if (!before) return after;
  const out = {};
  for (const [k, v] of Object.entries(after)) if (!same(before[k], v)) out[k] = v;
  return out;
}

const EMPTY_INDEX = { task: new Map(), list: new Map(), known: new Set(), alias: new Map() };
const commentsOf = (doc) => {
  const all = doc && doc.settings && doc.settings.taskComments;
  return all && typeof all === 'object' ? all : {};
};

// ctx: {userId, spaceId (the Personal Space), org (the personal organisation, null when unknown), workspaces ({org: space}
// of the shared organisations), index (store.docIndex(), empty for a migration)}. Returns [{org, entity, eid, fields, moved?}]
// in an order the server accepts: lists, tasks, then what hangs off tasks, then pages, then deletions.
function diffDocument(prev, next, ctx) {
  prev = prev || {};
  next = next || {};
  const personal = ctx.org ?? null;
  const index = ctx.index || EMPTY_INDEX;
  const workspaces = ctx.workspaces || {};
  const spaceOf = (org) => (org && org !== personal && workspaces[org] ? workspaces[org] : ctx.spaceId);
  const follow = (eid) => { for (let i = 0; i < 20 && index.alias.has(eid); i += 1) eid = index.alias.get(eid); return eid; };
  const key = (kind, id) => follow(legacyId(ctx.userId, kind, id));
  const heads = []; const tasksOut = []; const children = []; const tail = [];
  const add = (to, org, entity, eid, fields, extra) => { if (Object.keys(fields).length) to.push({ org, entity, eid, fields, ...extra }); };
  const fresh = (fields) => ({ ...fields, deleted: false });

  // Lists. A list asks for its organisation with `workspace`; one that lives elsewhere moves (new id, old row deleted).
  const wanted = (list) => (list && list.workspace && workspaces[list.workspace] ? list.workspace : personal);
  const byKey = (items, kind) => new Map(arr(items).filter((x) => x && x.id != null).map((x) => [key(kind, x.id), x]));
  const prevLists = byKey(prev.lists, 'list');
  const nextLists = byKey(next.lists, 'list');
  const listPlace = new Map(); // list eid as the document names it (after aliases) -> {eid, org}
  for (const [eid, list] of nextLists) {
    const now = index.list.get(eid);
    const target = wanted(list);
    if (now !== undefined && now !== target) {
      const eid2 = movedId(eid, target);
      add(tail, now, 'list', eid, { deleted: true });
      add(heads, target, 'list', eid2, fresh(listFields(list, spaceOf(target))), { moved: [eid, eid2] });
      listPlace.set(eid, { eid: eid2, org: target });
    } else {
      const org = now !== undefined ? now : target;
      const before = prevLists.get(eid);
      add(heads, org, 'list', eid, before ? changedFields(listFields(before, spaceOf(org)), listFields(list, spaceOf(org))) : fresh(listFields(list, spaceOf(org))));
      listPlace.set(eid, { eid, org });
    }
  }
  const placeOfList = (listId) => {
    if (listId == null) return null;
    const eid = key('list', listId);
    return listPlace.get(eid) || { eid, org: index.list.has(eid) ? index.list.get(eid) : personal };
  };

  // Tasks, with their checklist, comments and assignees.
  const prevTasks = new Map(arr(prev.tasks).filter((t) => t && t.id != null).map((t) => [String(t.id), t]));
  const nextTasks = new Map(arr(next.tasks).filter((t) => t && t.id != null).map((t) => [String(t.id), t]));
  const prevComments = commentsOf(prev);
  const nextComments = commentsOf(next);
  for (const [docId, task] of nextTasks) {
    const lp = placeOfList(task.listId);
    const target = lp ? lp.org : personal;
    const now = index.task.get(docId);
    let before = prevTasks.get(docId);
    // Edited, but the store does not have it (the server refused it, or was put back to an older copy): send all of it again.
    if (before && ctx.index && !now && !index.known.has(docId) && !(same(before, task) && same(prevComments[docId], nextComments[docId]))) before = null;
    let eid; let org;
    if (now && now.org !== target) {
      eid = movedId(now.eid, target);
      org = target;
      add(tail, now.org, 'task', now.eid, { deleted: true });
      before = null; // everything is created again in the new organisation
    } else {
      eid = now ? now.eid : legacyId(ctx.userId, 'task', docId);
      org = now ? now.org : target;
    }
    const place = { eid, spaceId: spaceOf(org), listId: lp ? lp.eid : null };
    const placeBefore = before ? { eid, spaceId: spaceOf(org), listId: before.listId == null ? null : placeOfList(before.listId).eid } : null;
    const moved = now && now.org !== target ? { moved: [now.eid, eid] } : undefined;
    add(tasksOut, org, 'task', eid, before ? changedFields(taskFields(before, placeBefore), taskFields(task, place)) : fresh(taskFields(task, place)), moved);

    const itemKey = (cid) => (moved ? movedId(key('checklist', cid), org) : key('checklist', cid));
    const prevItems = before ? byKey(before.checklist, 'checklist') : new Map();
    const nextItems = new Map(arr(task.checklist).filter((c) => c && c.id != null).map((c) => [itemKey(c.id), c]));
    const pos = (map, cid) => [...map.keys()].indexOf(cid);
    for (const [cid, item] of nextItems) {
      const was = prevItems.get(cid);
      add(children, org, 'checklist_item', cid, was ? changedFields(checklistFields(was, eid, pos(prevItems, cid)), checklistFields(item, eid, pos(nextItems, cid))) : fresh(checklistFields(item, eid, pos(nextItems, cid))));
    }
    for (const cid of prevItems.keys()) if (!nextItems.has(cid)) add(children, org, 'checklist_item', cid, { deleted: true });

    const commentKey = (id) => (moved ? movedId(key('comment', id), org) : key('comment', id));
    const prevList = before ? arr(prevComments[docId]).filter((c) => c && c.id != null) : [];
    const nextList = arr(nextComments[docId]).filter((c) => c && c.id != null);
    const prevC = new Map(prevList.map((c) => [commentKey(c.id), c]));
    const nextC = new Map(nextList.map((c) => [commentKey(c.id), c]));
    const parentOf = (c) => (c.parentId ? commentKey(c.parentId) : null);
    const ordered = [...nextC.entries()].sort(([, a], [, b]) => (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0));
    for (const [cid, c] of ordered) {
      const was = prevC.get(cid);
      add(children, org, 'comment', cid, was ? changedFields(commentFields(was, eid, parentOf(was)), commentFields(c, eid, parentOf(c))) : fresh(commentFields(c, eid, parentOf(c))));
    }
    for (const cid of prevC.keys()) if (!nextC.has(cid)) add(children, org, 'comment', cid, { deleted: true });

    const people = (t) => new Set(arr(t && t.assignees).filter(isUuid));
    const had = before ? people(before) : new Set();
    const has = people(task);
    for (const user of has) if (!had.has(user)) add(children, org, 'assignment', assignmentId(eid, user), { task_id: eid, user_id: user, active: true });
    for (const user of had) if (!has.has(user)) add(children, org, 'assignment', assignmentId(eid, user), { active: false });

    // Attachments live in shared lists only; a task in the personal organisation keeps its files on this Mac.
    const sharedNow = Boolean(org && org !== personal && workspaces[org]);
    const rowsNow = sharedNow ? attachmentRows(task, eid) : new Map();
    const rowsBefore = before && sharedNow ? attachmentRows(before, eid) : null;
    for (const c of attachmentChanges(org, rowsBefore, rowsNow)) children.push(c);
    if (moved && now && workspaces[now.org] && now.org !== personal) {
      // The task left a shared organisation: its attachment rows there go with the deleted task.
      for (const c of attachmentChanges(now.org, attachmentRows(prevTasks.get(docId), now.eid), new Map())) tail.push(c);
    }
  }
  for (const [docId, task] of prevTasks) {
    if (nextTasks.has(docId)) continue;
    const now = index.task.get(docId);
    const lp = placeOfList(task.listId);
    const goneOrg = now ? now.org : lp ? lp.org : personal;
    const goneEid = now ? now.eid : legacyId(ctx.userId, 'task', docId);
    if (goneOrg && goneOrg !== personal && workspaces[goneOrg]) for (const c of attachmentChanges(goneOrg, attachmentRows(task, goneEid), new Map())) tail.push(c);
    add(tail, goneOrg, 'task', goneEid, { deleted: true });
  }
  for (const [eid, list] of prevLists) if (!nextLists.has(eid)) add(tail, index.list.has(eid) ? index.list.get(eid) : wanted(list), 'list', eid, { deleted: true });

  // Scratchbook pages stay in the Personal Space.
  const pages = [];
  const prevPages = pagesOf(prev, ctx);
  const nextPages = pagesOf(next, ctx);
  for (const [id, page] of nextPages) add(pages, personal, 'page', id, prevPages.has(id) ? changedFields(prevPages.get(id), page) : fresh(page));
  for (const id of prevPages.keys()) if (!nextPages.has(id)) add(tail, personal, 'page', id, { deleted: true });
  return [...heads, ...tasksOut, ...children, ...pages, ...tail];
}

// Keeps the changes the registry accepts; a value the server would refuse never blocks the rest of a save.
function validChanges(changes) {
  const ok = [];
  let skipped = 0;
  for (const c of changes) {
    if (validateFields(c.entity, c.fields).ok) ok.push(c);
    else skipped += 1;
  }
  return { ok, skipped };
}

// Applies a document save to the store: diff, route by organisation, queue. Returns {ops, moved, skipped}.
function applyDocument(store, prev, next, ctx) {
  const { ok, skipped } = validChanges(diffDocument(prev, next, ctx));
  const byOrg = new Map();
  for (const c of ok) {
    if (!byOrg.has(c.org)) byOrg.set(c.org, []);
    byOrg.get(c.org).push({ entity: c.entity, eid: c.eid, fields: c.fields });
  }
  let ops = 0;
  for (const [org, list] of byOrg) ops += store.change(org, list).length;
  const moves = ok.filter((c) => c.moved).map((c) => c.moved);
  store.addAliases(moves);
  const uploads = ok.filter((c) => c.upload).map((c) => ({ org: c.org, ...c.upload }));
  return { ops, moved: moves.length > 0, skipped, uploads };
}

// The one-time migration: the Personal Space, then everything in the document. Op ids are derived from the content, so a
// second run (or the same document on two Macs) produces the same ops and the server keeps one copy.
function migrationChanges(doc, userId) {
  const ctx = { userId, spaceId: personalSpaceId(userId) };
  const changes = [{ entity: 'space', eid: ctx.spaceId, fields: { name: 'Personal', statuses: DEFAULT_STATUSES, rank: '0' } }, ...validChanges(diffDocument({}, doc, ctx)).ok];
  return changes.map((c) => ({ entity: c.entity, eid: c.eid, fields: c.fields, opId: derivedId('migration-op', c.entity, c.eid, JSON.stringify(c.fields)) }));
}

function migrate(store, doc, { userId, orgId }) {
  if (store.get(`migrated:${orgId}`)) return { skipped: true, ops: 0 };
  const changes = migrationChanges(doc, userId);
  const ops = store.change(orgId, changes);
  store.set(`migrated:${orgId}`, new Date().toISOString());
  return { skipped: false, ops: ops.length };
}

// The Space a shared organisation's lists go in: the first one it has, or the one its creator makes.
function workspaceSpace(store, orgId) {
  const spaces = store.rows('space', orgId).sort((a, b) => orderOf(a.rank, 0) - orderOf(b.rank, 0));
  return spaces.length ? spaces[0].id : workspaceSpaceId(orgId);
}

// The document's tasks, lists and task comments, rebuilt from the store for one organisation. workspace marks the lists
// of a shared organisation.
function materialize(store, orgId, { workspace = null } = {}) {
  const lists = store.rows('list', orgId).sort((a, b) => orderOf(a.rank, 0) - orderOf(b.rank, 0))
    .map((l, i) => ({ id: l.id, name: l.name ?? '', color: l.color ?? null, order: orderOf(l.rank, i + 1), ...(l.private ? { private: true } : {}), ...(workspace ? { workspace } : {}) }));
  const group = (rows, keyOf) => {
    const out = new Map();
    for (const row of rows) { const k = keyOf(row); if (!out.has(k)) out.set(k, []); out.get(k).push(row); }
    return out;
  };
  const items = group(store.rows('checklist_item', orgId), (r) => r.task_id);
  const assigned = group(store.rows('assignment', orgId).filter((a) => a.active), (r) => r.task_id);
  const notes = group(store.rows('comment', orgId).filter((c) => c.target_type === 'task'), (r) => r.target_id);
  const files = group(store.rows('attachment', orgId).filter((a) => a.target_type === 'task' && a.sha256 && SHA256.test(a.sha256)), (r) => r.target_id);
  const comments = {};
  const tasks = store.rows('task', orgId).sort((a, b) => orderOf(a.rank, 0) - orderOf(b.rank, 0)).map((t, i) => {
    // Older versions copied the sender's file paths into extra; they mean nothing here and are dropped.
    const { legacyId: oldId, attachments: _paths, ...extra } = t.extra && typeof t.extra === 'object' ? t.extra : {};
    const id = oldId ?? t.id;
    const list = (notes.get(t.id) || []).map((c) => {
      const e = c.extra && typeof c.extra === 'object' ? c.extra : {};
      return { id: c.id, text: c.body ?? '', at: e.at || c.created_at, parentId: c.parent_id || null, resolved: Boolean(c.resolved_at || e.resolved), resolvedAt: c.resolved_at || null, editedAt: c.edited_at || null, reactions: Array.isArray(e.reactions) ? e.reactions : [], by: c.created_by || null };
    });
    if (list.length) comments[id] = list.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return {
      ...extra,
      id,
      title: t.title,
      notes: t.notes,
      notesHtml: t.notes_html,
      listId: t.list_id ?? null,
      date: t.start_date ?? extra.date ?? null,
      time: t.start_time ?? extra.time ?? null,
      deadline: t.due_date ?? extra.deadline ?? null,
      deadlineTime: t.due_time ?? extra.deadlineTime ?? null,
      priority: t.priority && t.priority !== 'none' ? t.priority : extra.priority ?? 'none',
      tags: Array.isArray(t.tags) ? t.tags : [],
      repeat: t.repeat ?? null,
      order: orderOf(t.rank, i),
      done: t.status_group === 'closed',
      doneAt: t.done_at ?? extra.doneAt ?? null,
      checklist: (items.get(t.id) || []).sort((a, b) => orderOf(a.rank, 0) - orderOf(b.rank, 0)).map((c) => ({ id: c.id, title: c.title ?? '', done: Boolean(c.done) })),
      assignees: (assigned.get(t.id) || []).map((a) => a.user_id).sort(),
      // Only a shared organisation's tasks carry attachments from the store; a personal task keeps its own list.
      ...(workspace ? { attachments: (files.get(t.id) || []).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id))).map((a) => ({ id: a.id, name: a.name || 'file', type: a.mime || '', size: a.size || 0, sha256: a.sha256, org: orgId })) } : {})
    };
  });
  return { tasks, lists, comments };
}

// Every organisation the person sees: the personal one first, then each shared workspace.
function materializeAll(store, ctx) {
  const out = { tasks: [], lists: [], comments: {} };
  const orgs = [ctx.org, ...Object.keys(ctx.workspaces || {})].filter(Boolean);
  for (const org of orgs) {
    const view = materialize(store, org, { workspace: org === ctx.org ? null : org });
    out.tasks.push(...view.tasks);
    out.lists.push(...view.lists);
    Object.assign(out.comments, view.comments);
  }
  return out;
}

// A shared task's attachments: the store's rows, each kept as the local entry when this Mac has the file (it knows the path), else
// with the downloaded copy's path when there is one, else as a file still in the cloud. Local entries the store has not seen stay;
// one whose row exists but is gone from the view was removed by someone else.
function mergeAttachments(local, rows, index, docId, pathOf) {
  const mine = arr(local);
  const bySha = new Map(mine.filter((a) => a && typeof a.sha256 === 'string').map((a) => [a.sha256, a]));
  const out = rows.map((row) => {
    const own = bySha.get(row.sha256);
    const entry = own ? { ...own, org: row.org } : row;
    const have = !entry.path && pathOf ? pathOf(row.sha256) : null;
    return have ? { ...entry, path: have.path, url: have.url } : entry;
  });
  const seen = new Set(rows.map((r) => r.sha256));
  const place = index.task.get(docId);
  for (const a of mine) {
    if (!a || seen.has(a.sha256)) continue;
    const sha = typeof a.sha256 === 'string' && SHA256.test(a.sha256) ? a.sha256 : null;
    if (sha && place && index.known.has(attachmentId(place.eid, sha))) continue; // removed elsewhere
    out.push(a);
  }
  return out;
}

// What an app that has the files still has to share after an update or a restart: attachment rows for the files of tasks in shared
// organisations that the store does not have yet. unhashed lists entries without a content hash (old files), which the app hashes
// in the background and then asks again. ctx: {workspaces, org, index}.
function attachmentSweep(doc, ctx) {
  const index = ctx.index;
  const workspaces = ctx.workspaces || {};
  const changes = [];
  const unhashed = [];
  for (const task of arr(doc && doc.tasks)) {
    if (!task || task.id == null || !Array.isArray(task.attachments) || !task.attachments.length) continue;
    const place = index.task.get(String(task.id));
    if (!place || !workspaces[place.org] || place.org === ctx.org) continue;
    for (const a of task.attachments) {
      if (!a || !a.path) continue;
      if (typeof a.sha256 !== 'string' || !SHA256.test(a.sha256)) unhashed.push({ task: String(task.id), id: a.id, path: a.path });
    }
    for (const c of attachmentChanges(place.org, null, attachmentRows(task, place.eid))) if (c.fields.deleted === false && !index.known.has(c.eid)) changes.push(c);
  }
  return { changes, unhashed };
}

// The document with the store's view in place of its tasks, lists and task comments. Local-only keys survive (the view is laid
// over the local copy), and items the store has never seen stay, unless they sit in a shared list the person no longer sees.
function mergeView(doc, view, index, options = {}) {
  const known = index.known;
  const localTasks = new Map(arr(doc.tasks).map((t) => [String(t.id), t]));
  const viewIds = new Set(view.tasks.map((t) => String(t.id)));
  const viewLists = new Set(view.lists.map((l) => String(l.id)));
  const sharedGone = new Set(arr(doc.lists).filter((l) => l.workspace && !viewLists.has(String(l.id))).map((l) => String(l.id)));
  const keepTask = (t) => !viewIds.has(String(t.id)) && !known.has(String(t.id)) && !(t.listId != null && sharedGone.has(String(t.listId)));
  const tasks = [...view.tasks.map((t) => {
    const local = localTasks.get(String(t.id));
    const merged = { ...local, ...t };
    // Nothing in the store: never written, or too long to sync. Then this Mac's own text stands.
    for (const k of ['title', 'notes', 'notesHtml']) if (merged[k] == null) merged[k] = (local && local[k]) ?? '';
    merged.notesHtml = withPaths(merged.notesHtml, local && local.notesHtml);
    if (Array.isArray(t.attachments)) merged.attachments = mergeAttachments(local && local.attachments, t.attachments, index, String(t.id), options.pathOf);
    return merged;
  }), ...arr(doc.tasks).filter(keepTask)];
  const lists = [...view.lists.map((l) => ({ ...(arr(doc.lists).find((x) => String(x.id) === String(l.id)) || {}), ...l })), ...arr(doc.lists).filter((l) => !viewLists.has(String(l.id)) && !l.workspace && !known.has(String(l.id)))];
  for (const l of lists) if (!l.workspace) delete l.workspace;
  // Comments: a synced task shows the store's comments (keeping local-only keys such as files) plus any the store never saw;
  // a task the store has never seen keeps its own.
  const localComments = commentsOf(doc);
  const taskComments = {};
  for (const t of tasks) {
    const id = String(t.id);
    const local = arr(localComments[id]);
    if (!viewIds.has(id)) { if (local.length) taskComments[id] = local; continue; }
    const mine = new Map(local.map((c) => [String(c.id), c]));
    const synced = arr(view.comments[id]).map((c) => (mine.has(c.id) ? { ...mine.get(c.id), ...c } : c));
    const seen = new Set(synced.map((c) => c.id));
    taskComments[id] = [...synced, ...local.filter((c) => !seen.has(String(c.id)) && !known.has(String(c.id)))];
  }
  for (const k of Object.keys(taskComments)) if (!taskComments[k].length) delete taskComments[k];
  return { ...doc, tasks, lists, settings: { ...(doc.settings || {}), taskComments }, updatedAt: Math.max(Date.now(), (Number(doc.updatedAt) || 0) + 1) };
}

// The document without anything from shared workspaces (after signing out).
function withoutWorkspaces(doc) {
  const shared = new Set(arr(doc.lists).filter((l) => l.workspace).map((l) => String(l.id)));
  if (!shared.size) return doc;
  const tasks = arr(doc.tasks).filter((t) => !(t.listId != null && shared.has(String(t.listId))));
  const ids = new Set(tasks.map((t) => String(t.id)));
  const taskComments = Object.fromEntries(Object.entries(commentsOf(doc)).filter(([id]) => ids.has(id)));
  return { ...doc, tasks, lists: arr(doc.lists).filter((l) => !l.workspace), settings: { ...(doc.settings || {}), taskComments }, updatedAt: Math.max(Date.now(), (Number(doc.updatedAt) || 0) + 1) };
}

module.exports = {
  attachmentId, attachmentRows, attachmentSweep, diffDocument, applyDocument, validChanges, migrationChanges, migrate, materialize, materializeAll, mergeView, withoutWorkspaces,
  workspaceSpace, legacyId, personalSpaceId, workspaceSpaceId, scratchPageId, assignmentId
};
