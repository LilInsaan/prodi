// ---------------------------------------------------------------------------------------------- Scratchbook tab bar: groups and colours (mod-tabs)
// The page tabs work like Chrome's tab groups. A group is a coloured label followed by its tabs; it can sit anywhere in the strip.
// Data: settings.scratchTabs is the strip in order ({ id, name, group, pinned, color }), settings.scratchGroups the groups ({ id, name,
// color, collapsed }). A group's place is where its tabs are: its tabs always sit together (prodiSbOrder24), so moving a group moves
// its block of tabs. Pinned tabs come first and never belong to a group.
//
// - Drag a tab: it follows the pointer and the others, group labels too, slide aside (mod-tabdrag.js). Dropped between two tabs of a
//   group, right after a group's label or just over the end of a group it joins that group; dragged out past the label or the end it
//   leaves it. While dragging it already shows the colour of the group it would join.
// - Drag a group by its label: the label and all its tabs move as one, other tabs and groups slide aside, Escape puts it back. A
//   toast offers Undo.
// - The group menu (click or right click the label): its name, its colour, New page in group, Collapse or Expand, Move left, Move
//   right, Ungroup, Delete group. Move left and Move right in a tab's menu step across group edges the way Chrome does: the first tab of
//   a group steps out of it, a tab beside a group steps into it, a folded group is stepped over.
// - A page tab can have a colour of its own (its menu): a soft tint with text in that colour, so it never reads as a group label.

// Reading order step that moves a tab to the left on screen (the strip runs right to left in Arabic).
function prodiSbLeft() {
  return document.documentElement.dir === "rtl" ? 1 : -1;
}
function prodiSbColorOf(id) {
  const c = id && prodiSbColors24.find((o) => o.id === id);
  return c ? c.value : "";
}
function prodiSbLastIndex(list, test) {
  for (let i = list.length - 1; i >= 0; i -= 1) if (test(list[i])) return i;
  return -1;
}
// The strip as saved, in display order.
function prodiSbStrip() {
  const settings = It().settings || {};
  const groups = prodiSbGroups24(settings);
  return { settings, groups, all: prodiSbOrder24(prodiScratchTabs(settings), groups) };
}
// Saves a new order; a group left with no tab is removed, as in Chrome.
function prodiSbSaveOrder(next) {
  Gt("scratchTabs", next);
  const groups = prodiSbGroups24(It().settings || {});
  const kept = groups.filter((g) => next.some((t) => t.group === g.id));
  if (kept.length !== groups.length) Gt("scratchGroups", kept);
}
const prodiSbSameOrder = (a, b) => a.length === b.length && a.every((t, i) => t.id === b[i].id && (t.group || null) === (b[i].group || null) && !!t.pinned === !!b[i].pinned);

// ---- moving a tab one step (its menu)
function prodiSbTabStepPlan(id, by) {
  const { groups, all } = prodiSbStrip();
  const i = all.findIndex((t) => t.id === id);
  if (i < 0) return null;
  const t = all[i];
  const rest = all.filter((o) => o.id !== id);
  const put = (at, change) => { const n = [...rest]; n.splice(Math.max(0, Math.min(at, n.length)), 0, { ...t, ...change }); return n; };
  const swap = (j) => { const n = [...all]; n[i] = all[j]; n[j] = t; return n; };
  if (t.pinned) {
    const j = i + by;
    return j >= 0 && j < all.length && all[j].pinned ? swap(j) : null;
  }
  if (t.group) {
    const g = t.group;
    const members = all.filter((o) => o.group === g);
    const k = members.indexOf(t);
    // The first tab steps out before its group, the last one out after it.
    if (by < 0 && k === 0) { const at = rest.findIndex((o) => o.group === g); return put(at < 0 ? i : at, { group: null }); }
    if (by > 0 && k === members.length - 1) { const at = prodiSbLastIndex(rest, (o) => o.group === g); return put(at < 0 ? i : at + 1, { group: null }); }
    return swap(all.indexOf(members[k + by]));
  }
  const j = i + by;
  if (j < 0 || j >= all.length || all[j].pinned) return null;
  const o = all[j];
  if (o.group) {
    const g = groups.find((x) => x.id === o.group);
    const first = rest.findIndex((x) => x.group === o.group), last = prodiSbLastIndex(rest, (x) => x.group === o.group);
    // A folded group is stepped over; an open one is stepped into.
    if (g && g.collapsed) return by < 0 ? put(first, {}) : put(last + 1, {});
    return by < 0 ? put(last + 1, { group: o.group }) : put(first, { group: o.group });
  }
  return swap(j);
}
function prodiSbTabCanStep(id, by) {
  const plan = prodiSbTabStepPlan(id, by);
  return !!plan && !prodiSbSameOrder(plan, prodiSbStrip().all);
}
function prodiSbTabStep(id, by) {
  const plan = prodiSbTabStepPlan(id, by);
  if (plan) prodiSbSaveOrder(plan);
}

// ---- moving a group
// Units: each group's tabs together, every other unpinned tab alone.
function prodiSbUnits(all) {
  const units = [];
  for (const t of all) {
    if (t.pinned) continue;
    const last = units[units.length - 1];
    if (t.group && last && last.group === t.group) last.tabs.push(t);
    else units.push({ group: t.group || null, tabs: [t] });
  }
  return units;
}
function prodiSbGroupStepPlan(gid, by) {
  const { all } = prodiSbStrip();
  const units = prodiSbUnits(all);
  const i = units.findIndex((u) => u.group === gid), j = i + by;
  if (i < 0 || j < 0 || j >= units.length) return null;
  const order = [...units];
  order[i] = units[j]; order[j] = units[i];
  return [...all.filter((t) => t.pinned), ...order.flatMap((u) => u.tabs)];
}
function prodiSbGroupCanStep(gid, by) {
  return !!prodiSbGroupStepPlan(gid, by);
}
function prodiSbGroupStep(gid, by) {
  const plan = prodiSbGroupStepPlan(gid, by);
  if (plan) prodiSbGroupCommit(prodiSbStrip().all, plan);
}
// Saves a group's new place; the toast's Undo puts the order back (names and pages changed since are kept).
function prodiSbGroupCommit(before, next) {
  if (prodiSbSameOrder(before, next)) return;
  Gt("scratchTabs", next);
  const ids = before.map((t) => t.id);
  Ne(x("Group moved"), { undo: () => {
    const now = prodiScratchTabs(It().settings || {});
    const rank = (t) => { const r = ids.indexOf(t.id); return r < 0 ? ids.length : r; };
    Gt("scratchTabs", [...now].sort((a, b) => rank(a) - rank(b)));
  } });
}
function prodiSbGroupMoveAfter(gid, prev) {
  const { all } = prodiSbStrip();
  const mine = all.filter((t) => t.group === gid);
  if (!mine.length) return;
  const rest = all.filter((t) => t.group !== gid);
  let at;
  if (!prev) { at = rest.findIndex((t) => !t.pinned); if (at < 0) at = rest.length; }
  else if (prev.group) at = prodiSbLastIndex(rest, (t) => t.group === prev.group) + 1;
  else at = rest.findIndex((t) => t.id === prev.tab) + 1;
  const next = [...rest];
  next.splice(at, 0, ...mine);
  prodiSbGroupCommit(all, next);
}

// ---- dragging
function prodiSbStripEls(strip) {
  return [...strip.querySelectorAll(":scope > .sb2-tab, :scope > .sb2-group, :scope > .sb2-sep")];
}
const prodiSbKind = (el) => (!el ? null : el.classList.contains("sb2-group") ? "chip" : el.classList.contains("sb2-sep") ? "sep" : "tab");
// Where a dragged tab would land: its neighbours, and the group and pin state it takes there.
function prodiSbTabPlace(d, was) {
  const order = d.units.map((_, i) => i).filter((i) => i !== d.from);
  order.splice(d.to, 0, d.from);
  const at = (k) => (k >= 0 && k < order.length ? d.units[order[k]][0] : null);
  const prev = at(d.to - 1), next = at(d.to + 1);
  const pinnedEl = (el) => prodiSbKind(el) === "tab" && el.classList.contains("pinned");
  let group = null, pinned = !1;
  if (pinnedEl(prev) && pinnedEl(next)) pinned = !0;
  else if (!prev && pinnedEl(next)) pinned = !0;
  else if (pinnedEl(prev)) pinned = was.pinned;
  else if (prodiSbKind(prev) === "chip") {
    const g = prodiSbGroups24(It().settings || {}).find((o) => o.id === prev.dataset.group);
    group = g && !g.collapsed ? g.id : null;
  } else if (prodiSbKind(prev) === "tab" && prev.dataset.group) {
    const G = prev.dataset.group;
    if (prodiSbKind(next) === "tab" && next.dataset.group === G) group = G;
    else {
      // At the end of a group: it is in the group while it overlaps the group's last tab, and out once it sits clear of it. A tab
      // that was in the group stays in until it has moved a third of its width past its place.
      const k = order[d.to - 1], b = d.boxes[k], w = d.boxes[d.from].width;
      const trailing = (d.dir > 0 ? b.right : b.left) + d.shift[k];
      const off = (d.mid - (trailing + d.dir * (d.gap + w / 2))) * d.dir;
      group = off < (was.group === G ? w * 0.3 : -w * 0.25) ? G : null;
    }
  }
  if (pinned) group = null;
  return { group, pinned, prev };
}
function prodiSbTabMoveTo(id, place) {
  const { all } = prodiSbStrip();
  const moving = all.find((t) => t.id === id);
  if (!moving) return;
  const rest = all.filter((t) => t.id !== id);
  const prev = place.prev, kind = prodiSbKind(prev);
  let at = 0;
  if (kind === "tab") {
    const pt = rest.find((t) => t.id === prev.dataset.tab);
    at = !pt ? rest.length : pt.group && pt.group !== place.group ? prodiSbLastIndex(rest, (t) => t.group === pt.group) + 1 : rest.indexOf(pt) + 1;
  } else if (kind === "chip") {
    const gid = prev.dataset.group;
    at = place.group === gid ? rest.findIndex((t) => t.group === gid) : prodiSbLastIndex(rest, (t) => t.group === gid) + 1;
    if (at < 0 || (place.group !== gid && at === 0)) at = Math.min(all.indexOf(moving), rest.length);
  } else if (kind === "sep") {
    at = rest.findIndex((t) => !t.pinned);
    if (at < 0) at = rest.length;
  }
  rest.splice(at, 0, { ...moving, group: place.group || null, pinned: !!place.pinned });
  if (!prodiSbSameOrder(rest, all)) prodiSbSaveOrder(rest);
}
function prodiSbTabDrag(event, id) {
  if (event.target.closest && event.target.closest(".sb2-close, .sb2-input")) return;
  const tabEl = event.currentTarget;
  const strip = tabEl.parentElement;
  const { all } = prodiSbStrip();
  const own = all.find((t) => t.id === id);
  if (!own) return;
  const was = { group: own.group || null, pinned: !!own.pinned };
  const look = { grouped: tabEl.classList.contains("grouped"), gc: tabEl.style.getPropertyValue("--gc") };
  let place = null;
  // While dragging, the tab shows the colour of the group it would join.
  const show = (group) => {
    tabEl.classList.toggle("grouped", !!group);
    if (group) tabEl.style.setProperty("--gc", prodiSbColorOf((prodiSbGroups24(It().settings || {}).find((g) => g.id === group) || {}).color) || "#3e7bfa");
  };
  prodiStripDrag(event, {
    item: tabEl, strip,
    items: () => prodiSbStripEls(strip),
    track: (d) => { place = prodiSbTabPlace(d, was); show(place.group); },
    changed: (d) => { place = prodiSbTabPlace(d, was); return place.group !== was.group || place.pinned !== was.pinned; },
    cancel: () => { tabEl.classList.toggle("grouped", look.grouped); if (look.gc) tabEl.style.setProperty("--gc", look.gc); else tabEl.style.removeProperty("--gc"); },
    commit: (from, to, d) => prodiSbTabMoveTo(id, place || prodiSbTabPlace(d, was)),
  });
}
// A group's label drags the whole group: the label and its tabs move as one past whole groups and single tabs.
function prodiSbGroupDrag(event, gid) {
  if (event.target.closest && event.target.closest(".sb2-input")) return;
  const chip = event.currentTarget.closest(".sb2-group");
  if (!chip) return;
  const strip = chip.parentElement;
  const units = () => {
    const out = [];
    for (const el of prodiSbStripEls(strip)) {
      const kind = prodiSbKind(el);
      if (kind === "sep" || el.classList.contains("pinned")) continue;
      const last = out[out.length - 1];
      if (kind === "tab" && el.dataset.group && last && prodiSbKind(last[0]) === "chip" && last[0].dataset.group === el.dataset.group) last.push(el);
      else out.push([el]);
    }
    return out;
  };
  prodiStripDrag(event, {
    item: chip, strip, units,
    commit: (from, to, d) => {
      const order = d.units.map((_, i) => i).filter((i) => i !== d.from);
      order.splice(d.to, 0, d.from);
      const prev = d.to > 0 ? d.units[order[d.to - 1]][0] : null;
      prodiSbGroupMoveAfter(gid, !prev ? null : prodiSbKind(prev) === "chip" ? { group: prev.dataset.group } : { tab: prev.dataset.tab });
    },
  });
}

// ---- deleting an empty page
// A page with nothing in it (no text, no picture or table, no attachment; empty lines and empty checklist items count as nothing) is
// removed at once when it is deleted: no question and no stay in Recently deleted. The toast still offers Undo.
function prodiSbPageEmpty(id, page) {
  if (!id || id === "main") return !1;
  const documentState = It();
  const settings = documentState.settings || {};
  const files = (settings.scratchFiles || {})[id];
  if (Array.isArray(files) && files.length) return !1;
  const saved = page || prodiSbPage24(documentState, id);
  let html = String(saved.html || ""), text = String(saved.text || "");
  try {
    // The open page's editor may hold words not saved yet.
    if (prodiScratchActive(prodiScratchTabs(settings), settings) === id) {
      const pm = document.querySelector(".sb2-sheet .scratch-sheet .ProseMirror");
      if (pm && pm.editor && !pm.editor.isDestroyed) { html = pm.editor.getHTML(); text = pm.editor.getText(); }
    }
  } catch {}
  if (/<(img|table|iframe|video|audio|hr)\b|data-prodi-file/i.test(html)) return !1;
  const words = (v) => v.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;| /g, " ").replace(/\[[ xX]?\]/g, "").trim();
  return !words(html) && !words(text);
}
// close() in the Scratchbook calls this for an empty page once the tab and its page are gone.
function prodiSbDiscarded(tab, page, index, name, wasActive, next) {
  if (wasActive && next.length) prodiScratchOpen((next[Math.max(0, index - 1)] || next[0]).id);
  Ne(x("{name} deleted", { name }), { undo: () => {
    const now = It().settings || {};
    const live = prodiScratchTabs(now);
    if (live.some((t) => t.id === tab.id)) return;
    const back = [...live];
    back.splice(Math.min(index, back.length), 0, { ...tab, group: prodiSbGroups24(now).some((g) => g.id === tab.group) ? tab.group : null });
    Gt("scratchPages", { ...(now.scratchPages || {}), [tab.id]: page });
    Gt("scratchTabs", back);
    prodiScratchOpen(tab.id);
  } });
}

// ---- menu parts
// A row of colours; with none, the first swatch is No colour.
function prodiSbSwatches({ value, none, pick }) {
  return p.jsxs("div", { className: "sb2-menu-colors" + (none ? " with-none" : ""), role: "group", "aria-label": x("Color"), children: [
    none ? p.jsx("button", { type: "button", className: "sb2-swatch sb2-swatch-none" + (!value ? " on" : ""), title: x("No color"), "aria-label": x("No color"), "aria-pressed": !value, onClick: () => pick("") }, "none") : null,
    ...prodiSbColors24.map((c) => p.jsx("button", { type: "button", className: "sb2-swatch" + (value === c.id ? " on" : ""), style: { "--gc": c.value }, title: x(c.label), "aria-label": x(c.label), "aria-pressed": value === c.id, onClick: () => pick(c.id) }, c.id)),
  ] });
}
// The group's name at the top of its menu, as in Chrome: it takes the focus, and every change is kept as you type.
function prodiSbMenuField({ m, close }) {
  return p.jsx("div", { className: "sb2-menu-field-row", children: p.jsx("input", {
    className: "sb2-menu-field", defaultValue: m.value || "", placeholder: m.placeholder, "aria-label": m.label, maxLength: 30, spellCheck: !1,
    ref: (el) => { if (el && !el.dataset.f) { el.dataset.f = "1"; window.setTimeout(() => { if (el.isConnected) { el.focus(); el.select(); } }, 30); } },
    onChange: (event) => m.save(event.target.value),
    onKeyDown: (event) => { event.stopPropagation(); if (event.key === "Enter") close(); },
  }) });
}
