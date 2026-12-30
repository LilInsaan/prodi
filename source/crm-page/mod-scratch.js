// ---------------------------------------------------------------------------------------------- Scratchbook drag handle
// One handle beside the line under the pointer in every editor (Scratchbook pages and task notes). Grab it to move a
// checklist item, bullet, numbered item or whole block. Replaces the old prodi-item-grip and pb-grip code.
//
// Why this exists: the old handle chose its line from the element under the pointer. On the way from the text to the
// handle (left, over the list's own padding) that element became the list itself, so the handle jumped to the top of the
// whole list, further away the deeper the item sat. The line is now chosen only from the pointer's height, the handle
// sits in a gutter that counts as part of the editor, and the drag shows exactly one item.
(() => {
  if (typeof document === "undefined") return;
  const EDITORS = ".ProseMirror[contenteditable=true]";
  const GUTTER = 48;
  const S = { grip: null, line: null, dim: null, ghost: null, root: null, block: null, drag: null, last: null, raf: 0, hide: 0, scroll: 0, menu: null };
  const rect = (el) => el.getBoundingClientRect();
  const isList = (el) => el.tagName === "UL" || el.tagName === "OL";
  const skipChild = (el) => el.tagName === "BR" || (typeof el.className === "string" && el.className.indexOf("ProseMirror-") >= 0);

  function parts() {
    if (S.grip) return;
    const grip = document.createElement("button");
    grip.type = "button";
    grip.tabIndex = -1;
    grip.className = "sb-grip";
    grip.setAttribute("aria-label", x("Drag to move, click for options"));
    grip.title = x("Drag to move, click for options");
    grip.innerHTML = '<svg width="12" height="16" viewBox="0 0 12 16" aria-hidden="true"><circle cx="3.5" cy="3" r="1.4"/><circle cx="8.5" cy="3" r="1.4"/><circle cx="3.5" cy="8" r="1.4"/><circle cx="8.5" cy="8" r="1.4"/><circle cx="3.5" cy="13" r="1.4"/><circle cx="8.5" cy="13" r="1.4"/></svg>';
    const line = document.createElement("div");
    line.className = "sb-line";
    const dim = document.createElement("div");
    dim.className = "sb-dim";
    const ghost = document.createElement("div");
    ghost.className = "sb-ghost";
    document.body.append(grip, line, dim, ghost);
    Object.assign(S, { grip, line, dim, ghost });
    grip.addEventListener("mouseenter", () => window.clearTimeout(S.hide));
    grip.addEventListener("mouseleave", hideSoon);
    grip.addEventListener("pointerdown", gripDown);
    grip.addEventListener("pointermove", gripMove);
    grip.addEventListener("pointerup", (event) => finish(event, !0));
    grip.addEventListener("pointercancel", (event) => finish(event, !1));
    grip.addEventListener("lostpointercapture", (event) => { if (S.drag) finish(event, !1); });
  }

  // The editor's own box can be shorter than its content (the content overflows it), so its bottom is the last child's.
  function bounds(root) {
    const b = rect(root);
    let bottom = b.bottom;
    for (let el = root.lastElementChild; el; el = el.previousElementSibling) {
      if (skipChild(el)) continue;
      bottom = Math.max(bottom, rect(el).bottom);
      break;
    }
    return { left: b.left, right: b.right, top: b.top, bottom, width: b.width, height: bottom - b.top };
  }
  // ---- geometry: which editor and which line is under a point (decided by height only, never by the element hit)
  function rootAt(px, py) {
    let best = null, area = Infinity;
    for (const root of document.querySelectorAll(EDITORS)) {
      const b = bounds(root);
      if (!b.width || !b.height) continue;
      const rtl = getComputedStyle(root).direction === "rtl";
      const left = b.left - (rtl ? 0 : GUTTER), right = b.right + (rtl ? GUTTER : 0);
      if (px < left || px > right || py < b.top || py > b.bottom) continue;
      // Something drawn over the page (the sticky toolbar, a menu) means the pointer is not on the text.
      const probe = document.elementFromPoint(Math.min(Math.max(px, b.left + 4), b.right - 4), py);
      if (!probe || !(root.contains(probe) || probe.closest(".sb-grip"))) continue;
      if (b.width * b.height < area) { best = root; area = b.width * b.height; }
    }
    return best;
  }
  function nestedList(li) {
    return li.querySelector(":scope > ul, :scope > ol, :scope > div > ul, :scope > div > ol");
  }
  function liRow(li) {
    const b = rect(li);
    let bottom = b.bottom;
    const nested = nestedList(li);
    if (nested) { const nb = rect(nested); if (nb.top > b.top) bottom = Math.min(bottom, nb.top); }
    return { el: li, li: !0, top: b.top, bottom: Math.max(bottom, b.top + 1), left: b.left, right: b.right, full: b.bottom };
  }
  // Every line you can grab: each list item at any depth, and every top-level block that is not a list.
  function itemRows(root) {
    const rows = [];
    for (const child of root.children) {
      if (skipChild(child)) continue;
      if (isList(child)) { for (const li of child.querySelectorAll("li")) rows.push(liRow(li)); continue; }
      const b = rect(child);
      if (b.height > 0) rows.push({ el: child, li: !1, top: b.top, bottom: b.bottom, left: b.left, right: b.right, full: b.bottom });
    }
    return rows;
  }
  // Top-level blocks, lists as one block each (the targets when a plain block is moved).
  function topRows(root) {
    const rows = [];
    for (const child of root.children) {
      if (skipChild(child)) continue;
      const b = rect(child);
      if (b.height > 0) rows.push({ el: child, li: !1, top: b.top, bottom: b.bottom, left: b.left, right: b.right, full: b.bottom });
    }
    return rows;
  }
  const gap = (row, py) => (py < row.top ? row.top - py : py > row.bottom ? py - row.bottom : 0);
  function pickRow(rows, py, prevEl) {
    let best = null, bd = Infinity, prev = null, pd = Infinity;
    for (const row of rows) {
      const d = gap(row, py);
      if (d < bd) { bd = d; best = row; }
      if (row.el === prevEl) { pd = d; prev = row; }
    }
    // Stay on the current line while the pointer is about as close to it as to any other.
    if (prev && pd <= bd + 3) return { row: prev, d: pd };
    return { row: best, d: bd };
  }
  const sameList = (a, b) => {
    const pa = a.parentElement, pb = b.parentElement;
    return !!pa && !!pb && pa.tagName === pb.tagName && (pa.getAttribute("data-type") || "") === (pb.getAttribute("data-type") || "");
  };
  function lineBox(row) {
    const lead = row.el.querySelector("p, h1, h2, h3, h4, h5, h6") || row.el;
    const lb = rect(lead);
    const lh = parseFloat(getComputedStyle(lead).lineHeight) || 22;
    return { top: lb.top, height: Math.max(0, Math.min(lh, lb.height || lh)) };
  }

  // ---- the handle
  // The handle sits beside the line's first row. When that row is under something drawn over the page (the sticky name, tab bar
  // and toolbar of a scrolled page, a menu) or outside the window, the handle is not shown: it is fixed above everything and would
  // otherwise paint over the tab bar or the toolbar. Both ends of the handle must be over the editor itself.
  function visible(root, top) {
    const rb = rect(root);
    const px = Math.min(Math.max(rb.left + 4, 0), rb.right - 4);
    for (const y of [top + 1, top + 21]) {
      if (y < 0 || y > window.innerHeight) return !1;
      const probe = document.elementFromPoint(px, y);
      if (!probe || !root.contains(probe)) return !1;
    }
    return !0;
  }
  function show(root, row) {
    parts();
    const grip = S.grip;
    const rb = rect(root);
    const rtl = getComputedStyle(root).direction === "rtl";
    const box = lineBox(row);
    const top = Math.round(box.top + (box.height - 22) / 2);
    if (!visible(root, top)) { hideSoon(); return; }
    const left = rtl ? Math.min(window.innerWidth - 22, rb.right + 2) : Math.max(2, rb.left - 22);
    grip.style.left = left + "px";
    grip.style.top = top + "px";
    grip.classList.add("on");
    S.root = root;
    S.block = row;
  }
  function hideNow() {
    if (S.drag || S.menu || !S.grip) return;
    S.grip.classList.remove("on");
    S.block = null;
  }
  function hideSoon() {
    window.clearTimeout(S.hide);
    S.hide = window.setTimeout(hideNow, 220);
  }
  function update() {
    const last = S.last;
    if (!last || S.drag || S.menu) return;
    if (last.t && last.t.closest && last.t.closest(".sb-grip")) { window.clearTimeout(S.hide); return; }
    const root = rootAt(last.x, last.y);
    if (!root) { hideSoon(); return; }
    const { row, d } = pickRow(itemRows(root), last.y, S.block && S.root === root ? S.block.el : null);
    if (!row || d > 10) { hideSoon(); return; }
    window.clearTimeout(S.hide);
    show(root, row);
  }
  function schedule() {
    if (S.raf) return;
    S.raf = window.requestAnimationFrame(() => { S.raf = 0; update(); });
  }
  document.addEventListener("mousemove", (event) => {
    if (S.drag) return;
    S.last = { x: event.clientX, y: event.clientY, t: event.target };
    schedule();
  }, { passive: !0 });
  // The page scrolling under a resting pointer changes which line is under it.
  document.addEventListener("scroll", () => {
    if (S.drag || !S.grip || !S.grip.classList.contains("on") || !S.last) return;
    S.last.t = null;
    schedule();
  }, { capture: !0, passive: !0 });

  // ---- document positions
  function rangeOf(view, el) {
    const inner = el.tagName === "LI" ? el.querySelector("p, h1, h2, h3, h4, h5, h6") || el : el;
    let pos;
    try { pos = view.posAtDOM(inner, 0); } catch { return null; }
    if (pos < 0) return null;
    const doc = view.state.doc;
    const $p = doc.resolve(pos);
    for (let depth = $p.depth; depth > 0; depth -= 1) {
      let dom = null;
      try { dom = view.nodeDOM($p.before(depth)); } catch { dom = null; }
      if (dom === el) return { from: $p.before(depth), to: $p.after(depth), node: $p.node(depth) };
    }
    try {
      const node = doc.nodeAt(pos);
      if (node && view.nodeDOM(pos) === el) return { from: pos, to: pos + node.nodeSize, node };
    } catch {}
    return null;
  }

  // ---- the drag
  function gripDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const root = S.root;
    if (!root || !root.isConnected || !root.editor || !S.block) return;
    event.preventDefault();
    event.stopPropagation();
    const gb = rect(S.grip);
    // The line is read again from the handle's own height, so a stale hover can never pick another one.
    const { row } = pickRow(itemRows(root), gb.top + gb.height / 2, S.block.el);
    if (!row) return;
    const view = root.editor.view;
    if (!rangeOf(view, row.el)) return;
    window.clearTimeout(S.hide);
    S.drag = { root, view, doc: view.state.doc, row, startX: event.clientX, startY: event.clientY, active: !1, target: null, y: event.clientY, scrollBox: null, raf: 0 };
    try { S.grip.setPointerCapture(event.pointerId); } catch {}
    window.addEventListener("keydown", dragKey, !0);
    window.addEventListener("blur", dragBlur);
  }
  function dragKey(event) {
    if (event.key === "Escape" && S.drag) { event.preventDefault(); event.stopPropagation(); finish(event, !1); }
  }
  function dragBlur() { if (S.drag) finish(null, !1); }
  function scrollParent(el) {
    for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight) return node;
    }
    return null;
  }
  function activate(d) {
    parts();
    d.active = !0;
    const el = d.row.el;
    const b = rect(el);
    // One preview: a copy of exactly this line (with its own sub-items), floating beside the pointer.
    const ghost = S.ghost;
    ghost.replaceChildren();
    const holder = document.createElement("div");
    holder.className = d.root.className.replace(/\bProseMirror\S*/g, "").trim() + " sb-ghost-body";
    const rootStyle = getComputedStyle(d.root);
    Object.assign(holder.style, { fontFamily: rootStyle.fontFamily, fontSize: rootStyle.fontSize, lineHeight: rootStyle.lineHeight, color: rootStyle.color, direction: rootStyle.direction, position: "absolute", left: "0px", top: "0px", width: Math.round(rect(el.parentElement || d.root).width) + "px" });
    const copy = el.cloneNode(!0);
    for (const node of [copy, ...copy.querySelectorAll("*")]) { node.removeAttribute("id"); node.removeAttribute("contenteditable"); }
    if (d.row.li && el.parentElement) { const shell = el.parentElement.cloneNode(!1); shell.appendChild(copy); holder.appendChild(shell); }
    else holder.appendChild(copy);
    const height = Math.min(Math.round(b.height), 132);
    Object.assign(ghost.style, { left: Math.round(b.left - 6) + "px", top: "0px", width: Math.round(b.width + 12) + "px", height: height + 4 + "px", transform: "translate3d(0," + Math.round(b.top - 2) + "px,0)" });
    ghost.appendChild(holder);
    ghost.classList.add("on");
    // Shift the copy so its line sits exactly where the original sits inside the preview box.
    const gb = rect(ghost), cb = rect(copy);
    holder.style.transform = "translate(" + Math.round(6 - (cb.left - gb.left)) + "px," + Math.round(2 - (cb.top - gb.top)) + "px)";
    d.grabY = d.startY - b.top + 2;
    d.ghostH = height + 4;
    d.scrollBox = scrollParent(d.root);
    const tip = document.querySelector(".s31-tip");
    if (tip) { tip.classList.remove("on"); tip.style.setProperty("display", "none", "important"); }
    S.grip.classList.add("dragging");
    S.grip.removeAttribute("title");
    S.grip.removeAttribute("aria-label");
    S.grip.removeAttribute("data-s31-title");
    document.body.classList.add("prodi-reordering");
    S.dim.classList.add("on");
    loop(d);
  }
  function pickTarget(d, py) {
    const rb = bounds(d.root);
    if (py < rb.top - 80 || py > rb.bottom + 80) return null;
    const src = d.row.el;
    const rows = d.row.li ? itemRows(d.root).filter((r) => r.li && sameList(r.el, src)) : topRows(d.root);
    let best = null, bd = Infinity;
    for (const row of rows) { const g = gap(row, py); if (g < bd) { bd = g; best = row; } }
    if (!best || best.el === src || src.contains(best.el)) return null;
    let target = best, place = py < (best.top + best.bottom) / 2 ? "before" : "after";
    if (place === "after" && best.li) {
      // The lower half of a line that has sub-items drops in as the first of them.
      const nested = nestedList(best.el);
      const kid = nested && nested.firstElementChild;
      const kidRow = kid && rows.find((r) => r.el === kid);
      if (kidRow) { target = kidRow; place = "before"; }
    }
    if (target.el === src || src.contains(target.el)) return null;
    // Dropping a line where it already is does nothing, so no line is drawn there.
    const next = place === "after" ? target.el.nextElementSibling : null;
    const prev = place === "before" ? target.el.previousElementSibling : null;
    if ((next && next === src) || (prev && prev === src)) return null;
    return { row: target, place };
  }
  function render(d) {
    const el = d.row.el;
    if (!el.isConnected) { finish(null, !1); return; }
    const b = rect(el);
    const dim = S.dim.style;
    dim.left = Math.round(b.left - 4) + "px"; dim.top = Math.round(b.top - 1) + "px"; dim.width = Math.round(b.width + 8) + "px"; dim.height = Math.round(b.height + 2) + "px";
    const top = Math.max(0, Math.min(window.innerHeight - d.ghostH, d.y - d.grabY));
    S.ghost.style.transform = "translate3d(0," + Math.round(top) + "px,0)";
    d.target = pickTarget(d, d.y);
    const line = S.line;
    if (!d.target) { line.classList.remove("on"); return; }
    const r = d.target.row;
    const rb = rect(d.root);
    line.style.left = Math.round(r.left) + "px";
    line.style.width = Math.max(40, Math.round(Math.min(r.right, rb.right) - r.left)) + "px";
    line.style.top = Math.round((d.target.place === "before" ? r.top : r.li ? r.full : r.bottom) - 2) + "px";
    line.classList.add("on");
  }
  // Scrolls the page while the pointer rests near its top or bottom edge. Runs only during a drag.
  function loop(d) {
    if (d.raf) return;
    const tick = () => {
      d.raf = 0;
      if (S.drag !== d) return;
      const box = d.scrollBox;
      if (box) {
        const sb = rect(box);
        const edge = 48;
        let speed = 0;
        if (d.y < sb.top + edge) speed = -Math.ceil(Math.min(1, (sb.top + edge - d.y) / edge) * 16);
        else if (d.y > sb.bottom - edge) speed = Math.ceil(Math.min(1, (d.y - (sb.bottom - edge)) / edge) * 16);
        if (speed) {
          const before = box.scrollTop;
          box.scrollTop = before + speed;
          if (box.scrollTop !== before) render(d);
        }
      }
      d.raf = window.requestAnimationFrame(tick);
    };
    d.raf = window.requestAnimationFrame(tick);
  }
  function gripMove(event) {
    const d = S.drag;
    if (!d) return;
    d.y = event.clientY;
    if (!d.active) {
      if (Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < 3) return;
      activate(d);
    }
    render(d);
  }
  function applyDrop(d) {
    const { view } = d;
    if (!d.target || view.state.doc !== d.doc) return;
    const s = rangeOf(view, d.row.el), t = rangeOf(view, d.target.row.el);
    if (!s || !t) return;
    const doc = view.state.doc;
    if (d.row.li) {
      if (s.node.type !== t.node.type) return;
      if (doc.resolve(s.from).parent.type !== doc.resolve(t.from).parent.type) return;
    }
    if (t.from >= s.from && t.to <= s.to) return;
    const at = d.target.place === "before" ? t.from : t.to;
    if (at >= s.from && at <= s.to) return;
    const tr = view.state.tr;
    // A list left with no item is not allowed, so when this was the last item its whole list goes.
    const $s = doc.resolve(s.from);
    if ($s.depth > 0 && $s.parent.childCount === 1 && /list/i.test($s.parent.type.name)) tr.delete($s.before(), $s.after());
    else tr.delete(s.from, s.to);
    const pos = tr.mapping.map(at);
    tr.insert(pos, s.node);
    try { tr.setSelection(view.state.selection.constructor.near(tr.doc.resolve(pos + 1), 1)); } catch {}
    view.dispatch(tr.scrollIntoView());
    view.focus();
  }
  // ---- the menu a click on the handle opens
  function removeRange(view, r) {
    const tr = view.state.tr;
    const $s = view.state.doc.resolve(r.from);
    if ($s.depth > 0 && $s.parent.childCount === 1 && /list/i.test($s.parent.type.name)) tr.delete($s.before(), $s.after());
    else tr.delete(r.from, r.to);
    if (!tr.doc.childCount) tr.insert(0, view.state.schema.nodes.paragraph.create());
    return tr;
  }
  function closeMenu() {
    const menu = S.menu;
    if (!menu) return;
    S.menu = null;
    menu.remove();
    window.removeEventListener("mousedown", menuOutside, !0);
    window.removeEventListener("keydown", menuKey, !0);
    window.removeEventListener("blur", closeMenu);
    window.removeEventListener("resize", closeMenu);
    document.removeEventListener("scroll", closeMenu, !0);
    if (S.grip) S.grip.classList.remove("on");
  }
  function menuOutside(event) { if (S.menu && !S.menu.contains(event.target)) closeMenu(); }
  function menuKey(event) {
    if (!S.menu) return;
    const items = [...S.menu.querySelectorAll("button")];
    const at = items.indexOf(document.activeElement);
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeMenu(); }
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); items[(at + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
    else if (event.key === "Home" || event.key === "End") { event.preventDefault(); items[event.key === "Home" ? 0 : items.length - 1].focus(); }
  }
  function openMenu(d, grip) {
    closeMenu();
    const { view, row } = d;
    const entries = [
      [x("Duplicate"), () => {
        const r = rangeOf(view, row.el);
        if (!r) return;
        view.dispatch(view.state.tr.insert(r.to, r.node).scrollIntoView());
      }],
      [x("Delete"), () => {
        const r = rangeOf(view, row.el);
        if (!r) return;
        view.dispatch(removeRange(view, r).scrollIntoView());
      }, !0],
    ];
    const menu = document.createElement("div");
    menu.className = "context-menu sb-block-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", x("Line"));
    menu.style.zIndex = "2147483001";
    for (const [label, run, danger] of entries) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "menu-item" + (danger ? " danger" : "");
      b.setAttribute("role", "menuitem");
      b.textContent = label;
      b.addEventListener("click", () => { closeMenu(); run(); view.focus(); });
      menu.append(b);
    }
    document.body.append(menu);
    S.menu = menu;
    const gb = rect(grip), w = menu.offsetWidth, h = menu.offsetHeight;
    const rtl = getComputedStyle(d.root).direction === "rtl";
    menu.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, rtl ? gb.right - w : gb.left)) + "px";
    menu.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, gb.bottom + 4)) + "px";
    grip.classList.add("on");
    // The opening click's release never picks an item; the first item is focused for the keyboard.
    menu.querySelector("button").focus({ preventScroll: !0 });
    window.addEventListener("mousedown", menuOutside, !0);
    window.addEventListener("keydown", menuKey, !0);
    window.addEventListener("blur", closeMenu);
    window.addEventListener("resize", closeMenu);
    document.addEventListener("scroll", closeMenu, { capture: !0, passive: !0 });
  }
  function finish(event, apply) {
    const d = S.drag;
    if (!d) return;
    S.drag = null;
    if (d.raf) window.cancelAnimationFrame(d.raf);
    window.removeEventListener("keydown", dragKey, !0);
    window.removeEventListener("blur", dragBlur);
    const grip = S.grip;
    try { if (event && event.pointerId != null) grip.releasePointerCapture(event.pointerId); } catch {}
    S.line.classList.remove("on");
    S.dim.classList.remove("on");
    S.ghost.classList.remove("on");
    S.ghost.replaceChildren();
    document.body.classList.remove("prodi-reordering");
    const tip = document.querySelector(".s31-tip");
    if (tip) tip.style.removeProperty("display");
    grip.classList.remove("dragging");
    grip.title = x("Drag to move, click for options");
    grip.setAttribute("aria-label", x("Drag to move, click for options"));
    if (apply && d.active) {
      try { applyDrop(d); } catch (error) { console.warn("Prodi: move", error); }
    } else if (apply && event && event.type === "pointerup") {
      // A click without a drag opens the line's menu (delete, duplicate), the way Notion's handle does.
      openMenu(d, grip);
      S.block = null;
      return;
    }
    grip.classList.remove("on");
    S.block = null;
    // Show the handle again where the pointer is, once the editor has redrawn.
    if (event && event.clientX != null) { S.last = { x: event.clientX, y: event.clientY, t: null }; schedule(); }
  }
})();

// ---------------------------------------------------------------------------------------------- the room below the last line
// A Scratchbook page has empty room after its last line (mod-scratch.css). A click there continues writing at the end of the page.
(() => {
  if (typeof document === "undefined") return;
  document.addEventListener("mousedown", (event) => {
    const target = event.target;
    if (event.button !== 0 || !(target instanceof Element)) return;
    const pm = target.matches(".sb2-sheet .scratch-sheet, .sb2-sheet .scratch-sheet .rich-body") ? target.querySelector(".ProseMirror[contenteditable=true]") : target.matches(".sb2-sheet .scratch-sheet .ProseMirror[contenteditable=true]") ? target : null;
    const last = pm && pm.lastElementChild;
    if (!pm || !pm.editor || !last || event.clientY < last.getBoundingClientRect().bottom + 8) return;
    event.preventDefault();
    pm.editor.chain().focus("end").run();
  });
})();
