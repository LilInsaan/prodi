// ---------------------------------------------------------------------------------------------- Formatting toolbar: your own layout + copy format
// The text toolbar is a list of tool ids (settings.toolbarLayout, "|" is a divider). Without a saved list the default for the current mode is used.
// "Customize toolbar" (More menu) shows the bar and the tools that are not on it: drag a tool to reorder it, drag it off the bar to remove it,
// drag one from the tray onto the bar to add it (or use the arrow keys / Enter / Delete on a focused tool). More and Spark always stay.
// "Copy format" takes the look of the selected text; the next piece of text you select gets it (Escape cancels).
const prodiToolbarDefault = {
  minimal: ["font", "style", "size", "|", "bold", "italic", "underline", "strike", "color", "|", "left", "center", "right", "|", "bullet", "numbered", "check", "|", "link", "attach", "painter"],
  full: ["font", "style", "size", "|", "bold", "italic", "underline", "strike", "color", "|", "left", "center", "right", "justify", "|", "bullet", "numbered", "check", "|", "link", "attach", "spacing", "painter", "|", "find"],
};
const prodiToolbarLabels = {
  style: "Text style", font: "Font", size: "Size", bold: "Bold", italic: "Italic", underline: "Underline", strike: "Strikethrough", color: "Color and highlight",
  left: "Align left", center: "Center", right: "Align right", justify: "Justify", bullet: "Bulleted list", numbered: "Numbered list", check: "Checklist",
  link: "Link", attach: "Attach a file", spacing: "Spacing", painter: "Copy format", find: "Find and replace", "|": "Divider",
};
const prodiToolbarOrderAll = ["style", "font", "size", "bold", "italic", "underline", "strike", "color", "left", "center", "right", "justify", "bullet", "numbered", "check", "link", "attach", "spacing", "painter", "find", "|"];
function prodiToolbarIds(settings, full) {
  const saved = settings && settings.toolbarLayout;
  let ids = Array.isArray(saved) ? saved.filter((id) => prodiToolbarLabels[id]) : null;
  // A layout saved before Font became a default tool gets Font in front of the text style, until the layout is edited again (then it is respected as saved).
  if (ids && !(settings && settings.toolbarFontDone) && !ids.includes("font")) { const at = ids.indexOf("style"); ids = at < 0 ? ["font", ...ids] : [...ids.slice(0, at), "font", ...ids.slice(at)]; }
  return ids || prodiToolbarDefault[full ? "full" : "minimal"];
}
function prodiToolbarSave(ids) {
  Pe((draft) => { draft.settings.toolbarLayout = ids; draft.settings.toolbarFontDone = !0; });
}

// ---- copy format
let prodiPaint = null;
function prodiPaintTell() { document.dispatchEvent(new CustomEvent("prodi-paint")); }
function prodiPaintArm(editor, s) {
  if (prodiPaint) { prodiPaint = null; prodiPaintTell(); return; }
  prodiPaint = { editor, bold: !!s.bold, italic: !!s.italic, underline: !!s.underline, strike: !!s.strike, color: s.color || null, highlight: s.highlight || null, fontSize: s.fontSize || null, fontFamily: s.fontFamily || null, align: s.align || "left" };
  prodiPaintTell();
}
function prodiPaintApply() {
  const k = prodiPaint, editor = k && k.editor;
  prodiPaint = null; prodiPaintTell();
  if (!editor || editor.isDestroyed || editor.state.selection.empty) return;
  const chain = editor.chain().focus();
  [["bold", "Bold"], ["italic", "Italic"], ["underline", "Underline"], ["strike", "Strike"]].forEach(([name, cap]) => {
    if (editor.isActive(name) !== k[name]) chain["toggle" + cap]();
  });
  k.color ? chain.setColor(k.color) : chain.unsetColor();
  k.highlight ? chain.setHighlight({ color: k.highlight }) : chain.unsetHighlight();
  k.fontSize ? chain.setFontSize(k.fontSize) : chain.unsetFontSize();
  k.fontFamily ? chain.setFontFamily(k.fontFamily) : chain.unsetFontFamily();
  chain.setTextAlign(k.align || "left").run();
}
document.addEventListener("mouseup", (event) => {
  if (!prodiPaint || !prodiPaint.editor || prodiPaint.editor.isDestroyed) return;
  if (!prodiPaint.editor.view.dom.contains(event.target)) return;
  window.setTimeout(() => { if (prodiPaint && !prodiPaint.editor.state.selection.empty) prodiPaintApply(); }, 0);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && prodiPaint) { prodiPaint = null; prodiPaintTell(); }
}, true);
function prodiPaintIcon() {
  return p.jsxs("svg", { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [p.jsx("rect", { x: 3, y: 3, width: 14, height: 6, rx: 1.5 }), p.jsx("path", { d: "M17 6h2.5A1.5 1.5 0 0 1 21 7.5V11a1.5 1.5 0 0 1-1.5 1.5H12V15" }), p.jsx("rect", { x: 10, y: 15, width: 4, height: 6, rx: 1 })] });
}
function prodiPaintButton({ editor, state }) {
  const [, tick] = L.useState(0);
  L.useEffect(() => { const f = () => tick((n) => n + 1); document.addEventListener("prodi-paint", f); return () => document.removeEventListener("prodi-paint", f); }, []);
  const on = !!(prodiPaint && prodiPaint.editor === editor);
  return p.jsx(ze, { label: x("Copy format"), hint: x("Then select text to apply it"), active: on, onClick: () => prodiPaintArm(editor, state), children: prodiPaintIcon() });
}

// ---- the bar
function prodiToolbarItem(id, parts, t, s, n) {
  const chain = () => t.chain().focus();
  const btn = (label, hint, active, run, icon) => p.jsx(ze, { label: x(label), hint, active, onClick: run, children: p.jsx(icon, {}) }, id);
  switch (id) {
    case "style": return p.jsx("div", { className: "tool-group", children: parts.styleMenu }, id);
    case "font": return p.jsx("div", { className: "tool-group", children: parts.fontMenu }, id);
    case "size": return p.jsx("div", { className: "tool-group size-group", children: parts.sizeMenu }, id);
    case "bold": return btn("Bold", Te("B"), s.bold, () => chain().toggleBold().run(), qM);
    case "italic": return btn("Italic", Te("I"), s.italic, () => chain().toggleItalic().run(), FM);
    case "underline": return btn("Underline", Te("U"), s.underline, () => chain().toggleUnderline().run(), $M);
    case "strike": return btn("Strikethrough", Te("Shift X"), s.strike, () => chain().toggleStrike().run(), KM);
    case "color": return p.jsx("div", { className: "tool-group", children: parts.colorMenu }, id);
    case "left": return btn("Align left", Te("Shift L"), s.align === "left" || !s.align, () => chain().setTextAlign("left").run(), d4);
    case "center": return btn("Center", Te("Shift E"), s.align === "center", () => chain().setTextAlign("center").run(), f4);
    case "right": return btn("Align right", Te("Shift R"), s.align === "right", () => chain().setTextAlign("right").run(), h4);
    case "justify": return btn("Justify", Te("Shift J"), s.align === "justify", () => chain().setTextAlign("justify").run(), p4);
    case "bullet": return btn("Bulleted list", Te("Shift 8"), s.bulletList, () => chain().prodiListSet("bulletList").run(), m4);
    case "numbered": return btn("Numbered list", Te("Shift 7"), s.orderedList, () => chain().prodiListSet("orderedList").run(), g4);
    case "check": return btn("Checklist", Te("Shift 9"), s.taskList, () => chain().prodiListSet("taskList").run(), y4);
    case "link": return btn("Link", Te("K"), s.link, n.onLink, ph);
    case "attach": return n.tools ? p.jsx(prodiInlineAttachButton, { editor: t }, id) : null;
    case "spacing": return p.jsx(L.Fragment, { children: parts.spacingMenu }, id);
    case "painter": return p.jsx(prodiPaintButton, { editor: t, state: s }, id);
    case "find": return btn("Find and replace", Te("Option F"), false, n.onFind, Wk);
    case "|": return p.jsx(So, {}, "sep" + Math.random());
    default: return null;
  }
}
function prodiToolbarOrder(parts, t, s, n, full) {
  const ids = prodiToolbarIds(et().settings, full);
  const used = [];
  ids.forEach((id, index) => {
    if (id === "|" && (!used.length || used[used.length - 1] === "|" || index === ids.length - 1)) return;
    used.push(id);
  });
  while (used.length && used[used.length - 1] === "|") used.pop();
  const items = used.map((id, i) => { const node = prodiToolbarItem(id, parts, t, s, n); return node && id === "|" ? p.jsx(So, {}, "sep" + i) : node; });
  items.push(p.jsx("div", { className: "tool-group", children: parts.more }, "more"));
  items.push(p.jsx("span", { className: "tool-spacer" }, "spacer"));
  items.push(p.jsx("div", { className: "tool-group", children: n.tools ? p.jsx(prodiSbSparkTool, { actions: n }) : n.aiAvailable ? p.jsx(ze, { label: x("Improve with AI"), hint: Te("J"), className: "ai-tool", onClick: n.onAi, children: p.jsx(Vo, {}) }) : null }, "tail"));
  return items;
}

// ---- Customize toolbar
const prodiToolbarIcons = { bold: qM, italic: FM, underline: $M, strike: KM, left: d4, center: f4, right: h4, justify: p4, bullet: m4, numbered: g4, check: y4, link: ph, find: Wk, painter: prodiPaintIcon };
function prodiToolbarChip({ id, where, index, ids, setIds, dragging, setDragging }) {
  const Icon = prodiToolbarIcons[id];
  const text = x(prodiToolbarLabels[id]);
  const move = (by) => { const to = index + by; if (to < 0 || to >= ids.length) return; const next = ids.slice(); next.splice(to, 0, next.splice(index, 1)[0]); setIds(next); };
  return p.jsxs("button", {
    type: "button", className: "tbx-chip" + (id === "|" ? " divider" : "") + (dragging === id + where + index ? " dragging" : ""), draggable: !0,
    title: where === "bar" ? text + " (" + x("Drag out to remove") + ")" : text,
    "data-tool": id,
    onDragStart: (event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", JSON.stringify({ id, where, index })); setDragging(id + where + index); },
    onDragEnd: () => setDragging(null),
    onClick: () => { if (where === "tray") setIds(ids.concat(id)); },
    onKeyDown: (event) => {
      if (where !== "bar") return;
      if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); } else if (event.key === "ArrowRight") { event.preventDefault(); move(1); } else if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); setIds(ids.filter((_, i) => i !== index)); }
    },
    children: [id === "|" ? p.jsx("span", { className: "tbx-bar", "aria-hidden": "true" }) : Icon ? p.jsx("span", { className: "tbx-icon", children: p.jsx(Icon, {}) }) : null, id === "|" ? null : p.jsx("span", { className: "tbx-text", children: text })],
  });
}
function prodiToolbarCustomize({ full, onClose }) {
  const settings = et().settings;
  const [ids, setIdsState] = L.useState(() => prodiToolbarIds(settings, full).slice());
  const [dragging, setDragging] = L.useState(null);
  const setIds = (next) => { setIdsState(next); prodiToolbarSave(next); };
  L.useEffect(() => { const key = (event) => { if (event.key === "Escape") onClose(); }; document.addEventListener("keydown", key); return () => document.removeEventListener("keydown", key); }, []);
  const read = (event) => { try { return JSON.parse(event.dataTransfer.getData("text/plain")); } catch { return null; } };
  const dropOnBar = (event, at) => {
    event.preventDefault(); event.stopPropagation();
    const d = read(event); setDragging(null);
    if (!d) return;
    const next = ids.slice();
    if (d.where === "bar") { next.splice(d.index, 1); next.splice(at > d.index ? at - 1 : at, 0, d.id); } else next.splice(at, 0, d.id);
    setIds(next);
  };
  const dropOnTray = (event) => { event.preventDefault(); const d = read(event); setDragging(null); if (d && d.where === "bar") setIds(ids.filter((_, i) => i !== d.index)); };
  const tray = prodiToolbarOrderAll.filter((id) => id === "|" || !ids.includes(id));
  const allow = (event) => { event.preventDefault(); event.dataTransfer.dropEffect = "move"; };
  return rv.createPortal(p.jsx("div", { className: "tbx-backdrop", onMouseDown: (event) => { if (event.target === event.currentTarget) onClose(); }, children: p.jsxs("div", { className: "tbx-panel", role: "dialog", "aria-label": x("Customize toolbar"), children: [
    p.jsx("h3", { children: x("Customize toolbar") }),
    p.jsx("p", { className: "tbx-hint", children: x("Drag tools into the order you want. Drag a tool off the bar to remove it, or onto the bar to add it.") }),
    p.jsx("div", { className: "tbx-bar-zone", "data-zone": "bar", onDragOver: allow, onDrop: (event) => dropOnBar(event, ids.length), children: ids.map((id, i) => p.jsx("span", { className: "tbx-slot", onDragOver: allow, onDrop: (event) => dropOnBar(event, i), children: p.jsx(prodiToolbarChip, { id, where: "bar", index: i, ids, setIds, dragging, setDragging }) }, id + i)) }),
    p.jsx("span", { className: "tbx-title", children: x("More tools") }),
    p.jsx("div", { className: "tbx-tray", "data-zone": "tray", onDragOver: allow, onDrop: dropOnTray, children: tray.map((id, i) => p.jsx(prodiToolbarChip, { id, where: "tray", index: i, ids, setIds, dragging, setDragging }, id + i)) }),
    p.jsxs("div", { className: "tbx-foot", children: [
      p.jsx("button", { type: "button", className: "quiet-button", onClick: () => { setIdsState(prodiToolbarDefault[full ? "full" : "minimal"].slice()); prodiToolbarSave(null); }, children: x("Reset to default") }),
      p.jsx("button", { type: "button", className: "quiet-button", onClick: onClose, children: x("Done") }),
    ] }),
  ] }) }), document.body);
}
// The panel lives in a root of its own: the More menu closes when you press anywhere outside it, which would take the panel with it.
function prodiToolbarCustomizeOpen(full) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = i3.createRoot(host);
  const done = () => { root.unmount(); host.remove(); };
  root.render(p.jsx(prodiToolbarCustomize, { full, onClose: done }));
}
