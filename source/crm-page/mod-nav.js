// ---------------------------------------------------------------------------------------------- tab state (mod-nav)
// Every title bar tab keeps a full snapshot of where you were: page, open task, selected task, Settings page and section,
// Spark, Rewards tab, Automations, focus mode, CRM place, Statistics range, Agents tab, Scratchbook page and the scroll
// position of every scrolled area. Leaving a tab stamps the snapshot from the live state; coming back applies it in one
// synchronous step. The old code opened Settings first and then let a deferred view transition close it again, and its
// sampler wrote the old page into the tab you had just clicked. prodiNavBusy() keeps the samplers quiet while a switch settles.
// Quiet from the start: the samplers must not write anything into the tab that was open when Prodi quit before that tab has been
// restored (prodiNavStart, called by the page right before its first render).
let prodiNavHold = Date.now() + 6e4;
function prodiNavBusy() { return Date.now() < prodiNavHold; }
const prodiNavRoots = [["main", ".layout main"], ["task", ".tv-frame"], ["set", ".settings-window"], ["side", ".detail-panel"]];
function prodiNavScrollKey(root, el, ctx, seen) {
  const cls = (typeof el.className === "string" && el.className.split(/\s+/)[0]) || el.tagName.toLowerCase();
  const base = ctx + "|" + cls;
  seen[base] = (seen[base] || 0) + 1;
  return base + "|" + seen[base];
}
function prodiNavScrolls() {
  const out = {};
  try {
    for (const [ctx, sel] of prodiNavRoots) {
      const root = document.querySelector(sel);
      if (!root) continue;
      const seen = {};
      for (const el of root.querySelectorAll("*")) {
        const key = prodiNavScrollKey(root, el, ctx, seen);
        if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) out[key] = Math.round(el.scrollTop);
      }
    }
  } catch {}
  return out;
}
function prodiNavRestoreScrolls(map) {
  const keys = Object.keys(map || {});
  if (!keys.length) return;
  const start = Date.now();
  const until = start + 1500;
  const left = new Set(keys);
  const step = () => {
    for (const [ctx, sel] of prodiNavRoots) {
      const root = document.querySelector(sel);
      if (!root) continue;
      const seen = {};
      for (const el of root.querySelectorAll("*")) {
        const key = prodiNavScrollKey(root, el, ctx, seen);
        if (!left.has(key)) continue;
        el.scrollTop = map[key];
        if (Math.abs(el.scrollTop - map[key]) < 2 && Date.now() > start + 400) left.delete(key); // pages reset to the top at 30 ms, so keep applying
      }
    }
    if (left.size && Date.now() < until) window.setTimeout(step, 80);
  };
  window.requestAnimationFrame(step);
}
function prodiNavCapture(withScroll) {
  const ui = Vr();
  const g = prodiG6.state || {};
  const open = ui.dialog === "settings";
  const snap = {
    route: ui.route, openTaskId: ui.openTaskId || null, selectedTaskId: ui.selectedTaskId || null, focusMode: !!ui.focusMode,
    settings: open ? { tab: ui.settingsTab || "General", section: ui.customizeSection || null } : null,
    spark: g.spark ? { prompt: g.spark.prompt || "", draft: !!g.spark.draft, view: g.spark.view || null } : null,
    rewards: g.rewards ? { tab: g.rewards.tab || null } : null,
    auto: !!prodiAutoUi31.open,
    scratch: prodiNavIsScratch(ui.route) ? (It().settings || {}).scratchActive || null : null,
  };
  try { snap.crm = { ...prodiCrmNavStore.state }; } catch {}
  try { snap.stats = prodiSbRangeNow; snap.agents = prodiAgentsTab; } catch {}
  if (withScroll) snap.scroll = prodiNavScrolls();
  return snap;
}
function prodiNavLegacy(tab) {
  return { route: tab.route, openTaskId: null, selectedTaskId: null, focusMode: !1, settings: tab.settings ? { tab: "General", section: null } : null, spark: tab.spark ? { prompt: "", draft: !0, view: null } : null, rewards: tab.rewards ? { tab: tab.rewards.tab || null } : null, auto: !!tab.auto };
}
// Only a tab that is on the Scratchbook remembers (and brings back) a Scratchbook page. Any other tab leaves the open page alone, so
// coming back to the Scratchbook always shows the page you last had open there.
function prodiNavIsScratch(route) { return !!route && route.kind === "view" && route.view === "scratchbook"; }
function prodiNavRestore(sn) {
  const doc = It();
  try { if (sn.scratch && prodiNavIsScratch(sn.route) && prodiScratchTabs(doc.settings).some((t) => t.id === sn.scratch) && doc.settings.scratchActive !== sn.scratch) prodiScratchOpen(sn.scratch); } catch {}
  try { if (sn.crm) { prodiCrmNavStore.state = { ...prodiCrmNavStore.state, ...sn.crm }; prodiCrmNavStore.listeners.forEach((f) => f()); } } catch {}
  try { if (sn.stats) prodiSbRangeNow = sn.stats; if (sn.agents) prodiAgentsTab = sn.agents; } catch {}
  prodiG6Set({ more: null, rewards: null, spark: null });
  try { prodiAutoSet31({ open: !1 }); } catch {}
  const route = sn.route || { kind: "view", view: "today", home: !0 };
  const taskOk = sn.openTaskId && doc.tasks.some((t) => t.id === sn.openTaskId) && !uM(route);
  const patch = { route, selectedTaskId: sn.selectedTaskId || null, drawerOpen: !1, openTaskId: taskOk ? sn.openTaskId : null, focusMode: !!sn.focusMode, confirm: null, dialog: null };
  if (sn.settings) Object.assign(patch, { dialog: "settings", settingsTab: sn.settings.tab || "General", customizeSection: sn.settings.section || null });
  xe(patch);
  if (sn.spark) prodiG6Set({ spark: { ...sn.spark, at: Date.now() } });
  if (sn.rewards) prodiG6Set({ rewards: { at: Date.now(), tab: sn.rewards.tab } });
  try { if (sn.auto) prodiAutoSet31({ open: !0 }); } catch {}
  prodiNavRestoreScrolls(sn.scroll);
}
function prodiNavStamp(tab) {
  const here = prodiNavHere31();
  const named = prodiTabLabel31(here);
  const settings = !!document.querySelector(".settings-window");
  Object.assign(tab, { route: here.route, spark: here.spark, settings, rewards: prodiG6.state.rewards ? { tab: prodiG6.state.rewards.tab || null } : null, auto: !!prodiAutoUi31.open, label: named.label, icon: named.icon, listId: named.listId || null });
  tab.snap = prodiNavCapture(true);
}
// Called first thing by prodiTabGo31. Returns true: the switch is fully handled here.
function prodiNavSwitch(tab) {
  const tabs = prodiTabs31State.tabs;
  const prev = tabs.find((t) => t.id === prodiTabs31State.active);
  if (prev && prev.id !== tab.id) { try { prodiNavStamp(prev); } catch {} }
  prodiNavHold = Date.now() + 1500;
  prodiTabs31State.active = tab.id;
  prodiNavRestore(tab.snap || prodiNavLegacy(tab));
  prodiTabsSave31();
  return !0;
}
// Scratchbook: the page you last had open is the default, saved in settings and in local storage.
function prodiScratchActive(tabs, settings) {
  if (tabs.some((t) => t.id === settings.scratchActive)) return settings.scratchActive;
  let last = null;
  try { last = window.localStorage.getItem("prodi.scratch.last"); } catch {}
  return tabs.some((t) => t.id === last) ? last : "main";
}
function prodiScratchOpen(id) {
  Gt("scratchActive", id);
  try { window.localStorage.setItem("prodi.scratch.last", id); } catch {}
}
// Chrome's "continue where you left off": the tabs, their order and the active one were saved (prodiTabsLoad31 read them). The page
// calls this once, after the document has loaded and before React draws anything (hooks_startup.py), so the very first frame is the
// page that was open when Prodi quit: its route, Scratchbook page, open task, Settings page and the rest of the tab's snapshot. A new
// user has one Home tab, so Prodi starts on Home only then.
function prodiNavStart() {
  try {
    const tab = prodiTabs31State.tabs.find((t) => t.id === prodiTabs31State.active);
    prodiNavHold = Date.now() + 1500;
    if (tab && (tab.snap || tab.route)) prodiNavRestore(tab.snap || prodiNavLegacy(tab));
  } catch { prodiNavHold = 0; }
}
if (typeof window !== "undefined" && !window.location.search.includes("surface=")) {
  window.setTimeout(() => {
    const track = () => {
      try {
        if (prodiNavBusy() || document.hidden) return;
        const s = It().settings;
        if (s.scratchActive) { try { window.localStorage.setItem("prodi.scratch.last", s.scratchActive); } catch {} }
        const tab = prodiTabs31State.tabs.find((t) => t.id === prodiTabs31State.active);
        if (!tab) return;
        const sn = prodiNavCapture(false);
        sn.scroll = tab.snap && tab.snap.scroll;
        const was = tab.snap ? { ...tab.snap, scroll: undefined } : null;
        if (was && JSON.stringify(was) === JSON.stringify({ ...sn, scroll: undefined })) return;
        tab.snap = sn;
        prodiTabsSave31();
      } catch {}
    };
    prodiPoll31(track, 1000);
    const keep = () => { try { const tab = prodiTabs31State.tabs.find((t) => t.id === prodiTabs31State.active); if (tab && !prodiNavBusy()) { tab.snap = prodiNavCapture(!0); prodiTabsSave31(); } } catch {} };
    window.addEventListener("pagehide", keep);
    window.addEventListener("beforeunload", keep);
    window.addEventListener("blur", keep);
  }, 1500);
}
