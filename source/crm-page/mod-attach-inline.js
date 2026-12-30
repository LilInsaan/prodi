// ---------------------------------------------------------------------------------------------- Files inside the page (Notion style)
// Attaching a file in the Scratchbook puts a block in the page at the cursor: a picture shows as a thumbnail, any other file as a card with
// its type, name and size. Click opens it; the small buttons download it, show it in Finder or remove the block. Blocks move with the text
// (drag the line handle, cut, paste). Files already attached to a page before this stay in the strip under the page.
// A task's files live in its Attachments (that is what teammates get), so a block pasted into a task's description becomes an attachment of
// the task instead of a block that points at a place on this Mac only.
let prodiFileBlockExt = null;
function prodiFileBlockExtension(options) {
  const base = prodiFileBlockBase();
  const key = String((options && options.listKey) || "");
  return key.startsWith("task:") ? base.extend({ addProseMirrorPlugins() { return [prodiFileBlockToTask(key.slice(5))]; } }) : base;
}
function prodiFileBlockToTask(taskId) {
  const strip = (fragment, found) => {
    const out = [];
    fragment.forEach((node) => {
      if (node.type.name === "prodiFile") { found.push(node.attrs); return; }
      out.push(node.content.size ? node.copy(strip(node.content, found)) : node);
    });
    return X.fromArray(out);
  };
  return new Xe({ key: new rt("prodiFileToTask"), props: { transformPasted: (slice) => {
    const found = [];
    const content = strip(slice.content, found);
    if (!found.length) return slice;
    window.setTimeout(() => {
      const task = It().tasks.find((t) => t.id === taskId);
      if (!task) return;
      const has = task.attachments || [];
      const add = found.filter((f) => f.path && !has.some((a) => a.path === f.path)).map((f) => ({ id: hi(), name: f.name || "", type: f.type || "", size: Number(f.size) || 0, path: f.path, ...(f.sha256 ? { sha256: f.sha256 } : {}) }));
      if (add.length) wi(taskId, { attachments: [...has, ...add] });
    }, 0);
    return content.size ? re.maxOpen(content) : re.empty;
  } } });
}
// True while any task, comment, page or deleted page still shows the stored file at `path` (a copied block or a duplicated task shares it).
function prodiAttachEscaped(path) { return path ? String(path).replace(/&/g, "&amp;") : path; }
function prodiAttachUsed(path) {
  if (!path) return !1;
  try { const all = JSON.stringify(It()); return [path, prodiAttachEscaped(path)].some((p) => all.includes(JSON.stringify(p).slice(1, -1))); } catch { return !0; }
}
// Runs fn (which stores an editor's unsaved typing) when the window loses the keyboard, hides or closes, and whenever prodiEditorSaveNow is
// called. Returns how to stop.
const prodiEditorSavers = new Set();
function prodiEditorSaveNow() { for (const fn of [...prodiEditorSavers]) try { fn(); } catch {} }
function prodiEditorFlush(fn) {
  prodiEditorSavers.add(fn);
  const hidden = () => { if (document.visibilityState === "hidden") fn(); };
  for (const name of ["blur", "pagehide", "beforeunload"]) window.addEventListener(name, fn);
  document.addEventListener("visibilitychange", hidden);
  return () => { prodiEditorSavers.delete(fn); for (const name of ["blur", "pagehide", "beforeunload"]) window.removeEventListener(name, fn); document.removeEventListener("visibilitychange", hidden); };
}
function prodiFileBlockBase() {
  if (prodiFileBlockExt) return prodiFileBlockExt;
  prodiFileBlockExt = dn.create({
    name: "prodiFile",
    group: "block",
    atom: !0,
    selectable: !0,
    draggable: !0,
    addAttributes() {
      const plain = (name) => ({ default: null, parseHTML: (el) => el.getAttribute("data-" + name), renderHTML: (attrs) => (attrs[name] == null ? {} : { ["data-" + name]: String(attrs[name]) }) });
      return { id: plain("id"), name: plain("name"), path: plain("path"), size: plain("size"), type: plain("type"), sha256: plain("sha256") };
    },
    parseHTML() { return [{ tag: "div[data-prodi-file]" }]; },
    renderHTML({ HTMLAttributes }) { return ["div", ut({ "data-prodi-file": "" }, HTMLAttributes)]; },
    renderText({ node }) { return "[" + (node.attrs.name || "file") + "]"; },
    addNodeView() {
      return ({ node, getPos, editor }) => {
        const file = { id: node.attrs.id, name: node.attrs.name || "", path: node.attrs.path || "", size: Number(node.attrs.size) || 0, type: node.attrs.type || "", ...(node.attrs.sha256 ? { sha256: node.attrs.sha256 } : {}) };
        const dom = document.createElement("div");
        dom.className = "pf-block";
        dom.setAttribute("contenteditable", "false");
        const open = document.createElement("button");
        open.type = "button"; open.className = "pf-open"; open.title = file.name; open.setAttribute("aria-label", x("Open {name}", { name: file.name }));
        open.addEventListener("click", (event) => { event.preventDefault(); prodiAttachOpen40(file); });
        const kind = prodiAttachKind40(file);
        const badge = document.createElement("span");
        badge.className = "att40-type tone-" + kind.tone; badge.textContent = kind.label;
        const label = document.createElement("span");
        label.className = "pf-label";
        const nameEl = document.createElement("span"); nameEl.className = "pf-name"; nameEl.textContent = file.name;
        const sizeEl = document.createElement("span"); sizeEl.className = "pf-size"; sizeEl.textContent = !file.path ? x("Only on the Mac it was added from") : file.size ? prodiFileSize7(file.size) : "";
        label.append(nameEl, sizeEl);
        open.append(badge, label);
        if (prodiAttachIsImage40(file)) {
          dom.classList.add("pf-image");
          const show = (url) => { if (!url) return; const img = document.createElement("img"); img.src = url; img.alt = ""; img.draggable = !1; open.textContent = ""; open.append(img); };
          const cached = prodiAttachThumbs40.get(file.path);
          if (cached) show(cached);
          else if (window.prodiBridge && window.prodiBridge.attachThumb) window.prodiBridge.attachThumb(file.path).then((url) => { if (url) prodiAttachThumbs40.set(file.path, url); show(url); }).catch(() => {});
        }
        const acts = document.createElement("div");
        acts.className = "pf-acts";
        const act = (text, run, danger) => { const b = document.createElement("button"); b.type = "button"; b.className = "pf-act" + (danger ? " danger" : ""); b.title = text; b.setAttribute("aria-label", text); b.textContent = danger ? "×" : text === x("Download") ? "↓" : "↗"; b.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); run(); }); return b; };
        acts.append(
          act(x("Download"), () => prodiAttachDownload40(file)),
          act(x("Show in Finder"), () => prodiAttachReveal40(file)),
          act(x("Remove"), () => { const at = getPos(); if (typeof at === "number") editor.chain().focus().deleteRange({ from: at, to: at + node.nodeSize }).run(); }, !0),
        );
        dom.append(open, acts);
        dom.addEventListener("contextmenu", (event) => prodiMenuShow(event, [
          { label: x("Open"), run: () => prodiAttachOpen40(file) },
          { label: x("Download"), run: () => prodiAttachDownload40(file) },
          { label: x("Show in Finder"), run: () => prodiAttachReveal40(file) },
          "-",
          { label: x("Remove"), run: () => { const at = getPos(); if (typeof at === "number") editor.chain().focus().deleteRange({ from: at, to: at + node.nodeSize }).run(); } },
        ]));
        return { dom, stopEvent: () => !0, ignoreMutation: () => !0 };
      };
    },
  });
  return prodiFileBlockExt;
}

// Puts saved files into the page at the cursor (or at `at`), then keeps an empty line after them to carry on writing.
function prodiInsertFileBlocks(editor, files, at) {
  if (!editor || editor.isDestroyed || !files || !files.length) return;
  const nodes = files.map((f) => ({ type: "prodiFile", attrs: { id: f.id, name: f.name, path: f.path, size: f.size, type: f.type, sha256: f.sha256 || null } }));
  const chain = editor.chain().focus();
  (typeof at === "number" ? chain.insertContentAt(at, nodes) : chain.insertContent(nodes)).run();
  const doc = editor.state.doc;
  if (doc.lastChild && doc.lastChild.type.name === "prodiFile") editor.chain().insertContentAt(doc.content.size, { type: "paragraph" }).focus("end").run();
}

function prodiInlineAttachButton({ editor }) {
  const [busy, setBusy] = L.useState(!1);
  const input = L.useRef(null);
  const pick = async (list) => { if (!list || !list.length) return; setBusy(!0); try { prodiInsertFileBlocks(editor, await prodiSaveFiles7(list)); } finally { setBusy(!1); } };
  return p.jsxs(L.Fragment, { children: [
    p.jsx("button", { type: "button", className: "tool-button", title: x("Attach files"), "aria-label": x("Attach files"), disabled: busy, onMouseDown: (event) => event.preventDefault(), onClick: () => input.current && input.current.click(), children: busy ? x("Attaching...") : prodiIcon("paperclip7", 16) }),
    p.jsx("input", { ref: input, type: "file", multiple: !0, hidden: !0, onChange: (event) => { pick(event.target.files); event.target.value = ""; } }),
  ] });
}

// Files dropped on the text land where they are dropped.
document.addEventListener("drop", (event) => {
  const dt = event.dataTransfer;
  if (!dt || !Array.from(dt.types || []).includes("Files")) return;
  const dom = event.target && event.target.closest ? event.target.closest(".scratch-sheet .ProseMirror") : null;
  if (!dom || !dom.editor) return;
  event.preventDefault(); event.stopImmediatePropagation();
  const editor = dom.editor;
  const spot = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
  const list = Array.from(dt.files);
  prodiSaveFiles7(list).then((saved) => {
    if (!saved.length) return;
    const $pos = spot ? editor.state.doc.resolve(spot.pos) : null;
    prodiInsertFileBlocks(editor, saved, $pos && $pos.depth ? $pos.after($pos.depth > 1 ? 1 : $pos.depth) : void 0);
  });
}, !0);
