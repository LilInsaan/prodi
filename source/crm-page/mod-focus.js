// ------------------------------------------------------------------------------------------------ Focus, timer and breaks (rebuild)
// One engine (fx*), one body (prodiFocusBody) used by the title-bar popover, the Focus view and the Home card.
// The stored format is unchanged: timer {mode,status,durationMilliseconds,remainingMilliseconds,endsAt,startedAt,taskId,listId,tag,
// intention,cycle,checkIn} and sessions {id,taskId,listId,tag,kind,start,end,minutes,intention,complete,manual}. See FOCUS-DESIGN.md.
// Session completion (wall clock, sound, notification) stays in q3()/sq(). A finished session goes straight back to the idle
// focus phase: no wrap-up screen, no break chooser and no automatic break. A break is only ever started from the cup button.

function fxMs(d, mode) { return Vs(d.settings, mode); }
function fxResetTimer(d, mode) {
  const t = d.timer;
  t.mode = mode; t.status = "idle"; t.durationMilliseconds = fxMs(d, mode); t.remainingMilliseconds = t.durationMilliseconds; t.endsAt = null; t.startedAt = null;
}
// A task that was finished or deleted while its session ran is not the target of the next session.
function fxDropDone(d) {
  const t = d.timer;
  if (t.taskId && !d.tasks.some((task) => task.id === t.taskId && !task.done)) t.taskId = null;
}
// Saves the elapsed part of a focus phase that ends early (at least one full minute).
function fxPartial(d, now) {
  const t = d.timer;
  if (t.mode !== "focus" || t.status === "idle" || !t.startedAt) return;
  const left = t.status === "running" && t.endsAt ? Math.max(0, t.endsAt - now) : t.remainingMilliseconds;
  const minutes = Math.floor((t.durationMilliseconds - left) / 6e4);
  if (minutes < 1) return;
  d.sessions.push({ id: hi(), taskId: t.taskId, listId: t.taskId ? null : t.listId ?? null, tag: t.taskId ? null : t.tag ?? null, kind: "focus", start: new Date(t.startedAt).toISOString(), end: new Date(now).toISOString(), minutes, intention: t.intention, complete: !1, manual: !1 });
}
// The list a session is for follows the page you are on (a list page gives that list, anything else gives no list), unless a list
// was picked by hand in the picker since. The hand pick is used once, by the next start.
let fxPicked;
function fxRouteList(d) {
  try { const r = Vr().route; if (r && r.kind === "list" && d.lists.some((l) => l.id === r.listId)) return r.listId; } catch {}
  return null;
}
function fxSuggestedList(d) { return fxPicked !== void 0 && (fxPicked === null || d.lists.some((l) => l.id === fxPicked)) ? fxPicked : fxRouteList(d); }
function fxStart(taskId) {
  Pe((d) => {
    const t = d.timer, now = Date.now();
    if (taskId === void 0 && t.status === "idle" && t.mode === "focus" && !t.taskId) { t.listId = fxSuggestedList(d); t.tag = null; t.intention = ""; }
    if (typeof taskId === "string" || taskId === null) {
      t.listId = null; t.tag = null;
      if (taskId !== t.taskId) {
        if (t.status !== "idle" && t.mode === "focus") fxPartial(d, now);
        t.taskId = taskId; t.intention = "";
        if (t.mode !== "focus" || t.status !== "idle") fxResetTimer(d, "focus");
      }
    }
    if (t.status === "running") return;
    if (t.status === "idle") { t.startedAt = now; t.remainingMilliseconds = t.durationMilliseconds; }
    t.endsAt = now + t.remainingMilliseconds; t.status = "running"; t.checkIn = null;
  });
  fxPicked = void 0;
}
function fxPause() {
  if (Cu()) return;
  Pe((d) => { const t = d.timer; if (t.status !== "running" || !t.endsAt) return; t.remainingMilliseconds = Math.max(0, t.endsAt - Date.now()); t.endsAt = null; t.status = "paused"; });
}
function fxToggle() { if (It().timer.status === "running") fxPause(); else fxStart(); }
function fxEnd() {
  if (Cu()) return;
  Pe((d) => { fxPartial(d, Date.now()); fxDropDone(d); fxResetTimer(d, "focus"); d.timer.checkIn = null; });
}
function fxReset() { if (Cu()) return; Pe((d) => { fxDropDone(d); fxResetTimer(d, d.timer.mode); }); }
function fxSetMode(mode) {
  if (Cu()) return;
  Pe((d) => { if (d.timer.status !== "idle") fxPartial(d, Date.now()); fxDropDone(d); fxResetTimer(d, mode); });
}
function fxSkip() {
  if (Cu()) return;
  Pe((d) => {
    const t = d.timer;
    let next = "focus";
    if (t.mode === "focus") { fxPartial(d, Date.now()); next = iM(d, t.cycle + 1); t.cycle = next === "long" ? 0 : t.cycle + 1; }
    fxDropDone(d); fxResetTimer(d, next); t.checkIn = null;
  });
}
function fxExtend(minutes) {
  Pe((d) => { const t = d.timer, add = minutes * 6e4; t.durationMilliseconds += add; if (t.status === "running" && t.endsAt) t.endsAt += add; else t.remainingMilliseconds += add; });
}
function fxSetLength(minutes) {
  Pe((d) => { const t = d.timer; if (t.status !== "idle") return; t.durationMilliseconds = Math.max(1, minutes) * 6e4; t.remainingMilliseconds = t.durationMilliseconds; });
}
function fxSetList(id) {
  fxPicked = id;
  Pe((d) => { const t = d.timer; t.taskId = null; t.listId = id; t.tag = null; t.intention = ""; });
}
function fxBreakNow(minutes, mode) {
  Pe((d) => {
    const t = d.timer, now = Date.now();
    t.mode = mode || (t.checkIn && t.checkIn.nextMode) || (t.mode === "long" ? "long" : "short");
    t.durationMilliseconds = Math.round(Math.max(1, Math.min(180, minutes)) * 6e4); t.remainingMilliseconds = t.durationMilliseconds;
    t.status = "running"; t.startedAt = now; t.endsAt = now + t.durationMilliseconds; t.checkIn = null;
  });
}
function fxNextRound() {
  Pe((d) => {
    const t = d.timer, now = Date.now();
    if (t.checkIn && t.checkIn.taskId !== void 0) t.taskId = t.checkIn.taskId;
    if (t.mode === "long") t.cycle = Math.max(0, d.settings.longBreakEvery - 1);
    fxResetTimer(d, "focus");
    t.status = "running"; t.startedAt = now; t.endsAt = now + t.durationMilliseconds; t.checkIn = null;
  });
}
// A document saved by an older version can still hold a wrap-up from a finished session; it is cleared once.
if (typeof window !== "undefined" && !window.location.search.includes("surface=")) window.setTimeout(() => { try { if (It().timer.checkIn) F3(); } catch {} }, 2500);

// ----------------------------------------------------------------------------------------------------------------- view model
function fxTick(on) {
  const [now, set] = L.useState(() => Date.now());
  L.useEffect(() => {
    if (!on) return;
    set(Date.now());
    const id = window.setInterval(() => set(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [on]);
  return now;
}
function fxView() {
  const d = et(), t = d.timer, running = t.status === "running";
  pi();
  const now = fxTick(running);
  const remaining = running && t.endsAt ? Math.max(0, t.endsAt - now) : t.remainingMilliseconds;
  const total = Math.max(1, t.durationMilliseconds);
  const task = t.taskId ? d.tasks.find((item) => item.id === t.taskId) : null;
  const listId = task ? task.listId : t.status === "idle" && t.mode === "focus" ? fxSuggestedList(d) : t.listId;
  const list = listId ? d.lists.find((item) => item.id === listId) || null : null;
  const today = ve();
  const sessions = Eu(d, today);
  return {
    d, t, now, running, paused: t.status === "paused", idle: t.status === "idle", isBreak: t.mode !== "focus", task, list,
    remaining, progress: Math.min(1, Math.max(0, (total - remaining) / total)), clock: FN(remaining),
    ends: running ? x("Ends at {time}", { time: Wi(new Date(now + remaining)) }) : t.status === "paused" ? x("Paused") : x("Ready"),
    doneToday: sessions.filter((s) => s.complete).length, minutesToday: sessions.reduce((sum, s) => sum + (s.minutes || 0), 0),
    goal: Math.max(1, d.settings.dailyGoal || 1),
    phase: t.mode === "focus" ? x("Focus") : t.mode === "short" ? x("Short break") : x("Long break"),
  };
}
const fxIcon = (name, size = 16) => {
  const paths = {
    play: p.jsx("path", { d: "M8 5.5v13l11-6.5z", fill: "currentColor" }),
    pause: p.jsx("path", { d: "M8 5.5v13M16 5.5v13", fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round" }),
    expand: p.jsx("path", { d: "M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }),
    chevron: p.jsx("path", { d: "M6 9l6 6 6-6", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" }),
    check: p.jsx("path", { d: "M5 12.5l4.5 4.5L19 7.5", fill: "none", stroke: "currentColor", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round" }),
    close: p.jsx("path", { d: "M6 6l12 12M18 6L6 18", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round" }),
    list: p.jsx("path", { d: "M9 6.5h11M9 12h11M9 17.5h11M4 6.5h1M4 12h1M4 17.5h1", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" }),
    stop: p.jsx("rect", { x: 6, y: 6, width: 12, height: 12, rx: 2.5, fill: "currentColor" }),
    skip: p.jsx("path", { d: "M6 5.5v13l9-6.5zM18.5 5.5v13", fill: "currentColor", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" }),
    back: p.jsx("path", { d: "M10 6l-6 6 6 6M4 12h16", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" }),
    cup: p.jsx("path", { d: "M5 9h11v5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 14zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M12 3.5v2.5", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" }),
  };
  return p.jsx("svg", { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": "true", children: paths[name] });
};
function fxOutside(open, ref, close) {
  L.useEffect(() => {
    if (!open) return;
    const down = (event) => { if (ref.current && !ref.current.contains(event.target)) close(); };
    const esc = (event) => { if (event.key !== "Escape") return; event.preventDefault(); event.stopPropagation(); close(); };
    document.addEventListener("pointerdown", down, !0);
    window.addEventListener("keydown", esc, !0);
    return () => { document.removeEventListener("pointerdown", down, !0); window.removeEventListener("keydown", esc, !0); };
  }, [open]);
}

// -------------------------------------------------------------------------------------------------------------- steps line
function prodiFocusSteps({ task, inline }) {
  const [open, setOpen] = L.useState(!1);
  const box = L.useRef(null);
  const steps = Array.isArray(task.checklist) ? task.checklist : [];
  L.useEffect(() => { setOpen(!1); }, [task.id]);
  fxOutside(open && !inline, box, () => setOpen(!1));
  if (!steps.length) return null;
  const done = steps.filter((step) => step.done).length;
  const label = x("{done} of {count} steps", { done, count: steps.length });
  return p.jsxs("div", { ref: box, className: "fx-steps" + (open ? " open" : "") + (inline ? " inline" : "") + (done === steps.length ? " all" : ""), children: [
    p.jsxs("button", { type: "button", className: "fx-steps-toggle", "aria-expanded": open, "aria-label": label, onClick: () => setOpen(!open), children: [
      p.jsx("span", { className: "tabular", children: label }),
      p.jsx("span", { className: "fx-steps-bar", "aria-hidden": "true", children: p.jsx("i", { style: { width: (done / steps.length) * 100 + "%" } }) }),
      p.jsx("span", { className: "fx-chev", children: fxIcon("chevron", 12) }),
    ] }),
    open ? p.jsx("ul", { className: "fx-steps-list", role: "group", "aria-label": x("Steps"), children: steps.map((step) => p.jsx("li", { key: step.id, children: p.jsxs("button", { type: "button", role: "checkbox", "aria-checked": !!step.done, className: "fx-step" + (step.done ? " done" : ""), onClick: () => Ik(task.id, step.id, { done: !step.done }), children: [
      p.jsx("span", { className: "fx-box", "aria-hidden": "true", children: step.done ? fxIcon("check", 11) : null }),
      p.jsx("span", { className: "fx-step-text", dir: "auto", children: Yt(step.title) || x("Untitled step") }),
    ] }) }, step.id)) }) : null,
  ] });
}

// --------------------------------------------------------------------------------------------------------------- list picker
function prodiFocusListPicker({ view }) {
  const { d, t, list } = view;
  const [open, setOpen] = L.useState(!1);
  const [query, setQuery] = L.useState("");
  const box = L.useRef(null);
  fxOutside(open, box, () => setOpen(!1));
  const many = d.lists.length > 7;
  const q = query.trim().replace(/[İı]/g, "i").toLowerCase();
  const lists = d.lists.filter((item) => !q || item.name.replace(/[İı]/g, "i").toLowerCase().includes(q));
  const pick = (id) => { fxSetList(id); setOpen(!1); setQuery(""); };
  const canPick = view.idle && !t.taskId;
  const dot = (color) => p.jsx("span", { className: "fx-dot", style: { background: color || "var(--muted)" }, "aria-hidden": "true" });
  return p.jsxs("div", { ref: box, className: "fx-pick", children: [
    p.jsxs("button", { type: "button", className: "fx-pick-button", disabled: !canPick, "aria-haspopup": "listbox", "aria-expanded": open, onClick: () => setOpen(!open), children: [
      dot(list && list.color),
      p.jsx("span", { className: "fx-pick-value", dir: "auto", children: list ? list.name : x("No list") }),
      canPick ? p.jsx("span", { className: "fx-chev", children: fxIcon("chevron", 12) }) : null,
    ] }),
    open ? p.jsxs("div", { className: "fx-menu", role: "listbox", children: [
      many ? p.jsx("input", { className: "fx-menu-search", autoFocus: !0, value: query, placeholder: x("Search lists"), onChange: (event) => setQuery(event.target.value), onKeyDown: (event) => { if (event.key !== "Escape") event.stopPropagation(); } }) : null,
      p.jsxs("button", { type: "button", role: "option", "aria-selected": !list, className: "fx-option" + (!list ? " on" : ""), onClick: () => pick(null), children: [dot(null), p.jsx("span", { className: "fx-option-name", children: x("No list") })] }),
      lists.map((item) => p.jsxs("button", { key: item.id, type: "button", role: "option", "aria-selected": !!list && list.id === item.id, className: "fx-option" + (list && list.id === item.id ? " on" : ""), onClick: () => pick(item.id), children: [dot(item.color), p.jsx("span", { className: "fx-option-name", dir: "auto", children: item.name }) ] })),
    ] }) : null,
  ] });
}

// ---------------------------------------------------------------------------------------------------------------- body
// One compact, centred column: target, the time (hero), a slim progress line, and ONE control cluster (primary first,
// the secondary icon buttons right next to it). Labels are short; icon buttons carry a tooltip and an aria-label.
function fxBtn(icon, label, onClick, extra) {
  return p.jsx("button", { type: "button", className: "fx-icon" + (extra ? " " + extra : ""), title: label, "aria-label": label, onClick, children: icon });
}
function prodiFocusChips({ label, values, current, onPick }) {
  return p.jsx("div", { className: "fx-seg", role: "radiogroup", "aria-label": label, title: x("Minutes"), children: values.map((value) => p.jsx("button", { key: value, type: "button", role: "radio", "aria-checked": value === current, className: "fx-seg-item tabular" + (value === current ? " on" : ""), onClick: () => onPick(value), children: value })) });
}
// Session dots: one per focus session of the cycle, the current one filled.
function prodiFocusDots({ done, total, label }) {
  return p.jsx("span", { className: "fx-dots", role: "img", "aria-label": label, title: label, children: Array.from({ length: Math.min(12, total) }, (_, index) => p.jsx("i", { key: index, className: index < done ? "on" : "" })) });
}
function prodiFocusBody({ big, inlineSteps }) {
  const view = fxView();
  const { d, t, task, list } = view;
  const committed = d.settings.commitmentMode && t.mode === "focus" && view.running;
  const lengths = t.mode === "focus" ? [15, 25, 45, 60].concat([d.settings.focusMinutes]) : t.mode === "long" ? [15, 20, 30].concat([d.settings.longBreakMinutes]) : [3, 5, 10, 15].concat([d.settings.shortBreakMinutes]);
  const chipValues = [...new Set(lengths)].sort((a, b) => a - b);
  const minutes = Math.round(t.durationMilliseconds / 6e4);
  const focus = t.mode === "focus";
  return p.jsxs("div", { className: "fxb" + (big ? " big" : ""), "data-mode": t.mode, "data-status": t.status, children: [
    focus ? (task
      ? p.jsxs("div", { className: "fx-task", children: [
          p.jsxs("div", { className: "fx-task-head", children: [
            p.jsxs("div", { className: "fx-task-text", children: [p.jsx("span", { className: "fx-task-title", dir: "auto", children: Yt(task.title) || x("Untitled task") }), list ? p.jsx("span", { className: "fx-task-list", dir: "auto", children: list.name }) : null] }),
            view.idle ? fxBtn(fxIcon("close", 13), x("Use a list instead"), () => Pe((draft) => { draft.timer.taskId = null; }), "small") : null,
          ] }),
          p.jsx(prodiFocusSteps, { task, inline: inlineSteps }),
        ] })
      : p.jsx(prodiFocusListPicker, { view }))
      : null,
    p.jsxs("div", { className: "fx-clockbox", children: [
      p.jsx("span", { className: "fx-clock tabular", role: "timer", "aria-label": x("{phase}, {clock} left", { phase: view.phase, clock: view.clock }), children: view.clock }),
      p.jsx("span", { className: "fx-progress", "aria-hidden": "true", children: p.jsx("i", { style: { width: view.progress * 100 + "%" } }) }),
      p.jsx("span", { className: "fx-ends", children: focus || !view.idle ? view.ends : x("Stand up, look away from the screen, drink some water.") }),
    ] }),
    view.idle ? p.jsx(prodiFocusChips, { label: focus ? x("Session length") : x("Break length"), values: chipValues, current: minutes, onPick: fxSetLength }) : null,
    committed ? p.jsx("p", { className: "fx-note center", children: x("Commitment mode is on. This session runs to the end.") }) : p.jsx("div", { className: "fx-cluster", children: view.idle
      ? p.jsxs(p.Fragment, { children: [
          p.jsxs("button", { type: "button", className: "fx-primary", onClick: () => fxStart(), children: [fxIcon("play", 15), p.jsx("span", { children: focus ? x("Start") : x("Start break") })] }),
          focus ? fxBtn(fxIcon("cup", 17), x("Take a break"), () => fxSetMode("short")) : fxBtn(fxIcon("back", 16), x("Back to focus"), () => fxSetMode("focus")),
        ] })
      : p.jsxs(p.Fragment, { children: [
          p.jsxs("button", { type: "button", className: "fx-primary", onClick: fxToggle, children: [fxIcon(view.running ? "pause" : "play", 15), p.jsx("span", { children: view.running ? x("Pause") : x("Resume") })] }),
          fxBtn(p.jsx("span", { className: "fx-plus", children: "+5" }), x("Add 5 minutes"), () => fxExtend(5)),
          fxBtn(focus ? fxIcon("stop", 14) : fxIcon("skip", 16), focus ? x("End session") : x("End break"), focus ? fxEnd : fxSkip),
        ] }) }),
  ] });
}

// ---------------------------------------------------------------------------------------------------------------- popover
function prodiFocusPop() {
  const view = fxView();
  const ref = L.useRef(null);
  L.useEffect(() => {
    const down = (event) => { if (ref.current && !ref.current.contains(event.target)) prodiG6Set({ timer: !1 }); };
    const key = (event) => { if (event.key === "Escape" && !document.querySelector(".fx-menu")) prodiG6Set({ timer: !1 }); };
    window.addEventListener("pointerdown", down, !0);
    window.addEventListener("keydown", key, !0);
    return () => { window.removeEventListener("pointerdown", down, !0); window.removeEventListener("keydown", key, !0); };
  }, []);
  const label = x("{done} of {goal} sessions today, {time} focused", { done: view.doneToday, goal: view.goal, time: On(view.minutesToday) });
  return p.jsxs("div", { ref, className: "timer-pop fxp", role: "dialog", "aria-label": x("Timer"), "data-mode": view.t.mode, children: [
    p.jsxs("header", { className: "fxp-head", children: [
      p.jsx("span", { className: "fxp-phase", children: view.phase }),
      fxBtn(fxIcon("expand", 15), x("Open Focus view"), () => { prodiG6Set({ timer: !1 }); xe({ focusMode: !0 }); }, "small"),
    ] }),
    p.jsx(prodiFocusBody, { inlineSteps: !0 }),
    p.jsxs("footer", { className: "fxp-foot", title: label, children: [p.jsx(prodiFocusDots, { done: view.doneToday, total: view.goal, label }), p.jsx("span", { className: "tabular", children: On(view.minutesToday) })] }),
  ] });
}

// ---------------------------------------------------------------------------------------------------------------- Home card
function prodiFocusCard({ compact }) {
  const d = et();
  const view = fxView();
  return p.jsx("aside", { className: "timer-column" + (compact ? " compact" : ""), "aria-label": x("Timer"), style: { width: d.interface.timerWidth, flexBasis: d.interface.timerWidth }, children: p.jsxs("div", { className: "timer-card fxc", children: [
    p.jsx(prodiRightSwitch, { mode: "timer" }),
    p.jsxs("div", { className: "fxc-head", children: [p.jsx("span", { className: "fxp-phase", children: view.phase }), fxBtn(fxIcon("expand", 15), x("Open Focus view"), () => xe({ focusMode: !0 }), "small")] }),
    p.jsx(prodiFocusBody, { inlineSteps: !0 }),
  ] }) });
}

// ------------------------------------------------------------------------------------------------------------- Focus view
// Header: a grid with the phase label exactly in the middle (never clipped), a small close control at the end.
function prodiFocusView() {
  L.useEffect(() => {
    const key = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (Vr().dialog || document.querySelector(".fx-menu, .tp7-pop, .em7, .rail-menu, .g6-catch")) return;
      event.preventDefault();
      xe({ focusMode: !1 });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const view = fxView();
  const settings = view.d.settings;
  const look = prodiFocusLook(settings);
  const image = prodiUseFocusImage();
  const font = (prodiClockFonts.find((item) => item.value === look.clockFont) || prodiClockFonts[0]).stack;
  const accent = Mu(view.t.mode, settings.accent);
  const style = { "--focus-accent": accent, "--focus-clock-font": font, "--focus-clock-weight": String(look.clockWeight || 700), "--focus-color": look.color, ...(look.background === "image" && image ? { "--focus-image": "url(" + image + ")" } : {}) };
  const every = Math.max(1, settings.longBreakEvery || 4);
  const inCycle = view.t.cycle % every;
  const cycleLabel = x("Session {number} of {total}", { number: inCycle + 1, total: every });
  const todayLabel = x("{done} of {goal} sessions today, {time} focused", { done: view.doneToday, goal: view.goal, time: On(view.minutesToday) });
  return p.jsxs("div", { className: "prodi-focus fx-view" + (ki ? " mac" : ""), "data-background": look.background === "image" && !image ? "plain" : look.background, "data-mode": view.t.mode, style, role: "dialog", "aria-modal": "true", "aria-label": x("Focus mode"), children: [
    p.jsx("div", { className: "pf-backdrop", "aria-hidden": "true" }),
    p.jsxs("header", { className: "fxv-head", children: [
      p.jsx("div", { className: "fxv-side", children: look.showProgress ? p.jsxs("span", { className: "fxv-today tabular", title: todayLabel, children: [p.jsx(prodiFocusDots, { done: view.doneToday, total: view.goal, label: todayLabel }), p.jsx("span", { children: On(view.minutesToday) })] }) : null }),
      p.jsxs("h1", { className: "fxv-phase", title: view.t.mode === "focus" ? cycleLabel : void 0, children: [p.jsx("span", { children: view.phase }), ] }),
      p.jsx("div", { className: "fxv-side end", children: fxBtn(fxIcon("close", 16), x("Close Focus view"), () => xe({ focusMode: !1 }), "close") }),
    ] }),
    p.jsx("main", { className: "fxv-main", children: p.jsx("div", { className: "fxv-inner", children: p.jsx(prodiFocusBody, { big: !0, inlineSteps: !0 }) }) }),
    p.jsxs("footer", { className: "fxv-foot", children: [look.showSounds ? p.jsx(prodiFocusSounds, {}) : p.jsx("span", {}), settings.doNotDisturb && ki && view.t.mode === "focus" && view.running ? p.jsx("span", { className: "fx-foot-note", children: x("Do Not Disturb is on until this session ends") }) : p.jsx("span", {})] }),
  ] });
}
