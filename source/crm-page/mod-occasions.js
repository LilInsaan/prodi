// ---------------------------------------------------------------------------------------------- occasions countdown (mod-occasions)
// A line under the greeting on Home that counts down to the next occasion: Christmas, New Year, Ramadan, Eid al-Fitr, Eid al-Adha and
// the Islamic New Year. When one has passed it moves on to the next, so after Christmas it counts to New Year, then to Ramadan, and so on.
// The Islamic dates come from the Umm al-Qura calendar built into the system (Intl, "islamic-umalqura"); the day itself can differ by
// one with the moon sighting where you live. Each occasion can be turned off, and the whole line too (Settings, Preferences, Seasonal
// touches, Countdown; the section is drawn inside the Seasonal touches block of mod-xmas-settings.js).
// Settings: countdown36 = { on, christmas, newyear, ramadan, eidfitr, eidadha, hijri } (all true unless set to false).
const prodiOccasions36 = [
  { id: "christmas", name: "Christmas", today: "Merry Christmas", tomorrow: "Christmas is tomorrow", count: "{count} days to Christmas", greg: [12, 25] },
  { id: "newyear", name: "New Year", today: "Happy New Year", tomorrow: "New Year is tomorrow", count: "{count} days to New Year", greg: [1, 1] },
  { id: "ramadan", name: "Ramadan", today: "Ramadan starts today", tomorrow: "Ramadan starts tomorrow", count: "{count} days to Ramadan", hijri: [9, 1] },
  { id: "eidfitr", name: "Eid al-Fitr", today: "Eid al-Fitr is today, Eid Mubarak", tomorrow: "Eid al-Fitr is tomorrow", count: "{count} days to Eid al-Fitr", hijri: [10, 1] },
  { id: "eidadha", name: "Eid al-Adha", today: "Eid al-Adha is today, Eid Mubarak", tomorrow: "Eid al-Adha is tomorrow", count: "{count} days to Eid al-Adha", hijri: [12, 10] },
  { id: "hijri", name: "Islamic New Year", today: "Happy Islamic New Year", tomorrow: "The Islamic New Year is tomorrow", count: "{count} days to the Islamic New Year", hijri: [1, 1] },
];
let prodiHijriFmt36 = null;
// The Islamic month and day of a date, or null where the system has no Islamic calendar.
function prodiHijriOf36(date) {
  try {
    if (!prodiHijriFmt36) prodiHijriFmt36 = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric", month: "numeric" });
    const parts = prodiHijriFmt36.formatToParts(date);
    const month = +(parts.find((q) => q.type === "month") || {}).value, day = +(parts.find((q) => q.type === "day") || {}).value;
    return month && day ? [month, day] : null;
  } catch { return null; }
}
// Days from today to the next date of each occasion (0 is today), worked out once a day.
let prodiOccasionCache36 = { key: "", list: [] };
function prodiOccasionDays36() {
  const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const key = start.toDateString();
  if (prodiOccasionCache36.key === key) return prodiOccasionCache36.list;
  const list = [];
  for (const o of prodiOccasions36) {
    let days = -1;
    if (o.greg) {
      let d = new Date(start.getFullYear(), o.greg[0] - 1, o.greg[1]);
      if (d < start) d = new Date(start.getFullYear() + 1, o.greg[0] - 1, o.greg[1]);
      days = Math.round((d - start) / 864e5);
    } else {
      for (let i = 0; i < 400; i++) {
        const h = prodiHijriOf36(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
        if (!h) break;
        if (h[0] === o.hijri[0] && h[1] === o.hijri[1]) { days = i; break; }
      }
    }
    if (days >= 0) list.push({ ...o, days });
  }
  list.sort((a, b) => a.days - b.days);
  prodiOccasionCache36 = { key, list };
  return list;
}
function prodiOccasionPrefs36(settings) {
  const c = settings && settings.countdown36 && typeof settings.countdown36 === "object" ? settings.countdown36 : {};
  return { on: c.on !== !1, ...Object.fromEntries(prodiOccasions36.map((o) => [o.id, c[o.id] !== !1])) };
}
// The line under the greeting: the nearest occasion that is turned on.
function prodiOccasionLine36({ settings }) {
  const prefs = prodiOccasionPrefs36(settings);
  if (!prefs.on) return null;
  const next = prodiOccasionDays36().find((o) => prefs[o.id]);
  if (!next) return null;
  const text = next.days === 0 ? x(next.today) : next.days === 1 ? x(next.tomorrow) : x(next.count, { count: next.days });
  return p.jsx("p", { className: "hm-occasion", children: text });
}
// Settings: the line on or off, and each occasion on its own.
function prodiOccasionSettings36({ settings: n }) {
  const prefs = prodiOccasionPrefs36(n);
  const set = (key) => (value) => Gt("countdown36", { ...(n.countdown36 && typeof n.countdown36 === "object" ? n.countdown36 : {}), [key]: value });
  const days = Object.fromEntries(prodiOccasionDays36().map((o) => [o.id, o.days]));
  const when = (id) => (days[id] === 0 ? x("Today") : days[id] === 1 ? x("Tomorrow") : days[id] > 1 ? x("In {count} days", { count: days[id] }) : "");
  return p.jsxs(prodiSxSection, { id: "countdown", title: x("Countdown"), children: [
    p.jsx(prodiSxRow, { id: "countdown-on", title: x("Countdown on Home"), hint: x("A line under the greeting that counts down to the next occasion you choose here."), control: p.jsx(prodiSxSwitch, { checked: prefs.on, label: x("Countdown on Home"), onChange: set("on") }) }),
    ...(prefs.on ? prodiOccasions36.map((o) => p.jsx(prodiSxRow, { id: "countdown-" + o.id, title: x(o.name), hint: when(o.id) + (o.hijri && when(o.id) ? ". " + x("Umm al-Qura calendar; the day can differ by one with the moon sighting.") : ""), control: p.jsx(prodiSxSwitch, { checked: prefs[o.id], label: x(o.name), onChange: set(o.id) }) }, o.id)) : []),
  ] });
}
