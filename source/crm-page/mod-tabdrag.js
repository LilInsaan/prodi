// ---------------------------------------------------------------------------------------------- tabs that drag like Chrome's (mod-tabdrag)
// One engine for both tab strips (the title bar tabs and the Scratchbook page tabs). Press a tab and move: after a few pixels it lifts
// and follows the pointer along the strip, continuously, keeping the spot where it was grabbed; the other tabs slide aside (a short
// transform transition) as its middle passes theirs; on release it glides into the gap and only then is the new order saved. Nothing
// snaps or jumps. Escape, or losing the pointer, puts everything back. Moves are transforms on the tabs themselves, nothing re-renders
// while dragging, and a click right after a drag is swallowed so the tab under the pointer does not open.
//
// prodiStripDrag(event, { item, items, commit, strip }): item is the pressed tab element, items() the strip's tab elements in DOM
// order, commit(from, to) saves the order (DOM indexes), strip bounds the movement. The Scratchbook's page tabs and groups use it from
// mod-tabs.js (a group's label drags the whole group).
const prodiStripDragGlide = 150;
// o.units(), when given, groups the strip into units that move as one (a Scratchbook group: its label and its tabs); each unit is a
// list of elements in DOM order. o.track(d) runs after every move (d.units, d.from, d.to, d.mid, d.boxes, d.shift, d.dir), o.changed(d)
// says whether a release with the order unchanged still changes something, and o.cancel() runs when the drag is put back.
function prodiStripDrag(event, o) {
  if (event.button !== 0 || event.pointerType === "touch" && !event.isPrimary) return;
  const item = o.item, startX = event.clientX, startY = event.clientY;
  let d = null;
  const each = (unit, fn) => unit.forEach(fn);
  const start = () => {
    const units = o.units ? o.units() : o.items().map((el) => [el]);
    const from = units.findIndex((u) => u.includes(item));
    if (from < 0) return null;
    const boxes = units.map((u) => {
      const rs = u.map((el) => el.getBoundingClientRect());
      const left = Math.min(...rs.map((r) => r.left)), right = Math.max(...rs.map((r) => r.right));
      return { left, right, width: right - left };
    });
    const own = boxes[from];
    // The slot a unit gives up is its width plus the gap to its neighbour.
    let gap = 0;
    const next = boxes[from + 1] || boxes[from - 1];
    if (next) gap = Math.max(0, next.left > own.left ? next.left - own.right : own.left - next.right);
    const sb = (o.strip || item.parentElement).getBoundingClientRect();
    const minX = Math.min(...boxes.map((b) => b.left)), maxX = Math.max(...boxes.map((b) => b.right));
    units.forEach((u, i) => each(u, (el) => { el.classList.add(i === from ? "prodi-tab-lifted" : "prodi-tab-slide"); if (i === from && u.length > 1) el.classList.add("prodi-tab-unit"); }));
    document.body.classList.add("prodi-tab-dragging");
    // Reading order runs right to left in Arabic: dir is +1 when the next unit sits to the right.
    const dir = boxes.length > 1 ? (boxes[boxes.length - 1].left >= boxes[0].left ? 1 : -1) : 1;
    // It may reach one pixel past the end units, so it can pass their middle and take the last place.
    return { units, list: units.flat(), from, boxes, gap, dir, slot: own.width + gap, lo: Math.max(sb.left, minX) - own.left - 1, hi: Math.min(sb.right, maxX) - own.right + 1, dx: 0, to: from, mid: own.left + own.width / 2, shift: units.map(() => 0) };
  };
  const layout = () => {
    // Pushed against the end of the strip it counts as past every unit, whatever their widths (a wide tab could not pass a narrow last one by its middle).
    const own = d.boxes[d.from], mid = own.left + own.width / 2 + d.dx, test = d.raw > 0 && d.raw >= d.hi ? Infinity : d.raw < 0 && d.raw <= d.lo ? -Infinity : mid;
    let to = d.from;
    d.units.forEach((u, i) => {
      if (i === d.from) return;
      const b = d.boxes[i], c = b.left + b.width / 2;
      const leftOf = c < own.left + own.width / 2;
      const moved = leftOf ? test < c : test > c;
      const shift = moved ? (leftOf ? d.slot : -d.slot) : 0;
      if (moved) to += i < d.from ? -1 : 1;
      if (shift !== d.shift[i]) { d.shift[i] = shift; each(u, (el) => { el.style.transform = shift ? "translate3d(" + shift + "px,0,0)" : ""; }); }
    });
    d.to = to;
    d.mid = mid;
    each(d.units[d.from], (el) => { el.style.transform = "translate3d(" + d.dx + "px,0,0)"; });
    if (o.track) o.track(d);
  };
  const move = (e) => {
    if (!d) {
      if (Math.abs(e.clientX - startX) < 6 || Math.abs(e.clientY - startY) > Math.abs(e.clientX - startX) * 2) return;
      d = start();
      if (!d) { end(null); return; }
      try { item.setPointerCapture(event.pointerId); } catch {}
      window.getSelection && window.getSelection().removeAllRanges();
    }
    e.preventDefault();
    d.raw = e.clientX - startX;
    d.dx = Math.max(d.lo, Math.min(d.hi, d.raw));
    layout();
  };
  const reset = () => {
    for (const el of d.list) { el.classList.remove("prodi-tab-slide", "prodi-tab-lifted", "prodi-tab-settle", "prodi-tab-unit"); el.style.transform = ""; }
    document.body.classList.remove("prodi-tab-dragging");
  };
  const key = (e) => { if (e.key === "Escape" && d) { e.preventDefault(); e.stopPropagation(); end(null, !0); } };
  function end(e, cancel) {
    window.removeEventListener("pointermove", move, !0);
    window.removeEventListener("pointerup", end, !0);
    window.removeEventListener("pointercancel", cancelled, !0);
    window.removeEventListener("keydown", key, !0);
    if (!d) return;
    const stop = (c) => { c.stopPropagation(); c.preventDefault(); };
    window.addEventListener("click", stop, { capture: !0, once: !0 });
    window.setTimeout(() => window.removeEventListener("click", stop, { capture: !0 }), 80);
    const done = d;
    const mine = done.units[done.from];
    if (cancel || (done.to === done.from && !(o.changed && o.changed(done)))) {
      // Back to where it was, gliding.
      each(mine, (el) => { el.classList.add("prodi-tab-settle"); el.style.transform = ""; });
      done.units.forEach((u, i) => { if (i !== done.from) each(u, (el) => { el.style.transform = ""; }); });
      if (o.cancel) o.cancel();
      window.setTimeout(reset, prodiStripDragGlide);
      return;
    }
    // Into the gap: the sum of the slots of the units it passed.
    let target = 0;
    done.units.forEach((u, i) => { if (done.shift[i]) target -= Math.sign(done.shift[i]) * (done.boxes[i].width + done.gap); });
    each(mine, (el) => { el.classList.add("prodi-tab-settle"); el.style.transform = "translate3d(" + target + "px,0,0)"; });
    window.setTimeout(() => {
      // The strip re-renders in the new order; the transforms come off in the same frame, so nothing flickers.
      const parent = item.parentElement;
      let cleared = !1;
      const clear = () => { if (cleared) return; cleared = !0; observer.disconnect(); reset(); };
      const observer = new MutationObserver(clear);
      if (parent) observer.observe(parent, { childList: !0 });
      try { o.commit(done.from, done.to, done); } catch (error) { console.warn("Prodi: tab move", error); }
      window.setTimeout(clear, 250);
    }, prodiStripDragGlide);
  }
  const cancelled = (e) => end(e, !0);
  window.addEventListener("pointermove", move, !0);
  window.addEventListener("pointerup", end, !0);
  window.addEventListener("pointercancel", cancelled, !0);
  window.addEventListener("keydown", key, !0);
}

// The title bar tabs.
function prodiTabDragStrip31(event, tab) {
  if (event.target.closest && event.target.closest(".s31-tab-x")) return;
  const tabEl = event.currentTarget;
  const strip = tabEl.parentElement;
  prodiStripDrag(event, {
    item: tabEl, strip,
    items: () => [...strip.querySelectorAll(":scope > .s31-tab")],
    commit: (from, to) => {
      const tabs = prodiTabs31State.tabs;
      if (!tabs[from] || tabs[from].id !== tab.id) return;
      const [moved] = tabs.splice(from, 1);
      tabs.splice(to, 0, moved);
      prodiTabsSave31();
    },
  });
}

