// ================================================================================================ CRM 1.2: Overview, lists, import
// The Overview (what needs you today), saved views with a filter builder and columns, bulk changes, CSV import and export,
// duplicates and the forecast. Inserted after crm-ui.js by inject.py; uses the same helpers (prodiCrmH, prodiCrmPick, ...).

function prodiCrmDownload(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function prodiCrmPercent(value) {
  return Math.round(value * 100) + "%";
}
function prodiCrmMonthName(key) {
  if (key === "overdue") return x("Overdue");
  if (key === "none") return x("No close date");
  return new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1, 12).toLocaleDateString(prodiCrmLocale(), { month: "long", year: "numeric" });
}
// A small menu behind a button: Import, Find duplicates and the like.
function prodiCrmMenuButton({ label, items, start }) {
  const [open, setOpen] = L.useState(false);
  const box = L.useRef(null);
  prodiCrmUseAway(open, box, () => setOpen(false));
  const up = prodiCrmUsePlace(open, box);
  return prodiCrmH("div", { className: "crm-pick", ref: box },
    prodiCrmH("button", { type: "button", className: "tv-action bordered", "aria-haspopup": "menu", "aria-expanded": open, onClick: () => setOpen(!open) }, prodiCrmH("span", null, label), prodiIcon("chevronDown", 14)),
    open ? prodiCrmH("div", { className: "crm-layer crm-menu" + (start ? "" : " end") + (up ? " up" : ""), role: "menu" }, items.filter(Boolean).map((item) => prodiCrmH("button", { key: item.label, type: "button", role: item.on === void 0 ? "menuitem" : "menuitemradio", "aria-checked": item.on, className: "crm-menu-item" + (item.danger ? " danger" : "") + (item.on ? " on" : ""), onClick: () => { setOpen(false); item.run(); } }, prodiCrmH("span", null, item.label), item.on ? prodiIcon("check", 14) : null))) : null);
}

// The orders offered in the Sort menu. Any other column still sorts with a click on its heading.
function prodiCrmOrders(object, available) {
  const connected = available.find((column) => column.custom && column.type === "date" && column.label === "Connected on");
  if (object === "contacts") return [
    ["first_name", "asc", x("Name, A to Z")], ["first_name", "desc", x("Name, Z to A")], ["last_name", "asc", x("Last name, A to Z")], ["company_name", "asc", x("Company, A to Z")],
    ...(connected ? [[connected.key, "desc", x("Newest connection")], [connected.key, "asc", x("Oldest connection")]] : []),
    ["last_activity_at", "desc", x("Latest activity")], ["updated_at", "desc", x("Recently changed")]];
  if (object === "companies") return [["name", "asc", x("Name, A to Z")], ["name", "desc", x("Name, Z to A")], ["contact_count", "desc", x("Most contacts")], ["last_activity_at", "desc", x("Latest activity")], ["updated_at", "desc", x("Recently changed")]];
  return [["name", "asc", x("Name, A to Z")], ["amount", "desc", x("Largest amount")], ["close_date", "asc", x("Earliest close date")], ["last_activity_at", "desc", x("Latest activity")], ["updated_at", "desc", x("Recently changed")]];
}

// ------------------------------------------------------------------------------------------------ Overview

// ------------------------------------------------------------------------------------------------ Views, filters, columns

const prodiCrmKeep = {};
const prodiCrmOps = {
  text: [["contains", "contains"], ["not_contains", "does not contain"], ["empty", "is empty"], ["not_empty", "is not empty"]],
  select: [["is", "is"], ["is_not", "is not"], ["empty", "is empty"], ["not_empty", "is not empty"]],
  number: [["gt", "is more than"], ["lt", "is less than"], ["empty", "is empty"], ["not_empty", "is not empty"]],
  date: [["before", "is before"], ["after", "is after"], ["in_last_days", "was in the last"], ["in_next_days", "is in the next"], ["older_than_days", "was more than"], ["empty", "is empty"], ["not_empty", "is not empty"]],
  checkbox: [["is", "is"]],
};
function prodiCrmOpGroup(type) {
  if (["select", "user", "company", "stage"].includes(type)) return "select";
  if (["number", "money"].includes(type)) return "number";
  if (["date", "datetime"].includes(type)) return "date";
  if (type === "checkbox") return "checkbox";
  return "text";
}
function prodiCrmFilterFields(object, info) {
  const base = info.fields[object].map((field) => ({ key: field.key, label: field.label, type: field.type, options: field.options }));
  const extra = [{ key: "created_at", label: "Created", type: "datetime" }, { key: "last_activity_at", label: "Last activity", type: "datetime" }];
  if (object === "deals") extra.push({ key: "stage_kind", label: "Status", type: "select", options: [{ value: "open", label: "Open" }, { value: "won", label: "Won" }, { value: "lost", label: "Lost" }] }, { key: "last_touch", label: "Last touched", type: "datetime" });
  return [...base, ...extra];
}
const prodiCrmDays = ["older_than_days", "in_last_days", "in_next_days"];

function prodiCrmFilterValue({ field, filter, info, onChange }) {
  const op = filter.op;
  if (op === "empty" || op === "not_empty") return null;
  const value = Array.isArray(filter.value) ? filter.value[0] : filter.value;
  const set = (next, label) => onChange({ ...filter, value: next === null || next === void 0 || next === "" ? [] : [next], label });
  if (prodiCrmDays.includes(op)) return prodiCrmH("span", { className: "crm-inline" }, prodiCrmH("input", { className: "crm-input crm-days", inputMode: "numeric", value: value === void 0 ? "" : String(value), "aria-label": x("Days"), onChange: (event) => set(event.target.value.replace(/[^0-9]/g, "").slice(0, 4)) }), prodiCrmH("span", { className: "crm-filter-unit" }, op === "older_than_days" ? x("days ago") : x("days")));
  switch (field.type) {
    case "select":
      return prodiCrmH(prodiCrmPick, { value: value || null, onChange: (next) => set(next), label: x(field.label), options: (field.options || []).map((option) => ({ value: option.value, label: x("crm@@" + option.label) })) });
    case "user":
      return prodiCrmH(prodiCrmPick, { value: value || null, onChange: (next) => set(next), label: x(field.label), options: [{ value: "me", label: x("Me") }, ...info.users.filter((user) => user.id !== info.me).map((user) => ({ value: user.id, label: user.name }))] });
    case "stage":
      return prodiCrmH(prodiCrmPick, { value: value || null, onChange: (next) => set(next), label: x(field.label), options: info.pipelines.flatMap((pipeline) => pipeline.stages.map((stage) => ({ value: stage.id, label: info.pipelines.length > 1 ? pipeline.name + ": " + stage.name : stage.name }))) });
    case "company":
      return prodiCrmH(prodiCrmFind, { type: "company", value: value ? { id: value, name: filter.label || "" } : null, placeholder: x("Find a company"), onChange: (choice) => set(choice ? choice.id : null, choice ? choice.name : "") });
    case "checkbox":
      return prodiCrmH(prodiCrmPick, { value: value === void 0 ? null : String(value), onChange: (next) => set(next), label: x(field.label), options: [{ value: "true", label: x("Yes") }, { value: "false", label: x("No") }] });
    case "date":
    case "datetime":
      return prodiCrmH(prodiCrmDate, { value: value || null, onChange: (next) => set(next), label: x(field.label) });
    case "number":
    case "money":
      return prodiCrmH("input", { className: "crm-input crm-days", inputMode: "decimal", value: value === void 0 ? "" : String(value), "aria-label": x(field.label), onChange: (event) => set(event.target.value.replace(/[^0-9.-]/g, "")) });
    default:
      return prodiCrmH("input", { className: "crm-input", value: value === void 0 ? "" : String(value), "aria-label": x(field.label), onChange: (event) => set(event.target.value) });
  }
}

function prodiCrmFilterPanel({ object, info, filters, match, onFilters, onMatch, onClose }) {
  const box = L.useRef(null);
  prodiCrmUseAway(true, box, onClose);
  // The panel opens under its button, which can sit near the page's edge: slide it back so nothing is cut off.
  L.useLayoutEffect(() => {
    const fit = () => {
      const el = box.current, page = el && el.closest("main");
      if (!page) return;
      el.style.translate = "none";
      const edge = page.getBoundingClientRect(), gap = 16;
      el.style.setProperty("max-width", edge.width - gap * 2 + "px", "important");
      const at = el.getBoundingClientRect();
      const move = at.right > edge.right - gap ? edge.right - gap - at.right : at.left < edge.left + gap ? edge.left + gap - at.left : 0;
      if (move) el.style.translate = move + "px 0";
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  const fields = prodiCrmFilterFields(object, info);
  const change = (index, next) => onFilters(filters.map((item, at) => (at === index ? next : item)));
  const add = () => {
    const first = fields.find((field) => field.key === "lifecycle_stage") || fields[0];
    onFilters([...filters, { field: first.key, op: prodiCrmOps[prodiCrmOpGroup(first.type)][0][0], value: [] }]);
  };
  return prodiCrmH("div", { className: "crm-layer crm-menu crm-filters", ref: box, role: "dialog", "aria-label": x("Filters") },
    filters.length ? null : prodiCrmH("p", { className: "crm-section-hint" }, x("Show only the records that match every condition you add.")),
    filters.map((filter, index) => {
      const field = fields.find((item) => item.key === filter.field) || fields[0];
      const group = prodiCrmOpGroup(field.type);
      const ops = field.key === "created_at" ? prodiCrmOps.date.filter(([op]) => op !== "empty" && op !== "not_empty") : prodiCrmOps[group];
      return prodiCrmH("div", { key: index, className: "crm-filter-row" },
        prodiCrmH(prodiCrmPick, { value: filter.field, label: x("Field"), onChange: (key) => { const next = fields.find((item) => item.key === key); change(index, { field: key, op: prodiCrmOps[prodiCrmOpGroup(next.type)][0][0], value: [] }); }, options: fields.map((item) => ({ value: item.key, label: x(item.label) })) }),
        prodiCrmH(prodiCrmPick, { value: filter.op, label: x("Condition"), onChange: (op) => change(index, { ...filter, op, value: [] }), options: ops.map(([value, label]) => ({ value, label: x(label) })) }),
        prodiCrmFilterValue({ field, filter, info, onChange: (next) => change(index, next) }),
        prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Remove filter"), title: x("Remove filter"), onClick: () => onFilters(filters.filter((_, at) => at !== index)) }, prodiIcon("close", 13)));
    }),
    prodiCrmH("div", { className: "crm-filter-foot" },
      prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: add }, x("Add a condition")),
      filters.length > 1 ? prodiCrmH(prodiCrmSegments, { value: match, onChange: onMatch, label: x("Match"), options: [{ value: "all", label: x("All conditions") }, { value: "any", label: x("Any condition") }] }) : null,
      prodiCrmH("span", { className: "crm-grow" }),
      filters.length ? prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => onFilters([]) }, x("Clear all")) : null));
}

function prodiCrmColumnPanel({ catalogue, columns, onChange, onClose }) {
  const box = L.useRef(null);
  prodiCrmUseAway(true, box, onClose);
  const toggle = (key) => onChange(columns.includes(key) ? columns.filter((item) => item !== key) : [...columns, key]);
  const shift = (key, by) => {
    const next = [...columns];
    const at = next.indexOf(key);
    const to = at + by;
    if (at < 0 || to < 0 || to >= next.length) return;
    next.splice(to, 0, next.splice(at, 1)[0]);
    onChange(next);
  };
  return prodiCrmH("div", { className: "crm-layer crm-menu crm-columns", ref: box, role: "dialog", "aria-label": x("Columns") },
    prodiCrmH("p", { className: "crm-section-hint" }, x("Name always shows first.")),
    [...columns.filter((key) => catalogue.some((item) => item.key === key)), ...catalogue.map((item) => item.key).filter((key) => !columns.includes(key))].map((key) => {
      const item = catalogue.find((column) => column.key === key);
      const on = columns.includes(key);
      return prodiCrmH("div", { key, className: "crm-menu-item crm-column-row" },
        prodiCrmH("button", { type: "button", className: "crm-column-name", role: "checkbox", "aria-checked": on, onClick: () => toggle(key) }, prodiCrmH("span", { className: "crm-check" + (on ? " on" : "") }, on ? prodiIcon("check", 12) : null), prodiCrmH("span", null, x(item.label))),
        on ? prodiCrmH("span", { className: "crm-inline" },
          prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Move up"), onClick: () => shift(key, -1) }, prodiCrmH("span", { className: "crm-turn up" }, prodiIcon("chevronDown", 13))),
          prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Move down"), onClick: () => shift(key, 1) }, prodiIcon("chevronDown", 13))) : null);
    }));
}

function prodiCrmNameView({ onSave, onClose }) {
  const box = L.useRef(null);
  const [name, setName] = L.useState("");
  prodiCrmUseAway(true, box, onClose);
  return prodiCrmH("form", { className: "crm-layer crm-menu crm-name-view", ref: box, onSubmit: (event) => { event.preventDefault(); if (name.trim()) onSave(name.trim()); } },
    prodiCrmH("input", { className: "crm-input", autoFocus: true, value: name, placeholder: x("Name this view"), "aria-label": x("Name this view"), onChange: (event) => setName(event.target.value) }),
    prodiCrmH("button", { type: "submit", className: "tb-primary", disabled: !name.trim() }, x("Save view")));
}

const prodiCrmBaseViews = {
  contacts: [
    { id: "all", name: "All contacts", filters: [] },
    { id: "mine", name: "My contacts", filters: [{ field: "owner_id", op: "is", value: ["me"] }], team: true },
    { id: "new", name: "New this week", filters: [{ field: "created_at", op: "in_last_days", value: [7] }] },
    { id: "customers", name: "Customers", filters: [{ field: "lifecycle_stage", op: "is", value: ["customer"] }] },
    { id: "quiet", name: "Customers gone quiet", filters: [{ field: "lifecycle_stage", op: "is", value: ["customer"] }, { field: "last_activity_at", op: "older_than_days", value: [30] }] },
    { id: "just", name: "Contacts only", filters: [{ field: "lifecycle_stage", op: "is", value: ["none"] }] },
    { id: "deleted", name: "Recently deleted", filters: [], deleted: true },
  ],
  companies: [
    { id: "all", name: "All companies", filters: [] },
    { id: "mine", name: "My companies", filters: [{ field: "owner_id", op: "is", value: ["me"] }], team: true },
    { id: "customers", name: "Customers", filters: [{ field: "lifecycle_stage", op: "is", value: ["customer"] }] },
    { id: "deleted", name: "Recently deleted", filters: [], deleted: true },
  ],
  deals: [
    { id: "open", name: "Open deals", filters: [{ field: "stage_kind", op: "is", value: ["open"] }] },
    { id: "mine", name: "My deals", filters: [{ field: "owner_id", op: "is", value: ["me"] }, { field: "stage_kind", op: "is", value: ["open"] }], team: true },
    { id: "month", name: "Closing in 30 days", filters: [{ field: "stage_kind", op: "is", value: ["open"] }, { field: "close_date", op: "in_next_days", value: [30] }] },
    { id: "quiet", name: "Gone quiet", filters: [{ field: "stage_kind", op: "is", value: ["open"] }, { field: "last_touch", op: "older_than_days", value: [14] }] },
    { id: "won", name: "Won", filters: [{ field: "stage_kind", op: "is", value: ["won"] }] },
    { id: "lost", name: "Lost", filters: [{ field: "stage_kind", op: "is", value: ["lost"] }] },
    { id: "all", name: "All deals", filters: [] },
    { id: "deleted", name: "Recently deleted", filters: [], deleted: true },
  ],
};
const prodiCrmBaseColumns = {
  contacts: ["email", "company_name", "relationship", "lifecycle_stage", "source", "last_activity_at", "owner_name"],
  companies: ["domain", "industry", "contact_count", "open_amount", "last_activity_at"],
  deals: ["stage_name", "amount", "close_date", "company_name", "contact_names"],
};

function prodiCrmCell(column, row, info, currency) {
  const key = column.key;
  const value = row[key];
  if (value === null || value === void 0 || value === "") return "";
  if (["lifecycle_stage", "relationship", "lead_status", "priority", "source"].includes(key)) { const field = info.fields[column.object].find((item) => item.key === key); return prodiCrmH(prodiCrmChip, { label: prodiCrmOption(field, value), hue: key === "source" ? prodiCrmHash(value) : prodiCrmHue(key, value) }); }
  if (key === "country") return prodiCrmH("span", { className: "crm-cell-with-avatar" }, prodiCrmH(prodiCrmFlag, { code: prodiCrmFlagOfCountry(value), height: 12 }), prodiCrmH("span", null, prodiCrmCountryLabel(value)));
  if (key === "industry") return x(value);
  if (key === "stage_name") return x(String(value));
  if (key === "company_name" && row.company_id) return prodiCrmH("span", { className: "crm-cell-link", role: "link", tabIndex: 0, onClick: (event) => { event.stopPropagation(); prodiCrmGo({ record: { type: "company", id: row.company_id } }); }, onKeyDown: (event) => { if (event.key === "Enter") { event.stopPropagation(); prodiCrmGo({ record: { type: "company", id: row.company_id } }); } } }, String(value));
  if (key === "owner_name" || key === "company_name" || key === "contact_names") return String(value);
  if (key === "company_type") return x(String(value));
  if (["linkedin", "x_url", "instagram", "facebook"].includes(key)) return prodiCrmH("a", { className: "crm-cell-link", href: /^https?:/i.test(value) ? value : "https://" + value, target: "_blank", rel: "noreferrer", onClick: (event) => event.stopPropagation() }, String(value).replace(/^https?:\/\/(www\.)?/i, ""));
  if (key === "contact_count") return String(value);
  if (key === "open_deals") return String(value);
  if (key === "weighted" || key === "open_amount") return prodiCrmMoney(value, currency);
  if (["last_activity_at", "created_at", "last_touch", "next_follow_up"].includes(key)) return prodiCrmDay(value);
  switch (column.type) {
    case "select": return prodiCrmOption(info.fields[column.object].find((field) => field.key === key), value);
    case "money": return prodiCrmMoney(value, row.currency || currency);
    case "date": return prodiCrmDay(value);
    case "checkbox": return value ? x("Yes") : x("No");
    case "user": return (info.users.find((user) => user.id === value) || {}).name || "";
    default: return String(value);
  }
}

function prodiCrmIndex({ object, lead, pipelineId, noun }) {
  const type = { contacts: "contact", companies: "company", deals: "deal" }[object];
  const state = prodiCrmQuery("state", []);
  const nav = prodiCrmUseNav();
  const saved = prodiCrmQuery("views", [object], [object]);
  const catalogue = prodiCrmQuery("columns", [object], [object]);
  const info = state.data;
  const many = info && info.users.length > 1;
  const kept = prodiCrmKeep[object] || {};
  // "Gone quiet" for deals follows Settings, Deals go quiet after, as the Overview and the board do.
  const baseViews = prodiCrmBaseViews[object].filter((view) => !view.team || many).map((view) => (object === "deals" && view.id === "quiet" && info ? { ...view, filters: view.filters.map((filter) => (filter.op === "older_than_days" ? { ...filter, value: [info.stale_days] } : filter)) } : view));
  const startView = (nav.viewId && baseViews.find((view) => view.id === nav.viewId)) ? nav.viewId : kept.viewId || baseViews[0].id;
  const [viewId, setViewId] = L.useState(startView);
  const [filters, setFilters] = L.useState(kept.filters || null);
  const [match, setMatch] = L.useState(kept.match || "all");
  const [columns, setColumns] = L.useState(kept.columns || null);
  const [sort, setSort] = L.useState(kept.sort || { key: object === "deals" ? "close_date" : "updated_at", direction: object === "deals" ? "asc" : "desc" });
  const [query, setQuery] = L.useState("");
  const [panel, setPanel] = L.useState(null);
  const [selected, setSelected] = L.useState(() => new Set());
  const [sure, setSure] = L.useState(!1);
  const [most, setMost] = L.useState(500);
  const views = [...baseViews, ...(saved.data || [])];
  const view = views.find((item) => item.id === viewId) || views[0];
  const activeFilters = filters || view.filters || [];
  const activeColumns = columns || view.columns || prodiCrmBaseColumns[object];
  const activeMatch = filters ? match : view.match || "all";
  L.useEffect(() => { prodiCrmKeep[object] = { viewId, filters, match, columns, sort }; }, [viewId, filters, match, columns, sort]);
  L.useEffect(() => { if (nav.viewId && baseViews.find((item) => item.id === nav.viewId) && nav.viewId !== viewId) { chooseView(nav.viewId); prodiCrmGo({ viewId: null }); } }, [nav.viewId]);
  const filterKey = JSON.stringify([activeFilters, activeMatch, pipelineId || ""]);
  const list = prodiCrmQuery("list", [object, { query, filters: activeFilters, match: activeMatch, sort, pipeline_id: pipelineId || void 0, archived: !!view.deleted, limit: most, all: most > 2000 }], [object, query, filterKey, sort.key, sort.direction, !!view.deleted, most]);
  L.useEffect(() => { setSelected(new Set()); setSure(!1); setMost(500); }, [query, filterKey, viewId]);
  const rows = list.data ? list.data.rows : [];
  const currency = info ? info.currency : "USD";
  const chooseView = (id) => { setViewId(id); setFilters(null); setColumns(null); setMatch("all"); setPanel(null); const next = views.find((item) => item.id === id); if (next && next.sort) setSort(next.sort); };
  const dirty = !!(filters || columns);
  const custom = saved.data && saved.data.some((item) => item.id === view.id);
  const available = catalogue.data || [];
  const nameCol = { key: "name", label: x("Name"), width: 230, sort: object === "contacts" ? "first_name" : "name", render: (row) => prodiCrmH("span", { className: "crm-cell-name crm-cell-with-avatar" }, object !== "deals" ? prodiCrmH(prodiCrmAvatar, { name: object === "contacts" ? prodiCrmName(row) : row.name, shape: object === "companies" ? "square" : "round", size: 28, photo: row.photo }) : null, prodiCrmH("span", null, object === "contacts" ? prodiCrmName(row) : row.name)) };
  const orders = prodiCrmOrders(object, available);
  const order = orders.find((item) => item[0] === sort.key && item[1] === sort.direction);
  const sortedBy = available.find((column) => column.sort === sort.key);
  // The column a list is sorted by is always on screen, first after the name, so the order makes sense.
  const wanted = !sortedBy || ["name", "first_name", "last_name"].includes(sortedBy.key) || activeColumns.includes(sortedBy.key) ? activeColumns : [sortedBy.key, ...activeColumns];
  const shown = wanted.map((key) => available.find((item) => item.key === key)).filter(Boolean).filter((column) => !(column.key === "name") && !(column.key === "owner_name" && !many));
  const tableColumns = [nameCol, ...shown.map((column) => ({ key: column.key, label: x(column.label), sort: column.sort, width: ["money", "number"].includes(column.type) || ["contact_count", "open_deals", "open_amount", "weighted"].includes(column.key) ? 140 : ({ relationship: 160, lifecycle_stage: 170, source: 200, lead_status: 180, priority: 120, email: 230, company_name: 180, owner_name: 140, last_activity_at: 150, created_at: 140, stage_name: 160, industry: 190, domain: 190 }[column.key]), align: ["money", "number"].includes(column.type) || ["contact_count", "open_deals", "open_amount", "weighted"].includes(column.key) ? "end" : void 0, render: (row) => info ? prodiCrmCell({ ...column, object }, row, info, currency) : "" }))];
  const saveView = async (name) => {
    try {
      const made = await prodiCrm("saveView", { object, name, filters: activeFilters, match: activeMatch, sort, columns: activeColumns });
      setPanel(null);
      setViewId(made); setFilters(null); setColumns(null);
    } catch (error) { Ne(error.message); }
  };
  const updateView = async () => {
    try { await prodiCrm("saveView", { id: view.id, object, name: view.name, filters: activeFilters, match: activeMatch, sort, columns: activeColumns }); setFilters(null); setColumns(null); Ne(x("View saved")); } catch (error) { Ne(error.message); }
  };
  const deleteView = async () => {
    const copy = { object, name: view.name, filters: view.filters, match: view.match, sort: view.sort, columns: view.columns };
    try { await prodiCrm("removeView", view.id); chooseView(baseViews[0].id); Ne(x("Deleted the view {name}", { name: view.name }), { undo: () => prodiCrm("saveView", copy).catch((error) => Ne(error.message)) }); } catch (error) { Ne(error.message); }
  };
  const exportRows = async (ids) => {
    try {
      const result = await prodiCrm("exportCsv", object, ids ? { ids, columns: ["name", "first_name", "last_name", ...activeColumns] } : { query, filters: activeFilters, match: activeMatch, sort, pipeline_id: pipelineId || void 0, columns: object === "contacts" ? ["first_name", "last_name", "email", "phone", "job_title", ...activeColumns] : ["name", ...activeColumns] });
      prodiCrmDownload("Prodi " + object + " " + ve() + ".csv", result.text);
      Ne(prodiCrmCount(result.count, "Exported 1 record", "Exported {count} records"));
    } catch (error) { Ne(error.message); }
  };
  const ids = [...selected];
  const bulk = async (patch, text) => {
    try {
      const result = await prodiCrm("bulkUpdate", object, ids, patch);
      Ne(text(result.updated) + (result.failed.length ? " " + x("{count} could not be changed.", { count: result.failed.length }) : ""), { undo: () => prodiCrm("undo", result.batch).catch((error) => Ne(error.message)) });
      setSelected(new Set());
    } catch (error) { Ne(error.message); }
  };
  const restoreSelected = async () => {
    try { for (const id of ids) await prodiCrm("restore", object, id); Ne(prodiCrmCount(ids.length, "Restored 1 record", "Restored {count} records")); setSelected(new Set()); } catch (error) { Ne(error.message); }
  };
  const purgeSelected = async () => {
    if (!sure) { setSure(!0); return; }
    try { for (const id of ids) await prodiCrm("purge", object, id); Ne(prodiCrmCount(ids.length, "Deleted 1 record for good", "Deleted {count} records for good")); setSelected(new Set()); setSure(!1); } catch (error) { Ne(error.message); }
  };
  const archiveSelected = async () => {
    try {
      const result = await prodiCrm("bulkArchive", object, ids);
      Ne(prodiCrmCount(result.archived, "Deleted 1 record", "Deleted {count} records"), { undo: () => prodiCrm("undo", result.batch).catch((error) => Ne(error.message)) });
      setSelected(new Set());
    } catch (error) { Ne(error.message); }
  };
  const stageField = info && info.fields[object].find((field) => field.key === (object === "deals" ? "stage_id" : "lifecycle_stage"));
  const stageOptions = !info ? [] : object === "deals" ? ((info.pipelines.find((item) => item.id === pipelineId) || info.pipelines[0] || { stages: [] }).stages).map((stage) => ({ value: stage.id, label: stage.name })) : stageField ? stageField.options.map((option) => ({ value: option.value, label: x("crm@@" + option.label) })) : [];
  const selection = { ids: selected, toggle: (id) => setSelected((old) => { const next = new Set(old); next.has(id) ? next.delete(id) : next.add(id); return next; }), toggleAll: () => setSelected((old) => (old.size === rows.length ? new Set() : new Set(rows.map((row) => row.id)))) };
  const total = list.data ? list.data.total : 0;
  const countText = { contacts: ["1 contact", "{count} contacts"], companies: ["1 company", "{count} companies"], deals: ["1 deal", "{count} deals"] }[object];
  const filterCount = activeFilters.filter((filter) => filter && (["empty", "not_empty"].includes(filter.op) || (filter.value && filter.value.length))).length;
  return prodiCrmH(L.Fragment, null,
    prodiCrmH("nav", { className: "crm-views", role: "tablist", "aria-label": x("Views") },
      views.map((item) => prodiCrmH("button", { key: item.id, type: "button", role: "tab", "aria-selected": item.id === view.id, className: item.id === view.id ? "on" : "", onClick: () => chooseView(item.id) }, saved.data && saved.data.some((entry) => entry.id === item.id) ? item.name : x(item.name)))),
    selected.size ? prodiCrmH("div", { className: "crm-tools crm-bulk", role: "region", "aria-label": x("Selected records") },
      prodiCrmH("span", { className: "crm-count strong" }, prodiCrmCount(selected.size, "1 selected", "{count} selected")),
      many && !view.deleted ? prodiCrmH(prodiCrmPick, { value: null, label: x("Assign to"), placeholder: x("Assign to"), onChange: (owner) => bulk({ owner_id: owner }, (n) => prodiCrmCount(n, "Assigned 1 record", "Assigned {count} records")), options: info.users.map((user) => ({ value: user.id, label: user.name })) }) : null,
      stageOptions.length && !view.deleted ? prodiCrmH(prodiCrmPick, { value: null, label: object === "deals" ? x("Move to stage") : x("Set lifecycle stage"), placeholder: object === "deals" ? x("Move to stage") : x("Set lifecycle stage"), onChange: (value) => bulk({ [object === "deals" ? "stage_id" : "lifecycle_stage"]: value }, (n) => prodiCrmCount(n, "Changed 1 record", "Changed {count} records")), options: stageOptions }) : null,
      prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: () => exportRows(ids) }, x("Export")),
      view.deleted ? prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: restoreSelected }, x("Restore")) : null,
      prodiCrmH("button", { type: "button", className: "tv-action bordered danger", onClick: view.deleted ? purgeSelected : archiveSelected }, view.deleted ? (sure ? x("Click again to delete for good") : x("Delete forever")) : x("Delete")),
      prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => setSelected(new Set()) }, x("Clear selection")))
    : prodiCrmH("div", { className: "crm-tools" },
      lead || null,
      prodiCrmH(prodiCrmSearchBox, { value: query, onChange: setQuery, placeholder: { contacts: x("Search name, email, phone or company"), companies: x("Search name, website or industry"), deals: x("Search deals or companies") }[object] }),
      prodiCrmH("div", { className: "crm-pick" },
        prodiCrmH("button", { type: "button", className: "tv-action bordered" + (filterCount ? " active" : ""), "aria-expanded": panel === "filters", onClick: () => setPanel(panel === "filters" ? null : "filters") }, prodiCrmIcon("change", 14), prodiCrmH("span", null, filterCount ? x("Filters") + " " + filterCount : x("Filters"))),
        panel === "filters" && info ? prodiCrmH(prodiCrmFilterPanel, { object, info, filters: activeFilters, match: activeMatch, onFilters: (next) => { setFilters(next); if (!filters) setMatch(view.match || "all"); }, onMatch: (next) => { setMatch(next); if (!filters) setFilters(activeFilters); }, onClose: () => setPanel(null) }) : null),
      prodiCrmH("div", { className: "crm-pick" },
        prodiCrmH("button", { type: "button", className: "tv-action bordered", "aria-expanded": panel === "columns", onClick: () => setPanel(panel === "columns" ? null : "columns") }, prodiCrmH("span", null, x("Columns"))),
        panel === "columns" && available.length ? prodiCrmH(prodiCrmColumnPanel, { catalogue: available.filter((column) => column.key !== "name" && !(object === "contacts" && ["first_name", "last_name"].includes(column.key)) && !(object !== "contacts" && column.key === "name")), columns: activeColumns, onChange: setColumns, onClose: () => setPanel(null) }) : null),
      prodiCrmH(prodiCrmMenuButton, { start: !0, label: x("Sort"), items: orders.map(([key, direction, label]) => ({ label, on: !!order && order[2] === label, run: () => setSort({ key, direction }) })) }),
      list.data ? prodiCrmH("span", { className: "crm-count" }, total > rows.length ? x("{shown} of {total}", { shown: rows.length, total }) : prodiCrmCount(total, countText[0], countText[1])) : null,
      prodiCrmH("span", { className: "crm-grow" }),
      dirty && custom ? prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: updateView }, x("Save changes")) : null,
      dirty ? prodiCrmH("div", { className: "crm-pick" }, prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: () => setPanel(panel === "name" ? null : "name") }, x("Save as a view")), panel === "name" ? prodiCrmH(prodiCrmNameView, { onSave: saveView, onClose: () => setPanel(null) }) : null) : null,
      custom && !dirty ? prodiCrmH("button", { type: "button", className: "crm-text-button danger", onClick: deleteView }, x("Delete view")) : null,
      prodiCrmH(prodiCrmMenuButton, { label: x("More"), items: [
        { label: x("Import from a file"), run: () => prodiCrmGo({ sheet: { kind: "import", object } }) },
        object !== "deals" ? { label: x("Find duplicates"), run: () => prodiCrmGo({ sheet: { kind: "duplicates", object } }) } : null,
        { label: x("Export this list"), run: () => exportRows(null) },
      ] })),
    list.error ? prodiCrmH("p", { className: "crm-error" }, list.error) : null,
    rows.length ? prodiCrmH(prodiCrmTable, { columns: tableColumns, rows, sort, onSort: setSort, selection, onOpen: (row) => prodiCrmGo({ record: { type, id: row.id } }) })
      : list.loading ? null : prodiCrmH("p", { className: "crm-empty" }, query || (filters && filterCount) ? x("Nothing matches. Change the search or the filters.") : view.deleted ? x("Nothing was deleted in the last 30 days.") : view.id !== views[0].id ? x("Nothing in this view yet.") : { contacts: x("No contacts yet. Add the first person you sell to."), companies: x("No companies yet. They are added with their people, or here."), deals: x("No deals yet. Add one when someone is ready to talk about buying.") }[object]),
    rows.length && total > rows.length ? prodiCrmH("button", { type: "button", className: "tv-action bordered crm-more-rows", disabled: list.data.rows.length < most, onClick: () => setMost(most + 500) }, x("Show more")) : null);
}

// ------------------------------------------------------------------------------------------------ Forecast

function prodiCrmForecast({ pipelineId }) {
  const state = prodiCrmQuery("state", []);
  const data = prodiCrmQuery("forecast", [{ pipeline_id: pipelineId || void 0 }], [pipelineId]);
  const [openKey, setOpen] = L.useState(null);
  const f = data.data;
  if (!f) return null;
  if (!f.months.length) return prodiCrmH("p", { className: "crm-empty" }, x("No open deals to forecast."));
  return prodiCrmH("div", { className: "crm-forecast" },
    prodiCrmH("p", { className: "crm-section-hint" }, x("Open deals by the month they should close. Weighted is the amount times the chance to close of its stage.")),
    prodiCrmH("div", { className: "crm-list" },
      prodiCrmH("div", { className: "crm-row crm-forecast-head" }, prodiCrmH("span", { className: "crm-forecast-month" }, x("Month")), prodiCrmH("span", { className: "crm-forecast-n" }, x("Deals")), prodiCrmH("span", { className: "crm-forecast-amount" }, x("Amount")), prodiCrmH("span", { className: "crm-forecast-amount" }, x("Weighted"))),
      f.months.map((month) => prodiCrmH(L.Fragment, { key: month.key },
        prodiCrmH("button", { type: "button", className: "crm-row crm-row-button crm-forecast-line" + (month.key === "overdue" ? " late" : ""), "aria-expanded": openKey === month.key, onClick: () => setOpen(openKey === month.key ? null : month.key) },
          prodiCrmH("span", { className: "crm-forecast-month" }, prodiCrmMonthName(month.key)), prodiCrmH("span", { className: "crm-forecast-n" }, String(month.count)), prodiCrmH("span", { className: "crm-forecast-amount" }, prodiCrmMoney(month.amount, f.currency)), prodiCrmH("span", { className: "crm-forecast-amount" }, prodiCrmMoney(month.weighted, f.currency))),
        openKey === month.key ? month.deals.map((deal) => prodiCrmH("button", { key: deal.id, type: "button", className: "crm-row crm-row-button crm-forecast-deal", onClick: () => prodiCrmGo({ record: { type: "deal", id: deal.id } }) },
          prodiCrmH("span", { className: "crm-row-main static" }, prodiCrmH("span", { className: "crm-row-title" }, deal.name), prodiCrmH("span", { className: "crm-row-hint" }, [deal.company_name, deal.stage_name, deal.close_date ? prodiCrmDay(deal.close_date) : ""].filter(Boolean).join(prodiCrmSep()))),
          prodiCrmH("span", { className: "crm-forecast-n" }), prodiCrmH("span", { className: "crm-forecast-amount" }, prodiCrmMoney(deal.amount, deal.currency || f.currency)), prodiCrmH("span", { className: "crm-forecast-amount" }, prodiCrmMoney(deal.weighted, deal.currency || f.currency)))) : null)),
      prodiCrmH("div", { className: "crm-row crm-forecast-head crm-forecast-total" }, prodiCrmH("span", { className: "crm-forecast-month" }, x("Total")), prodiCrmH("span", { className: "crm-forecast-n" }, String(f.total.count)), prodiCrmH("span", { className: "crm-forecast-amount" }, prodiCrmMoney(f.total.amount, f.currency)), prodiCrmH("span", { className: "crm-forecast-amount" }, prodiCrmMoney(f.total.weighted, f.currency)))));
}

// ------------------------------------------------------------------------------------------------ Import and duplicates (side sheets)

function prodiCrmSheet({ title, onClose, children, foot }) {
  const panel = L.useRef(null);
  prodiCrmUseAway(true, panel, onClose);
  return prodiCrmH("div", { className: "crm-sheet-backdrop" },
    prodiCrmH("div", { className: "crm-layer crm-sheet wide", ref: panel, role: "dialog", "aria-label": title },
      prodiCrmH("header", { className: "crm-sheet-head" }, prodiCrmH("h2", null, title), prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Close"), onClick: onClose }, prodiIcon("close", 16))),
      prodiCrmH("div", { className: "crm-sheet-body" }, children),
      foot ? prodiCrmH("footer", { className: "crm-sheet-foot" }, foot) : null));
}

function prodiCrmImport({ object }) {
  const [text, setText] = L.useState("");
  const [fileName, setFileName] = L.useState("");
  const [preview, setPreview] = L.useState(null);
  const [mapping, setMapping] = L.useState([]);
  const [existing, setExisting] = L.useState("fill");
  const [busy, setBusy] = L.useState(false);
  const [result, setResult] = L.useState(null);
  const [error, setError] = L.useState("");
  const close = () => prodiCrmGo({ sheet: null });
  const noun = { contacts: x("contacts"), companies: x("companies"), deals: x("deals") }[object];
  const choose = (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    setError("");
    if (file.size > 8 * 1024 * 1024) { setError(x("That file is larger than 8 MB.")); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const content = String(reader.result || "");
        const answer = await prodiCrm("importPreview", object, content);
        setText(content); setFileName(file.name); setPreview(answer); setMapping(answer.mapping);
      } catch (failure) { setError(failure.message); }
    };
    reader.readAsText(file);
  };
  const run = async () => {
    setBusy(true);
    setError("");
    try { setResult(await prodiCrm("importRun", object, text, mapping, { existing })); } catch (failure) { setError(failure.message); }
    setBusy(false);
  };
  const matched = mapping.filter(Boolean).length;
  return prodiCrmH(prodiCrmSheet, { title: x("Import {things}", { things: noun }), onClose: close,
    foot: result ? prodiCrmH(L.Fragment, null,
        result.created + result.updated ? prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: () => prodiCrm("undo", result.batch).then(() => { Ne(x("Import undone")); close(); }, (failure) => Ne(failure.message)) }, x("Undo import")) : null,
        prodiCrmH("button", { type: "button", className: "tb-primary", onClick: close }, x("Done")))
      : preview ? prodiCrmH(L.Fragment, null,
        prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: () => { setPreview(null); setText(""); } }, x("Choose another file")),
        prodiCrmH("button", { type: "button", className: "tb-primary", disabled: busy || !matched, onClick: run }, prodiCrmCount(preview.total, "Import 1 row", "Import {count} rows"))) : null },
    result ? prodiCrmH("div", { className: "crm-import-result" },
      prodiCrmH("p", { className: "crm-import-line" }, x("Added {count}.", { count: result.created }) + " " + x("Updated {count}.", { count: result.updated }) + (result.skipped ? " " + x("Skipped {count}.", { count: result.skipped }) : "") + (result.companies_added ? " " + x("{count} new companies.", { count: result.companies_added }) : "")),
      result.failed.length ? prodiCrmH("div", null, prodiCrmH("h3", { className: "crm-section-title" }, x("Rows that could not be imported")), prodiCrmH("div", { className: "crm-list" }, result.failed.map((item) => prodiCrmH("div", { key: item.line, className: "crm-row" }, prodiCrmH("span", { className: "crm-row-main static" }, prodiCrmH("span", { className: "crm-row-title" }, x("Row {line}", { line: item.line })), prodiCrmH("span", { className: "crm-row-hint" }, x(item.message)))))), result.failed_count > result.failed.length ? prodiCrmH("p", { className: "crm-section-hint" }, x("{count} more rows could not be imported.", { count: result.failed_count - result.failed.length })) : null) : null)
    : !preview ? prodiCrmH("div", { className: "crm-import-start" },
      prodiCrmH("p", { className: "crm-section-hint" }, x("Use a CSV file from HubSpot, Salesforce, Google Contacts or a spreadsheet. The first row is the column headings. Up to 20,000 rows.")),
      prodiCrmH("label", { className: "tb-primary crm-file" }, prodiCrmH("span", null, x("Choose a CSV file")), prodiCrmH("input", { type: "file", accept: ".csv,text/csv,.txt", onChange: choose, "aria-label": x("Choose a CSV file") })),
      error ? prodiCrmH("p", { className: "crm-error" }, error) : null)
    : prodiCrmH(L.Fragment, null,
      prodiCrmH("p", { className: "crm-section-hint" }, fileName + ": " + prodiCrmCount(preview.total, "1 row", "{count} rows") + ". " + x("Check what each column becomes.")),
      prodiCrmH("div", { className: "crm-list crm-map" }, preview.headers.map((heading, index) => prodiCrmH("div", { key: index, className: "crm-row crm-map-row" },
        prodiCrmH("span", { className: "crm-row-main static" }, prodiCrmH("span", { className: "crm-row-title" }, heading || x("Column {n}", { n: index + 1 })), prodiCrmH("span", { className: "crm-row-hint" }, preview.sample.map((row) => row[index]).filter(Boolean).slice(0, 2).join(prodiCrmSep()))),
        prodiCrmH(prodiCrmPick, { value: mapping[index] || null, label: heading, placeholder: x("Do not import"), clear: x("Do not import"), onChange: (value) => setMapping((old) => old.map((item, at) => (at === index ? value : item))), options: preview.fields.map((field) => ({ value: field.key, label: x(field.label) })) })))),
      object !== "deals" ? prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, object === "contacts" ? x("When the person is already in the CRM") : x("When the website or name is already in the CRM")),
        prodiCrmH(prodiCrmSegments, { value: existing, onChange: setExisting, label: x("Existing records"), options: [{ value: "fill", label: x("Fill empty fields") }, { value: "update", label: x("Update from the file") }, { value: "skip", label: x("Skip") }] })) : null,
      error ? prodiCrmH("p", { className: "crm-error" }, error) : null));
}

function prodiCrmDuplicates({ object }) {
  const groups = prodiCrmQuery("duplicates", [object], [object]);
  const close = () => prodiCrmGo({ sheet: null });
  const keep = async (group, keeper) => {
    try {
      const batches = [];
      // Follow-ups are Prodi tasks that name their record, so they move to the kept one here, and back on Undo.
      const followUps = [];
      for (const other of group.records) {
        if (other.id === keeper.id) continue;
        batches.push((await prodiCrm("merge", object, keeper.id, other.id)).batch);
        for (const task of It().tasks) if (task.crm && task.crm.id === other.id) followUps.push({ id: task.id, crm: task.crm });
      }
      for (const item of followUps) wi(item.id, { crm: { ...item.crm, id: keeper.id, name: keeper.name } });
      Ne(x("Merged into {name}", { name: keeper.name }), { undo: () => Promise.all(batches.reverse().map((batch) => prodiCrm("undo", batch))).then(() => followUps.forEach((item) => wi(item.id, { crm: item.crm }))).catch((error) => Ne(error.message)) });
    } catch (error) { Ne(error.message); }
  };
  const data = groups.data || [];
  return prodiCrmH(prodiCrmSheet, { title: object === "contacts" ? x("Duplicate contacts") : x("Duplicate companies"), onClose: close },
    groups.loading ? null : !data.length ? prodiCrmH("p", { className: "crm-empty" }, x("No duplicates found.")) : prodiCrmH(L.Fragment, null,
      prodiCrmH("p", { className: "crm-section-hint" }, x("Choose the record to keep. The other is archived, its timeline and links move to the one you keep, and Undo puts everything back.")),
      data.map((group, index) => prodiCrmH("section", { key: index, className: "crm-section" },
        prodiCrmH("h3", { className: "crm-section-title" }, x(group.reason)),
        prodiCrmH("div", { className: "crm-list" }, group.records.map((record) => prodiCrmH("div", { key: record.id, className: "crm-row" },
          prodiCrmH("button", { type: "button", className: "crm-row-main", onClick: () => prodiCrmGo({ sheet: null, record: { type: object === "contacts" ? "contact" : "company", id: record.id } }) },
            prodiCrmH("span", { className: "crm-row-title" }, record.name),
            prodiCrmH("span", { className: "crm-row-hint" }, [record.email || record.domain, record.phone, record.company, record.last_activity_at ? x("last activity {when}", { when: prodiCrmDay(record.last_activity_at) }) : ""].filter(Boolean).join(prodiCrmSep()))),
          prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: () => keep(group, record) }, x("Keep this one")))))))));
}


function prodiCrmRecordChips(type, record, info) {
  const fields = info.fields[prodiCrmPlural[type]];
  const field = (key) => fields.find((item) => item.key === key);
  const out = [];
  const add = (key, text, hue) => out.push(prodiCrmH(prodiCrmChip, { key: key + text, label: text, hue }));
  if (type === "contact") {
    if (record.relationship) add("r", prodiCrmOption(field("relationship"), record.relationship), prodiCrmHue("relationship", record.relationship));
    if (record.lifecycle_stage) add("l", prodiCrmOption(field("lifecycle_stage"), record.lifecycle_stage), prodiCrmHue("lifecycle_stage", record.lifecycle_stage));
    if (record.source) add("s", x("Met") + ": " + prodiCrmOption(field("source"), record.source) + (record.met_detail ? ", " + record.met_detail : ""), prodiCrmHash(record.source));
  } else if (type === "company") {
    if (record.lifecycle_stage) add("l", prodiCrmOption(field("lifecycle_stage"), record.lifecycle_stage), prodiCrmHue("lifecycle_stage", record.lifecycle_stage));
  } else {
    if (record.stage_name) add("t", x(record.stage_name), record.stage_kind === "won" ? 145 : record.stage_kind === "lost" ? 8 : 268);
    if (record.priority) add("p", prodiCrmOption(field("priority"), record.priority), prodiCrmHue("priority", record.priority));
  }
  return out;
}
