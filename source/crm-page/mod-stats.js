// ================================================================================================ CRM in Statistics
// A CRM section on the Statistics board (same cards, same range, same Customize), and the links that tie the CRM to the
// rest of Prodi: a task's contact, company or deal (chip on every task row, a row in the task panel), CRM follow-ups in
// the Tasks done card and in the wrap up summary. The numbers come from the CRM's own database (crm/stats.cjs); nothing
// here loads records to count them.

// ------------------------------------------------------------------------------------------------ What is in the CRM
// One cheap read after every change, so the task panel knows whether there is anything to link to.
const prodiCrmKnown = { has: !1 };
(() => {
  const refresh = () => {
    if (!prodiCrmAvailable()) return;
    prodiCrm("overview").then((o) => { prodiCrmKnown.has = !!(o && (o.contacts || o.companies || o.open_deals)); }, () => {});
  };
  try { refresh(); prodiCrmBus.listeners.add(refresh); } catch {}
})();

// ------------------------------------------------------------------------------------------------ A task's CRM link
function prodiCrmTaskGo(link) {
  xe({ openTaskId: null });
  prodiCrmOpen(link.type, link.id);
}
// A small chip with the person, company or deal a task is for. It sits on task rows, in Today and in the task panel.
function prodiCrmTaskChip(task) {
  if (!task || !task.crm || !task.crm.id || !prodiCrmAvailable()) return null;
  const link = task.crm;
  return p.jsxs("button", { type: "button", className: "sc-chip", title: x("Open {name}", { name: link.name }), onClick: (event) => { event.stopPropagation(); prodiCrmTaskGo(link); }, onPointerDown: (event) => event.stopPropagation(), children: [prodiCrmIcon(link.type, 12), p.jsx("span", { children: link.name })] });
}
// The CRM row of the task panel: who this task is for, and a search to link or change it.
function prodiTaskCrmRow({ task }) {
  const [open, setOpen] = L.useState(!1);
  const [query, setQuery] = L.useState("");
  const [rows, setRows] = L.useState([]);
  const [at, setAt] = L.useState(null);
  const anchor = L.useRef(null);
  const link = task.crm && task.crm.id ? task.crm : null;
  L.useEffect(() => { setOpen(!1); setQuery(""); }, [task.id]);
  L.useEffect(() => {
    if (!open) { setQuery(""); return; }
    let live = !0;
    const text = query.trim();
    const timer = setTimeout(() => (text ? prodiCrm("search", text) : prodiCrm("list", "contacts", { limit: 6, sort: { key: "last_activity_at" } }).then((out) => out.rows.map((row) => ({ type: "contact", id: row.id, name: prodiCrmName(row), detail: row.company_name || row.job_title || "" })))).then((found) => live && setRows(found.slice(0, 12)), () => live && setRows([])), text ? 120 : 0);
    return () => { live = !1; clearTimeout(timer); };
  }, [open, query]);
  L.useEffect(() => {
    if (!open) return;
    const key = (event) => { if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); setOpen(!1); } };
    window.addEventListener("keydown", key, !0);
    return () => window.removeEventListener("keydown", key, !0);
  }, [open]);
  const show = () => {
    const box = anchor.current ? anchor.current.getBoundingClientRect() : { left: 200, bottom: 200, top: 200 };
    const width = Math.min(320, window.innerWidth - 32);
    const room = window.innerHeight - box.bottom - 16;
    setAt({ top: room < 300 ? Math.max(16, box.top - 330) : box.bottom + 6, left: Math.max(16, Math.min(box.left, window.innerWidth - width - 16)), width });
    setOpen(!0);
  };
  const pick = (row) => { wi(task.id, { crm: { type: row.type, id: row.id, name: row.name } }); setOpen(!1); setQuery(""); };
  const titles = { contact: x("Contacts"), company: x("Companies"), deal: x("Deals") };
  return p.jsxs("div", { className: "tp7-anchor sc-anchor", ref: anchor, children: [
    p.jsxs("div", { className: "sc-field", children: [
      link ? p.jsxs("button", { type: "button", className: "sc-chip big", title: x("Open {name}", { name: link.name }), onClick: () => prodiCrmTaskGo(link), children: [prodiCrmIcon(link.type, 14), p.jsx("span", { children: link.name })] })
        : p.jsx("button", { type: "button", className: "tp7-field sc-add", onClick: () => show(), children: p.jsx("span", { className: "ph", children: x("Link to the CRM") }) }),
      link ? p.jsx("button", { type: "button", className: "sc-unlink", title: x("Unlink"), "aria-label": x("Unlink"), onClick: () => wi(task.id, { crm: void 0 }), children: prodiIcon("close", 12) }) : null,
    ] }),
    open ? p.jsx("div", { className: "sc-catch", onPointerDown: () => setOpen(!1) }) : null,
    open && at ? p.jsxs("div", { className: "sc-pop", style: { top: at.top + "px", left: at.left + "px", width: at.width + "px" }, role: "dialog", "aria-label": x("Link to the CRM"), children: [
      p.jsx("input", { className: "sc-input", autoFocus: !0, value: query, placeholder: x("Search the CRM"), "aria-label": x("Search the CRM"), onChange: (event) => setQuery(event.target.value) }),
      rows.length ? p.jsx("div", { className: "sc-results", children: rows.map((row, index) => p.jsxs("button", { type: "button", className: "sc-result", onClick: () => pick(row), children: [
        prodiCrmAvatar({ name: row.name, shape: row.type === "contact" ? "round" : "square", size: 24 }),
        p.jsxs("span", { children: [p.jsx("b", { children: row.name }), p.jsx("small", { children: [titles[row.type], row.detail].filter(Boolean).join(prodiCrmSep()) })] }),
      ] }, row.type + row.id)) }) : p.jsx("p", { className: "sb-empty", children: query.trim() ? x("No match in the CRM") : x("Type a name to search") }),
    ] }) : null,
  ] });
}

// ------------------------------------------------------------------------------------------------ Statistics: the CRM section
const prodiStatsCrmState = { has: !1 };
const prodiStatsCrmDefault = ["people", "interactions", "won", "revenue", "pipeline", "followups", "health", "sources", "company"];
const prodiScColors = { call: "#3B82F6", email: "#8B5CF6", meeting: "#22A06B", note: "#F59E0B" };

// The edges of the period's buckets (hours, days or months, at the reader's local midnight), and the period before it.
function prodiScFrame(range, today) {
  const settings = It().settings;
  const lang = prodiLocale(settings.language);
  const local = (key, hour) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d, hour || 0, 0, 0, 0); };
  const now = new Date();
  let edges = [], labels = [], tips = [], prev;
  if (range === "today") {
    for (let hour = 0; hour <= 24; hour += 1) edges.push(local(today, hour));
    for (let hour = 0; hour < 24; hour += 1) { labels.push(String(hour).padStart(2, "0")); tips.push(String(hour).padStart(2, "0") + ":00"); }
    prev = [local(Be(today, -1)), edges[0]];
  } else if (range === "year") {
    for (let index = 0; index <= 12; index += 1) edges.push(new Date(now.getFullYear(), now.getMonth() - 11 + index, 1));
    for (let index = 0; index < 12; index += 1) { labels.push(edges[index].toLocaleDateString(lang, { month: "narrow" })); tips.push(edges[index].toLocaleDateString(lang, { month: "long", year: "numeric" })); }
    prev = [new Date(now.getFullYear(), now.getMonth() - 23, 1), edges[0]];
  } else {
    const days = prodiStatDays(range, today);
    edges = days.map((key) => local(key));
    edges.push(local(Be(days[days.length - 1], 1)));
    days.forEach((key) => { labels.push(range === "week" ? nt(key).toLocaleDateString(lang, { weekday: "narrow" }) : String(nt(key).getDate())); tips.push(di(key, today)); });
    prev = [local(Be(days[0], -days.length)), edges[0]];
  }
  const n = edges.length - 1;
  const current = range === "today" ? now.getHours() : n - 1;
  return { n, range, edges: edges.map((date) => date.toISOString()), prev: prev.map((date) => date.toISOString()), labels, tips, current, step: n > 24 ? 5 : n > 12 ? 6 : 1, first: ve(edges[0]), last: today };
}

const prodiScSum = (list) => list.reduce((sum, value) => sum + value, 0);
function prodiScItems(frame, values, format) {
  return values.map((value, index) => ({ value, label: index % frame.step === 0 ? frame.labels[index] : "", current: index === frame.current, tip: frame.tips[index] + ": " + (format ? format(value) : value) }));
}
// Columns for the period, drawn like the other cards' bars. A bar can be split in coloured parts.
function prodiScBars({ items, height }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return p.jsx("div", { className: "sb-bars sc-bars", style: { height: height || 112 }, role: "img", "aria-label": items.map((item) => item.tip).join(prodiCrmSep()), children: items.map((item, index) => p.jsxs("div", { className: "sb-bar" + (item.current ? " current" : ""), title: item.tip, children: [
    item.parts
      ? p.jsx("span", { className: "sc-col", style: { height: Math.max(item.value ? 4 : 0, (item.value / max) * 100) + "%" }, children: item.parts.filter((part) => part.value).map((part) => p.jsx("span", { style: { flexGrow: part.value, background: part.color } }, part.color)) })
      : p.jsx("span", { className: "sb-bar-fill", style: { height: Math.max(item.value ? 4 : 0, (item.value / max) * 100) + "%", background: item.color || "var(--ink)" } }),
    p.jsx("small", { children: item.label || " " }),
  ] }, index)) });
}
function prodiScMoney(value, currency, compact) {
  try { return prodiCrmFormatMoney(value, currency, compact); } catch { return String(Math.round(value || 0)); }
}
function prodiScOpenCrm(change) {
  cn({ kind: "view", view: "crm" });
  if (change) prodiCrmGo(change);
}
function prodiScLink(label, change) {
  return p.jsx("button", { type: "button", className: "sc-link", onClick: () => prodiScOpenCrm(change), children: label });
}
function prodiScHead(big, delta) {
  return p.jsxs("div", { className: "sb-head-row", children: [p.jsx("span", { className: "sb-big tabular", children: big }), delta ? p.jsx("span", { className: "sb-delta " + delta.tone, children: delta.text }) : null] });
}
function prodiScRing(share, color, label) {
  return p.jsx(prodiSbRing, { share, color, children: label });
}
// Follow-ups are Prodi tasks that carry a CRM link. How many were finished in the period, how late, and what is overdue now.
function prodiScFollowUps(documentState, frame) {
  const linked = documentState.tasks.filter((task) => task.crm && task.crm.id);
  const dayOf = (task) => ve(new Date(task.doneAt));
  const inside = (key) => key >= frame.first && key <= frame.last;
  const before = (key) => key >= ve(new Date(frame.prev[0])) && key < frame.first;
  const done = linked.filter((task) => task.done && task.doneAt && inside(dayOf(task)));
  const prevDone = linked.filter((task) => task.done && task.doneAt && before(dayOf(task)));
  const due = (task) => task.deadline || task.date;
  const dated = done.filter(due);
  const late = dated.filter((task) => dayOf(task) > due(task));
  const open = linked.filter((task) => !task.done && due(task) && due(task) < frame.last);
  const days = (list, at) => (list.length ? Math.round((list.reduce((sum, task) => sum + Math.max(0, Db(at(task), due(task))), 0) / list.length) * 10) / 10 : 0);
  return { total: linked.length, done, prevDone, dated, late, lateDays: days(late, dayOf), open, openDays: days(open, () => frame.last) };
}

const prodiStatsCrmCards = [
  { id: "people", name: "New contacts", about: "People you added in this period, with the change from the period before", draw: (c) => {
    const a = c.s.added, now = prodiScSum(a.contacts), companies = prodiScSum(a.companies);
    if (!now && !a.prevContacts && !companies && !a.prevCompanies) return null;
    return [prodiScHead(now, prodiDelta(now, a.prevContacts)), prodiScBars({ items: prodiScItems(c.f, a.contacts) }), companies ? p.jsx("p", { className: "sb-note", children: prodiCrmCount(companies, "1 new company", "{count} new companies") }) : null];
  } },
  { id: "interactions", name: "Interactions", about: "Calls, emails, meetings and notes you logged", draw: (c) => {
    const types = ["call", "email", "meeting", "note"];
    const names = { call: x("Calls"), email: x("Emails"), meeting: x("Meetings"), note: x("Notes") };
    const by = c.s.interactions.byType;
    const sums = Object.fromEntries(types.map((type) => [type, prodiScSum(by[type])]));
    const total = prodiScSum(Object.values(sums));
    if (!total && !c.s.interactions.prev) return null;
    const items = Array.from({ length: c.f.n }, (_, index) => {
      const parts = types.map((type) => ({ value: by[type][index], color: prodiScColors[type] }));
      const value = prodiScSum(parts.map((part) => part.value));
      return { value, parts, label: index % c.f.step === 0 ? c.f.labels[index] : "", current: index === c.f.current, tip: c.f.tips[index] + ": " + value };
    });
    return [prodiScHead(total, prodiDelta(total, c.s.interactions.prev)), prodiScBars({ items }), p.jsx("ul", { className: "sc-keys", children: types.map((type) => p.jsxs("li", { children: [p.jsx("i", { style: { background: prodiScColors[type] } }), p.jsx("span", { children: names[type] }), p.jsx("b", { className: "tabular", children: sums[type] })] }, type)) })];
  } },
  { id: "won", name: "Deals won and lost", about: "Deals closed in this period. The win rate is won divided by won plus lost.", draw: (c) => {
    const d = c.s.deals, closed = d.won.n + d.lost.n;
    if (!closed && !d.created.n && !d.won.prev && !d.lost.prev && !d.created.prev) return null;
    const rate = closed ? d.won.n / closed : 0;
    return [p.jsxs("div", { className: "sb-split", children: [
      p.jsxs("div", { children: [p.jsx("span", { className: "sb-big tabular", children: closed ? Math.round(rate * 100) + "%" : x("None yet") }), p.jsx("p", { className: "sb-note", children: closed ? x("{won} won, {lost} lost", { won: d.won.n, lost: d.lost.n }) : x("No deals closed in this period") })] }),
      prodiScRing(rate, "#22A06B", closed ? d.won.n : 0),
    ] }), p.jsxs("ul", { className: "sc-facts", children: [
      p.jsxs("li", { children: [p.jsx("span", { children: x("New deals") }), p.jsx("b", { className: "tabular", children: d.created.n })] }),
      d.cycleDays !== null ? p.jsxs("li", { children: [p.jsx("span", { children: x("Average time to win") }), p.jsx("b", { className: "tabular", children: Ie(d.cycleDays, "day") })] }) : null,
    ] })];
  } },
  { id: "revenue", name: "Revenue won", about: "The value of deals you won, with the change from the period before", draw: (c) => {
    const w = c.s.deals.won, cur = c.s.currency;
    if (!w.amount && !w.prevAmount) return null;
    return [prodiScHead(prodiScMoney(w.amount, cur, !0), prodiDelta(w.amount, w.prevAmount)), prodiScBars({ items: prodiScItems(c.f, w.byBucket, (value) => prodiScMoney(value, cur, !1)), height: 120 }), p.jsx("p", { className: "sb-note", children: prodiCrmCount(w.n, "1 deal won", "{count} deals won") })];
  } },
  { id: "pipeline", name: "Open pipeline", about: "Open deals as they stand now, by stage. Weighted is the value after the chance to win at each stage.", draw: (c) => {
    const pl = c.s.pipeline, cur = c.s.currency;
    if (!pl.count) return null;
    const rows = pl.stages.filter((stage) => stage.n);
    const max = Math.max(1, ...rows.map((stage) => stage.amount));
    return [prodiScHead(prodiScMoney(pl.amount, cur, !0)), p.jsx("p", { className: "sb-note", children: prodiCrmCount(pl.count, "1 open deal", "{count} open deals") + (pl.weighted ? prodiCrmSep() + prodiScMoney(pl.weighted, cur, !0) + " " + x("weighted") : "") }),
      p.jsx("div", { className: "sb-hbars sc-hbars", children: rows.map((stage) => p.jsxs("div", { className: "sb-hbar", title: x(stage.name) + ": " + prodiScMoney(stage.amount, cur, !1), children: [p.jsx("span", { children: x(stage.name) }), p.jsx("i", { children: p.jsx("b", { style: { width: Math.max(3, (stage.amount / max) * 100) + "%" } }) }), p.jsx("small", { className: "tabular", children: prodiScMoney(stage.amount, cur, !0) })] }, stage.id)) }),
      prodiScLink(x("Open the pipeline"), { tab: "deals", dealMode: "board" })];
  } },
  { id: "followups", name: "Follow-ups", about: "Follow-ups you finished in this period, and how many are late now", draw: (c) => {
    const f = c.fu;
    if (!f.total) return null;
    const share = f.dated.length ? (f.dated.length - f.late.length) / f.dated.length : 0;
    return [p.jsxs("div", { className: "sb-split", children: [
      p.jsxs("div", { children: [prodiScHead(f.done.length, prodiDelta(f.done.length, f.prevDone.length)), f.dated.length ? p.jsx("p", { className: "sb-note", children: x("{done} of {total} by their due date", { done: f.dated.length - f.late.length, total: f.dated.length }) }) : null] }),
      f.dated.length ? prodiScRing(share, "#22A06B", Math.round(share * 100) + "%") : null,
    ] }), p.jsxs("ul", { className: "sc-facts", children: [
      f.late.length ? p.jsxs("li", { children: [p.jsx("span", { children: x("Finished late, on average") }), p.jsx("b", { className: "tabular", children: Ie(Math.max(1, Math.round(f.lateDays)), "day") })] }) : null,
      p.jsxs("li", { className: f.open.length ? "warn" : "", children: [p.jsx("span", { children: f.open.length ? x("Overdue now") : x("Nothing overdue. Well kept.") }), f.open.length ? p.jsx("b", { className: "tabular", children: f.open.length }) : null] }),
      f.open.length ? p.jsxs("li", { className: "warn", children: [p.jsx("span", { children: x("Overdue, late by on average") }), p.jsx("b", { className: "tabular", children: Ie(Math.max(1, Math.round(f.openDays)), "day") })] }) : null,
    ] }), prodiScLink(x("All follow-ups"), { tab: "follow-ups" })];
  } },
  { id: "health", name: "Contact health", about: "How long since you last touched each contact. Customers and open leads that went quiet are listed.", draw: (c) => {
    const h = c.s.health;
    if (!h.total) return null;
    const parts = [
      { label: x("Within a week"), value: h.week, color: "#22A06B" },
      { label: x("8 to 30 days"), value: h.month, color: "#3B82F6" },
      { label: x("31 to 90 days"), value: h.quarter, color: "#F59E0B" },
      { label: x("Over 90 days"), value: h.older, color: "#E5484D" },
    ];
    const quiet = h.quarter + h.older;
    return [p.jsx("div", { className: "sb-stack", role: "img", "aria-label": parts.map((part) => part.label + " " + part.value).join(prodiCrmSep()), children: parts.filter((part) => part.value).map((part) => p.jsx("span", { style: { flexGrow: part.value, background: part.color }, title: part.label + ": " + part.value }, part.label)) }),
      p.jsx("ul", { className: "sb-legend", children: parts.map((part) => p.jsxs("li", { children: [p.jsx("i", { style: { background: part.color } }), p.jsx("span", { children: part.label }), p.jsx("b", { className: "tabular", children: part.value }), p.jsx("small", { className: "tabular", children: Math.round((part.value / h.total) * 100) + "%" })] }, part.label)) }),
      quiet ? p.jsx("p", { className: "sb-note", children: prodiCrmCount(quiet, "1 contact not touched in 30 days", "{count} contacts not touched in 30 days") }) : p.jsx("p", { className: "sb-note", children: x("Everyone was touched in the last 30 days.") }),
      h.quiet.length ? p.jsx("ul", { className: "sb-list sc-quiet", children: h.quiet.map((row) => p.jsxs("li", { children: [prodiCrmIcon("contact", 14), p.jsx("button", { type: "button", onClick: () => prodiScOpenRecord("contact", row.id), children: row.name + (row.company ? prodiCrmSep() + row.company : "") }), p.jsx("small", { className: "tabular", children: Ie(row.days, "day") })] }, row.id)) }) : null];
  } },
  { id: "sources", name: "Where you met them", about: "Where the contacts you added in this period came from", draw: (c) => {
    const rows = c.s.sources.filter((row) => row.k).slice(0, 6);
    if (!rows.length) return null;
    const field = c.state && c.state.fields ? c.state.fields.contacts.find((item) => item.key === "source") : null;
    const max = Math.max(1, ...rows.map((row) => row.n));
    return [p.jsx("div", { className: "sb-hbars sc-hbars", children: rows.map((row) => p.jsxs("div", { className: "sb-hbar", title: prodiCrmOption(field, row.k), children: [p.jsx("span", { children: prodiCrmOption(field, row.k) }), p.jsx("i", { children: p.jsx("b", { style: { width: (row.n / max) * 100 + "%" } }) }), p.jsx("small", { className: "tabular", children: row.n })] }, row.k)) })];
  } },
  { id: "company", name: "Focus time by company", about: "Focus time and finished tasks on work linked to each company", draw: (c) => {
    const roll = c.roll || {};
    const groups = new Map();
    const group = (link) => {
      const info = roll[link.id];
      const key = info && info.company_id ? "company:" + info.company_id : link.type + ":" + link.id;
      if (!groups.has(key)) groups.set(key, { key, type: info && info.company_id ? "company" : link.type, id: info && info.company_id ? info.company_id : link.id, name: (info && info.company_name) || link.name, minutes: 0, done: 0 });
      return groups.get(key);
    };
    for (const session of c.d.sessions) { const task = session.taskId ? c.d.taskById.get(session.taskId) : null; if (task && task.crm && task.crm.id) group(task.crm).minutes += session.minutes || 0; }
    for (const task of c.d.done) if (task.crm && task.crm.id) group(task.crm).done += 1;
    const rows = [...groups.values()].filter((row) => row.minutes || row.done).sort((a, b) => b.minutes - a.minutes || b.done - a.done).slice(0, 6);
    if (!rows.length) return null;
    const max = Math.max(1, ...rows.map((row) => row.minutes));
    return [p.jsx("ul", { className: "sc-rank", children: rows.map((row) => p.jsxs("li", { children: [
      p.jsxs("button", { type: "button", onClick: () => prodiScOpenRecord(row.type, row.id), children: [prodiCrmAvatar({ name: row.name, shape: row.type === "contact" ? "round" : "square", size: 22 }), p.jsx("span", { children: row.name })] }),
      p.jsx("i", { "aria-hidden": "true", children: p.jsx("b", { style: { width: Math.max(row.minutes ? 3 : 0, (row.minutes / max) * 100) + "%" } }) }),
      p.jsx("small", { className: "tabular", children: [row.minutes ? On(row.minutes) : "", row.minutes && row.done ? prodiCrmSep() : "", row.done ? prodiCrmCount(row.done, "1 task done", "{count} tasks done") : ""].join("") }),
    ] }, row.key)) })];
  } },
];
function prodiScOpenRecord(type, id) {
  prodiCrmOpen(type, id);
}

function prodiStatsCrmIds(settings) {
  const saved = settings.statsCrmCards;
  return (Array.isArray(saved) ? saved : prodiStatsCrmDefault).filter((id) => prodiStatsCrmCards.some((card) => card.id === id));
}
function prodiStatsCrmMissing(documentState) {
  if (!prodiStatsCrmState.has) return [];
  const ids = prodiStatsCrmIds(documentState.settings);
  return prodiStatsCrmCards.filter((card) => !ids.includes(card.id)).map((card) => ({ ...card, crm: !0 }));
}
function prodiStatsCrmAdd(id) {
  Gt("statsCrmCards", [...prodiStatsCrmIds(It().settings), id]);
}
function prodiStatsCrm(props) {
  return prodiCrmAvailable() ? p.jsx(prodiStatsCrmInner, props) : null;
}
function prodiStatsCrmInner({ range, editing, d, s }) {
  const frame = L.useMemo(() => prodiScFrame(range, d.today), [range, d.today]);
  const request = L.useMemo(() => ({ edges: frame.edges, prev: frame.prev }), [frame]);
  const answer = prodiCrmQuery("stats", [request], [range, d.today]);
  const state = prodiCrmQuery("state", []);
  const [drag, setDrag] = L.useState(null);
  const links = L.useMemo(() => {
    const seen = new Map();
    for (const task of s.tasks) if (task.crm && task.crm.id && !seen.has(task.crm.id)) seen.set(task.crm.id, { type: task.crm.type, id: task.crm.id });
    return [...seen.values()];
  }, [s.tasks]);
  const roll = prodiCrmQuery("statsRollup", [links], [links.map((link) => link.id).join(",")]);
  const data = answer.data && answer.data.buckets === frame.n ? answer.data : null;
  prodiStatsCrmState.has = !!(data && !data.empty);
  if (!data || data.empty) return null;
  const ids = prodiStatsCrmIds(s.settings);
  const save = (next) => Gt("statsCrmCards", next);
  const context = { s: data, f: frame, d, doc: s, fu: prodiScFollowUps(s, frame), roll: roll.data, state: state.data };
  const shown = ids.map((id) => {
    const card = prodiStatsCrmCards.find((item) => item.id === id);
    let body = null;
    try { body = card.draw(context); } catch (error) { body = [p.jsx("p", { className: "sb-empty", children: x("This card could not be drawn.") })]; }
    return { card, body };
  }).filter((item) => editing || item.body);
  if (!shown.length && !editing) return null;
  return p.jsxs("section", { className: "sc-section", "aria-label": x("CRM"), children: [
    p.jsxs("div", { className: "sc-head", children: [
      p.jsxs("div", { children: [p.jsx("h2", { children: x("CRM") }), p.jsx("p", { children: x("Your contacts, companies and deals over the same period") })] }),
      p.jsx("button", { type: "button", className: "tv-action bordered", onClick: () => prodiScOpenCrm(null), children: x("Open CRM") }),
    ] }),
    p.jsxs("div", { className: "sb-grid sc-grid" + (editing ? " editing" : ""), children: shown.map(({ card, body }) => p.jsxs("section", { className: "sb-card sc-card" + (card.wide || (shown.length % 2 === 1 && shown[shown.length - 1].card === card) ? " wide" : "") + (drag === card.id ? " dragging" : ""), draggable: editing,
      onDragStart: (event) => { if (!editing) return; setDrag(card.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", card.id); },
      onDragOver: (event) => { if (drag) event.preventDefault(); },
      onDrop: (event) => { event.preventDefault(); if (drag && drag !== card.id) save(prodiReorder(ids, drag, card.id)); setDrag(null); },
      onDragEnd: () => setDrag(null),
      children: [
        p.jsxs("header", { className: "sb-card-head", children: [
          editing ? p.jsx("span", { className: "ps-grip", "aria-hidden": "true", children: p.jsx("svg", { width: 10, height: 16, viewBox: "0 0 10 16", children: [[2.5, 3], [7.5, 3], [2.5, 8], [7.5, 8], [2.5, 13], [7.5, 13]].map(([cx, cy]) => p.jsx("circle", { cx, cy, r: 1.3 }, cx + "-" + cy)) }) }) : null,
          p.jsx("h2", { title: x(card.about), children: x(card.name) }),
          editing ? p.jsx(prodiPsIconButton, { icon: "close", label: x("Remove {name}", { name: x(card.name) }), onClick: () => save(ids.filter((item) => item !== card.id)) }) : null,
        ] }),
        p.jsx("p", { className: "sc-about", children: x(card.about) }),
        p.jsx("div", { className: "sb-card-body", children: body || p.jsx("p", { className: "sb-empty", children: x("Nothing to show for this period yet.") }) }),
      ] }, card.id)) }),
  ] });
}

// "Tasks done" says how many of them were CRM follow-ups.
try {
  const tasksCard = prodiStatCards.find((card) => card.id === "tasks");
  const drawn = tasksCard.draw;
  tasksCard.draw = (d, s) => {
    const parts = drawn(d, s);
    const crm = d.done.filter((task) => task.crm && task.crm.id).length;
    return crm ? [...parts, p.jsx("p", { className: "sb-note", children: prodiCrmCount(crm, "1 was a CRM follow-up", "{count} were CRM follow-ups") })] : parts;
  };
} catch {}

// ------------------------------------------------------------------------------------------------ Wrap up
// The end of day summary adds what happened in the CRM today: follow-ups finished and interactions logged.
function prodiCrmWrapCells(card, documentState, today) {
  if (!prodiCrmAvailable()) return;
  const followUps = documentState.tasks.filter((task) => task.crm && task.crm.id && task.done && task.doneAt && ve(new Date(task.doneAt)) === today).length;
  const add = (value, label) => {
    const grid = card.querySelector(".wrap-stats");
    if (!grid) return;
    const cell = document.createElement("div");
    cell.className = "wrap-stat-cell";
    cell.innerHTML = "<strong></strong><span></span>";
    cell.querySelector("strong").textContent = String(value);
    cell.querySelector("span").textContent = label;
    grid.appendChild(cell);
  };
  if (followUps) add(followUps, followUps === 1 ? x("CRM follow-up done") : x("CRM follow-ups done"));
  const day = new Date(today.split("-")[0], Number(today.split("-")[1]) - 1, Number(today.split("-")[2]));
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  prodiCrm("stats", { edges: [day.toISOString(), next.toISOString()], prev: [new Date(day.getTime() - 864e5).toISOString(), day.toISOString()] }).then((out) => {
    if (!out || out.empty || !card.isConnected) return;
    const n = prodiScSum(Object.values(out.interactions.byType).map((list) => prodiScSum(list)));
    if (n) add(n, n === 1 ? x("CRM interaction logged") : x("CRM interactions logged"));
  }, () => {});
}
