// ====================================================================================================
// Slash commands in every rich text editor (Scratchbook pages, task notes). Type "/" at the start of a line or after a space and a
// menu opens under it; keep typing to filter ("/h2", "/todo", "/date"), Up and Down to move, Return or Tab to run, Escape to close
// and keep what was typed. The commands are only things Prodi's editor really has: text styles, lists, a checklist, quote, code,
// divider, table, a link, find and replace, Spark, today's date and time, and turning the line into a task for Today.
//
// It is one TipTap extension (prodiSlashExtension, added to the editor's list by a hook in hooks_ui.py) and one menu element in the
// page body that is made when first needed. Nothing runs while the menu is closed except a cheap look at the text before the caret
// after each change.
// ====================================================================================================

const prodiSlash = {
  menu: null, editor: null, from: 0, query: "", items: [], at: 0, handlers: null,
};

// The commands. kw are extra English search words; the label and hint are also searched in the interface language.
function prodiSlashCommands(handlers, variant) {
  const today = () => { try { return new Date().toLocaleDateString(document.documentElement.lang || void 0, { day: "numeric", month: "long", year: "numeric" }); } catch { return new Date().toDateString(); } };
  const now = () => { try { return typeof Wi === "function" ? Wi(new Date()) : new Date().toTimeString().slice(0, 5); } catch { return new Date().toTimeString().slice(0, 5); } };
  const list = [
    { group: "Basic blocks", id: "text", label: "Normal text", hint: "Plain paragraph", icon: "type", kw: "paragraph p plain body", run: (c) => c.setParagraph() },
    { group: "Basic blocks", id: "h1", label: "Heading 1", hint: "Big section title", icon: "heading-1", kw: "h1 title heading", run: (c) => c.setHeading({ level: 1 }) },
    { group: "Basic blocks", id: "h2", label: "Heading 2", hint: "Medium section title", icon: "heading-2", kw: "h2 subtitle heading", run: (c) => c.setHeading({ level: 2 }) },
    { group: "Basic blocks", id: "h3", label: "Heading 3", hint: "Small section title", icon: "heading-3", kw: "h3 heading", run: (c) => c.setHeading({ level: 3 }) },
    { group: "Basic blocks", id: "todo", label: "Checklist", hint: "Items you can tick off", icon: "list-checks", kw: "todo to-do to do task list checkbox check", list: "taskList" },
    { group: "Basic blocks", id: "ul", label: "Bulleted list", hint: "A simple list", icon: "list", kw: "bullet ul unordered dash", list: "bulletList" },
    { group: "Basic blocks", id: "ol", label: "Numbered list", hint: "A list with numbers", icon: "list-ordered", kw: "number ol ordered 1.", list: "orderedList" },
    { group: "Basic blocks", id: "quote", label: "Quote", hint: "Set a passage apart", icon: "quote", kw: "blockquote citation", run: (c) => c.toggleBlockquote() },
    { group: "Basic blocks", id: "code", label: "Code block", hint: "Monospaced, no spell check", icon: "code", kw: "code snippet pre", run: (c) => c.toggleCodeBlock() },
    { group: "Basic blocks", id: "hr", label: "Divider", hint: "A line between sections", icon: "separator-horizontal", kw: "divider hr line rule separator", run: (c) => c.setHorizontalRule() },
    { group: "Basic blocks", id: "table", label: "Table", hint: "Three by three, with a header row", icon: "table", kw: "grid columns rows", run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: !0 }) },
    { group: "Layout", id: "left", label: "Align left", hint: "Line starts at the left edge", icon: "align-left", kw: "align left start", run: (c) => c.setTextAlign("left") },
    { group: "Layout", id: "center", label: "Align center", hint: "Center this line", icon: "align-center", kw: "align center centre middle", run: (c) => c.setTextAlign("center") },
    { group: "Layout", id: "right", label: "Align right", hint: "Line ends at the right edge", icon: "align-right", kw: "align right end", run: (c) => c.setTextAlign("right") },
    { group: "Layout", id: "clear", label: "Clear formatting", hint: "Plain text, no styles", icon: "remove-formatting", kw: "clear reset plain unformat", run: (c) => c.setParagraph().setTextAlign("left").command(({ tr }) => { const $from = tr.selection.$from; tr.removeMark($from.start(), $from.end()); return !0; }) },
    { group: "Prodi", id: "task", label: "Task", hint: "Turn this line into a task for Today", icon: "square-check-big", kw: "task todo today add", line: !0 },
    { group: "Prodi", id: "spark", label: "Ask Spark", hint: "Write or rewrite with Spark", icon: "sparkles", kw: "ai spark write rewrite summarize", after: () => handlers && handlers.onAi && handlers.onAi() },
    { group: "Prodi", id: "link", label: "Link", hint: "Add a link", icon: "link", kw: "url href web", after: () => handlers && handlers.onLink && handlers.onLink() },
    { group: "Prodi", id: "find", label: "Find and replace", hint: "Search this page", icon: "replace", kw: "search find replace", after: () => handlers && handlers.onFind && handlers.onFind(!0) },
    { group: "Insert", id: "date", label: "Today's date", hint: "", icon: "calendar", kw: "date day today", text: today },
    { group: "Insert", id: "tomorrow", label: "Tomorrow's date", hint: "", icon: "calendar-plus", kw: "date tomorrow next day", text: () => { const d = new Date(); d.setDate(d.getDate() + 1); try { return d.toLocaleDateString(document.documentElement.lang || void 0, { day: "numeric", month: "long", year: "numeric" }); } catch { return d.toDateString(); } } },
    { group: "Insert", id: "time", label: "Current time", hint: "", icon: "clock", kw: "time now clock", text: now },
  ];
  return variant === "compact" ? list.filter((c) => !["h1", "table", "task", "left", "center", "right"].includes(c.id)) : list;
}

function prodiSlashIcon(name) {
  const body = (typeof prodiLucide === "object" && prodiLucide[name]) || "";
  return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
}
const prodiSlashEsc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

function prodiSlashClose() {
  const S = prodiSlash;
  if (S.menu) S.menu.hidden = !0;
  S.editor = null; S.items = []; S.query = "";
  window.removeEventListener("pointerdown", prodiSlashOutside, !0);
  window.removeEventListener("scroll", prodiSlashPlace, !0);
  window.removeEventListener("resize", prodiSlashClose);
}
function prodiSlashOutside(event) {
  if (prodiSlash.menu && prodiSlash.menu.contains(event.target)) return;
  prodiSlashClose();
}

// The text between the slash and the caret, when the caret sits right after "/word" typed at a line start or after a space.
function prodiSlashMatch(editor) {
  const { state } = editor;
  const sel = state.selection;
  if (!sel.empty) return null;
  const $from = sel.$from;
  if (!$from.parent.isTextblock || $from.parent.type.name === "codeBlock") return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, void 0, "￼");
  const m = /(^|\s)\/([^\s\/￼]{0,24}(?: [^\s\/￼]{1,12})?)$/u.exec(before);
  if (!m) return null;
  return { query: m[2], from: $from.pos - m[2].length - 1, to: $from.pos };
}

function prodiSlashFilter(all, query) {
  const q = query.trim().replace(/[İı]/g, "i").toLowerCase();
  if (!q) return all;
  const scored = [];
  for (const c of all) {
    const label = x(c.label).replace(/[İı]/g, "i").toLowerCase(), en = c.label.replace(/[İı]/g, "i").toLowerCase(), words = (c.kw + " " + en + " " + label + " " + (c.hint ? x(c.hint).replace(/[İı]/g, "i").toLowerCase() : "")).split(/\s+/);
    let score = -1;
    if (label.startsWith(q) || en.startsWith(q) || c.id === q) score = 3;
    else if (words.some((w) => w.startsWith(q))) score = 2;
    else if ((label + " " + en + " " + c.kw).includes(q)) score = 1;
    if (score >= 0) scored.push([score, c]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map((s) => s[1]);
}

function prodiSlashRender() {
  const S = prodiSlash;
  if (!S.menu) {
    S.menu = document.createElement("div");
    S.menu.className = "sl-menu";
    S.menu.setAttribute("role", "listbox");
    S.menu.hidden = !0;
    // the editor keeps its caret: a click in the menu never takes the focus
    S.menu.addEventListener("mousedown", (event) => event.preventDefault());
    S.menu.addEventListener("click", (event) => { const b = event.target.closest("[data-i]"); if (b) prodiSlashRun(Number(b.dataset.i)); });
    S.menu.addEventListener("mousemove", (event) => { const b = event.target.closest("[data-i]"); if (b && Number(b.dataset.i) !== S.at) { S.at = Number(b.dataset.i); prodiSlashMark(); } });
    document.body.appendChild(S.menu);
  }
  S.menu.setAttribute("aria-label", x("Commands"));
  if (!S.items.length) {
    S.menu.innerHTML = '<p class="sl-empty">' + prodiSlashEsc(x("No results")) + "</p>";
  } else {
    let html = "", group = "";
    S.items.forEach((c, i) => {
      if (!S.query && c.group !== group) { group = c.group; html += '<p class="sl-group">' + prodiSlashEsc(x(group)) + "</p>"; }
      html += '<button type="button" role="option" class="sl-item" data-i="' + i + '" id="sl-' + c.id + '">' + '<span class="sl-ic">' + prodiSlashIcon(c.icon) + "</span>" +
        '<span class="sl-txt"><b>' + prodiSlashEsc(x(c.label)) + "</b>" + (c.hint ? "<small>" + prodiSlashEsc(x(c.hint)) + "</small>" : "") + "</span></button>";
    });
    S.menu.innerHTML = html;
  }
  S.menu.hidden = !1;
  prodiSlashMark();
  prodiSlashPlace();
}
function prodiSlashMark() {
  const S = prodiSlash;
  if (!S.menu) return;
  S.menu.querySelectorAll(".sl-item").forEach((b) => { const on = Number(b.dataset.i) === S.at; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); if (on) { S.menu.setAttribute("aria-activedescendant", b.id); b.scrollIntoView({ block: "nearest" }); } });
}
// Under the slash. It moves above the line only when there is too little room below and more room above, the way a floating menu
// flips; its height is capped to the room on the side it opens on, so a long list never jumps to the top of the window. It is measured
// at its natural height first, because a cap left from the last placement would hide how tall it really is.
function prodiSlashPlace() {
  const S = prodiSlash;
  if (!S.menu || S.menu.hidden || !S.editor || S.editor.isDestroyed) return;
  let at;
  try { at = S.editor.view.coordsAtPos(S.from); } catch { prodiSlashClose(); return; }
  const gap = 6, edge = 12;
  S.menu.style.maxHeight = "none";
  const w = S.menu.offsetWidth || 290, natural = Math.min(S.menu.scrollHeight || 300, 360);
  const below = window.innerHeight - at.bottom - gap - edge, above = at.top - gap - edge;
  const down = below >= Math.min(natural, 200) || below >= above;
  const height = Math.max(120, Math.min(natural, down ? below : above));
  const top = down ? at.bottom + gap : at.top - gap - height;
  const rtl = document.documentElement.dir === "rtl";
  const left = Math.max(edge, Math.min(window.innerWidth - w - edge, rtl ? at.right - w : at.left - 8));
  S.menu.style.left = Math.round(left) + "px";
  S.menu.style.top = Math.round(Math.max(edge, top)) + "px";
  S.menu.style.maxHeight = Math.round(height) + "px";
  S.menu.dataset.side = down ? "below" : "above";
}

function prodiSlashUpdate(editor, typed) {
  const S = prodiSlash;
  const m = editor.isEditable && editor.isFocused ? prodiSlashMatch(editor) : null;
  if (!m) { if (S.editor === editor) prodiSlashClose(); return; }
  // it opens only while typing; moving the caret into an old "/word" does not open it
  if (S.editor !== editor && !typed) return;
  const all = prodiSlashCommands(editor.storage.prodiSlash && editor.storage.prodiSlash.handlers, editor.storage.prodiSlash && editor.storage.prodiSlash.variant);
  const items = prodiSlashFilter(all, m.query);
  // a space after a word that matches nothing ends it, the way Notion does
  if (!items.length && /\s$/.test(m.query)) { prodiSlashClose(); return; }
  const opening = S.editor !== editor;
  S.editor = editor; S.from = m.from; S.query = m.query; S.items = items;
  if (opening || S.at >= items.length) S.at = 0;
  if (opening) {
    window.addEventListener("pointerdown", prodiSlashOutside, !0);
    window.addEventListener("scroll", prodiSlashPlace, !0);
    window.addEventListener("resize", prodiSlashClose);
  }
  prodiSlashRender();
}

function prodiSlashRun(index) {
  const S = prodiSlash, editor = S.editor, c = S.items[index];
  if (!editor || editor.isDestroyed || !c) { prodiSlashClose(); return; }
  const m = prodiSlashMatch(editor);
  const range = m ? { from: m.from, to: m.to } : { from: S.from, to: editor.state.selection.from };
  prodiSlashClose();
  if (c.line) {
    // the line, without the command, becomes a task for Today; the line stays as it was written
    editor.chain().focus().deleteRange(range).run();
    const $from = editor.state.selection.$from;
    const title = $from.parent.textContent.replace(/\s+/g, " ").trim();
    if (!title) { Ne(x("Write the task on the line first, then type /task")); return; }
    Su({ title: title.slice(0, 300), date: ve() });
    Ne(x("Added to Today: {title}", { title: title.length > 40 ? title.slice(0, 40) + "…" : title }));
    return;
  }
  if (c.list) { prodiSlashOneList(editor, range, c.list); return; }
  if (c.text) { editor.chain().focus().deleteRange(range).insertContent(c.text()).run(); return; }
  if (c.run) { c.run(editor.chain().focus().deleteRange(range)).run(); return; }
  editor.chain().focus().deleteRange(range).run();
  if (c.after) window.setTimeout(c.after, 0);
}

// A list command changes only the line the slash was typed on (prodiListSet in mod-lists.js): the list is split around it and it
// joins a neighbouring list of the same kind; on a line that is already that kind it turns just that line back into plain text.
// Removing "/word" and the change are one transaction, so one Undo takes both back.
function prodiSlashOneList(editor, range, listName) {
  editor.chain().focus().deleteRange(range).prodiListSet(listName).run();
}

function prodiSlashKey(editor, key) {
  const S = prodiSlash;
  if (S.editor !== editor || !S.menu || S.menu.hidden) return !1;
  if (key === "Escape") { prodiSlashClose(); return !0; }
  if (!S.items.length) return !1;
  if (key === "ArrowDown") { S.at = (S.at + 1) % S.items.length; prodiSlashMark(); return !0; }
  if (key === "ArrowUp") { S.at = (S.at - 1 + S.items.length) % S.items.length; prodiSlashMark(); return !0; }
  if (key === "Enter" || key === "Tab") { prodiSlashRun(S.at); return !0; }
  return !1;
}

// The TipTap extension. options: { handlers, variant } from the editor that uses it. High priority so its keys come before the lists'.
let prodiSlashExt = null;
function prodiSlashExtension(options) {
  if (!prodiSlashExt) {
    prodiSlashExt = Ge.create({
      name: "prodiSlash",
      priority: 1000,
      addOptions() { return { handlers: null, variant: "page" }; },
      addStorage() { return { handlers: null, variant: "page" }; },
      onCreate() { this.storage.handlers = this.options.handlers; this.storage.variant = this.options.variant; },
      onUpdate() { prodiSlashUpdate(this.editor, !0); },
      onSelectionUpdate() { prodiSlashUpdate(this.editor, !1); },
      onBlur() { if (prodiSlash.editor === this.editor) prodiSlashClose(); },
      onDestroy() { if (prodiSlash.editor === this.editor) prodiSlashClose(); },
      addKeyboardShortcuts() {
        const k = (key) => () => prodiSlashKey(this.editor, key);
        return { ArrowDown: k("ArrowDown"), ArrowUp: k("ArrowUp"), Enter: k("Enter"), Tab: k("Tab"), Escape: k("Escape") };
      },
    });
  }
  const o = options || {};
  return prodiSlashExt.configure({ handlers: o.handlers || null, variant: o.compact ? "compact" : "page" });
}
