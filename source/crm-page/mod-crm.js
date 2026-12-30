// ================================================================================================ CRM 1.2 round 4
// Company type picker, social icons, and the Connections tab: every record shows the records it belongs to and lets you add
// to them in place (a person to a company, a deal to a person, a follow-up to anything). Uses the helpers of crm-ui.js.

// What kind of company it is. A suggestion list, searched as you type in every language; your own words are kept as typed.
const prodiCrmCompanyTypes = ["Prospect", "Customer", "Partner", "Reseller", "Distributor", "Vendor or supplier", "Investor", "Competitor", "Startup", "Small business", "Enterprise", "Agency", "Consultancy", "Manufacturer", "Non-profit", "Government", "School or university", "Media", "Franchise", "Freelancer"];
function prodiCrmTypeField(props) {
  return prodiCrmH(prodiCrmCombo, { ...props, labelOf: (item) => x(item), searchOf: (item) => x(item) + " " + item, options: prodiCrmCompanyTypes, strict: false, placeholder: props.placeholder || x("Start typing a type") });
}

const prodiCrmSocialPaths = {
  linkedin: "M6.5 3.5h11a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3zM8 10.5v6M8 7.7v.1M12 16.5v-6M12 13c0-1.8 1-2.5 2.2-2.5s2 .8 2 2.5v3.5",
  x: "M5 4.5l14 15M19 4.5L5 19.5",
  instagram: "M7 3.5h10A3.5 3.5 0 0 1 20.5 7v10a3.5 3.5 0 0 1-3.5 3.5H7A3.5 3.5 0 0 1 3.5 17V7A3.5 3.5 0 0 1 7 3.5zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM17 7.3v.1",
  facebook: "M14 21v-8h2.7l.5-3H14V8.5c0-1 .5-1.7 1.8-1.7h1.5V4.2A17 17 0 0 0 15 4c-2.2 0-3.7 1.3-3.7 3.8V10H8.8v3h2.5v8",
};
function prodiCrmSocialIcon(name) {
  return prodiCrmH("svg", { className: "pi", width: 14, height: 14, viewBox: "0 0 24 24", "aria-hidden": "true" }, prodiCrmH("path", { d: prodiCrmSocialPaths[name], fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" }));
}

// A search box that lists existing records as you type and, when nothing fits, offers to make a new one.
function prodiCrmQuickFind({ object, exclude, placeholder, onPick, onCreate, createLabel, onClose }) {
  const [query, setQuery] = L.useState("");
  const [rows, setRows] = L.useState([]);
  const [at, setAt] = L.useState(0);
  const box = L.useRef(null);
  prodiCrmUseAway(true, box, onClose);
  const up = prodiCrmUsePlace(true, box);
  L.useEffect(() => {
    let live = !0;
    const timer = setTimeout(() => prodiCrm("list", object, { query, limit: 12, sort: { key: "updated_at" } }).then((result) => live && setRows(result.rows), () => {}), 100);
    return () => { live = !1; clearTimeout(timer); };
  }, [query]);
  const label = (row) => (object === "contacts" ? prodiCrmName(row) : row.name);
  const hint = (row) => (object === "contacts" ? row.email || row.company_name || row.job_title || "" : [row.stage_name, row.company_name].filter(Boolean).join(prodiCrmSep()));
  const items = rows.filter((row) => !(exclude || []).includes(row.id)).slice(0, 8);
  const clean = query.trim();
  const exact = items.some((row) => label(row).replace(/[İı]/g, "i").toLowerCase() === clean.replace(/[İı]/g, "i").toLowerCase());
  const total = items.length + (clean && !exact ? 1 : 0);
  const choose = (index) => { if (index < items.length) onPick(items[index]); else if (clean) onCreate(clean); };
  return prodiCrmH("div", { className: "crm-pick wide crmx-find", ref: box },
    prodiCrmH("input", { className: "crm-input", autoFocus: !0, value: query, placeholder, "aria-label": placeholder, dir: "auto",
      onChange: (event) => { setQuery(event.target.value); setAt(0); },
      onKeyDown: (event) => {
        if (event.key === "ArrowDown") { event.preventDefault(); setAt((index) => Math.min(total - 1, index + 1)); }
        else if (event.key === "ArrowUp") { event.preventDefault(); setAt((index) => Math.max(0, index - 1)); }
        else if (event.key === "Enter") { event.preventDefault(); if (total) choose(Math.min(at, total - 1)); }
      } }),
    items.length || (clean && !exact) ? prodiCrmH("div", { className: "crm-layer crm-menu" + (up ? " up" : ""), role: "listbox" },
      items.map((row, index) => prodiCrmH("button", { key: row.id, type: "button", role: "option", className: "crm-menu-item" + (index === at ? " hot" : ""), onMouseEnter: () => setAt(index), onClick: () => onPick(row) }, prodiCrmH("span", null, label(row)), prodiCrmH("span", { className: "crm-menu-hint" }, hint(row)))),
      clean && !exact ? prodiCrmH("button", { type: "button", className: "crm-menu-item quiet" + (at === items.length ? " hot" : ""), onMouseEnter: () => setAt(items.length), onClick: () => onCreate(clean) }, prodiIcon("plus", 14), prodiCrmH("span", null, createLabel(clean))) : null) : null);
}

// One line to set the next step on a record. It becomes a Prodi task linked to the record, like the one in the Timeline.
function prodiCrmQuickFollow({ type, id }) {
  const [title, setTitle] = L.useState("");
  const [due, setDue] = L.useState(() => Be(ve(), 1));
  const [busy, setBusy] = L.useState(!1);
  const submit = async (event) => {
    event.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(!0);
    try {
      await prodiCrmRun("crm_create_follow_up", { record_type: type, record_id: id, title: title.trim(), due_date: due }, { source: "you" });
      Ne(x("Follow-up added for {date}", { date: prodiCrmDay(due) }));
      setTitle("");
    } catch (error) { Ne(error.message); }
    setBusy(!1);
  };
  return prodiCrmH("form", { className: "crmx-follow", onSubmit: submit },
    prodiCrmH("input", { className: "crm-input", value: title, dir: "auto", placeholder: x("Add a follow-up"), "aria-label": x("Add a follow-up"), onChange: (event) => setTitle(event.target.value) }),
    prodiCrmH(prodiCrmDate, { value: due, onChange: (value) => setDue(value || Be(ve(), 1)), label: x("Date") }),
    prodiCrmH("button", { type: "submit", className: "tv-action bordered", disabled: !title.trim() || busy }, x("Add follow-up")));
}

// Everything a record is connected to, with the way to add more right where you read it. Every name opens its record.
function prodiCrmConnections({ type, record, tasks }) {
  const [adding, setAdding] = L.useState(null);
  const done = () => setAdding(null);
  const companyOf = record.company || null;
  const contacts = record.contacts || [];
  const deals = record.deals || [];
  const open = (kind, id) => prodiCrmGo({ record: { type: kind, id } });
  const row = (kind, item, hint, extra) => prodiCrmH("div", { key: item.id, className: "crm-row" },
    prodiCrmH("button", { type: "button", className: "crm-row-main", onClick: () => open(kind, item.id) },
      prodiCrmH("span", { className: "crm-row-title" }, kind === "contact" ? prodiCrmName(item) : item.name),
      hint ? prodiCrmH("span", { className: "crm-row-hint" }, hint) : null),
    extra || null);
  const section = (key, title, count, children, action) => prodiCrmH("section", { key, className: "crm-side-section" },
    prodiCrmH("header", { className: "crm-side-head" }, prodiCrmH("h2", { className: "crm-section-title" }, title, count ? prodiCrmH("span", { className: "crm-pf-count crmx-count" }, count) : null), action || null),
    children);
  const add = (name, label) => prodiCrmH("button", { key: name, type: "button", className: "crm-text-button", "aria-expanded": adding === name, onClick: () => setAdding(adding === name ? null : name) }, label);
  const none = (text) => prodiCrmH("p", { className: "crm-rx-none" }, text);
  const removeIcon = (label, run) => prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": label, title: label, onClick: run }, prodiIcon("close", 13));
  const blocks = [];
  const hereCompany = type === "company" ? { id: record.id, name: record.name } : companyOf ? { id: companyOf.id, name: companyOf.name } : null;

  // The company, for a person or a deal.
  if (type !== "company") {
    blocks.push(section("company", x("Company"), 0,
      adding === "company" ? prodiCrmH(prodiCrmFind, { type: "company", autoFocus: !0, allowNew: !0, value: companyOf ? { id: companyOf.id, name: companyOf.name } : null, onDismiss: done, placeholder: x("Find or add a company"),
          onChange: async (choice) => { done(); try { const companyId = await prodiCrmCompanyId(choice); prodiCrmSave(prodiCrmPlural[type], record.id, { company_id: companyId }); } catch (error) { Ne(error.message); } } })
        : companyOf ? prodiCrmH("div", { className: "crm-list" }, row("company", companyOf, [companyOf.domain, companyOf.industry && x(companyOf.industry)].filter(Boolean).join(prodiCrmSep())))
        : none(x("No company yet")),
      add("company", companyOf ? x("Change company") : x("Add company"))));
  }

  // People: on a company, its contacts; on a deal, the people in it. A person is added in one step, found or made on the spot.
  if (type !== "contact") {
    const ids = contacts.map((item) => item.id);
    const starter = (name) => { const parts = name.split(/\s+/); return parts.length > 1 ? { first_name: parts.slice(0, -1).join(" "), last_name: parts[parts.length - 1] } : { first_name: parts[0] }; };
    blocks.push(section("people", x("People"), contacts.length,
      prodiCrmH(L.Fragment, null,
        contacts.length ? prodiCrmH("div", { className: "crm-list" }, contacts.map((item) => row("contact", item, [item.label, item.job_title].filter(Boolean).join(prodiCrmSep()) || item.email || "",
          type === "deal" ? removeIcon(x("Remove {name} from this deal", { name: prodiCrmName(item) }), () => prodiCrm("dissociate", record.id, item.id).catch((error) => Ne(error.message)))
            : removeIcon(x("Remove {name} from this company", { name: prodiCrmName(item) }), () => prodiCrmSave("contacts", item.id, { company_id: "" }))))) : none(x("No one here yet")),
        adding === "person" ? prodiCrmH(prodiCrmQuickFind, { object: "contacts", exclude: ids, placeholder: x("Find a person or add a new one"), onClose: done,
          createLabel: (name) => x("Add {name} as a new person", { name }),
          onPick: (item) => { done(); if (type === "deal") prodiCrm("associate", record.id, item.id, null).catch((error) => Ne(error.message)); else prodiCrmSave("contacts", item.id, { company_id: record.id }); },
          onCreate: (name) => { done(); prodiCrmGo({ create: { type: "contact", company: hereCompany, prefill: starter(name), attachDeal: type === "deal" ? record.id : void 0, returnTo: { type, id: record.id } } }); } }) : null),
      add("person", x("Add person"))));
  }

  // Deals: on a company or a person.
  if (type !== "deal") {
    blocks.push(section("deals", x("Deals"), deals.length,
      prodiCrmH(L.Fragment, null,
        deals.length ? prodiCrmH("div", { className: "crm-list" }, deals.map((item) => row("deal", item, [item.stage_name && x(item.stage_name), prodiCrmMoney(item.amount, item.currency)].filter(Boolean).join(prodiCrmSep())))) : none(x("No deals yet")),
        adding === "deal" ? prodiCrmH(prodiCrmQuickFind, { object: "deals", exclude: deals.map((item) => item.id), placeholder: x("Find a deal or add a new one"), onClose: done,
          createLabel: (name) => x("Create the deal {name}", { name }),
          onPick: (item) => { done(); if (type === "contact") prodiCrm("associate", item.id, record.id, null).catch((error) => Ne(error.message)); else prodiCrmSave("deals", item.id, { company_id: record.id }); },
          onCreate: (name) => { done(); prodiCrmGo({ create: { type: "deal", company: hereCompany, contact: type === "contact" ? { id: record.id, name: record.display_name } : null, prefill: { name }, returnTo: { type, id: record.id } } }); } }) : null),
      add("deal", x("Add deal"))));
  }

  // Colleagues, for a person.
  if (type === "contact" && (record.colleagues || []).length) blocks.push(section("colleagues", x("Others at {company}", { company: companyOf ? companyOf.name : "" }), record.colleagues.length,
    prodiCrmH("div", { className: "crm-list" }, record.colleagues.slice(0, 8).map((item) => row("contact", item, item.job_title || item.email || "")))));

  // The next steps, with one line to add another.
  blocks.push(section("follow", x("Follow-ups"), tasks.filter((task) => !task.done).length,
    prodiCrmH(L.Fragment, null,
      tasks.length ? prodiCrmH("div", { className: "crm-list" }, tasks.slice(0, 12).map((task) => prodiCrmH(prodiCrmTaskRow, { key: task.id, task }))) : null,
      prodiCrmH(prodiCrmQuickFollow, { type, id: record.id }))));

  const links = record.links || [];
  if (links.length) blocks.push(section("links", x("Linked tasks"), links.length, prodiCrmH("div", { className: "crm-list" }, links.map((item) => prodiCrmH("div", { key: item.id, className: "crm-row" },
    prodiCrmH("span", { className: "crm-dot", style: item.status_color ? { background: item.status_color } : void 0, "aria-hidden": "true" }),
    prodiCrmH("div", { className: "crm-row-main static" }, prodiCrmH("span", { className: "crm-row-title" }, item.title || item.external_id), prodiCrmH("span", { className: "crm-row-hint" }, [item.system === "clickup" ? "ClickUp" : "", item.status, item.due_at ? prodiCrmDay(item.due_at) : ""].filter(Boolean).join(prodiCrmSep()))),
    item.url ? prodiCrmH("a", { className: "crm-icon-button", href: item.url, target: "_blank", rel: "noreferrer", "aria-label": x("Open"), title: x("Open") }, prodiCrmIcon("open", 14)) : null,
    prodiCrmH("button", { type: "button", className: "crm-icon-button", "aria-label": x("Unlink"), title: x("Unlink"), onClick: () => prodiCrm("removeLink", item.id).catch((error) => Ne(error.message)) }, prodiIcon("close", 13)))))));
  return prodiCrmH(L.Fragment, null, blocks);
}
