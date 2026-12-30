// ================================================================================================ The CRM
// Contacts, companies and deals, modeled on HubSpot's records and Salesforce's field history. The data lives in
// crm.sqlite in the main process (source/app/crm); this page reaches it through Ce.crmCall. Follow-ups are
// Prodi tasks with a crm link ({ type, id, name }), so they show in Today and on the record. Spark, agents and
// connected apps use the crm_ tools through prodiGuardedRun like every other action.
// Source: source/crm-page/crm-ui.js, inserted by source/crm-page/inject.py between the crm markers.

const prodiCrmH = L.createElement;
const prodiCrmTools = [];
const prodiCrmBus = { version: 0, listeners: new Set() };
const prodiCrmNavStore = { state: { tab: "overview", record: null }, listeners: new Set() };
let prodiCrmCurrent = null;

function prodiCrmAvailable() {
  return !!(Ce && Ce.crmCall);
}
async function prodiCrm(method, ...args) {
  if (!prodiCrmAvailable()) throw new Error(x("The CRM works in the Mac app."));
  const answer = await Ce.crmCall(method, ...args);
  if (!answer || !answer.ok) throw new Error(x((answer && answer.error) || "Something went wrong."));
  return answer.value;
}
if (Ce && Ce.onCrmChanged) {
  Ce.onCrmChanged(() => {
    prodiCrmBus.version += 1;
    prodiCrmBus.listeners.forEach((listener) => listener());
  });
}
function prodiCrmUseVersion() {
  return L.useSyncExternalStore((listener) => {
    prodiCrmBus.listeners.add(listener);
    return () => prodiCrmBus.listeners.delete(listener);
  }, () => prodiCrmBus.version);
}
// Loads data from the main process and loads it again whenever the CRM changes, from here or from Spark.
function prodiCrmQuery(method, args, keys) {
  const version = prodiCrmUseVersion();
  const [state, setState] = L.useState({ data: null, error: "", loading: !0 });
  L.useEffect(() => {
    let live = !0;
    prodiCrm(method, ...(args || [])).then((data) => live && setState({ data, error: "", loading: !1 }), (error) => live && setState((old) => ({ data: old.data, error: error.message, loading: !1 })));
    return () => { live = !1; };
  }, [version, method, ...(keys || [])]);
  return state;
}
function prodiCrmUseNav() {
  return L.useSyncExternalStore((listener) => {
    prodiCrmNavStore.listeners.add(listener);
    return () => prodiCrmNavStore.listeners.delete(listener);
  }, () => prodiCrmNavStore.state);
}
function prodiCrmGo(change) {
  prodiCrmNavStore.state = { ...prodiCrmNavStore.state, ...change };
  prodiCrmNavStore.listeners.forEach((listener) => listener());
  const scroller = document.querySelector(".crm-page .sheet-scroll");
  if (scroller) scroller.scrollTop = 0;
}
// Opens a record from anywhere in Prodi (a task's link, Spark).
function prodiCrmOpen(type, id) {
  const route = Us.get().route;
  if (!(route && route.kind === "view" && route.view === "crm")) cn({ kind: "view", view: "crm" });
  prodiCrmGo({ record: { type, id } });
}
const prodiCrmPlural = { contact: "contacts", company: "companies", deal: "deals" };

// The CRM's actions for Spark, agents and connected apps. The list comes from the main process once.
(async () => {
  if (!prodiCrmAvailable()) return;
  try {
    const list = await prodiCrm("tools");
    prodiCrmTools.length = 0;
    list.forEach((tool) => prodiCrmTools.push({ ...tool, group: "crm" }));
    for (const tool of list) prodiToolTiers[tool.name] = tool.readOnly ? "read" : /^crm_(create|log|link|add)/.test(tool.name) ? "low" : "medium";
  } catch {}
})();
function prodiCrmLabel(name) {
  const labels = {
    crm_get_overview: "Look at the CRM", crm_search: "Search the CRM", crm_get_record: "Read a CRM record", crm_list_contacts: "List contacts",
    crm_list_companies: "List companies", crm_list_deals: "List deals", crm_get_pipeline: "Read the pipeline", crm_create_contact: "Add a contact",
    crm_update_contact: "Change a contact", crm_create_company: "Add a company", crm_update_company: "Change a company", crm_create_deal: "Add a deal",
    crm_update_deal: "Change a deal", crm_add_contact_to_deal: "Add a contact to a deal", crm_log_activity: "Log an activity", crm_link_task: "Link a task to a record",
    crm_create_follow_up: "Set a follow-up", crm_list_follow_ups: "List follow-ups",
  };
  return labels[name] ? x(labels[name]) : "";
}
function prodiCrmFollowUps(documentState, overdueOnly) {
  const today = ve();
  return documentState.tasks.filter((task) => task.crm && task.crm.id && !task.done && (!overdueOnly || (task.date && task.date < today))).sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));
}
async function prodiCrmRun(name, args, options) {
  const input = args && typeof args === "object" ? args : {};
  const source = options && options.source === "external" ? "app" : options && options.scope && options.scope.agent ? "agent" : "spark";
  if (name === "crm_list_follow_ups") {
    const tasks = prodiCrmFollowUps(It(), !!input.overdue_only);
    return JSON.stringify(tasks.map((task) => ({ task_id: task.id, title: task.title, date: task.date, priority: task.priority, for: task.crm.type + " " + task.crm.name + " (" + task.crm.id + ")" })));
  }
  if (name === "crm_create_follow_up") {
    const type = String(input.record_type || "");
    if (!prodiCrmPlural[type] || !input.record_id) throw new Error("Say which contact, company or deal the follow-up is for.");
    const title = String(input.title || "").trim().slice(0, 500);
    if (!title) throw new Error("A follow-up needs a title.");
    const date = prodiAgentDate(input.due_date);
    if (!date) throw new Error("A follow-up needs a date like 2026-12-01, today or tomorrow.");
    const record = await prodiCrm("get", type, String(input.record_id));
    const notes = input.notes ? String(input.notes).slice(0, 20000) : "";
    const id = Su({ title, notes, notesHtml: notes ? Dk(notes) : "", date, priority: ["high", "medium", "low"].includes(input.priority) ? input.priority : "none", crm: { type, id: record.id, name: record.display_name } });
    return JSON.stringify({ created: !0, task_id: id, date, for: record.display_name });
  }
  const answer = await Ce.crmTool(name, input, { source, access: options && options.access === "read" ? "read" : "full" });
  if (!answer || !answer.ok) throw new Error((answer && answer.text) || "The CRM could not do that.");
  return answer.text;
}
// What Spark is told about the CRM, and about the record on screen.
function prodiCrmBrief() {
  if (!prodiCrmAvailable()) return "";
  const route = Us.get().route;
  const here = route && route.kind === "view" && route.view === "crm" && prodiCrmCurrent ? "\nThe person is looking at the " + prodiCrmCurrent.type + " " + prodiCrmCurrent.name + " (id " + prodiCrmCurrent.id + ") in the CRM. This, them and it mean this record." : "";
  return "\n\n# The CRM\nProdi has a CRM for the people the person sells to: contacts, their companies, and deals in a sales pipeline, each with a timeline of notes, calls, emails and meetings. With the prodi_crm_ tools you find, add and change them. Search with prodi_crm_search before adding anyone; prodi_crm_create_contact already merges by email. When the person pastes an email, a signature or meeting notes, pull out the people and companies, add them, log what happened with prodi_crm_log_activity and set the next step with prodi_crm_create_follow_up, which makes a Prodi task linked to the record. Use real names, amounts and dates from the data and never invent them. You can not delete CRM records; every change you make shows in the record's history and can be undone there." + here;
}

// The CRM lives on the rail. A rail the person already arranged gets it once, after Agents; removing it later sticks.
(() => {
  const timer = setInterval(() => {
    try {
      if (typeof QN === "undefined" || !QN) return;
      clearInterval(timer);
      if (It().settings.crmOnRail) return;
      Pe((draft) => {
        const items = draft.settings.railItems;
        if (Array.isArray(items) && !items.includes("crm")) {
          const after = items.indexOf("agents");
          items.splice(after < 0 ? Math.max(0, items.indexOf("settings")) : after + 1, 0, "crm");
        }
        draft.settings.crmOnRail = !0;
      });
    } catch {}
  }, 400);
})();

// ------------------------------------------------------------------------------------------------ Formats

// The list separator in the reader's language: Arabic uses its own comma.
function prodiCrmSep() {
  const locale = prodiCrmLocale();
  return locale === "ar" || String(locale).startsWith("ar-") ? "، " : ", ";
}
function prodiCrmLocale() {
  try {
    return prodiLocale(It().settings.language);
  } catch {
    return "en";
  }
}
// Money in the reader's language. Arabic writes the amount, then the currency's Arabic name or sign (24,000 دولار, 500 د.ك).
// The other languages use the short sign ($, €, £, ₺) where one exists.
const prodiCrmArabicCurrency = { USD: "دولار", EUR: "يورو", GBP: "جنيه إسترليني", TRY: "ليرة تركية", JPY: "ين", CNY: "يوان", INR: "روبية", CHF: "فرنك سويسري", CAD: "دولار كندي", AUD: "دولار أسترالي", NZD: "دولار نيوزيلندي", SGD: "دولار سنغافوري", HKD: "دولار هونغ كونغ", EGP: "جنيه مصري", KWD: "د.ك", SAR: "ر.س", AED: "د.إ", QAR: "ر.ق", BHD: "د.ب", OMR: "ر.ع", JOD: "د.أ", LBP: "ل.ل", IQD: "د.ع", MAD: "د.م", TND: "د.ت", DZD: "د.ج", LYD: "د.ل", SYP: "ل.س", YER: "ر.ي", SDG: "ج.س", PKR: "روبية باكستانية", RUB: "روبل", KRW: "وون", BRL: "ريال برازيلي", MXN: "بيزو مكسيكي", ZAR: "راند", SEK: "كرونة سويدية", NOK: "كرونة نرويجية", DKK: "كرونة دنماركية", PLN: "زلوتي", IDR: "روبية إندونيسية", MYR: "رينغيت", THB: "بات", PHP: "بيزو فلبيني", NGN: "نيرة" };
function prodiCrmFormatMoney(amount, currency, compact) {
  const code = currency || "USD";
  const number = Number(amount) || 0;
  const locale = prodiCrmLocale();
  // Cents only when there are any, and as many as the currency has: the Kuwaiti, Bahraini, Omani and Jordanian ones have three.
  const digits = number % 1 ? Math.max(2, new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits) : 0;
  const shape = compact && Math.abs(number) >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : { maximumFractionDigits: digits };
  if (locale === "ar" || String(locale).startsWith("ar-")) {
    const plain = new Intl.NumberFormat(locale, shape).format(number);
    let sign = prodiCrmArabicCurrency[code];
    if (!sign) { try { const part = new Intl.NumberFormat(locale, { style: "currency", currency: code }).formatToParts(0).find((item) => item.type === "currency"); sign = part ? part.value : code; } catch { sign = code; } }
    return plain + " " + String(sign).replace(/[‎‏]/g, "").replace(/\.$/, "");
  }
  return new Intl.NumberFormat(locale, { style: "currency", currency: code, currencyDisplay: "narrowSymbol", ...shape }).format(number);
}
function prodiCrmMoney(amount, currency) {
  if (amount === null || amount === void 0 || amount === "") return "";
  try {
    return prodiCrmFormatMoney(amount, currency, !1);
  } catch {
    return String(amount) + " " + (currency || "");
  }
}
function prodiCrmDay(key) {
  if (!key) return "";
  const today = ve();
  // A moment ("...T21:30:00.000Z") is shown as the day it was here, a plain day as it is.
  const text = /T.*Z$/.test(String(key)) ? pn(new Date(key)) : String(key).slice(0, 10);
  const gap = Math.abs(Db(text, today));
  return gap < 7 ? Dn(text, today) : nt(text).toLocaleDateString(prodiCrmLocale(), { weekday: "short", day: "numeric", month: "short", ...(text.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) });
}
function prodiCrmAgo(iso) {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 864e5));
}
function prodiCrmWhen(iso) {
  return iso ? prodiWhen33(iso) : "";
}
function prodiCrmCount(count, one, many) {
  return count === 1 ? x(one) : x(many, { count });
}
function prodiCrmName(record) {
  if (!record) return "";
  return [record.first_name, record.last_name].filter(Boolean).join(" ") || record.name || record.email || x("Unnamed contact");
}
function prodiCrmOption(field, value) {
  const option = (field && field.options ? field.options : []).find((item) => item.value === value);
  return option ? x("crm@@" + option.label) : value || "";
}
function prodiCrmSource(entry) {
  if (entry.source === "spark") return x("Spark");
  if (entry.source === "agent") return x("An agent");
  if (entry.source === "app") return x("A connected app");
  if (entry.source === "automatic") return x("Prodi");
  return entry.actor || entry.owner_name || x("You");
}

// ------------------------------------------------------------------------------------------------ Icons
// Prodi's own line icons, plus the few the CRM needs, drawn the same way.
const prodiCrmPaths = {
  contact: "M12 12.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5",
  company: "M4.5 20.5v-15a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15M14.5 9.5h4a1 1 0 0 1 1 1v10M3 20.5h18M8 8.5h3M8 12h3M8 15.5h3",
  deal: "M4 8.5h16v11H4zM9 8.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v2.5M4 13.5h16",
  note: "M6 4h12v16H6zM9 9h6M9 13h6M9 17h3",
  call: "M7.5 4.5l2.5 4-2 1.5c1 2.2 2.8 4 5 5l1.5-2 4 2.5-1 3c-6.6.3-12.8-5.9-12.5-12.5z",
  email: "M4 6.5h16v11H4zM4.5 7l7.5 6 7.5-6",
  meeting: "M4.5 6.5h15v13h-15ZM4.5 10.5h15M8.5 4v4M15.5 4v4",
  task: "M5.5 12.5l4 4L18.5 7.5",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  back: "M14.5 6l-6 6 6 6",
  details: "M9 6.5h10.5M9 12h10.5M9 17.5h10.5M4.5 6.5h.5M4.5 12h.5M4.5 17.5h.5",
  open: "M14 4.5h5.5V10M19.5 4.5L11 13M17 14v5.5H4.5V7H10",
  change: "M4.5 12a7.5 7.5 0 0 1 13-5M19.5 12a7.5 7.5 0 0 1-13 5M17.5 3.5V7H14M6.5 20.5V17H10",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
};
function prodiCrmIcon(name, size) {
  if (!prodiCrmPaths[name]) return prodiIcon(name, size || 16);
  return prodiCrmH("svg", { className: "pi", width: size || 16, height: size || 16, viewBox: "0 0 24 24", "aria-hidden": "true" }, prodiCrmH("path", { d: prodiCrmPaths[name], fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" }));
}

// ------------------------------------------------------------------------------------------------ Controls
// Every popover closes on a click outside and on Escape, the innermost first.
function prodiCrmUseAway(open, ref, close) {
  L.useEffect(() => {
    if (!open) return;
    // A panel opened by a button beside it leaves clicks on that button to the button, so a second click closes it.
    const away = (event) => {
      const own = ref.current && ref.current.classList.contains("crm-layer") ? ref.current.closest(".crm-pick") || ref.current : ref.current;
      if (own && !own.contains(event.target)) close();
    };
    const key = (event) => {
      if (event.key !== "Escape" || !ref.current) return;
      // Only the innermost open layer answers Escape.
      const layers = document.querySelectorAll(".crm-layer");
      const mine = ref.current.classList.contains("crm-layer") ? ref.current : ref.current.querySelector(":scope > .crm-layer");
      if (layers.length && mine && mine !== layers[layers.length - 1]) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      close();
    };
    document.addEventListener("pointerdown", away, !0);
    document.addEventListener("keydown", key, !0);
    return () => { document.removeEventListener("pointerdown", away, !0); document.removeEventListener("keydown", key, !0); };
  }, [open]);
}
// A menu opens below its button, or above when there is no room below.
function prodiCrmUsePlace(open, ref) {
  const [up, setUp] = L.useState(!1);
  L.useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const box = ref.current.getBoundingClientRect();
    setUp(window.innerHeight - box.bottom < 320 && box.top > window.innerHeight - box.bottom);
  }, [open]);
  return up;
}

// Choose one of a few options. Opens a list under the button; the native select is never used.
// Best matches first: a name that starts with what you typed, then a word that starts with it, then anywhere. Codes and
// other names count too, so "jo" finds Jordan and the Jordanian dinar, and "962" finds Jordan.
function prodiCrmRank(items, query, textOf) {
  const needle = String(query || "").trim().replace(/[İı]/g, "i").toLowerCase();
  if (!needle) return items;
  const scored = [];
  for (const item of items) {
    const text = String(textOf(item)).replace(/[İı]/g, "i").toLowerCase();
    const words = text.split(/[^a-z0-9\u0600-\u06ff\u00c0-\u024f+]+/);
    let score = -1;
    if (text.startsWith(needle)) score = 0;
    else if (words.some((word) => word.startsWith(needle))) score = 1;
    else if (text.includes(needle)) score = 2;
    if (score >= 0) scored.push([score, item]);
  }
  return scored.sort((a, b) => a[0] - b[0]).map((entry) => entry[1]);
}
// Choose one of a few options. Opens a list under the button; long lists have a search box, and typing on the button starts it.
function prodiCrmPick({ value, options, onChange, placeholder, label, clear, autoOpen, onDismiss, wide }) {
  const [open, setOpen] = L.useState(!!autoOpen);
  const [query, setQuery] = L.useState("");
  const [at, setAt] = L.useState(0);
  const box = L.useRef(null);
  const close = () => { setOpen(!1); setQuery(""); if (onDismiss) onDismiss(); };
  prodiCrmUseAway(open, box, close);
  const up = prodiCrmUsePlace(open, box);
  const current = options.find((option) => option.value === value);
  const searchable = options.length > 8;
  const shown = searchable ? prodiCrmRank(options, query, (option) => option.search || option.label) : options;
  const choose = (option) => { setOpen(!1); setQuery(""); onChange(option.value); };
  const keys = (event) => {
    if (event.key === "ArrowDown") { event.preventDefault(); setAt((index) => Math.min(shown.length - 1, index + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setAt((index) => Math.max(0, index - 1)); }
    else if (event.key === "Enter" && shown[at]) { event.preventDefault(); event.stopPropagation(); choose(shown[at]); }
  };
  return prodiCrmH("div", { className: "crm-pick" + (wide ? " wide" : ""), ref: box },
    prodiCrmH("button", { type: "button", className: "crm-control", "aria-haspopup": "listbox", "aria-expanded": open, "aria-label": label, onClick: () => (open ? close() : (setAt(0), setOpen(!0))),
      onKeyDown: (event) => { if (searchable && !open && event.key.length === 1 && /\S/.test(event.key) && !event.metaKey && !event.ctrlKey) { event.preventDefault(); setQuery(event.key); setAt(0); setOpen(!0); } } },
      prodiCrmH("span", { className: "crm-pick-label" + (current ? "" : " crm-placeholder") }, current && current.icon ? current.icon : null, current ? current.label : placeholder || x("Choose")),
      prodiIcon("chevronDown", 14)),
    open ? prodiCrmH("div", { className: "crm-layer crm-menu" + (searchable ? " crm-searchable" : "") + (up ? " up" : ""), role: "listbox" },
      searchable ? prodiCrmH("input", { className: "crm-input crm-menu-search", autoFocus: !0, value: query, placeholder: x("Type to search"), "aria-label": x("Type to search"), dir: "auto", onChange: (event) => { setQuery(event.target.value); setAt(0); }, onKeyDown: keys }) : null,
      prodiCrmH("div", { className: "crm-menu-list" },
        shown.length ? shown.map((option, index) => prodiCrmH("button", { key: String(option.value), type: "button", role: "option", "aria-selected": option.value === value, className: "crm-menu-item" + (option.value === value ? " on" : "") + (searchable && index === at && query ? " hot" : ""), onMouseEnter: () => setAt(index), onClick: () => choose(option) },
          option.icon || null, prodiCrmH("span", null, option.label), option.value === value ? prodiIcon("check", 14) : null)) : prodiCrmH("p", { className: "crm-menu-empty" }, x("Nothing matches"))),
      clear && value ? prodiCrmH("button", { type: "button", className: "crm-menu-item quiet", onClick: () => { setOpen(!1); onChange(null); } }, prodiCrmH("span", null, clear)) : null) : null);
}

// A date: a calendar under the button, with Today, Tomorrow and Next week.
function prodiCrmDate({ value, onChange, placeholder, autoOpen, onDismiss, label }) {
  const [open, setOpen] = L.useState(!!autoOpen);
  const box = L.useRef(null);
  const close = () => { setOpen(!1); if (onDismiss) onDismiss(); };
  prodiCrmUseAway(open, box, close);
  const up = prodiCrmUsePlace(open, box);
  const today = ve();
  const anchor = nt(value || today);
  const [month, setMonth] = L.useState({ year: anchor.getFullYear(), month: anchor.getMonth() });
  const first = new Date(month.year, month.month, 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const start = pn(new Date(month.year, month.month, 1 - offset, 12));
  const days = Array.from({ length: 42 }, (_, index) => Be(start, index));
  const shift = (amount) => { const next = new Date(month.year, month.month + amount, 1, 12); setMonth({ year: next.getFullYear(), month: next.getMonth() }); };
  const pick = (key) => { setOpen(!1); onChange(key); };
  const names = Array.from({ length: 7 }, (_, index) => new Date(2024, 0, 1 + index, 12).toLocaleDateString(prodiCrmLocale(), { weekday: "short" }));
  return prodiCrmH("div", { className: "crm-pick", ref: box },
    prodiCrmH("button", { type: "button", className: "crm-control", "aria-haspopup": "dialog", "aria-expanded": open, "aria-label": label, onClick: () => (open ? close() : setOpen(!0)) },
      prodiCrmH("span", { className: value ? "" : "crm-placeholder" }, value ? prodiCrmDay(value) : placeholder || x("No date")),
      prodiCrmIcon("meeting", 14)),
    open ? prodiCrmH("div", { className: "crm-layer crm-menu crm-calendar" + (up ? " up" : ""), role: "dialog", "aria-label": label },
      prodiCrmH("div", { className: "crm-quick" },
        [[x("Today"), today], [x("Tomorrow"), Be(today, 1)], [x("Next week"), Be(today, 7)]].map(([text, key]) => prodiCrmH("button", { key, type: "button", className: "crm-chip", onClick: () => pick(key) }, text)),
        value ? prodiCrmH("button", { type: "button", className: "crm-chip", onClick: () => pick(null) }, x("Clear")) : null),
      prodiCrmH("div", { className: "crm-cal-head" },
        prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Previous month"), onClick: () => shift(-1) }, prodiCrmIcon("back", 16)),
        prodiCrmH("span", null, first.toLocaleDateString(prodiCrmLocale(), { month: "long", year: "numeric" })),
        prodiCrmH("button", { type: "button", className: "crm-icon-button flip", "aria-label": x("Next month"), onClick: () => shift(1) }, prodiCrmIcon("back", 16))),
      prodiCrmH("div", { className: "crm-cal-grid" },
        names.map((name) => prodiCrmH("span", { key: name, className: "crm-cal-name" }, name)),
        days.map((key) => prodiCrmH("button", { key, type: "button", className: "crm-cal-day" + (nt(key).getMonth() !== month.month ? " out" : "") + (key === today ? " today" : "") + (key === value ? " on" : ""), onClick: () => pick(key) }, String(nt(key).getDate()))))) : null);
}

// Find a company or a contact by typing; for companies, offer to add one that is not there yet.
function prodiCrmFind({ type, value, onChange, placeholder, allowNew, autoFocus, onDismiss }) {
  const [query, setQuery] = L.useState(value ? value.name || "" : "");
  const [open, setOpen] = L.useState(!1);
  const [found, setFound] = L.useState([]);
  const box = L.useRef(null);
  const close = () => { setOpen(!1); if (onDismiss) onDismiss(); };
  prodiCrmUseAway(open, box, close);
  const up = prodiCrmUsePlace(open, box);
  L.useEffect(() => {
    if (!open) return;
    let live = !0;
    const timer = setTimeout(() => prodiCrm("list", prodiCrmPlural[type], { query, limit: 8, sort: { key: "updated_at" } }).then((result) => live && setFound(result.rows), () => {}), 120);
    return () => { live = !1; clearTimeout(timer); };
  }, [query, open]);
  const exact = found.some((row) => prodiCrmName(row).replace(/[İı]/g, "i").toLowerCase() === query.trim().replace(/[İı]/g, "i").toLowerCase());
  const choose = (choice) => { setOpen(!1); setQuery(choice ? choice.name || "" : ""); onChange(choice); };
  return prodiCrmH("div", { className: "crm-pick wide", ref: box },
    prodiCrmH("input", { className: "crm-input", value: query, placeholder, autoFocus, onFocus: () => setOpen(!0), onChange: (event) => { setQuery(event.target.value); setOpen(!0); },
      onKeyDown: (event) => {
        if (event.key === "Enter") { event.preventDefault(); if (found[0] && (exact || !allowNew)) choose({ id: found[0].id, name: prodiCrmName(found[0]) }); else if (allowNew && query.trim()) choose({ create: query.trim(), name: query.trim() }); }
      } }),
    open && (found.length || (allowNew && query.trim())) ? prodiCrmH("div", { className: "crm-layer crm-menu" + (up ? " up" : ""), role: "listbox" },
      found.map((row) => prodiCrmH("button", { key: row.id, type: "button", className: "crm-menu-item", onClick: () => choose({ id: row.id, name: prodiCrmName(row) }) },
        prodiCrmH("span", null, prodiCrmName(row)), prodiCrmH("span", { className: "crm-menu-hint" }, type === "company" ? row.domain || "" : row.email || row.company_name || ""))),
      allowNew && query.trim() && !exact ? prodiCrmH("button", { type: "button", className: "crm-menu-item", onClick: () => choose({ create: query.trim(), name: query.trim() }) }, prodiIcon("plus", 14), prodiCrmH("span", null, x("Add company {name}", { name: query.trim() }))) : null,
      value ? prodiCrmH("button", { type: "button", className: "crm-menu-item quiet", onClick: () => choose(null) }, prodiCrmH("span", null, x("Remove"))) : null) : null);
}

function prodiCrmSegments({ value, options, onChange, label }) {
  return prodiCrmH("div", { className: "crm-seg", role: "tablist", "aria-label": label },
    options.map((option) => prodiCrmH("button", { key: option.value, type: "button", role: "tab", "aria-selected": value === option.value, className: value === option.value ? "on" : "", onClick: () => onChange(option.value) }, option.icon || null, prodiCrmH("span", null, option.label))));
}

async function prodiCrmSave(object, id, change) {
  try {
    const { batch } = await prodiCrm("update", object, id, change);
    Ne(x("Saved"), { undo: () => prodiCrm("undo", batch).catch((error) => Ne(error.message)) });
  } catch (error) {
    Ne(error.message);
  }
}
async function prodiCrmCompanyId(choice) {
  if (!choice) return "";
  if (choice.id) return choice.id;
  const company = await prodiCrm("create", "companies", { name: choice.create });
  return company.id;
}

// ------------------------------------------------------------------------------------------------ The page

function prodiCrmView() {
  const nav = prodiCrmUseNav();
  const profile = et().settings;
  L.useEffect(() => { if (prodiCrmAvailable() && profile.profileName) prodiCrm("setProfile", profile.profileName, profile.profileEmail || "").catch(() => {}); }, [profile.profileName, profile.profileEmail]);
  if (!prodiCrmAvailable())
    return prodiCrmH("main", { className: "sheet crm-page" }, prodiCrmH("div", { className: "sheet-scroll" }, prodiCrmH("div", { className: "crm-wrap" }, prodiCrmH("p", { className: "crm-empty" }, x("The CRM works in the Mac app.")))));
  const record = nav.record;
  return prodiCrmH("main", { className: "sheet crm-page", "aria-labelledby": "viewTitle" },
    prodiCrmH("div", { className: "sheet-scroll" },
      record && record.type === "setup" ? prodiCrmH(prodiCrmSetup, null) : record ? prodiCrmH(prodiCrmRecord, { key: record.type + record.id, type: record.type, id: record.id }) : prodiCrmH(prodiCrmHome, { tab: nav.tab })),
    nav.create ? prodiCrmH(prodiCrmCreate, { key: nav.create.type, ...nav.create }) : null,
    nav.sheet && nav.sheet.kind === "import" ? prodiCrmH(prodiCrmImport, { key: "import" + nav.sheet.object, object: nav.sheet.object }) : null,
    nav.sheet && nav.sheet.kind === "duplicates" ? prodiCrmH(prodiCrmDuplicates, { key: "dup" + nav.sheet.object, object: nav.sheet.object }) : null);
}

function prodiCrmHome({ tab }) {
  const documentState = et();
  const overview = prodiCrmQuery("overview", []);
  const data = overview.data;
  const followUps = prodiCrmFollowUps(documentState, !1);
  const today = ve();
  const late = followUps.filter((task) => task.date && task.date <= today).length;
  const tabs = [
    { value: "overview", label: x("Overview") },
    { value: "contacts", label: x("Contacts") },
    { value: "companies", label: x("Companies") },
    { value: "deals", label: x("Deals") },
    { value: "follow-ups", label: followUps.length ? x("Follow-ups") + " " + followUps.length : x("Follow-ups") },
  ];
  const parts = data ? [data.contacts ? prodiCrmCount(data.contacts, "1 contact", "{count} contacts") : "", data.companies ? prodiCrmCount(data.companies, "1 company", "{count} companies") : "", data.open_deals ? (data.open_deals === 1 ? x("1 open deal worth {amount}", { amount: prodiCrmMoney(data.open_amount, data.currency) }) : x("{count} open deals worth {amount}", { count: data.open_deals, amount: prodiCrmMoney(data.open_amount, data.currency) })) : ""].filter(Boolean) : [];
  const create = { overview: ["contact", x("New contact")], contacts: ["contact", x("New contact")], companies: ["company", x("New company")], deals: ["deal", x("New deal")] }[tab];
  return prodiCrmH("div", { className: "crm-wrap" },
    prodiCrmH("header", { className: "sheet-header crm-header" },
      prodiCrmH("div", { className: "sheet-heading" },
        prodiCrmH("h1", { id: "viewTitle", className: "title-display" }, x("CRM")),
        prodiCrmH("p", { className: "subtitle" }, parts.length ? parts.join(prodiCrmSep()) : x("The people you sell to, their companies and your deals"))),
      prodiCrmH("div", { className: "toolbar crm-actions" },
        prodiCrmH("button", { type: "button", className: "tv-action bordered crm-square", title: x("CRM settings"), "aria-label": x("CRM settings"), onClick: () => Et("settings", { settingsTab: "CRM", customizeSection: null }) }, prodiCrmIcon("gear", 15)),
        prodiAgentsReady() ? prodiCrmH("button", { type: "button", className: "crm-pf-spark", title: x("Ask Spark"), "aria-label": x("Ask Spark"), onClick: () => prodiAskSpark("") }, prodiSparkIcon(18)) : null,
        create ? prodiCrmH("button", { type: "button", className: "tb-primary", onClick: () => prodiCrmGo({ create: { type: create[0] } }) }, prodiIcon("plus", 15), prodiCrmH("span", null, create[1])) : null)),
    late ? prodiCrmH("button", { type: "button", className: "crm-notice", onClick: () => prodiCrmGo({ tab: "follow-ups" }) }, prodiCrmIcon("task", 15), prodiCrmH("span", null, late === 1 ? x("1 follow-up is due") : x("{count} follow-ups are due", { count: late }))) : null,
    prodiCrmH("nav", { className: "ag31-tabs crm-tabs", role: "tablist", "aria-label": x("CRM") },
      tabs.map((item) => prodiCrmH("button", { key: item.value, type: "button", role: "tab", "aria-selected": tab === item.value, className: tab === item.value ? "on" : "", onClick: () => prodiCrmGo({ tab: item.value }) }, item.label))),
    tab === "overview" ? prodiCrmH(prodiCrmOverview, null) : tab === "companies" ? prodiCrmH(prodiCrmIndex, { key: "companies", object: "companies" }) : tab === "deals" ? prodiCrmH(prodiCrmDeals, null) : tab === "follow-ups" ? prodiCrmH(prodiCrmFollowUpList, { tasks: followUps }) : prodiCrmH(prodiCrmIndex, { key: "contacts", object: "contacts" }));
}

// A table of records. Rows open the record; the full value of a cut cell shows on hover and on the record.
function prodiCrmTable({ columns, rows, onOpen, sort, onSort, selection }) {
  return prodiCrmH("div", { className: "crm-table-wrap" },
    prodiCrmH("table", { className: "crm-table", style: { "--crm-min": columns.reduce((total, column) => total + (column.width || 170), selection ? 44 : 0) + "px" } },
      prodiCrmH("thead", null, prodiCrmH("tr", null, selection ? prodiCrmH("th", { className: "crm-select-cell" }, prodiCrmH("button", { type: "button", className: "crm-check" + (selection.ids.size && selection.ids.size === rows.length ? " on" : ""), role: "checkbox", "aria-checked": selection.ids.size === rows.length, "aria-label": x("Select all"), onClick: selection.toggleAll }, selection.ids.size && selection.ids.size === rows.length ? prodiIcon("check", 12) : null)) : null, columns.map((column) => prodiCrmH("th", { key: column.key, style: column.width ? { width: column.width } : void 0, className: column.align === "end" ? "end" : "" },
        column.sort && onSort ? prodiCrmH("button", { type: "button", className: "crm-sort" + (sort && sort.key === column.sort ? " on" : ""), onClick: () => onSort({ key: column.sort, direction: sort && sort.key === column.sort && sort.direction === "asc" ? "desc" : "asc" }) }, column.label, sort && sort.key === column.sort ? prodiCrmH("span", { className: "crm-sort-mark" + (sort.direction === "asc" ? " asc" : "") }, prodiIcon("chevronDown", 12)) : null) : column.label)))),
      prodiCrmH("tbody", null, rows.map((row) => prodiCrmH("tr", { key: row.id, tabIndex: 0, className: selection && selection.ids.has(row.id) ? "picked" : "", onClick: () => onOpen(row), onKeyDown: (event) => { if (event.key === "Enter") onOpen(row); } },
        selection ? prodiCrmH("td", { className: "crm-select-cell", onClick: (event) => event.stopPropagation() }, prodiCrmH("button", { type: "button", className: "crm-check" + (selection.ids.has(row.id) ? " on" : ""), role: "checkbox", "aria-checked": selection.ids.has(row.id), "aria-label": x("Select {name}", { name: prodiCrmName(row) }), onClick: () => selection.toggle(row.id) }, selection.ids.has(row.id) ? prodiIcon("check", 12) : null)) : null,
        columns.map((column) => { const value = column.render(row); return prodiCrmH("td", { key: column.key, className: column.align === "end" ? "end" : "", title: typeof value === "string" ? value : void 0 }, value || prodiCrmH("span", { className: "crm-none" }, "")); }))))));
}

function prodiCrmSearchBox({ value, onChange, placeholder }) {
  return prodiCrmH("label", { className: "crm-search" }, prodiIcon("search", 15), prodiCrmH("input", { value, placeholder, onChange: (event) => onChange(event.target.value), "aria-label": placeholder }));
}

function prodiCrmStoredMode() {
  try {
    const mode = localStorage.getItem("prodi.crm.deals");
    return mode === "table" || mode === "forecast" ? mode : "board";
  } catch {
    return "board";
  }
}
function prodiCrmDeals() {
  const state = prodiCrmQuery("state", []);
  const nav = prodiCrmUseNav();
  const [mode, setModeState] = L.useState(prodiCrmStoredMode);
  const [pipelineId, setPipeline] = L.useState(null);
  const setMode = (value) => { setModeState(value); try { localStorage.setItem("prodi.crm.deals", value); } catch {} };
  L.useEffect(() => { if (nav.dealMode) { setMode(nav.dealMode); prodiCrmGo({ dealMode: null }); } }, [nav.dealMode]);
  const pipelines = state.data ? state.data.pipelines : [];
  const pipeline = pipelines.find((item) => item.id === pipelineId) || pipelines[0];
  const list = prodiCrmQuery("list", ["deals", { pipeline_id: pipeline ? pipeline.id : void 0, sort: { key: "close_date", direction: "asc" }, limit: 2000 }], [pipeline ? pipeline.id : "", mode]);
  const currency = state.data ? state.data.currency : "USD";
  const rows = list.data ? list.data.rows : [];
  const lead = [
    prodiCrmH(prodiCrmSegments, { key: "mode", value: mode, onChange: setMode, label: x("Show deals as"), options: [{ value: "board", label: x("Board") }, { value: "table", label: x("Table") }, { value: "forecast", label: x("Forecast") }] }),
    pipelines.length > 1 ? prodiCrmH(prodiCrmPick, { key: "pipe", value: pipeline && pipeline.id, onChange: setPipeline, label: x("Pipeline"), options: pipelines.map((item) => ({ value: item.id, label: item.name })) }) : null,
  ];
  if (!pipeline) return null;
  if (mode === "table") return prodiCrmH(prodiCrmIndex, { object: "deals", pipelineId: pipeline.id, lead });
  return prodiCrmH(L.Fragment, null,
    prodiCrmH("div", { className: "crm-tools" }, lead),
    mode === "forecast" ? prodiCrmH(prodiCrmForecast, { pipelineId: pipeline.id }) : rows.length ? prodiCrmH(prodiCrmBoard, { pipeline, rows, currency, staleDays: state.data ? state.data.stale_days : 14 }) : list.loading ? null : prodiCrmH("p", { className: "crm-empty" }, x("No deals yet. Add one when someone is ready to talk about buying.")));
}

// The pipeline as columns. Drag a card to another stage; the stage totals are the sum of the amounts in it.
function prodiCrmBoard({ pipeline, rows, currency, staleDays }) {
  const [over, setOver] = L.useState(null);
  const today = ve();
  const move = async (dealId, stageId) => {
    setOver(null);
    const deal = rows.find((row) => row.id === dealId);
    if (!deal || deal.stage_id === stageId) return;
    await prodiCrmSave("deals", dealId, { stage_id: stageId });
  };
  return prodiCrmH("div", { className: "crm-board" }, pipeline.stages.map((stage) => {
    const cards = rows.filter((row) => row.stage_id === stage.id);
    const total = cards.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
    const weighted = stage.kind === "open" ? total * stage.probability / 100 : 0;
    return prodiCrmH("section", { key: stage.id, className: "crm-column" + (over === stage.id ? " over" : "") + (stage.kind !== "open" ? " closed" : ""),
      onDragOver: (event) => { event.preventDefault(); setOver(stage.id); }, onDragLeave: () => setOver((current) => (current === stage.id ? null : current)),
      onDrop: (event) => { event.preventDefault(); move(event.dataTransfer.getData("text/crm-deal"), stage.id); } },
      prodiCrmH("header", { className: "crm-column-head" },
        prodiCrmH("span", { className: "crm-column-name" }, x(stage.name)),
        prodiCrmH("span", { className: "crm-column-meta" }, cards.length ? prodiCrmCount(cards.length, "1 deal", "{count} deals") + (total ? ", " + prodiCrmMoney(total, currency) : "") : x("No deals")),
        weighted && stage.probability < 100 ? prodiCrmH("span", { className: "crm-column-meta" }, x("Weighted {amount}", { amount: prodiCrmMoney(weighted, currency) })) : null),
      cards.map((row) => prodiCrmH("button", { key: row.id, type: "button", className: "crm-card", draggable: !0, onDragStart: (event) => { event.dataTransfer.setData("text/crm-deal", row.id); event.dataTransfer.effectAllowed = "move"; }, onClick: () => prodiCrmGo({ record: { type: "deal", id: row.id } }) },
        prodiCrmH("span", { className: "crm-card-name" }, row.name),
        row.company_name ? prodiCrmH("span", { className: "crm-card-line" }, row.company_name) : null,
        prodiCrmH("span", { className: "crm-card-foot" },
          prodiCrmH("span", { className: "crm-card-amount" }, prodiCrmMoney(row.amount, row.currency)),
          row.close_date ? prodiCrmH("span", { className: "crm-card-date" + (stage.kind === "open" && row.close_date < today ? " late" : "") }, prodiCrmDay(row.close_date)) : null),
        stage.kind === "open" && row.last_touch && prodiCrmAgo(row.last_touch) >= (staleDays || 14) ? prodiCrmH("span", { className: "crm-card-quiet" }, x("Quiet for {count} days", { count: prodiCrmAgo(row.last_touch) })) : null)));
  }));
}

function prodiCrmFollowUpList({ tasks }) {
  if (!tasks.length) return prodiCrmH("p", { className: "crm-empty" }, x("No follow-ups. Set one on a contact, company or deal and it shows here and in Today."));
  const today = ve();
  const groups = [
    [x("Overdue"), tasks.filter((task) => task.date && task.date < today)],
    [x("Today"), tasks.filter((task) => task.date === today)],
    [x("Coming up"), tasks.filter((task) => !task.date || task.date > today)],
  ].filter(([, items]) => items.length);
  return prodiCrmH("div", { className: "crm-follow-groups" }, groups.map(([title, items]) => prodiCrmH("section", { key: title, className: "crm-section" },
    prodiCrmH("h2", { className: "crm-section-title" }, title),
    prodiCrmH("div", { className: "crm-list" }, items.map((task) => prodiCrmH(prodiCrmTaskRow, { key: task.id, task, showRecord: !0 }))))));
}

function prodiCrmTaskRow({ task, showRecord }) {
  const today = ve();
  return prodiCrmH("div", { className: "crm-row crm-task" + (task.done ? " done" : "") },
    prodiCrmH("button", { type: "button", className: "crm-check" + (task.done ? " on" : ""), role: "checkbox", "aria-checked": !!task.done, "aria-label": task.done ? x("Mark as not done") : x("Mark as done"), onClick: () => fp(task.id, !task.done) }, task.done ? prodiIcon("check", 12) : null),
    prodiCrmH("button", { type: "button", className: "crm-row-main", onClick: () => xe({ openTaskId: task.id }) },
      prodiCrmH("span", { className: "crm-row-title" }, Yt(task.title)),
      showRecord && task.crm ? prodiCrmH("span", { className: "crm-row-hint" }, task.crm.name) : null),
    task.date ? prodiCrmH("span", { className: "crm-row-date" + (!task.done && task.date < today ? " late" : "") }, prodiCrmDay(task.date)) : null,
    showRecord && task.crm ? prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Open {name}", { name: task.crm.name }), title: x("Open {name}", { name: task.crm.name }), onClick: () => prodiCrmGo({ record: { type: task.crm.type, id: task.crm.id } }) }, prodiCrmIcon(task.crm.type, 15)) : null);
}

// ------------------------------------------------------------------------------------------------ Create

function prodiCrmCreate({ type, company, contact, prefill, attachDeal, returnTo }) {
  const state = prodiCrmQuery("state", []);
  const [values, setValues] = L.useState(prefill || {});
  const [companyChoice, setCompany] = L.useState(company || null);
  const [contactChoice, setContact] = L.useState(contact || null);
  const [error, setError] = L.useState("");
  const [busy, setBusy] = L.useState(!1);
  const panel = L.useRef(null);
  const close = () => prodiCrmGo({ create: null });
  prodiCrmUseAway(!0, panel, close);
  const set = (key) => (value) => setValues((old) => ({ ...old, [key]: value }));
  const fields = state.data ? state.data.fields[prodiCrmPlural[type]] : [];
  const field = (key) => fields.find((item) => item.key === key);
  const pipeline = state.data ? state.data.pipelines[0] : null;
  const text = (key, label, extra) => prodiCrmH("label", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, label), prodiCrmH("input", { className: "crm-input", value: values[key] || "", onChange: (event) => set(key)(event.target.value), ...(extra || {}) }));
  const pick = (key, label) => field(key) ? prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, label), prodiCrmH(prodiCrmPick, { wide: !0, value: values[key] || null, onChange: set(key), label, placeholder: x("Choose"), options: field(key).options.map((option) => ({ value: option.value, label: x("crm@@" + option.label) })) })) : null;
  const titles = { contact: x("New contact"), company: x("New company"), deal: x("New deal") };
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(!0);
    setError("");
    try {
      const input = { ...values };
      if (type !== "company") input.company_id = await prodiCrmCompanyId(companyChoice) || void 0;
      const record = await prodiCrm("create", prodiCrmPlural[type], input);
      if (type === "deal" && contactChoice && contactChoice.id) await prodiCrm("associate", record.id, contactChoice.id, null);
      if (type === "contact" && attachDeal) await prodiCrm("associate", attachDeal, record.id, null);
      prodiCrmGo({ create: null, record: attachDeal ? { type: "deal", id: attachDeal } : returnTo || { type, id: record.id } });
    } catch (failure) {
      setError(failure.message);
      setBusy(!1);
    }
  };
  return prodiCrmH("div", { className: "crm-sheet-backdrop" },
    prodiCrmH("form", { className: "crm-layer crm-sheet", ref: panel, onSubmit: submit, noValidate: !0, role: "dialog", "aria-label": titles[type] },
      prodiCrmH("header", { className: "crm-sheet-head" }, prodiCrmH("h2", null, titles[type]), prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Close"), onClick: close }, prodiIcon("close", 16))),
      prodiCrmH("div", { className: "crm-sheet-body" },
        type === "contact" ? prodiCrmH(L.Fragment, null,
          prodiCrmH("div", { className: "crm-form-pair" }, text("first_name", x("First name"), { autoFocus: !0 }), text("last_name", x("Last name"))),
          text("email", x("Email"), { type: "email", inputMode: "email" }), prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Phone")), prodiCrmH(prodiCrmPhoneField, { value: values.phone || "", onChange: set("phone"), country: values.country })), text("job_title", x("Job title")),
          prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Company")), prodiCrmH(prodiCrmFind, { type: "company", value: companyChoice, onChange: setCompany, allowNew: !0, placeholder: x("Find or add a company") })),
          pick("relationship", x("Who they are")), pick("source", x("Where we met")), text("met_detail", x("Met at"), { placeholder: x("Event, place or person") }), pick("lifecycle_stage", x("Lifecycle stage")), prodiCrmH("div", { className: "crm-form-pair" }, prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Country")), prodiCrmH(prodiCrmCountryField, { wide: !0, value: values.country || "", onChange: set("country"), label: x("Country") })), prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("City")), prodiCrmH(prodiCrmCityField, { wide: !0, country: values.country, value: values.city || "", onChange: set("city"), label: x("City") })))) : null,
        type === "company" ? prodiCrmH(L.Fragment, null,
          text("name", x("Name"), { autoFocus: !0 }), text("domain", x("Website"), { placeholder: "example.com" }), prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Type")), prodiCrmH(prodiCrmTypeField, { wide: !0, value: values.company_type || "", onChange: set("company_type"), label: x("Type") })), prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Industry")), prodiCrmH(prodiCrmIndustryField, { wide: !0, value: values.industry || "", onChange: set("industry"), label: x("Industry") })), pick("size", x("Employees")), text("linkedin", x("LinkedIn"), { placeholder: "linkedin.com/company/example" }), prodiCrmH("div", { className: "crm-form-pair" }, prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Country")), prodiCrmH(prodiCrmCountryField, { wide: !0, value: values.country || "", onChange: set("country"), label: x("Country") })), prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("City")), prodiCrmH(prodiCrmCityField, { wide: !0, country: values.country, value: values.city || "", onChange: set("city"), label: x("City") }))), prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Phone")), prodiCrmH(prodiCrmPhoneField, { value: values.phone || "", onChange: set("phone"), country: values.country }))) : null,
        type === "deal" ? prodiCrmH(L.Fragment, null,
          text("name", x("Name"), { autoFocus: !0 }),
          prodiCrmH("div", { className: "crm-form-pair" }, text("amount", x("Amount"), { inputMode: "decimal" }), prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Close date")), prodiCrmH(prodiCrmDate, { value: values.close_date || null, onChange: set("close_date"), label: x("Close date") }))),
          pipeline ? prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Stage")), prodiCrmH(prodiCrmPick, { wide: !0, value: values.stage_id || (pipeline.stages.find((stage) => stage.kind === "open") || {}).id, onChange: set("stage_id"), label: x("Stage"), options: pipeline.stages.map((stage) => ({ value: stage.id, label: stage.name })) })) : null,
          prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Company")), prodiCrmH(prodiCrmFind, { type: "company", value: companyChoice, onChange: setCompany, allowNew: !0, placeholder: x("Find or add a company") })),
          prodiCrmH("div", { className: "crm-form-row" }, prodiCrmH("span", { className: "crm-form-label" }, x("Contact")), prodiCrmH(prodiCrmFind, { type: "contact", value: contactChoice, onChange: setContact, placeholder: x("Find a contact") }))) : null,
        error ? prodiCrmH("p", { className: "crm-error" }, error) : null),
      prodiCrmH("footer", { className: "crm-sheet-foot" },
        prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: close }, x("Cancel")),
        prodiCrmH("button", { type: "submit", className: "tb-primary", disabled: busy }, titles[type]))));
}

// ------------------------------------------------------------------------------------------------ A record

function prodiCrmRecord({ type, id }) {
  const [sure, setSure] = L.useState(!1);
  const [tab, setTab] = L.useState("details");
  const [timelineView, setTimelineView] = L.useState("activity");
  const state = prodiCrmQuery("state", []);
  const result = prodiCrmQuery("get", [type, id], [type, id]);
  const documentState = et();
  const record = result.data;
  L.useEffect(() => {
    if (record) prodiCrmCurrent = { type, id, name: record.display_name };
    return () => { prodiCrmCurrent = null; };
  }, [record && record.display_name]);
  L.useEffect(() => { setTab("details"); setTimelineView("activity"); }, [id]);
  const back = { contact: x("Contacts"), company: x("Companies"), deal: x("Deals") }[type];
  const goBack = () => prodiCrmGo({ record: null, tab: prodiCrmPlural[type] });
  if (!record) return prodiCrmH("div", { className: "crm-wrap" }, prodiCrmH("button", { type: "button", className: "crm-back", onClick: goBack }, prodiCrmIcon("back", 16), prodiCrmH("span", null, back)), result.error ? prodiCrmH("p", { className: "crm-error" }, result.error) : null);
  const info = state.data;
  const tasks = documentState.tasks.filter((task) => task.crm && task.crm.id === id).sort((a, b) => Number(!!a.done) - Number(!!b.done) || String(a.date || "9999").localeCompare(String(b.date || "9999")));
  const spark = prodiAgentsReady();
  const company = (type === "contact" || type === "deal") && record.company_id ? { id: record.company_id, name: record.company_name || (record.company && record.company.name) } : null;
  const remove = async () => {
    try {
      await prodiCrm("archive", prodiCrmPlural[type], id);
      goBack();
      Ne(x("Deleted {name}", { name: record.display_name }), { undo: () => prodiCrm("restore", prodiCrmPlural[type], id).then(() => prodiCrmGo({ record: { type, id } })) });
    } catch (error) {
      Ne(error.message);
    }
  };
  // Who they are, in one line: title at company, or industry, or the deal's pipeline.
  const role = type === "contact" ? record.job_title : type === "company" ? [record.company_type, record.industry].filter(Boolean).map((text) => x(text)).join(prodiCrmSep()) : record.pipeline_name;
  const connections = (record.deals || []).length + (record.contacts || []).length + (company ? 1 : 0) + tasks.filter((task) => !task.done).length + (record.links || []).length;
  const activityCount = (record.activities || []).length;
  // Details first, Timeline last. The field history (with Undo) is a filter inside the Timeline, so nothing is lost.
  const tabs = [
    { value: "details", label: type === "company" ? x("Company info") : type === "contact" ? x("Contact info") : x("Details") },
    { value: "connections", label: x("crm@@Connections"), count: connections },
    { value: "timeline", label: x("Timeline"), count: activityCount },
  ];
  return prodiCrmH("div", { className: "crm-wrap crm-record-wrap crm-pf" },
    prodiCrmH("button", { type: "button", className: "crm-back", onClick: goBack }, prodiCrmIcon("back", 16), prodiCrmH("span", null, back)),
    record.archived_at ? prodiCrmH("div", { className: "crm-notice static" }, prodiCrmH("span", null, x("This was deleted. It stays in Recently deleted for 30 days, then it is gone.")), prodiCrmH("span", { className: "crm-inline" }, prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => prodiCrm("restore", prodiCrmPlural[type], id).catch((error) => Ne(error.message)) }, x("Restore")), prodiCrmH("button", { type: "button", className: "crm-text-button danger", onClick: async () => { if (!sure) { setSure(!0); return; } try { await prodiCrm("purge", prodiCrmPlural[type], id); goBack(); Ne(x("Deleted for good")); } catch (error) { Ne(error.message); } } }, sure ? x("Click again to delete for good") : x("Delete forever")))) : null,
    prodiCrmH("header", { className: "crm-pf-hero" },
      type !== "deal" ? prodiCrmH(prodiCrmPhotoPicker, { type, record, size: 88 }) : prodiCrmH("span", { className: "crm-pf-mark", "aria-hidden": "true" }, prodiCrmIcon("deal", 34)),
      prodiCrmH("div", { className: "crm-pf-who" },
        prodiCrmH("div", { className: "crm-pf-nameline" },
          prodiCrmH("h1", { id: "viewTitle", className: "title-display crm-pf-name", dir: "auto" }, record.display_name),
          spark ? prodiCrmH("button", { type: "button", className: "crm-pf-spark", title: x("Ask Spark"), "aria-label": x("Ask Spark"), onClick: () => prodiSparkDockOpen("", !1) }, prodiSparkIcon(18)) : null),
        role || (company && company.name) ? prodiCrmH("p", { className: "crm-pf-role" },
          role ? prodiCrmH("span", { dir: "auto" }, role) : null,
          role && company && company.name ? prodiCrmH("span", { className: "crm-pf-at" }, x("at")) : null,
          company && company.name ? prodiCrmH("button", { type: "button", className: "crm-pf-company", onClick: () => prodiCrmGo({ record: { type: "company", id: company.id } }) }, company.name) : null) : null,
        info ? prodiCrmH("div", { className: "crm-chips" }, ...prodiCrmRecordChips(type, record, info)) : null,
        prodiCrmH(prodiCrmReach, { type, record }))),
    info ? prodiCrmH(prodiCrmPulse, { type, record, info, tasks, onTab: setTab }) : null,
    type === "deal" ? prodiCrmH(prodiCrmPath, { record }) : null,
    prodiCrmH("nav", { className: "crm-pf-tabs", role: "tablist", "aria-label": record.display_name },
      tabs.map((item) => prodiCrmH("button", { key: item.value, type: "button", role: "tab", "aria-selected": tab === item.value, className: "crm-pf-tab" + (tab === item.value ? " on" : ""), onClick: () => setTab(item.value) },
        prodiCrmH("span", null, item.label), item.count ? prodiCrmH("span", { className: "crm-pf-count" }, item.count) : null))),
    tab === "timeline" ? prodiCrmH("section", { className: "crm-pf-timeline" },
      prodiCrmH("div", { className: "crm-timeline-head" }, prodiCrmH(prodiCrmSegments, { value: timelineView, onChange: setTimelineView, label: x("Timeline"), options: [{ value: "activity", label: x("Activity") }, { value: "changes", label: x("Changes") }] })),
      timelineView === "activity" ? prodiCrmH(prodiCrmComposer, { type, id }) : null,
      prodiCrmH(prodiCrmTimeline, { record, type, only: timelineView })) : null,
    tab === "details" ? prodiCrmH("section", { className: "crm-pf-details" },
      info ? prodiCrmH(prodiCrmProperties, { type, record, info }) : null,
      record.archived_at ? null : prodiCrmH("div", { className: "crm-danger" },
        prodiCrmH("button", { type: "button", className: "crm-text-button danger", onClick: remove }, { contact: x("Delete contact"), company: x("Delete company"), deal: x("Delete deal") }[type]),
        prodiCrmH("p", { className: "crm-section-hint" }, x("A deleted record waits in Recently deleted for 30 days. Restore it from there.")))) : null,
    tab === "connections" ? prodiCrmH("section", { className: "crm-pf-connections" }, prodiCrmH(prodiCrmConnections, { type, record, tasks })) : null);
}

// The ways to reach them, as the values themselves: click the email to write, the phone to call, a profile to open it.
function prodiCrmReach({ type, record }) {
  const items = [];
  const url = (value) => (/^https?:/i.test(value) ? value : "https://" + value);
  const short = (value) => String(value).replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  const profile = (value) => short(value).replace(/^[a-z.]*(linkedin|instagram|facebook)\.com\/(in\/|company\/|school\/|showcase\/|pages\/)?/i, "").replace(/^(x|twitter)\.com\//i, "@");
  if (record.email) items.push({ key: "email", icon: prodiCrmIcon("email", 14), text: record.email, href: "mailto:" + record.email });
  if (record.phone) items.push({ key: "phone", icon: prodiCrmIcon("call", 14), text: record.phone, href: "tel:" + String(record.phone).replace(/[^+\d]/g, "") });
  if (record.domain) items.push({ key: "domain", icon: prodiCrmIcon("open", 14), text: record.domain, href: url(record.domain), out: !0 });
  if (record.website && record.website !== record.domain) items.push({ key: "website", icon: prodiCrmIcon("open", 14), text: short(record.website), href: url(record.website), out: !0 });
  if (record.linkedin) items.push({ key: "linkedin", icon: prodiCrmSocialIcon("linkedin"), text: profile(record.linkedin), href: url(record.linkedin), out: !0, label: "LinkedIn" });
  if (record.x_url) items.push({ key: "x", icon: prodiCrmSocialIcon("x"), text: profile(record.x_url), href: url(record.x_url), out: !0, label: "X" });
  if (record.instagram) items.push({ key: "instagram", icon: prodiCrmSocialIcon("instagram"), text: profile(record.instagram), href: url(record.instagram), out: !0, label: "Instagram" });
  if (record.facebook) items.push({ key: "facebook", icon: prodiCrmSocialIcon("facebook"), text: profile(record.facebook), href: url(record.facebook), out: !0, label: "Facebook" });
  const place = [record.address, record.city, record.country ? prodiCrmCountryLabel(record.country) : ""].filter(Boolean).join(prodiCrmSep());
  if (place) items.push({ key: "place", icon: record.country && prodiCrmFlagOfCountry(record.country) ? prodiCrmH(prodiCrmFlag, { code: prodiCrmFlagOfCountry(record.country), height: 12 }) : null, text: place });
  if (!items.length || type === "deal") return null;
  return prodiCrmH("ul", { className: "crm-pf-reach" }, items.map((item) => prodiCrmH("li", { key: item.key },
    item.href ? prodiCrmH("a", { className: "crm-pf-reach-item", href: item.href, target: item.out ? "_blank" : void 0, rel: item.out ? "noreferrer" : void 0, title: item.label ? item.label + ": " + item.text : item.text, dir: "auto" }, item.icon, prodiCrmH("span", null, item.text))
      : prodiCrmH("span", { className: "crm-pf-reach-item static", dir: "auto" }, item.icon, prodiCrmH("span", null, item.text)))));
}

// Where things stand, read left to right: the money, the last time you were in touch, and what happens next.
function prodiCrmPulse({ type, record, info, tasks, onTab }) {
  const open = (record.deals || []).filter((deal) => !deal.stage_kind || deal.stage_kind === "open");
  const currency = open.length && open.every((deal) => (deal.currency || info.currency) === (open[0].currency || info.currency)) ? open[0].currency || info.currency : null;
  const next = tasks.find((task) => !task.done);
  const late = next && next.date && next.date < ve();
  const cells = [];
  if (type === "deal") {
    cells.push({ label: x("Amount"), value: prodiCrmMoney(record.amount, record.currency || info.currency) || x("Not set") });
    cells.push({ label: x("Close date"), value: record.close_date ? prodiCrmDay(record.close_date) : x("Not set") });
    if (!record.stage_kind || record.stage_kind === "open") cells.push({ label: x("Weighted"), value: prodiCrmMoney((Number(record.amount) || 0) * (Number(record.probability) || 0) / 100, record.currency || info.currency) });
    if (record.stage_changed_at) cells.push({ label: x("In this stage"), value: prodiCrmCount(prodiCrmAgo(record.stage_changed_at), "1 day", "{count} days") });
  } else {
    if (type === "company") cells.push({ label: x("People"), value: String((record.contacts || []).length), go: () => onTab("connections") });
    cells.push({ label: x("Open deals"), value: open.length ? (currency ? prodiCrmMoney(open.reduce((sum, deal) => sum + (Number(deal.amount) || 0), 0), currency) : String(open.length)) : x("None"), hint: open.length ? prodiCrmCount(open.length, "1 open", "{count} open") : "", go: () => onTab("connections") });
  }
  cells.push({ label: x("Last touch"), value: record.last_activity_at ? prodiCrmWhen(record.last_activity_at) : x("Nothing logged"), go: () => onTab("timeline") });
  cells.push({ label: x("Next step"), value: next ? next.title : x("None set"), hint: next && next.date ? prodiCrmDay(next.date) : "", tone: late ? "late" : next ? "" : "empty", go: () => (next ? xe({ openTaskId: next.id }) : onTab("connections")) });
  return prodiCrmH("div", { className: "crm-pf-pulse" }, cells.map((cell) => prodiCrmH(cell.go ? "button" : "div", { key: cell.label, type: cell.go ? "button" : void 0, onClick: cell.go || void 0, className: "crm-pf-cell" + (cell.go ? " go" : "") + (cell.tone ? " " + cell.tone : "") },
    prodiCrmH("span", { className: "crm-pf-cell-label" }, cell.label),
    prodiCrmH("span", { className: "crm-pf-cell-value", title: cell.value }, cell.value),
    cell.hint ? prodiCrmH("span", { className: "crm-pf-cell-hint" }, cell.hint) : null)));
}

// The deal's stages in order, as in Salesforce's path. Click one to move the deal there.
function prodiCrmPath({ record }) {
  const stages = record.stages || [];
  const index = stages.findIndex((stage) => stage.id === record.stage_id);
  return prodiCrmH("div", { className: "crm-path", role: "list", "aria-label": x("Stage") }, stages.map((stage, position) => prodiCrmH("button", {
    key: stage.id, type: "button", role: "listitem", "aria-current": stage.id === record.stage_id ? "step" : void 0,
    className: "crm-path-step" + (stage.id === record.stage_id ? " on" : "") + (position < index && stage.kind === "open" ? " past" : "") + (stage.kind === "won" ? " won" : "") + (stage.kind === "lost" ? " lost" : ""),
    onClick: () => stage.id !== record.stage_id && prodiCrmSave("deals", record.id, { stage_id: stage.id }),
  }, prodiCrmH("span", null, x(stage.name)), stage.kind === "open" ? prodiCrmH("span", { className: "crm-path-odds" }, stage.probability + "%") : null)));
}

function prodiCrmProperties({ type, record, info }) {
  const object = prodiCrmPlural[type];
  const [all, setAll] = L.useState(!1);
  const fields = info.fields[object].filter((field) => !field.hidden && !(type === "deal" && field.key === "currency") && !(field.key === "owner_id" && info.users.length < 2));
  const has = (field) => { const value = record[field.key]; return value !== null && value !== void 0 && value !== "" && !(field.type === "checkbox" && !value); };
  const always = (field) => ["first_name", "last_name", "name"].includes(field.key);
  const filled = fields.filter((field) => has(field) || always(field));
  const empty = fields.filter((field) => !filled.includes(field));
  const row = (field) => prodiCrmH(prodiCrmProperty, { key: field.key, field, record, object, info });
  // Company fields come in three groups (the company, its profile, how to reach it); other records are one list.
  const groupTitles = { main: x("Company"), profile: x("crm@@Profile"), reach: x("Contact and social"), other: x("Your own fields") };
  const grouped = fields.some((field) => field.group);
  const shownFields = all ? fields : filled;
  const body = grouped
    ? ["main", "profile", "reach", "other"].flatMap((group) => {
        const inGroup = shownFields.filter((field) => (field.group || "other") === group);
        return inGroup.length ? [prodiCrmH("h3", { key: "g" + group, className: "crm-prop-group" }, groupTitles[group]), ...inGroup.map(row)] : [];
      })
    : [...filled.map(row), ...(all ? empty.map(row) : [])];
  return prodiCrmH("div", { className: "crm-props" },
    prodiCrmH("h2", { className: "crm-section-title" }, x("Details")),
    body,
    empty.length ? prodiCrmH("button", { type: "button", className: "crm-text-button crm-more-fields", "aria-expanded": all, onClick: () => setAll(!all) }, all ? x("Hide empty fields") : prodiCrmCount(empty.length, "Show 1 empty field", "Show {count} empty fields")) : null);
}

function prodiCrmProperty({ field, record, object, info }) {
  const phoneRef = L.useRef(null);
  const [editing, setEditing] = L.useState(!1);
  const [draft, setDraft] = L.useState("");
  const value = record[field.key];
  const save = (next) => {
    setEditing(!1);
    if ((next ?? "") === (value ?? "")) return;
    prodiCrmSave(object, record.id, { [field.key]: next === null ? "" : next });
  };
  const start = () => { phoneRef.current = null; setDraft(value === null || value === void 0 ? "" : String(value)); setEditing(!0); };
  const stages = record.stages || ((info.pipelines.find((item) => item.id === record.pipeline_id) || info.pipelines[0] || {}).stages || []);
  let shown = "";
  if (field.type === "select") shown = prodiCrmOption(field, value);
  else if (field.type === "user") shown = (info.users.find((user) => user.id === value) || {}).name || "";
  else if (field.type === "company") shown = record.company_name || (record.company && record.company.name) || "";
  else if (field.type === "stage") shown = record.stage_name ? x(record.stage_name) : "";
  else if (field.key === "country") shown = prodiCrmCountryLabel(value);
  else if (field.key === "industry" || field.key === "company_type") shown = value ? x(value) : "";
  else if (field.type === "money") shown = prodiCrmMoney(value, record.currency || info.currency);
  else if (field.type === "date") shown = value ? prodiCrmDay(value) : "";
  else if (field.type === "checkbox") shown = value ? x("Yes") : x("No");
  else shown = value === null || value === void 0 ? "" : String(value);
  let editor = null;
  if (editing) {
    const done = () => setEditing(!1);
    if (field.type === "select") editor = prodiCrmH(prodiCrmPick, { wide: !0, autoOpen: !0, onDismiss: done, value, onChange: save, label: x(field.label), clear: x("Clear"), options: field.options.map((option) => ({ value: option.value, label: x("crm@@" + option.label) })) });
    else if (field.type === "user") editor = prodiCrmH(prodiCrmPick, { wide: !0, autoOpen: !0, onDismiss: done, value, onChange: save, label: x(field.label), options: info.users.map((user) => ({ value: user.id, label: user.name })) });
    else if (field.type === "stage") editor = prodiCrmH(prodiCrmPick, { wide: !0, autoOpen: !0, onDismiss: done, value, onChange: save, label: x(field.label), options: stages.map((stage) => ({ value: stage.id, label: x(stage.name) })) });
    else if (field.type === "date") editor = prodiCrmH(prodiCrmDate, { autoOpen: !0, onDismiss: done, value, onChange: save, label: x(field.label) });
    else if (field.type === "company") editor = prodiCrmH(prodiCrmFind, { type: "company", autoFocus: !0, onDismiss: done, allowNew: !0, value: value ? { id: value, name: shown } : null, onChange: async (choice) => save(choice ? await prodiCrmCompanyId(choice) : null), placeholder: x("Find or add a company") });
    else if (field.key === "phone") editor = prodiCrmH(prodiCrmPhoneField, { value, autoFocus: !0, country: record.country, onChange: (next) => { phoneRef.current = next; }, onDismiss: () => save(phoneRef.current === null ? value : (phoneRef.current || null)) });
    else if (field.key === "country") editor = prodiCrmH(prodiCrmCountryField, { wide: !0, autoOpen: !0, value: value || "", onChange: save, onDismiss: done, label: x(field.label) });
    else if (field.key === "city") editor = prodiCrmH(prodiCrmCityField, { wide: !0, autoOpen: !0, country: record.country, value: value || "", onChange: save, onDismiss: done, label: x(field.label) });
    else if (field.key === "industry") editor = prodiCrmH(prodiCrmIndustryField, { wide: !0, autoOpen: !0, value: value || "", onChange: save, onDismiss: done, label: x(field.label) });
    else if (field.key === "company_type") editor = prodiCrmH(prodiCrmTypeField, { wide: !0, autoOpen: !0, value: value || "", onChange: save, onDismiss: done, label: x(field.label) });
    else if (field.type === "checkbox") editor = null;
    else {
      const long = field.type === "long_text";
      editor = prodiCrmH(long ? "textarea" : "input", { className: "crm-input" + (long ? " tall" : ""), autoFocus: !0, value: draft, dir: "auto", onFocus: (event) => event.target.select(), onChange: (event) => setDraft(event.target.value), onBlur: () => save(draft.trim() || null),
        onKeyDown: (event) => {
          if (event.key === "Escape") { event.stopPropagation(); setEditing(!1); }
          if (event.key === "Enter" && !(long && event.shiftKey)) { event.preventDefault(); save(draft.trim() || null); }
        } });
    }
  }
  const link = !editing && value && (field.type === "email" ? "mailto:" + value : (field.type === "url" || field.type === "social") ? (/^https?:/.test(value) ? value : "https://" + value) : field.type === "domain" ? "https://" + value : null);
  const stacked = field.type === "long_text";
  const oneLine = !editing && ["email", "url", "social", "domain", "phone"].includes(field.type);
  if (oneLine && (field.type === "url" || field.type === "social") && shown) shown = shown.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  return prodiCrmH("div", { className: "crm-prop" + (editing ? " editing" : "") + (stacked ? " stacked" : "") + (oneLine ? " one-line" : "") },
    prodiCrmH("span", { className: "crm-prop-label" }, x(field.label)),
    editor || prodiCrmH("div", { className: "crm-prop-value-row" },
      field.type === "checkbox"
        ? prodiCrmH("button", { type: "button", className: "crm-check" + (value ? " on" : ""), role: "checkbox", "aria-checked": !!value, "aria-label": x(field.label), onClick: () => save(value ? 0 : 1) }, value ? prodiIcon("check", 12) : null)
        : stacked && shown ? prodiCrmH(prodiCrmLongValue, { text: shown, onEdit: start })
        : prodiCrmH("button", { type: "button", className: "crm-prop-value" + (shown ? "" : " empty"), onClick: start, dir: "auto", title: oneLine && shown ? String(value) : void 0 }, shown || x("Add")),
      link ? prodiCrmH("a", { className: "crm-icon-button", href: link, target: "_blank", rel: "noreferrer", "aria-label": x("Open"), title: x("Open") }, prodiCrmIcon("open", 14)) : null,
      field.type === "company" && value ? prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Open {name}", { name: shown }), title: x("Open {name}", { name: shown }), onClick: () => prodiCrmGo({ record: { type: "company", id: value } }) }, prodiCrmIcon("company", 14)) : null));
}

// Long text (an About, a description) shows a few lines; the rest opens on request.
function prodiCrmLongValue({ text, onEdit }) {
  const [open, setOpen] = L.useState(!1);
  const long = text.length > 260 || text.split("\n").length > 5;
  return prodiCrmH("div", { className: "crm-long" },
    prodiCrmH("button", { type: "button", className: "crm-prop-value crm-long-text" + (long && !open ? " clipped" : ""), onClick: onEdit, dir: "auto" }, text),
    long ? prodiCrmH("button", { type: "button", className: "crm-text-button crm-long-more", onClick: () => setOpen(!open) }, open ? x("Show less") : x("Show more")) : null);
}

// Log what happened, or set the next step. A follow-up becomes a Prodi task linked to this record.
function prodiCrmComposer({ type, id }) {
  const [kind, setKind] = L.useState("note");
  const [body, setBody] = L.useState("");
  const [subject, setSubject] = L.useState("");
  const [outcome, setOutcome] = L.useState("connected");
  const [due, setDue] = L.useState(() => Be(ve(), 1));
  const [busy, setBusy] = L.useState(!1);
  const [open, setOpen] = L.useState(!1);
  const kinds = [
    { value: "note", label: x("Note"), icon: prodiCrmIcon("note", 14) },
    { value: "call", label: x("Call"), icon: prodiCrmIcon("call", 14) },
    { value: "email", label: x("Email"), icon: prodiCrmIcon("email", 14) },
    { value: "meeting", label: x("Meeting"), icon: prodiCrmIcon("meeting", 14) },
    { value: "task", label: x("Follow-up"), icon: prodiCrmIcon("task", 14) },
  ];
  const buttons = { note: x("Save note"), call: x("Log call"), email: x("Log email"), meeting: x("Log meeting"), task: x("Add follow-up") };
  const placeholders = { note: x("What do you want to remember about them?"), call: x("What was said, and what happens next?"), email: x("Paste the email or sum it up"), meeting: x("Who was there, what was decided"), task: x("Notes for the task, if any") };
  const ready = kind === "task" ? subject.trim() && due : body.trim();
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(!0);
    try {
      if (kind === "task") {
        await prodiCrmRun("crm_create_follow_up", { record_type: type, record_id: id, title: subject.trim(), due_date: due, notes: body.trim() }, { source: "you" });
        Ne(x("Follow-up added for {date}", { date: prodiCrmDay(due) }));
      } else {
        const activity = await prodiCrm("addActivity", { type: kind, record_type: type, record_id: id, subject: kind === "email" || kind === "meeting" ? subject.trim() : "", body: body.trim(), outcome: kind === "call" ? outcome : null });
        Ne(x("Logged"), { undo: () => prodiCrm("deleteActivity", activity.id) });
      }
      setBody("");
      setSubject("");
      setOpen(!1);
    } catch (error) {
      Ne(error.message);
    }
    setBusy(!1);
  };
  // Closed, it is one line with the five kinds beside it; it opens on the kind you pick.
  if (!open) return prodiCrmH("div", { className: "crm-composer closed" },
    prodiCrmH("button", { type: "button", className: "crm-composer-start", onClick: () => { setKind("note"); setOpen(!0); } }, x("Write a note, or log a call, email or meeting")),
    prodiCrmH("div", { className: "crm-composer-kinds" }, kinds.map((item) => prodiCrmH("button", { key: item.value, type: "button", className: "crm-composer-kind", title: item.label, "aria-label": item.label, onClick: () => { setKind(item.value); setOpen(!0); } }, item.icon))));
  return prodiCrmH("div", { className: "crm-composer" },
    prodiCrmH(prodiCrmSegments, { value: kind, onChange: setKind, options: kinds, label: x("What to add") }),
    kind === "task" || kind === "email" || kind === "meeting" ? prodiCrmH("input", { className: "crm-input", value: subject, dir: "auto", placeholder: kind === "task" ? x("What should happen next") : kind === "email" ? x("Subject") : x("Title"), onChange: (event) => setSubject(event.target.value) }) : null,
    prodiCrmH("textarea", { className: "crm-input tall", autoFocus: kind !== "task", value: body, dir: "auto", placeholder: placeholders[kind], onChange: (event) => setBody(event.target.value), onKeyDown: (event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit(); } }),
    prodiCrmH("div", { className: "crm-composer-foot" },
      kind === "call" ? prodiCrmH(prodiCrmPick, { value: outcome, onChange: setOutcome, label: x("Outcome"), options: [{ value: "connected", label: x("crm@@Connected") }, { value: "left_voicemail", label: x("Left voicemail") }, { value: "no_answer", label: x("No answer") }, { value: "busy", label: x("Busy") }, { value: "wrong_number", label: x("Wrong number") }] }) : null,
      kind === "task" ? prodiCrmH(prodiCrmDate, { value: due, onChange: (value) => setDue(value || Be(ve(), 1)), label: x("Date") }) : null,
      prodiCrmH("span", { className: "crm-grow" }),
      prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => setOpen(!1) }, x("Cancel")),
      prodiCrmH("button", { type: "button", className: "tb-primary", disabled: !ready || busy, onClick: submit }, buttons[kind])));
}

const prodiCrmOutcomes = { connected: "Connected", left_voicemail: "Left voicemail", no_answer: "No answer", busy: "Busy", wrong_number: "Wrong number" };
function prodiCrmChangeText(change) {
  if (change.field === "photo") return x("Photo changed");
  const objectValue = (value) => (value && typeof value === "object" ? value : {});
  if (change.field === "_created") return x("Created");
  if (change.field === "_archived") return x("crm@@Archived");
  if (change.field === "_restored") return x("Restored");
  if (change.field === "_undo") return x("Undid a change");
  if (change.field === "_activity") return { note: x("Added a note"), call: x("Logged a call"), email: x("Logged an email"), meeting: x("Logged a meeting"), task: x("Added a follow-up") }[objectValue(change.after).type] || x("Logged an activity");
  if (change.field === "_link") return x("Linked {title}", { title: objectValue(change.after).title || "" });
  if (change.field === "_associated") return x("Added a contact");
  if (change.field === "_dissociated") return x("Removed a contact");
  if (change.field === "_merged") return x("Merged {name} into this record", { name: objectValue(change.after).name || "" });
  if (change.field === "_task_done") return change.after ? x("Completed a follow-up") : x("Reopened a follow-up");
  const label = x(change.label);
  const translate = (value) => (typeof value === "string" ? x(value) : String(value ?? ""));
  if (!change.before && change.before !== 0) return x("{field} set to {value}", { field: label, value: translate(change.after) });
  if (!change.after && change.after !== 0) return x("{field} cleared", { field: label });
  return x("{field}: {before} to {after}", { field: label, before: translate(change.before), after: translate(change.after) });
}

function prodiCrmTimeline({ record, type, only }) {
  const [chosen, setView] = L.useState("activity");
  const view = only || chosen;
  const activities = record.activities || [];
  const history = record.history || [];
  const notable = history.filter((change) => ["_created", "stage_id", "lifecycle_stage"].includes(change.field) && !change.undone);
  const items = [...activities.map((activity) => ({ kind: "activity", at: activity.occurred_at || activity.created_at, activity })), ...notable.map((change) => ({ kind: "change", at: change.at, change }))].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const months = [];
  for (const item of items) {
    const label = new Date(item.at).toLocaleDateString(prodiCrmLocale(), { month: "long", year: "numeric" });
    if (!months.length || months[months.length - 1].label !== label) months.push({ label, items: [] });
    months[months.length - 1].items.push(item);
  }
  const batches = [];
  for (const change of history) {
    const last = batches[batches.length - 1];
    if (last && last.batch === change.batch) last.changes.push(change);
    else batches.push({ batch: change.batch, changes: [change] });
  }
  return prodiCrmH("div", { className: "crm-timeline" },
    only ? null : prodiCrmH("div", { className: "crm-timeline-head" },
      prodiCrmH(prodiCrmSegments, { value: view, onChange: setView, label: x("Timeline"), options: [{ value: "activity", label: x("Activity") }, { value: "changes", label: x("Changes") }] })),
    view === "activity"
      ? months.length ? months.map((month) => prodiCrmH("section", { key: month.label, className: "crm-month" },
          prodiCrmH("h3", { className: "crm-month-title" }, month.label),
          month.items.map((item) => item.kind === "activity" ? prodiCrmH(prodiCrmActivity, { key: item.activity.id, activity: item.activity, type, id: record.id }) : prodiCrmH("div", { key: "c" + item.change.id, className: "crm-event small" },
            prodiCrmH("span", { className: "crm-event-icon" }, prodiCrmIcon("change", 14)),
            prodiCrmH("div", { className: "crm-event-text" }, prodiCrmH("span", { className: "crm-event-title" }, prodiCrmChangeText(item.change)), prodiCrmH("span", { className: "crm-event-meta" }, prodiCrmWhen(item.change.at) + prodiCrmSep() + prodiCrmSource(item.change)))))))
        : prodiCrmH("p", { className: "crm-empty" }, x("Nothing logged yet. Notes, calls, emails and meetings show here."))
      : prodiCrmH("div", { className: "crm-changes" }, batches.map((group) => {
          const first = group.changes[0];
          const undoable = !first.undone && first.field !== "_undo" && first.field !== "_created";
          return prodiCrmH("div", { key: group.batch, className: "crm-event small" + (first.undone ? " undone" : "") },
            prodiCrmH("span", { className: "crm-event-icon" }, prodiCrmIcon("change", 14)),
            prodiCrmH("div", { className: "crm-event-text" },
              group.changes.map((change) => prodiCrmH("span", { key: change.id, className: "crm-event-title" }, prodiCrmChangeText(change))),
              prodiCrmH("span", { className: "crm-event-meta" }, prodiCrmWhen(first.at) + prodiCrmSep() + prodiCrmSource(first) + (first.undone ? ", " + x("undone") : ""))),
            undoable ? prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => prodiCrm("undo", group.batch).then(() => Ne(x("Undone")), (error) => Ne(error.message)) }, x("Undo")) : null);
        })));
}

function prodiCrmActivity({ activity, type, id }) {
  const [open, setOpen] = L.useState(!1);
  const titles = { note: x("Note"), call: x("Call"), email: x("Email"), meeting: x("Meeting"), task: x("Follow-up") };
  const title = [activity.subject || titles[activity.type], activity.type === "call" && activity.outcome ? x(prodiCrmOutcomes[activity.outcome] || activity.outcome) : ""].filter(Boolean).join(prodiCrmSep());
  const elsewhere = (activity.records || []).filter((item) => !(item.type === type && item.id === id) && item.type !== "company");
  const body = activity.body || "";
  const long = body.length > 420 || body.split("\n").length > 7;
  const remove = async () => {
    try {
      const { removed } = await prodiCrm("deleteActivity", activity.id);
      Ne(x("Removed"), { undo: () => prodiCrm("restoreActivity", removed).catch((error) => Ne(error.message)) });
    } catch (error) {
      Ne(error.message);
    }
  };
  return prodiCrmH("article", { className: "crm-event" },
    prodiCrmH("span", { className: "crm-event-icon" }, prodiCrmIcon(activity.type, 15)),
    prodiCrmH("div", { className: "crm-event-text" },
      prodiCrmH("span", { className: "crm-event-title" }, title),
      prodiCrmH("span", { className: "crm-event-meta" }, [prodiCrmWhen(activity.occurred_at || activity.created_at), prodiCrmSource(activity), elsewhere.length ? x("also on {names}", { names: elsewhere.map((item) => item.name).join(prodiCrmSep()) }) : ""].filter(Boolean).join(prodiCrmSep())),
      body ? prodiCrmH("p", { className: "crm-event-body" + (long && !open ? " clipped" : ""), dir: "auto" }, body) : null,
      long ? prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => setOpen(!open) }, open ? x("Show less") : x("Show all")) : null),
    prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Remove"), title: x("Remove"), onClick: remove }, prodiIcon("trash", 14)));
}

// ------------------------------------------------------------------------------------------------ Setup

function prodiCrmSetup() {
  const state = prodiCrmQuery("state", []);
  const info = state.data;
  const [which, setWhich] = L.useState(null);
  const pipelines = info ? info.pipelines : [];
  const mine0 = info ? info.users.find((user) => user.id === info.me) : null;
  const current = which === "new" ? null : pipelines.find((item) => item.id === which) || pipelines[0];
  return prodiCrmH("div", { className: "crm-wrap crm-setup" },
    prodiCrmH("button", { type: "button", className: "crm-back", onClick: () => prodiCrmGo({ record: null }) }, prodiCrmIcon("back", 16), prodiCrmH("span", null, x("CRM"))),
    prodiCrmH("header", { className: "sheet-header crm-header" }, prodiCrmH("div", { className: "sheet-heading" }, prodiCrmH("h1", { id: "viewTitle", className: "title-display" }, x("CRM setup")))),
    info ? prodiCrmH(L.Fragment, null,
      prodiCrmH("div", { className: "crm-tools" },
        pipelines.length > 1 ? prodiCrmH(prodiCrmPick, { value: current ? current.id : null, onChange: setWhich, label: x("Pipeline"), placeholder: x("New pipeline"), options: pipelines.map((item) => ({ value: item.id, label: item.name })) }) : null,
        which === "new" ? null : prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: () => setWhich("new") }, prodiIcon("plus", 14), prodiCrmH("span", null, x("New pipeline")))),
      prodiCrmH(prodiCrmPipelineEditor, { key: which === "new" ? "new" : current && current.id, pipeline: current, onSaved: (id) => setWhich(id), onRemoved: () => setWhich(null), canRemove: pipelines.length > 1 }),
      prodiCrmH(prodiCrmTeam, { info }),
      prodiCrmH("section", { className: "crm-setup-section" },
        prodiCrmH("h2", { className: "crm-section-title" }, x("Money and deals")),
        prodiCrmH("div", { className: "ps-card" },
          prodiCrmH(prodiPsRow, { title: x("Currency"), hint: x("Used for new deals and for totals."), control: prodiCrmH(prodiCrmPick, { value: info.currency, onChange: (code) => prodiCrm("setCurrency", code).catch((error) => Ne(error.message)), label: x("Currency"), options: prodiCrmCurrencyOptions() }) }),
          mine0 ? prodiCrmH(prodiPsRow, { title: x("Your monthly target"), hint: x("What you aim to win each month. The Overview shows progress against it."), control: prodiCrmH("input", { className: "crm-input crm-quota-input", inputMode: "numeric", defaultValue: mine0.quota ? String(mine0.quota) : "", placeholder: x("Monthly target"), "aria-label": x("Monthly target for {name}", { name: mine0.name }), onBlur: (event) => { const value = event.target.value.replace(/[^0-9.]/g, ""); if (String(value) !== String(mine0.quota || "")) prodiCrm("updateQuota", mine0.id, value ? Number(value) : null).catch((error) => Ne(error.message)); } }) }) : null,
          prodiCrmH(prodiPsRow, { title: x("Deals go quiet after"), hint: x("An open deal with no activity or stage change for this long shows on the Overview and on the board."), control: prodiCrmH(prodiCrmPick, { value: info.stale_days, onChange: (days) => prodiCrm("setStaleDays", days).catch((error) => Ne(error.message)), label: x("Deals go quiet after"), options: [7, 14, 21, 30, 60].map((days) => ({ value: days, label: x("{count} days", { count: days }) })) }) }))),
      prodiCrmH(prodiCrmProperties2, { info })) : null);
}

function prodiCrmPipelineEditor({ pipeline, onSaved, onRemoved, canRemove, bare }) {
  const fresh = [{ name: x("Qualified"), probability: 20, kind: "open" }, { name: x("Proposal sent"), probability: 60, kind: "open" }, { name: x("Won"), probability: 100, kind: "won" }, { name: x("Lost"), probability: 0, kind: "lost" }];
  const [name, setName] = L.useState(pipeline ? pipeline.name : "");
  const [stages, setStages] = L.useState(() => (pipeline ? pipeline.stages.map((stage) => ({ ...stage })) : fresh));
  const [error, setError] = L.useState("");
  const dirty = !pipeline || name !== pipeline.name || JSON.stringify(stages.map(({ id, name, probability, kind }) => [id, name, Number(probability), kind])) !== JSON.stringify(pipeline.stages.map(({ id, name, probability, kind }) => [id, name, Number(probability), kind]));
  const change = (index, patch) => setStages((old) => old.map((stage, at) => (at === index ? { ...stage, ...patch } : stage)));
  const moveStage = (index, by) => setStages((old) => { const next = [...old]; const [item] = next.splice(index, 1); next.splice(Math.max(0, Math.min(next.length, index + by)), 0, item); return next; });
  const save = async () => {
    setError("");
    try {
      const saved = await prodiCrm("savePipeline", { id: pipeline ? pipeline.id : void 0, name, stages });
      Ne(x("Pipeline saved"));
      if (!pipeline && onSaved) onSaved(saved);
    } catch (failure) {
      setError(failure.message);
    }
  };
  return prodiCrmH("section", { className: "crm-setup-section" + (bare ? " bare" : "") },
    bare ? null : prodiCrmH("h2", { className: "crm-section-title" }, x("Deal stages")),
    prodiCrmH("input", { className: "crm-input crm-pipeline-name", value: name, placeholder: x("Pipeline name"), "aria-label": x("Pipeline name"), onChange: (event) => setName(event.target.value) }),
    bare ? null : prodiCrmH("p", { className: "crm-section-hint" }, x("The steps a deal goes through, in order. The chance is how likely a deal at that step is to close.")),
    prodiCrmH("div", { className: "ps-card crm-stage-card" }, stages.map((stage, index) => prodiCrmH("div", { key: stage.id || "new" + index, className: "crm-stage-row" },
      prodiCrmH("input", { className: "crm-input", value: stage.name, "aria-label": x("Stage name"), onChange: (event) => change(index, { name: event.target.value }) }),
      prodiCrmH("label", { className: "crm-percent" }, prodiCrmH("input", { className: "crm-input", inputMode: "numeric", value: String(stage.probability), "aria-label": x("Chance to close"), onChange: (event) => change(index, { probability: event.target.value.replace(/[^0-9]/g, "").slice(0, 3) }) }), prodiCrmH("span", null, "%")),
      prodiCrmH(prodiCrmPick, { value: stage.kind, onChange: (kind) => change(index, { kind }), label: x("Kind of stage"), options: [{ value: "open", label: x("crm@@Open") }, { value: "won", label: x("Won") }, { value: "lost", label: x("Lost") }] }),
      prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Move up"), title: x("Move up"), disabled: index === 0, onClick: () => moveStage(index, -1) }, prodiCrmH("span", { className: "crm-turn up" }, prodiIcon("chevronDown", 14))),
      prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Move down"), title: x("Move down"), disabled: index === stages.length - 1, onClick: () => moveStage(index, 1) }, prodiIcon("chevronDown", 14)),
      prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Remove stage"), title: x("Remove stage"), onClick: () => setStages((old) => old.filter((_, at) => at !== index)) }, prodiIcon("close", 13))))),
    prodiCrmH("div", { className: "crm-setup-actions" },
      prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => setStages((old) => { const next = [...old]; const firstClosed = next.findIndex((stage) => stage.kind !== "open"); next.splice(firstClosed < 0 ? next.length : firstClosed, 0, { name: x("New stage"), probability: 50, kind: "open" }); return next; }) }, x("Add stage")),
      prodiCrmH("span", { className: "crm-grow" }),
      pipeline && canRemove ? prodiCrmH("button", { type: "button", className: "crm-text-button danger", onClick: () => prodiCrm("removePipeline", pipeline.id).then(() => onRemoved && onRemoved(), (failure) => setError(failure.message)) }, x("Delete pipeline")) : null,
      dirty && pipeline ? prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: () => { setStages(pipeline.stages.map((stage) => ({ ...stage }))); setName(pipeline.name); } }, x("Cancel")) : null,
      prodiCrmH("button", { type: "button", className: "tb-primary", disabled: !dirty, onClick: save }, pipeline ? x("Save stages") : x("Create pipeline"))),
    error ? prodiCrmH("p", { className: "crm-error" }, error) : null);
}

function prodiCrmTeam({ info }) {
  const [name, setName] = L.useState("");
  const [email, setEmail] = L.useState("");
  const settings = et().settings;
  const add = async (event) => {
    event.preventDefault();
    try {
      await prodiCrm("addUser", { name, email });
      setName("");
      setEmail("");
    } catch (error) {
      Ne(error.message);
    }
  };
  const mine = info.users.find((user) => user.id === info.me);
  const others = info.users.filter((user) => user.id !== info.me);
  return prodiCrmH("section", { className: "crm-setup-section" },
    prodiCrmH("h2", { className: "crm-section-title" }, x("People who own records")),
    prodiCrmH("p", { className: "crm-section-hint" }, x("You are the owner of everything you add. Add a teammate to give them contacts, companies and deals; their name then shows as Owner. Everyone uses this Mac.")),
    prodiCrmH("div", { className: "ps-card" },
      prodiCrmH(prodiPsRow, { key: "me", title: (settings.profileName || (mine && mine.name) || x("You")) + " (" + x("you") + ")", hint: x("From your Prodi profile"), control: prodiCrmH("button", { type: "button", className: "tv-action bordered", onClick: () => Et("settings", { settingsTab: "Profile", customizeSection: null }) }, x("Edit profile")) }),
      others.map((user) => prodiCrmH(prodiPsRow, {
        key: user.id,
        title: user.name,
        hint: user.email || "",
        control: prodiCrmH("div", { className: "crm-inline" }, prodiCrmH("input", { className: "crm-input crm-quota-input", inputMode: "numeric", defaultValue: user.quota ? String(user.quota) : "", placeholder: x("Monthly target"), "aria-label": x("Monthly target for {name}", { name: user.name }), onBlur: (event) => { const value = event.target.value.replace(/[^0-9.]/g, ""); if (String(value) !== String(user.quota || "")) prodiCrm("updateQuota", user.id, value ? Number(value) : null).catch((error) => Ne(error.message)); } }), prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Remove {name}", { name: user.name }), title: x("Remove {name}", { name: user.name }), onClick: () => prodiCrm("removeUser", user.id, info.me).then(() => Ne(x("Removed {name}. Their records are now yours.", { name: user.name })), (error) => Ne(error.message)) }, prodiIcon("close", 13))),
      }))),
    prodiCrmH("form", { className: "crm-setup-actions", onSubmit: add },
      prodiCrmH("input", { className: "crm-input", value: name, placeholder: x("Name"), "aria-label": x("Name"), onChange: (event) => setName(event.target.value) }),
      prodiCrmH("input", { className: "crm-input", value: email, placeholder: x("Email"), "aria-label": x("Email"), onChange: (event) => setEmail(event.target.value) }),
      prodiCrmH("button", { type: "submit", className: "tv-action bordered", disabled: !name.trim() }, x("Add teammate"))));
}

function prodiCrmProperties2({ info, bare }) {
  const [object, setObject] = L.useState("contacts");
  const [label, setLabel] = L.useState("");
  const [kind, setKind] = L.useState("text");
  const [choices, setChoices] = L.useState("");
  const custom = info.fields[object].filter((field) => field.custom);
  const types = [["text", "Text"], ["long_text", "Long text"], ["number", "Number"], ["money", "Money"], ["date", "Date"], ["select", "Choice"], ["checkbox", "Yes or no"], ["url", "Link"], ["email", "Email"], ["phone", "Phone"]];
  const add = async (event) => {
    event.preventDefault();
    try {
      await prodiCrm("saveProperty", { object, label, type: kind, options: choices.split(",").map((item) => item.trim()).filter(Boolean) });
      setLabel("");
      setChoices("");
    } catch (error) {
      Ne(error.message);
    }
  };
  return prodiCrmH("section", { className: "crm-setup-section" + (bare ? " bare" : "") },
    bare ? null : prodiCrmH("h2", { className: "crm-section-title" }, x("Your own fields")),
    bare ? null : prodiCrmH("p", { className: "crm-section-hint" }, x("Fields you add show in About on every record of that kind, and Spark can fill them.")),
    prodiCrmH(prodiCrmSegments, { value: object, onChange: setObject, label: x("crm@@Records"), options: [{ value: "contacts", label: x("Contacts") }, { value: "companies", label: x("Companies") }, { value: "deals", label: x("Deals") }] }),
    custom.length ? prodiCrmH("div", { className: "ps-card" }, custom.map((field) => prodiCrmH(prodiPsRow, {
      key: field.key,
      title: field.label,
      hint: x((types.find(([value]) => value === field.type) || [0, field.type])[1]) + (field.options && field.options.length ? ": " + field.options.map((option) => option.label).join(prodiCrmSep()) : ""),
      control: prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Remove {name}", { name: field.label }), title: x("Remove {name}", { name: field.label }), onClick: () => prodiCrm("removeProperty", field.id).catch((error) => Ne(error.message)) }, prodiIcon("close", 13)),
    }))) : null,
    prodiCrmH("form", { className: "crm-setup-actions", onSubmit: add },
      prodiCrmH("input", { className: "crm-input", value: label, placeholder: x("Field name"), "aria-label": x("Field name"), onChange: (event) => setLabel(event.target.value) }),
      prodiCrmH(prodiCrmPick, { value: kind, onChange: setKind, label: x("Kind of field"), options: types.map(([value, text]) => ({ value, label: x(text) })) }),
      kind === "select" ? prodiCrmH("input", { className: "crm-input", value: choices, placeholder: x("Choices, separated by commas"), "aria-label": x("Choices"), onChange: (event) => setChoices(event.target.value) }) : null,
      prodiCrmH("button", { type: "submit", className: "tv-action bordered", disabled: !label.trim() }, x("Add field"))));
}
