// 1.2 layout worker: interface scale, window state and the title bar's drag strip. See mod-layout.css for the fluid widths.
//
// Interface scale. One number, the page zoom (Electron webFrame zoom, set through the preload bridge), is
//   zoom = size choice (Automatic follows the window, or Smaller 0.9, Default 1, Larger 1.2) x text size (0.92, 1, 1.1)
// The old text size used `body.style.zoom`; that is folded into this one number, so nothing scales twice (GD no longer sets
// the body zoom, see patches/layout/02-text-zoom.py). A real page zoom keeps fixed popups, tooltips, drag and drop, the
// Spark dock and the focus timer aligned, because the browser itself maps every coordinate.
// Automatic is 1 up to a window about 1700 points wide (every MacBook), then grows smoothly with the window width, never
// past 1.6 and never so far that less than 640 points of height remain.
const prodiLx = {
  mode: "auto", text: 1, info: null, listeners: new Set(), timer: null, lastButtons: 0,
  cacheKey: "prodi.layout.v1",
};
function prodiLxBridge() {
  const bridge = typeof window !== "undefined" ? window.prodiBridge : null;
  return bridge && typeof bridge.setZoom === "function" && !window.location.search.includes("surface=") ? bridge : null;
}
function prodiLxAuto(w, h) {
  const grown = w > 1700 ? Math.pow(w / 1700, 0.85) : 1;
  return Math.min(grown, 1.6, Math.max(1, h / 640));
}
function prodiLxTarget(mode, text, w, h) {
  let s = mode === "smaller" ? 0.9 : mode === "larger" ? 1.2 : mode === "default" ? 1 : prodiLxAuto(w, h);
  if (mode === "auto" && s < 1.04) s = 1;
  s *= text;
  // Never leave less than about 900 by 620 points of room, so small windows keep today's layout.
  if (s > 1) s = Math.min(s, Math.max(1, Math.min(w / 900, h / 620)));
  s = Math.min(1.8, Math.max(0.75, s));
  return Math.round(s * 50) / 50;
}
function prodiLxUpdate() {
  const bridge = prodiLxBridge();
  if (!bridge) return 1;
  const current = bridge.getZoom() || 1;
  // The window's size in points does not depend on the zoom: the page's width times its zoom.
  const w = window.innerWidth * current;
  const h = window.innerHeight * current;
  const target = prodiLxTarget(prodiLx.mode, prodiLx.text, w, h);
  if (Math.abs(target - current) >= 0.005) bridge.setZoom(target);
  // Content widths grow with the page's width once it is wider than a big laptop (see mod-layout.css).
  const grow = Math.round(Math.min(1.7, Math.max(1, w / target / 1520)) * 100) / 100;
  const root = document.documentElement;
  if (root.style.getPropertyValue("--lay-grow") !== String(grow)) root.style.setProperty("--lay-grow", String(grow));
  if (prodiLx.lastButtons !== target) { prodiLx.lastButtons = target; try { bridge.windowButtons(target); } catch {} }
  try { window.localStorage.setItem(prodiLx.cacheKey, JSON.stringify({ mode: prodiLx.mode, text: prodiLx.text })); } catch {}
  return target;
}
function prodiLxSoon() {
  clearTimeout(prodiLx.timer);
  prodiLx.timer = setTimeout(prodiLxUpdate, 140);
}
// Called from the settings effect (GD). Returns the value for body.style.zoom, which is always 1 now.
function prodiLxApply(settings, legacyZoom) {
  if (!prodiLxBridge()) return legacyZoom;
  const mode = ["auto", "smaller", "default", "larger"].includes(settings.interfaceSize) ? settings.interfaceSize : "auto";
  const text = settings.textSize === "small" ? 0.92 : settings.textSize === "large" ? 1.1 : 1;
  if (mode !== prodiLx.mode || text !== prodiLx.text || !prodiLx.ready) {
    prodiLx.mode = mode;
    prodiLx.text = text;
    prodiLx.ready = true;
    prodiLxUpdate();
  }
  return "";
}
// The menu's Bigger, Smaller and Automatic step through the same setting.
function prodiLxStep(direction) {
  const order = ["smaller", "default", "larger"];
  const now = et().settings.interfaceSize || "auto";
  let next;
  if (direction === 0) next = "auto";
  else if (now === "auto") next = direction > 0 ? "larger" : "default";
  else next = order[Math.min(order.length - 1, Math.max(0, order.indexOf(now) + direction))];
  Gt("interfaceSize", next);
  Ne(x("Interface size") + ": " + { auto: x("Automatic"), smaller: x("Smaller"), default: x("Default"), larger: x("Larger") }[next]);
}

// Window state from the main process: full screen, maximized, how many displays.
function prodiLxInfoSet(info) {
  prodiLx.info = info;
  try {
    document.body.dataset.layFull = info && info.fullScreen ? "1" : "0";
    document.body.dataset.layDisplays = String(info ? info.displays : 1);
  } catch {}
  prodiLx.listeners.forEach((listener) => { try { listener(info); } catch {} });
  prodiLxSoon();
}
// The display button shows only when the Mac has more than one display. With two, a click moves the window to the other one.
// With three or more, a click opens a menu of the displays (left to right, by name) and the window goes to the one picked.
function prodiLxDisplayName(display) {
  return display.label || x("Display {count}", { count: display.index + 1 });
}
function prodiLxDisplayButton() {
  const [info, setInfo] = L.useState(prodiLx.info);
  const [list, setList] = L.useState([]);
  const [at, setAt] = L.useState(null);
  L.useEffect(() => {
    const listener = (next) => setInfo(next);
    prodiLx.listeners.add(listener);
    return () => prodiLx.listeners.delete(listener);
  }, []);
  const count = info ? info.displays : 1;
  L.useEffect(() => {
    if (!(count > 1)) { setList([]); setAt(null); return; }
    try { window.prodiBridge.displays().then((next) => setList(Array.isArray(next) ? next : []), () => {}); } catch {}
  }, [count, info && info.display]);
  L.useEffect(() => {
    if (!at) return;
    const key = (event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setAt(null); } };
    window.addEventListener("keydown", key, !0);
    return () => window.removeEventListener("keydown", key, !0);
  }, [at]);
  if (!(count > 1)) return null;
  const others = list.filter((d) => !d.current);
  const move = (display) => { setAt(null); try { if (display) window.prodiBridge.moveToDisplay(display.id); else window.prodiBridge.moveToNextDisplay(); } catch {} };
  const label = others.length === 1 ? x("Move to {display}", { display: prodiLxDisplayName(others[0]) }) : count > 2 ? x("Move to another display") : x("Move to next display");
  return p.jsxs(p.Fragment, { children: [
    p.jsx("button", {
      type: "button", className: "tb-icon lay-display" + (at ? " on" : ""), "aria-label": label, title: label, "aria-haspopup": count > 2 ? "menu" : void 0, "aria-expanded": count > 2 ? !!at : void 0,
      onClick: (event) => { if (count > 2 && others.length > 1) setAt(at ? null : prodiFloatAt7(event.currentTarget.getBoundingClientRect(), 260, 44 * list.length + 16)); else move(others[0]); },
      children: p.jsxs("svg", { width: 17, height: 17, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
        p.jsx("rect", { x: 2.5, y: 4.5, width: 10, height: 7.5, rx: 1.6 }),
        p.jsx("path", { d: "M6 15.5h3" }),
        p.jsx("rect", { x: 13.5, y: 9, width: 8, height: 10, rx: 1.6, strokeOpacity: 0.55 }),
        p.jsx("path", { d: "M10.5 8.2h5.4m-2.1-2.2 2.2 2.2-2.2 2.2" }),
      ] }),
    }),
    at ? p.jsxs(p.Fragment, { children: [
      p.jsx("div", { className: "tp7-catch em7-catch", onPointerDown: () => setAt(null) }),
      p.jsx("div", { className: "tp7-pop pp7 lay-displays", style: at, role: "menu", "aria-label": x("Move to another display"), children: list.map((d) => p.jsxs("button", {
        type: "button", role: "menuitem", className: "pp7-item" + (d.current ? " on" : ""), disabled: d.current, onClick: () => move(d),
        children: [p.jsx("span", { className: "pp7-name", children: prodiLxDisplayName(d) }), d.current ? p.jsx("span", { className: "pp7-label", children: x("This window") }) : d.primary ? p.jsx("span", { className: "pp7-label", children: x("Main display") }) : null],
      }, d.id)) }),
    ] }) : null,
  ] });
}

// The title bar's empty part moves the window (see main.js, window:titlebar). Tabs, buttons and fields never do.
(function prodiLxStart() {
  if (typeof window === "undefined" || window.location.search.includes("surface=")) return;
  const bridge = window.prodiBridge;
  if (!bridge) return;
  // Before the first paint: the last size choice and the window's size give the zoom, so there is no jump at start.
  try {
    const cached = JSON.parse(window.localStorage.getItem(prodiLx.cacheKey) || "null");
    if (cached) { prodiLx.mode = cached.mode || "auto"; prodiLx.text = cached.text || 1; }
    prodiLxUpdate();
  } catch {}
  window.addEventListener("resize", prodiLxSoon);
  // A different display can have a different pixel ratio: look again when it changes.
  const watchRatio = () => {
    try { window.matchMedia("(resolution: " + window.devicePixelRatio + "dppx)").addEventListener("change", () => { prodiLxSoon(); watchRatio(); }, { once: true }); } catch {}
  };
  watchRatio();
  if (bridge.onWindowInfo) bridge.onWindowInfo((info) => prodiLxInfoSet(info));
  if (bridge.windowInfo) bridge.windowInfo().then((info) => info && prodiLxInfoSet(info)).catch(() => {});
  if (bridge.onMenu) bridge.onMenu((action) => {
    if (action === "zoom.in") prodiLxStep(1);
    else if (action === "zoom.out") prodiLxStep(-1);
    else if (action === "zoom.auto") prodiLxStep(0);
  });

  const empty = (target) => target && target.closest && target.closest(".prodi-titlebar")
    && !target.closest("button, input, select, textarea, a, [role=button], [role=tab], [role=menuitem], .s31-tab, .tb-search, .tb-chip, .tb-primary, .tb-icon, .s31-rem-anchor");
  let press = null, dragging = false;
  document.addEventListener("mousedown", (event) => {
    if (event.button !== 0 || !empty(event.target) || !bridge.titlebar) return;
    event.preventDefault();
    if (event.detail === 2) { press = null; bridge.titlebar("double"); return; }
    press = { x: event.screenX, y: event.screenY };
  }, true);
  document.addEventListener("mousemove", (event) => {
    if (!press || dragging) return;
    // Out of full screen takes a clearer pull, so a slip of the hand does not leave full screen.
    const need = prodiLx.info && prodiLx.info.fullScreen ? 12 : 4;
    if (Math.abs(event.screenX - press.x) + Math.abs(event.screenY - press.y) < need) return;
    dragging = true;
    bridge.titlebar("start");
  }, true);
  const stop = () => { press = null; if (dragging) { dragging = false; bridge.titlebar("end"); } };
  document.addEventListener("mouseup", stop, true);
  window.addEventListener("blur", stop);
})();

// ---------------------------------------------------------------------------------------------- Sidebar open and close, animated
// The sidebar stays on screen while it slides shut (and starts shut when it opens), so it moves like the Spark panel instead of cutting.
// phase: open, closing (sliding to nothing), closed (gone), opening (mounted at nothing, about to slide out).
function prodiUseSideAnim(hidden) {
  const [phase, setPhase] = L.useState(hidden ? "closed" : "open");
  L.useEffect(() => {
    let timer = 0, raf = 0;
    if (hidden && (phase === "open" || phase === "opening")) { setPhase("closing"); }
    else if (!hidden && (phase === "closed" || phase === "closing")) { setPhase("opening"); }
    else if (phase === "closing") { timer = window.setTimeout(() => setPhase("closed"), 260); }
    else if (phase === "opening") { raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => setPhase("open")); }); }
    return () => { window.clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [hidden, phase]);
  L.useLayoutEffect(() => {
    const shut = phase === "closing" || phase === "opening";
    document.body.classList.toggle("side-shut", shut);
    document.body.classList.toggle("side-moving", phase !== "open" && phase !== "closed");
  }, [phase]);
  return phase === "closed";
}
