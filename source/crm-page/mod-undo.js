// ---------------------------------------------------------------------------------------------- undo (mod-undo)
// Undo takes back what one action changed and keeps everything done after it. An action keeps the document right before and right after
// it; undoing compares the two and puts back only the tasks, lists, time entries and settings that differ, field by field. A field changed
// again since then keeps its later value. Everything changed in the same moment (one click may move a task and reorder the list) is one
// action. Points follow their task: what finishing it paid is taken off exactly, and finishing it again pays again.
let prodiUndoRwLog = [];
let prodiUndoBusy = false;
const prodiUndoKeepSettings = ["agentRuns", "arcade", "updatedAt", "audit", "aiUsage", "aiBalanceLog", "automationLog", "rw9", "xp", "nativeAsk", "taskAsk"];
// The last two are Spark's conversations: a record of what happened, never part of the change.
function prodiUndoIsObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
function prodiUndoSame(a, b) {
  if (a === b || (a == null && b == null)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => prodiUndoSame(v, b[i]));
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) if (!prodiUndoSame(a[key], b[key])) return false;
  return true;
}
const prodiUndoCopy = (v) => (v === void 0 ? v : structuredClone(v));
function prodiUndoId(item) { return !prodiUndoIsObject(item) ? null : item.id != null ? String(item.id) : item.task && item.task.id != null ? "t:" + item.task.id : null; }
// Three values of one thing: before the action, after it, and now. Returns what it should be with the action taken back.
function prodiUndoValue(before, after, now) {
  if (prodiUndoSame(before, after)) return now;
  if (prodiUndoSame(now, after)) return prodiUndoCopy(before);
  if (prodiUndoIsObject(before) && prodiUndoIsObject(after) && prodiUndoIsObject(now)) { prodiUndoFields(before, after, now); return now; }
  const lists = [before || [], after || [], now || []];
  if (lists.every((l) => Array.isArray(l) && l.every((item) => prodiUndoId(item)))) return prodiUndoItems(...lists);
  return now;
}
function prodiUndoFields(before, after, now, skip) {
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (skip && skip.includes(key)) continue;
    const value = prodiUndoValue(before[key], after[key], now[key]);
    if (value === void 0) delete now[key]; else now[key] = value;
  }
}
// Rows with ids. keepAdded(item, after) says whether a row the action added stays (it was worked on since).
function prodiUndoItems(before, after, now, keepAdded) {
  const was = new Map(before.map((item) => [prodiUndoId(item), item])), then = new Map(after.map((item) => [prodiUndoId(item), item]));
  const keep = keepAdded || ((item, added) => !prodiUndoSame(item, added));
  const out = [];
  for (const item of now) {
    const id = prodiUndoId(item), b = was.get(id), a = then.get(id);
    if (!b && a && !keep(item, a)) continue;
    if (b && a && !prodiUndoSame(b, a)) prodiUndoFields(b, a, item);
    out.push(item);
  }
  const here = new Set(now.map(prodiUndoId));
  before.forEach((item, i) => {
    const id = prodiUndoId(item);
    if (then.has(id) || here.has(id)) return;
    let at = -1; // back where it was: right after the row that came before it
    for (let n = i - 1; n >= 0 && at < 0; n--) at = out.findIndex((o) => prodiUndoId(o) === prodiUndoId(before[n]));
    out.splice(at + 1, 0, prodiUndoCopy(item));
  });
  return out;
}
function prodiUndoTasks(draft, before, after) {
  const nextIds = new Set(after.tasks.map((t) => t.repeatNextId).filter(Boolean));
  const old = new Map(before.tasks.map((t) => [t.id, t])), then = new Map(after.tasks.map((t) => [t.id, t]));
  const bare = (t) => ({ ...t, order: 0, activity: 0 });
  // The next one of a repeating task goes with the undo unless it is finished already; any other added task goes unless it was changed since.
  draft.tasks = prodiUndoItems(before.tasks, after.tasks, draft.tasks, (t, a) => (nextIds.has(t.id) ? t.done : !prodiUndoSame(bare(t), bare(a))));
  const here = new Set(draft.tasks.map((t) => t.id)), lists = new Set(draft.lists.map((l) => l.id));
  for (const t of draft.tasks) {
    const b = old.get(t.id), a = then.get(t.id);
    if (prodiUndoSame(b, a)) continue;
    if (a && a.repeatNextId && !(b && b.repeatNextId) && here.has(a.repeatNextId)) { t.repeat = null; t.repeatNextId = a.repeatNextId; }
    if (t.listId && !lists.has(t.listId)) t.listId = null;
    if (!t.date) t.time = null;
    if (b && t.date !== b.date) prodiKeepDue(t);
    wu(t);
  }
}
function prodiUndoTouched(action) {
  const old = new Map(action.document.tasks.map((t) => [t.id, t])), then = new Map(action.after.tasks.map((t) => [t.id, t]));
  return new Set([...old.keys(), ...then.keys()].filter((id) => !prodiUndoSame(old.get(id), then.get(id))));
}
// Called for every change. A change with a label is an action; qf stays the last one (Cmd+Z, the points popup), a toast keeps its own.
// Spark and spoken tasks set qf themselves, with only the document from before: it ends where the next change starts.
function prodiUndoNote(document, after, label) {
  if (qf && !qf.after) prodiUndoClose(qf, document);
  if (qf && qf.open) { qf.after = after; if (label === "Task done") qf.label = label; return; }
  if (!label) return;
  const action = { document, after, label, at: Date.now(), open: true };
  qf = action;
  queueMicrotask(() => { action.open = false; });
}
function prodiUndoClose(action, after) { action.after = after; action.at = action.document.updatedAt || 0; }
function prodiUndoTake(action) {
  if (!action || action.used) return null;
  if (!action.after) prodiUndoClose(action, It());
  action.used = true; action.open = false;
  if (qf === action) qf = null;
  const { document: before, after } = action;
  Pe((draft) => {
    const added = new Set(after.lists.map((l) => l.id).filter((id) => !before.lists.some((l) => l.id === id)));
    draft.lists = prodiUndoItems(before.lists, after.lists, draft.lists, () => true);
    prodiUndoTasks(draft, before, after);
    // A list the action made goes too, unless something is in it now.
    draft.lists = draft.lists.filter((l) => !added.has(l.id) || draft.tasks.some((t) => t.listId === l.id));
    draft.sessions = prodiUndoItems(before.sessions, after.sessions, draft.sessions, () => true);
    prodiUndoFields(before.settings, after.settings, draft.settings, prodiUndoKeepSettings);
    draft.interface = prodiUndoValue(before.interface, after.interface, draft.interface);
    if (draft.timer.status === "idle" && draft.timer.taskId === after.timer.taskId && before.timer.taskId && draft.tasks.some((t) => t.id === before.timer.taskId)) draft.timer.taskId = before.timer.taskId;
    if (draft.timer.taskId && !draft.tasks.some((t) => t.id === draft.timer.taskId)) draft.timer.taskId = null;
  });
  prodiUndoPoints(action);
  return action.label;
}
// Points come a moment after the task is finished, and are taken back a few seconds after it is reopened or deleted. Each of those changes
// is noted with the tasks it was for, so an undo can take exactly them back.
function prodiUndoNoteRw(before, after) {
  if (prodiUndoBusy || before === after) return;
  const ids = new Set(Object.keys(after.awarded || {}).filter((id) => !(before.awarded || {})[id]));
  const paid = (rw) => new Map((rw.recent || []).filter(Boolean).map((r) => [r.id, r]));
  const b = paid(before), a = paid(after);
  for (const id of a.keys()) if (!b.has(id)) ids.add(id);
  for (const [id, r] of b) if (!a.has(id) && Date.now() - r.at < 600000) ids.add(id);
  if (ids.size) prodiUndoRwLog = [...prodiUndoRwLog, { at: Date.now(), ids: [...ids], before, after }].slice(-30);
}
function prodiUndoPoints(action) {
  const touched = prodiUndoTouched(action);
  const mine = prodiUndoRwLog.filter((e) => e.at >= action.at && e.ids.every((id) => touched.has(id)));
  if (!mine.length) return;
  prodiUndoRwLog = prodiUndoRwLog.filter((e) => !mine.includes(e));
  prodiUndoBusy = true;
  try { prodiRwSet9((rw) => mine.reverse().reduce((now, e) => prodiUndoRwBack(e.before, e.after, now), structuredClone(rw))); } finally { prodiUndoBusy = false; }
}
function prodiUndoRwBack(before, after, now) {
  const number = (v) => typeof v === "number" || v == null;
  const back = (b, a, n) => {
    if (prodiUndoSame(b, a)) return n;
    if ((typeof b === "number" || typeof a === "number") && number(b) && number(a) && number(n)) return (n || 0) - ((a || 0) - (b || 0));
    if (Array.isArray(a) && Array.isArray(n) && a.concat(b || []).every(prodiUndoIsObject)) {
      const text = (l) => new Set((l || []).map((v) => JSON.stringify(v))), was = text(b), then = text(a);
      const kept = n.filter((v) => { const s = JSON.stringify(v); return was.has(s) || !then.has(s); }), here = text(kept);
      const gone = (b || []).filter((v) => { const s = JSON.stringify(v); return !then.has(s) && !here.has(s); });
      return [...gone, ...kept];
    }
    if (prodiUndoIsObject(a) && prodiUndoIsObject(n)) {
      const out = { ...n };
      for (const key of new Set([...Object.keys(b || {}), ...Object.keys(a)])) {
        if (key === "lastSeenAt") continue;
        const value = back((b || {})[key], a[key], n[key]);
        if (value === void 0 || (!(key in (b || {})) && prodiUndoSame(n[key], a[key]))) delete out[key]; else out[key] = value;
      }
      return out;
    }
    return prodiUndoSame(n, a) ? prodiUndoCopy(b) : n;
  };
  const out = back(before, after, now);
  // Points on the way to the next ticket: a borrowed remainder comes out of the tickets.
  const unit = 7 * prodiMult33(now), progress = Number(out.ticketProgress) || 0, turns = Math.floor(progress / unit);
  if (turns) { out.ticketProgress = progress - turns * unit; out.tickets = (out.tickets || 0) + turns; }
  for (const key of ["balance", "lifetime", "tickets", "golden", "wonDays", "pity", "wildPity"]) if (typeof out[key] === "number") out[key] = Math.max(0, out[key]);
  return out;
}
// A toast's Undo takes back its own action, not whatever came last. Ne joins repeated messages into one toast with one Undo for all.
{
  const show = Ne;
  Ne = function (message, options) {
    if (!options || options.undo !== !0) return show(message, options);
    const action = qf;
    return show(message, { ...options, undo: () => {
      if (action && action.used) return;
      const label = prodiUndoTake(action);
      Ne(label ? x("Undone: {label}", { label: x(label.toLowerCase()) }) : x("Nothing to undo"));
    } });
  };
}
