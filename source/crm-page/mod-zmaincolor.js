// The main color (Settings, Preferences): one color for buttons, icons, links, the timer and the shade on every page. Black until the person picks one, from the
// swatches, the Mac's color window or a hex code. The saved setting is `accent`; `accentPicked` marks a choice as the person's own.
const prodiMainColorDefault = "#000000";
// "#abc", "abc", "#aabbcc" or "aabbcc" becomes "#AABBCC"; anything else is null.
function prodiMainColorHex(text) {
  const hex = String(text || "").trim().replace(/^#/, "");
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  return "#" + (hex.length === 3 ? hex.replace(/./g, "$&$&") : hex).toUpperCase();
}
function prodiMainColorSet(color) {
  Pe((n) => { n.settings.accent = color; n.settings.accentPicked = !0; });
}
// Everything the page paints with the main color, from any color the person picks.
// --btn, --btn-ink, --btn-lift: filled buttons; the letters are black or white, whichever reads better (always 4.5 to 1 or more), and the
// pointer lightens a button only as far as white letters stay that readable. --btn-d, --btn-d-ink: the same on the dark theme, light enough
// to see there; black and grays turn near white. --look, --look-hi, --look-deep: icons, tints and pills on white, darkened until they read.
function prodiMainColorVars(accent) {
  const color = prodiMainColorHex(accent) || prodiMainColorDefault, rgb = Nu(color);
  const mix = (to, share) => "#" + rgb.map((v) => Math.round(v + (to - v) * share).toString(16).padStart(2, "0")).join("");
  const onWhite = (hex) => 1.05 / (prodiLuminance(hex) + 0.05);
  const until = (to, ok) => { let share = 0; while (share < 1 && !ok(mix(to, share))) share = Math.min(1, share + 0.02); return mix(to, share); };
  const ink = (hex) => (onWhite(hex) < 4.5 ? "#000000" : "#FFFFFF");
  let lift = 0.16;
  while (ink(color) === "#FFFFFF" && lift > 0 && onWhite(mix(255, lift)) < 4.5) lift = Math.max(0, lift - 0.01);
  const gray = Math.max(...rgb) - Math.min(...rgb) < 24;
  const dark = gray && prodiLuminance(color) < 0.4 ? "#EDEFF3" : until(255, (hex) => (prodiLuminance(hex) + 0.05) / 0.0605 >= 4.5);
  const look = until(0, (hex) => onWhite(hex) >= 3.7);
  return {
    "--btn": color, "--btn-ink": ink(color), "--btn-lift": "rgba(255, 255, 255, " + lift.toFixed(2) + ")", "--btn-d": dark, "--btn-d-ink": ink(dark),
    "--look": look, "--look-hi": "color-mix(in srgb, " + look + " 82%, #fff)", "--look-deep": until(0, (hex) => onWhite(hex) >= 4.8),
  };
}
function prodiMainColorRow({ settings }) {
  const color = prodiMainColorHex(settings.accent) || prodiMainColorDefault;
  const [draft, setDraft] = L.useState(null), [bad, setBad] = L.useState(!1), wait = L.useRef(0);
  const pick = (value) => { window.clearTimeout(wait.current); setDraft(null); setBad(!1); if (value !== color) prodiMainColorSet(value); };
  const typed = () => {
    if (draft === null) return;
    const hex = prodiMainColorHex(draft);
    if (hex) pick(hex); else setBad(!0);
  };
  const swatches = [{ name: "Black", color: prodiMainColorDefault }, ...nL];
  return p.jsx(prodiSxRow, { id: "main-color", stacked: !0, title: x("Main color"), hint: x("For buttons, icons, links and the shade at the top of every page."), children: p.jsxs("div", { className: "mc-row", children: [
    p.jsx("div", { className: "mc-swatches", role: "radiogroup", "aria-label": x("Main color"), children: swatches.map((item) => p.jsx("button", { type: "button", role: "radio", "aria-checked": item.color === color, className: "mc-swatch" + (item.color === color ? " on" : ""), style: { "--sw": item.color }, title: x(item.name), "aria-label": x(item.name), onClick: () => pick(item.color) }, item.color)) }),
    p.jsxs("div", { className: "mc-own", children: [
      // The color window sends a value for every move of the pointer: save when it rests.
      p.jsx("input", { type: "color", className: "mc-well", "aria-label": x("Custom color"), title: x("Custom color"), value: color.toLowerCase(), onChange: (event) => { const hex = prodiMainColorHex(event.target.value); window.clearTimeout(wait.current); wait.current = window.setTimeout(() => pick(hex), 120); } }),
      p.jsx("input", { type: "text", className: "mc-hex", dir: "ltr", spellCheck: !1, autoComplete: "off", maxLength: 7, "aria-label": x("Hex code"), "aria-invalid": bad, value: draft === null ? color : draft, onFocus: (event) => event.target.select(), onChange: (event) => { setDraft(event.target.value); setBad(!1); }, onBlur: typed, onKeyDown: (event) => { if (event.key === "Enter") typed(); } }),
    ] }),
    bad ? p.jsx("span", { className: "mc-bad", role: "alert", children: x("Use a code like #1A73BE") }) : null,
  ] }) });
}
