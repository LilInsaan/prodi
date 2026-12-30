// ====================================================================================================
// Small pieces of interface code that the hooks in hooks_ui.py call from the built page: the rewards ring that grows with its number,
// the Undo in the points popup, the Scratchbook page name box, and keeping the open page's tab in view.
// ====================================================================================================

// ---- Rewards card in the sidebar: the ring grows with the number inside it.
// The label is measured in the real font, then the ring is made wide enough for it to sit inside with room to breathe.
const prodiRingMeasure = { ctx: null, cache: new Map() };
function prodiRingFit(label) {
  const text = String(label);
  const hit = prodiRingMeasure.cache.get(text);
  if (hit) return hit;
  let width = text.length * 8.6;
  try {
    if (!prodiRingMeasure.ctx) prodiRingMeasure.ctx = document.createElement("canvas").getContext("2d");
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";
    prodiRingMeasure.ctx.font = "750 14px " + family;
    width = prodiRingMeasure.ctx.measureText(text).width;
  } catch {}
  // The ring is 48 px for short numbers. The room inside a ring is its width less the stroke and a margin on both sides.
  const MIN = 48, MAX = 92, GAP = 22;
  let size = Math.ceil(Math.min(MAX, Math.max(MIN, width + GAP)));
  if (size % 2) size += 1;
  let font = 14;
  if (width + GAP > MAX) font = Math.max(10, Math.floor(14 * (MAX - GAP) / width));
  const fit = { size, font };
  if (prodiRingMeasure.cache.size > 60) prodiRingMeasure.cache.clear();
  prodiRingMeasure.cache.set(text, fit);
  return fit;
}

// ---- The points popup after a task is done: Undo inside it.
// It is the same undo as the toast's (the whole change, points included), so it is only offered while that undo is still the
// last change made.
function prodiMomentUndoReady() {
  try { return !!qf && qf.label === "Task done"; } catch { return !1; }
}
function prodiMomentUndo() {
  if (!prodiMomentUndoReady()) return null;
  return p.jsx("button", {
    type: "button", className: "mm9-btn ghost mm9-undo",
    onClick: (event) => { event.stopPropagation(); prodiMomentClose9(); gp(); },
    children: x("Undo"),
  });
}

// ---- Scratchbook page names: the name box opens with its text selected and keeps focus.
function prodiSbNameRef(el) {
  if (!el || el.dataset.f) return;
  el.dataset.f = "1";
  el.focus();
  el.select();
  // The box grows with what is typed, so a long name is never cut while it is being written.
  const fit = () => { el.style.width = Math.min(Math.max(150, el.value.length * 8.4 + 28), Math.round(window.innerWidth * 0.6)) + "px"; };
  fit();
  el.addEventListener("input", fit);
}

// ---- Scratchbook: the open page's tab is always scrolled into view (long names make the strip scroll).
(() => {
  if (typeof document === "undefined" || window.location.search.includes("surface=")) return;
  let last = "";
  window.setInterval(() => {
    const on = document.querySelector(".sb2-tabs .sb2-tab.on");
    if (!on) { last = ""; return; }
    const key = (on.textContent || "") + ":" + on.offsetLeft;
    if (key === last) return;
    last = key;
    try { on.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch {}
  }, 500);
})();

// ---- Animations that run on the compositor (the streak flame, mod-ui.css) pause while the window is not in use: #root.prodi-still is on
// while the window is unfocused or hidden (on #root, because every module style is scoped inside body). Three listeners, no timer.
// A minimized window has no display clock, so an animation left running there spins the compositor flat out.
(() => {
  if (typeof document === "undefined" || window.location.search.includes("surface=")) return;
  const set = () => { const root = document.getElementById("root"); if (root) root.classList.toggle("prodi-still", document.hidden || !document.hasFocus()); };
  window.addEventListener("focus", set);
  window.addEventListener("blur", set);
  document.addEventListener("visibilitychange", set);
  set();
})();
