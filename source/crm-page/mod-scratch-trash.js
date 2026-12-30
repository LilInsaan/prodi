// ---------------------------------------------------------------------------------------------- Scratchbook: closing pages safely
// Closing a page (its X, a middle click, the tab menu, Close group) first asks in a dialog in the middle of the window, since a click
// can land on the X by mistake (an empty page is removed at once). A closed page is never lost at once: it goes to Recently closed with its text, its name, its group
// and its place in the strip, for 30 days (like the trash in Notion and Apple Notes), and the toast offers Undo. Recently deleted is a
// row at the foot of the All pages popover that lists every closed page with Restore and Delete for good; Command Shift T restores the newest, the way
// Chrome reopens a closed tab. settings.scratchClosed = [{ tab, page: { html, text }, at, index }], newest first, at most 50.
const prodiScratchKeepDays = 30;
const prodiScratchKeepMs = prodiScratchKeepDays * 864e5;
function prodiScratchTrashList(settings) {
  const now = Date.now();
  return (Array.isArray(settings.scratchClosed) ? settings.scratchClosed : []).filter((c) => c && c.tab && c.page && now - (Number(c.at) || 0) < prodiScratchKeepMs);
}
function prodiScratchTrashAdd(closed, entries) {
  return [...entries, ...closed].slice(0, 50);
}
// Days left before a closed page is deleted for good, at least 1 while it is still listed.
function prodiScratchDaysLeft(entry) {
  return Math.max(1, Math.ceil((prodiScratchKeepMs - (Date.now() - (Number(entry.at) || 0))) / 864e5));
}
// An empty page (prodiSbPageEmpty, mod-tabs.js) is removed at once, without the question and without a stay in Recently deleted.
function prodiScratchAskClose(name, close, id) {
  if (id && prodiSbPageEmpty(id)) { close(); return; }
  Vb({ title: x("Delete {name}?", { name }), message: x("It moves to Recently deleted, where you can restore it for 30 days."), confirmLabel: x("Delete page"), onConfirm: close });
}
function prodiScratchAskCloseGroup(name, count, close) {
  Vb({ title: x("Delete {name}?", { name }), message: count === 1 ? x("Its page moves to Recently deleted, where you can restore it for 30 days.") : x("Its {count} pages move to Recently deleted, where you can restore them for 30 days.", { count }), confirmLabel: x("Delete group"), onConfirm: close });
}
function prodiScratchLucide(name, size) {
  return p.jsx("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", dangerouslySetInnerHTML: { __html: (typeof prodiLucide === "object" && prodiLucide[name]) || "" } });
}
// Recently deleted, shown inside the All pages popover (its footer row opens it): every deleted page with Restore and Delete for good.
// props: closed (the list), reopen(entry), remove(entry), empty(), back() to the search, done() to close the popover.
function prodiScratchTrashView(props) {
  const { closed } = props;
  L.useEffect(() => { if (!closed.length) props.back(); }, [closed.length]);
  const lang = (It().settings || {}).language;
  const day = (t) => { try { return new Date(t).toLocaleDateString(prodiLocale(lang), { day: "numeric", month: "short" }); } catch { return ""; } };
  const name = (c) => c.tab.name || x("Untitled page");
  return p.jsxs("div", { className: "sb2-trash", children: [
    p.jsxs("div", { className: "sb2-trash-head", children: [
      p.jsx("button", { type: "button", className: "sb2-trash-back", "aria-label": x("Back"), title: x("Back"), onClick: props.back, children: prodiScratchLucide(document.documentElement.dir === "rtl" ? "chevron-right" : "chevron-left", 16) }),
      p.jsx("b", { children: x("Recently deleted") }), p.jsx("small", { children: x("Kept for 30 days") }),
    ] }),
    p.jsx("div", { className: "sb2-trash-list", children: closed.map((c, i) => p.jsxs("div", { className: "sb2-trash-row", children: [
      p.jsxs("div", { className: "sb2-trash-text", children: [
        p.jsx("b", { children: name(c) }),
        p.jsx("small", { children: x("Deleted {date}, {count} days left", { date: day(c.at), count: prodiScratchDaysLeft(c) }) }),
        (c.page.text || "").trim() ? p.jsx("span", { className: "sb2-trash-snip", children: c.page.text.trim().slice(0, 90) }) : null,
      ] }),
      p.jsx("button", { type: "button", className: "sb2-trash-restore", onClick: () => { props.reopen(c); props.done(); }, children: x("Restore") }),
      p.jsx("button", { type: "button", className: "sb2-trash-delete", "aria-label": x("Delete {name} for good", { name: name(c) }), title: x("Delete for good"), onClick: () => Vb({ title: x("Delete {name} for good?", { name: name(c) }), message: x("This page and its text are removed. This cannot be undone."), confirmLabel: x("Delete for good"), danger: !0, onConfirm: () => props.remove(c) }), children: prodiScratchLucide("trash-2", 14) }),
    ] }, (c.tab.id || "") + c.at + "-" + i)) }),
    closed.length > 1 ? p.jsx("div", { className: "sb2-trash-foot", children: p.jsx("button", { type: "button", className: "sb2-trash-empty", onClick: () => Vb({ title: x("Delete every page in Recently deleted?"), message: x("{count} pages and their text are removed. This cannot be undone.", { count: closed.length }), confirmLabel: x("Delete all"), danger: !0, onConfirm: () => { props.empty(); props.done(); } }), children: x("Delete all") }) }) : null,
  ] });
}
// Pages closed more than 30 days ago are deleted for good, a little after Prodi opens and then twice a day.
if (typeof window !== "undefined" && !window.location.search.includes("surface=")) {
  const prune = () => {
    try {
      const settings = It().settings || {};
      const all = Array.isArray(settings.scratchClosed) ? settings.scratchClosed : [];
      const kept = prodiScratchTrashList(settings);
      if (kept.length !== all.length) Gt("scratchClosed", kept);
    } catch {}
  };
  window.setTimeout(prune, 20000);
  window.setInterval(prune, 12 * 36e5);
}
