// ---------------------------------------------------------------------------------------------- tasks fixes (mod-zfix-tasks)
// A repeat on the 29th to the 31st keeps its day: February is shorter, so the next one lands on its last day, and the repeat remembers the
// real day (repeat.day) for the months after it.
function prodiRepeatDay(repeat, date) {
  const d = nt(date), day = d.getDate();
  if (!repeat || !(repeat.day > day) || (repeat.unit !== "month" && repeat.unit !== "year")) return day;
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 12).getDate() === day ? repeat.day : day;
}
// The next one of a repeating task. With only a due date, the due date itself moves on; a planned day is not invented unless the task has
// no list to be found in.
function prodiRepeatNext(task, today) {
  const from = task.date || task.deadline || today;
  const next = f3(task.repeat, from, from < today ? today : from);
  const day = prodiRepeatDay(task.repeat, from);
  const repeat = { ...task.repeat };
  delete repeat.day;
  if ((repeat.unit === "month" || repeat.unit === "year") && nt(next).getDate() < day) repeat.day = day;
  if (!task.date && task.deadline) return { date: task.listId ? null : next, deadline: next, repeat };
  return { date: next, deadline: task.deadline ? Be(task.deadline, Db(next, from)) : null, repeat };
}
// Search compares letters, not their marks: capital dotted I and dotless i match i, and Arabic matches with or without vowel signs, hamza
// seats, the long line and the two forms of the last yeh and heh.
function prodiFold(text) {
  return String(text == null ? "" : text).normalize("NFD").replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "").toLowerCase()
    .replace(/\u0131/g, "i").replace(/\u0649/g, "\u064a").replace(/\u0629/g, "\u0647");
}
// Where a folded query sits in a text, in the text's own positions: [start, end], or null.
function prodiFoldFind(source, query, from) {
  const q = prodiFold(query);
  if (!q) return null;
  let folded = "";
  const at = [];
  for (let i = 0; i < source.length;) {
    const size = source.codePointAt(i) > 0xffff ? 2 : 1, part = prodiFold(source.slice(i, i + size));
    for (let n = 0; n < part.length; n++) at.push(i);
    folded += part; i += size;
  }
  let index = folded.indexOf(q);
  while (index >= 0 && at[index] < (from || 0)) index = folded.indexOf(q, index + 1);
  if (index < 0) return null;
  const last = index + q.length;
  return [at[index], last < at.length ? at[last] : source.length];
}
// An imported file is read row by row: what is not a task, a list or a time entry is left out, and a field of the wrong kind falls back to
// empty, so a damaged file can never replace the data with something Prodi cannot open.
function prodiImportClean(raw) {
  const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const day = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(nt(v)) && pn(nt(v)) === v ? v : null);
  const time = (v) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
  const moment = (v) => (typeof v === "string" || typeof v === "number") && !isNaN(new Date(v)) ? new Date(v).toISOString() : null;
  const rows = (list) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).filter(isObject).map((item) => {
      let id = typeof item.id === "string" || typeof item.id === "number" ? String(item.id) : "";
      if (!id || seen.has(id)) id = hi();
      seen.add(id);
      return { ...item, id };
    });
  };
  const out = { ...raw };
  out.lists = rows(raw.lists).map((l, i) => ({ ...l, name: typeof l.name === "string" && l.name.trim() ? l.name : x("List"), color: typeof l.color === "string" ? l.color : "#3D9BE0", order: Number.isFinite(l.order) ? l.order : i + 1 }));
  const lists = new Set(out.lists.map((l) => l.id));
  out.tasks = rows(raw.tasks).map((t) => ({
    ...t,
    title: typeof t.title === "string" || typeof t.title === "number" ? String(t.title) : "",
    notes: typeof t.notes === "string" ? t.notes : "",
    listId: t.listId != null && lists.has(String(t.listId)) ? String(t.listId) : null,
    date: day(t.date), time: time(t.time), deadline: day(t.deadline), deadlineTime: time(t.deadlineTime),
    tags: (Array.isArray(t.tags) ? t.tags : []).filter((tag) => typeof tag === "string" && tag),
    priority: ["high", "medium", "low"].includes(t.priority) ? t.priority : "none",
    checklist: rows(t.checklist).map((c) => ({ ...c, title: typeof c.title === "string" ? c.title : "", done: !!c.done })),
    repeat: isObject(t.repeat) ? { ...t.repeat, every: Math.max(1, Math.round(Number(t.repeat.every)) || 1), weekdays: Array.isArray(t.repeat.weekdays) ? t.repeat.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d < 7) : void 0 } : null,
    doneAt: t.done ? moment(t.doneAt) || moment(t.createdAt) || new Date().toISOString() : null,
    createdAt: moment(t.createdAt) || new Date().toISOString(),
    ...("activity" in t ? { activity: (Array.isArray(t.activity) ? t.activity : []).filter(isObject) } : {}),
  }));
  out.sessions = rows(raw.sessions).filter((s) => moment(s.start) && moment(s.end)).map((s) => ({ ...s, start: moment(s.start), end: moment(s.end), minutes: Number.isFinite(s.minutes) ? s.minutes : Math.max(0, Math.round((new Date(s.end) - new Date(s.start)) / 6e4)) }));
  const settings = isObject(raw.settings) ? { ...raw.settings } : {};
  // A setting that should be one value but is a list or a group (or the other way around) goes back to Prodi's default.
  const kind = (v) => (Array.isArray(v) ? "list" : isObject(v) ? "group" : "value");
  for (const [key, own] of Object.entries(Bc)) if (key in settings && own !== null && settings[key] !== null && kind(settings[key]) !== kind(own)) delete settings[key];
  for (const key of ["trash", "reminderItems", "scratchPages", "pinnedTasks", "agents"]) if (key in settings && !Array.isArray(settings[key])) delete settings[key];
  if ("trash" in settings) settings.trash = settings.trash.filter((e) => isObject(e) && isObject(e.task) && e.task.id && moment(e.deletedAt));
  if ("reminderItems" in settings) settings.reminderItems = settings.reminderItems.filter(isObject);
  if ("scratchPages" in settings) settings.scratchPages = settings.scratchPages.filter((p) => isObject(p) && p.id);
  if ("taskComments" in settings) settings.taskComments = isObject(settings.taskComments) ? Object.fromEntries(Object.entries(settings.taskComments).filter(([, l]) => Array.isArray(l)).map(([id, l]) => [id, l.filter(isObject)])) : {};
  out.settings = settings;
  if (!isObject(raw.interface)) delete out.interface;
  if (Array.isArray(raw.assistantChats)) out.assistantChats = raw.assistantChats.filter(isObject);
  // A timer that was running when the file was made is not running now.
  delete out.timer;
  return out;
}
// A list that is gone (deleted here, by Spark or in another window, or remembered by a tab, Back or the last session) is not a page: a task
// added there would belong to nothing and be on no page. Prodi goes Home instead.
function prodiListGone() {
  const route = Us.get().route;
  if (!QN || !route || route.kind !== "list" || It().lists.some((list) => list.id === route.listId)) return;
  xe({ route: { kind: "view", view: "today", home: !0 }, selectedTaskId: null });
}
if (typeof window !== "undefined" && !window.location.search.includes("surface=")) { Us.subscribe(prodiListGone); zt.subscribe(prodiListGone); }
