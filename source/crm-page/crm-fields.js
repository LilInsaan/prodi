// ================================================================================================ CRM fields
// Pickers that show the list as you type (country, city, industry), the phone with its country code, avatars and chips.

function prodiCrmCombo({ value, options, onChange, placeholder, label, strict, wide, autoOpen, autoFocus, onDismiss, hint, iconOf, searchOf, labelOf }) {
  const show = (item) => (labelOf ? labelOf(item) : item);
  const [text, setText] = L.useState(show(value || ""));
  const [open, setOpen] = L.useState(!!autoOpen);
  const [at, setAt] = L.useState(0);
  const box = L.useRef(null);
  const input = L.useRef(null);
  const close = () => { setOpen(false); if (onDismiss) onDismiss(); };
  prodiCrmUseAway(open, box, () => { if (strict && text && !options.some((item) => show(item) === text)) setText(show(value || "")); close(); });
  const up = prodiCrmUsePlace(open, box);
  L.useEffect(() => { setText(show(value || "")); }, [value]);
  const needle = text.trim().replace(/[İı]/g, "i").toLowerCase();
  const shown = (needle && text !== show(value || "") ? prodiCrmRank(options, needle, (item) => (searchOf ? searchOf(item) : show(item) + " " + item)) : options).slice(0, 80);
  const choose = (item) => { setText(show(item)); setOpen(false); onChange(item); if (onDismiss) onDismiss(); };
  const exact = options.find((item) => item.replace(/[İı]/g, "i").toLowerCase() === needle || show(item).replace(/[İı]/g, "i").toLowerCase() === needle);
  const useRow = !strict && text.trim() && !exact;
  const total = shown.length + (useRow ? 1 : 0);
  // Enter takes what is highlighted: a suggestion, or "Use ..." for your own words (the last row, one arrow down).
  const finish = () => {
    if (!needle) return choose("");
    if (text.trim() === show(value || "").trim()) return choose(value || "");
    if (exact) return choose(exact);
    if (at < shown.length && shown[at]) return choose(shown[at]);
    if (useRow) return choose(text.trim());
    if (!strict && text.trim()) return choose(text.trim());
  };
  return prodiCrmH("div", { className: "crm-pick" + (wide ? " wide" : ""), ref: box },
    prodiCrmH("input", { ref: input, className: "crm-input", value: text, placeholder, autoFocus: autoFocus || autoOpen, "aria-label": label, "aria-autocomplete": "list", dir: "auto",
      onFocus: (event) => { setOpen(true); if (autoOpen) event.target.select(); },
      onChange: (event) => { setText(event.target.value); setOpen(true); setAt(0); },
      onKeyDown: (event) => {
        if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setAt((index) => Math.max(0, Math.min(total - 1, index + 1))); }
        else if (event.key === "ArrowUp") { event.preventDefault(); setAt((index) => Math.max(0, index - 1)); }
        else if (event.key === "Enter") { event.preventDefault(); finish(); }
      } }),
    open && (shown.length || hint || (!strict && text.trim())) ? prodiCrmH("div", { className: "crm-layer crm-menu crm-combo" + (up ? " up" : ""), role: "listbox" },
      shown.map((item, index) => prodiCrmH("button", { key: item, type: "button", role: "option", "aria-selected": item === value, className: "crm-menu-item" + (index === at ? " hot" : "") + (item === value ? " on" : ""), onMouseEnter: () => setAt(index), onClick: () => choose(item) }, iconOf ? iconOf(item) : null, prodiCrmH("span", null, show(item)), item === value ? prodiIcon("check", 14) : null)),
      useRow ? prodiCrmH("button", { type: "button", className: "crm-menu-item quiet" + (at === shown.length ? " hot" : ""), onMouseEnter: () => setAt(shown.length), onClick: () => choose(text.trim()) }, prodiIcon("plus", 14), prodiCrmH("span", null, x("Use {name}", { name: text.trim() }))) : null) : null);
}

// Country names come in the language of the app (the system knows them all), and are kept in English in the CRM.
const prodiCrmRegionNames = {};
function prodiCrmCountryLabel(name) {
  const entry = prodiCrmCountries.find((item) => item.name.toLowerCase() === String(name || "").trim().toLowerCase());
  if (!entry) return name || "";
  const locale = prodiCrmLocale();
  if (locale === "en") return entry.name;
  try {
    if (!prodiCrmRegionNames[locale]) prodiCrmRegionNames[locale] = new Intl.DisplayNames([locale], { type: "region" });
    return prodiCrmRegionNames[locale].of(entry.code) || entry.name;
  } catch { return entry.name; }
}
function prodiCrmCountryField(props) {
  const sorted = [...prodiCrmCountries].sort((a, b) => prodiCrmCountryLabel(a.name).localeCompare(prodiCrmCountryLabel(b.name), prodiCrmLocale()));
  return prodiCrmH(prodiCrmCombo, { ...props, labelOf: prodiCrmCountryLabel, iconOf: (name) => prodiCrmH(prodiCrmFlag, { code: prodiCrmFlagOfCountry(name), height: 13 }), searchOf: (name) => { const entry = prodiCrmCountries.find((item) => item.name === name); return prodiCrmCountryLabel(name) + " " + name + (entry ? " " + entry.code + " +" + entry.dial : ""); }, options: sorted.map((item) => item.name), strict: true, placeholder: props.placeholder || x("Start typing a country") });
}
function prodiCrmCityField({ country, ...props }) {
  return prodiCrmH(prodiCrmCombo, { ...props, options: prodiCrmCitiesOf(country), strict: false, placeholder: props.placeholder || x("Start typing a city") });
}
function prodiCrmIndustryField(props) {
  return prodiCrmH(prodiCrmCombo, { ...props, labelOf: (item) => x(item), searchOf: (item) => x(item) + " " + item, options: prodiCrmIndustries, strict: false, placeholder: props.placeholder || x("Choose an industry") });
}

// A phone number always carries its country code: pick the country, type the number. Saved as "+971 50 123 4567".
function prodiCrmPhoneField({ value, onChange, autoFocus, onDismiss, country }) {
  const parts = prodiCrmPhoneParts(value);
  const guess = (prodiCrmCountries.find((item) => item.name === country) || {}).dial || "";
  const [dial, setDial] = L.useState(parts.dial || guess || "971");
  const [number, setNumber] = L.useState(parts.number);
  const [open, setOpen] = L.useState(false);
  const [query, setQuery] = L.useState("");
  const box = L.useRef(null);
  L.useEffect(() => { if (guess && !number.trim() && !parts.dial) setDial(guess); }, [guess]);
  prodiCrmUseAway(open, box, () => setOpen(false));
  const up = prodiCrmUsePlace(open, box);
  const commit = (nextDial, nextNumber) => {
    const clean = nextNumber.replace(/[^0-9 ()\-.]/g, "").trim();
    onChange(clean ? "+" + nextDial + " " + clean : "");
  };
  const current = prodiCrmCountries.filter((item) => item.dial === dial)[0];
  const list = prodiCrmRank(prodiCrmCountries, query, (item) => prodiCrmCountryLabel(item.name) + " " + item.name + " " + item.code + " +" + item.dial).slice(0, 80);
  return prodiCrmH("div", { className: "crm-phone", ref: box },
    prodiCrmH("button", { type: "button", className: "crm-control crm-dial", "aria-haspopup": "listbox", "aria-expanded": open, "aria-label": x("Country code"), onClick: () => setOpen(!open) },
      prodiCrmH(prodiCrmFlag, { code: current ? current.code : "", height: 13 }), prodiCrmH("span", null, "+" + dial), prodiIcon("chevronDown", 12)),
    prodiCrmH("input", { className: "crm-input", inputMode: "tel", dir: "ltr", value: number, autoFocus, placeholder: x("Phone number"), "aria-label": x("Phone number"),
      onChange: (event) => { setNumber(event.target.value); commit(dial, event.target.value); },
      onBlur: () => { if (onDismiss) window.setTimeout(onDismiss, 120); },
      onKeyDown: (event) => { if (event.key === "Enter") { event.preventDefault(); commit(dial, number); if (onDismiss) onDismiss(); } } }),
    open ? prodiCrmH("div", { className: "crm-layer crm-menu crm-combo crm-dial-menu" + (up ? " up" : ""), role: "listbox" },
      prodiCrmH("input", { className: "crm-input", autoFocus: true, value: query, placeholder: x("Search countries"), "aria-label": x("Search countries"), onChange: (event) => setQuery(event.target.value) }),
      list.map((item) => prodiCrmH("button", { key: item.code, type: "button", role: "option", className: "crm-menu-item" + (item.dial === dial && item.code === (current && current.code) ? " on" : ""), onClick: () => { setDial(item.dial); setOpen(false); setQuery(""); commit(item.dial, number); } },
        prodiCrmH(prodiCrmFlag, { code: item.code, height: 13 }), prodiCrmH("span", null, prodiCrmCountryLabel(item.name)), prodiCrmH("span", { className: "crm-menu-hint" }, "+" + item.dial)))) : null);
}

// ------------------------------------------------------------------------------------------------ Avatars and chips
// Initials on a soft color that stays the same for the same name, so a person is recognised at a glance.
function prodiCrmHash(text) {
  let hash = 0;
  for (const char of String(text || "")) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}
function prodiCrmInitials(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}
function prodiCrmAvatar({ name, shape, size, photo }) {
  const px = size || 32;
  if (photo) return prodiCrmH("img", { className: "crm-avatar photo" + (shape === "square" ? " square" : ""), src: photo, alt: "", width: px, height: px, style: { width: px, height: px, minWidth: px }, draggable: false });
  return prodiCrmH("span", { className: "crm-avatar" + (shape === "square" ? " square" : ""), style: { "--h": prodiCrmHash(name), width: px, height: px, fontSize: Math.round(px * 0.4) }, "aria-hidden": "true" }, prodiCrmInitials(name));
}
// Click the picture to choose a photo; it is cropped to a square and kept small.
function prodiCrmPhotoPicker({ type, record, size }) {
  const input = L.useRef(null);
  const object = prodiCrmPlural[type];
  const choose = (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file || !/^image\//.test(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      const picture = new Image();
      picture.onload = () => {
        const side = Math.min(picture.width, picture.height), size = 192;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        canvas.getContext("2d").drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, size, size);
        prodiCrmSave(object, record.id, { photo: canvas.toDataURL("image/jpeg", 0.82) });
      };
      picture.onerror = () => Ne(x("That file is not a picture."));
      picture.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };
  return prodiCrmH("span", { className: "crm-photo-pick" },
    prodiCrmH("button", { type: "button", className: "crm-photo-button", "aria-label": x("Change photo"), title: x("Change photo"), onClick: () => input.current && input.current.click() },
      prodiCrmH(prodiCrmAvatar, { name: record.display_name, shape: type === "company" ? "square" : "round", size: size || 64, photo: record.photo }),
      prodiCrmH("span", { className: "crm-photo-hint" }, record.photo ? x("Change") : x("Add photo"))),
    prodiCrmH("input", { ref: input, type: "file", accept: "image/*", hidden: true, onChange: choose }),
    record.photo ? prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => prodiCrmSave(object, record.id, { photo: "" }) }, x("Remove photo")) : null);
}
const prodiCrmHues = {
  lifecycle_stage: { subscriber: 215, lead: 38, mql: 24, sql: 175, opportunity: 268, customer: 145, evangelist: 330, other: -1, none: -1 },
  relationship: { prospect: 38, customer: 145, partner: 200, investor: 268, mentor: 24, advisor: 24, colleague: 215, team: 175, candidate: 320, vendor: 12, press: 350, friend: 160, family: 340, other: -1 },
  lead_status: { new: 215, attempting: 38, connected: 175, open_deal: 268, unqualified: -1, bad_timing: 12 },
  priority: { low: 215, medium: 38, high: 8 },
};
function prodiCrmHue(key, value) {
  const table = prodiCrmHues[key];
  if (table && table[value] !== void 0) return table[value];
  return prodiCrmHash(value);
}
function prodiCrmChip({ label, hue }) {
  return prodiCrmH("span", { className: "crm-chip-tag" + (hue < 0 ? " plain" : ""), style: hue < 0 ? void 0 : { "--h": hue } }, label);
}

function prodiCrmCurrencyOptions() {
  return prodiCrmCurrencies.map((item) => ({ value: item.code, search: item.code + " " + item.name + " " + x(item.name), label: item.code + "  " + x(item.name), icon: prodiCrmH(prodiCrmFlag, { code: item.flag, height: 13 }) }));
}
