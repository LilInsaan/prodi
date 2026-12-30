// ---------------------------------------------------------------------------------------------- Seasonal touches (Settings)
// Seasonal touches is the umbrella for the occasions Prodi celebrates: one block in Settings, Preferences that holds Christmas and the
// Countdown (mod-occasions.js), and where any later occasion (a birthday, for example) gets its own section. Only the structure and the
// labels are new; every setting keeps its key, so nothing the owner chose is lost.
// Christmas: the mode (Automatic from 1 December to 1 January, On, Off) and, while it is not off, every part of it on its own: how much
// snow, the string of lights, the tree, how often Santa flies by (with a button that sends him now), the visitors (with a button that
// sends one now) and the daily gift. The engine (mod-xmas.js) applies a change at once.
// Settings: xmasMode32, xmasSnow32 ("full" | "light" | "off"), xmasLights32, xmasTree32, xmasSantaEvery32 ("45" | "120" | "never"),
// xmasVisitors32, xmasGiftOn32.
function prodiXmasSettings32({ settings: n }) {
  const mode = prodiXmasMode32(n), on = mode !== "off";
  const set = (key) => (value) => Gt(key, value);
  const santaChoices = ["10", "20", "30", "45", "60", "120", "custom", "never"];
  const santa = santaChoices.includes(n.xmasSantaEvery32) ? n.xmasSantaEvery32 : "45";
  const custom = Math.max(2, Math.min(600, Math.round(Number(n.xmasSantaCustom32) || 45)));
  const rewards = n.rewardsEnabled !== !1;
  return p.jsxs("div", { className: "sx-block sx-seasonal", "data-sx-section": "seasonal", children: [
    p.jsx("h2", { className: "sx-section-title", children: x("Seasonal touches") }),
    p.jsx("p", { className: "sx-section-hint", children: x("Small celebrations through the year. Each one can be turned off on its own.") }),
    p.jsxs(prodiSxSection, { id: "season", title: x("Christmas"), children: [
    p.jsx(prodiSxRow, { id: "xmas", title: x("Christmas mode"), hint: x("Automatic runs from 1 December to 1 January."), control: p.jsx(prodiSxSeg, { label: x("Christmas mode"), value: mode, options: [{ value: "auto", label: x("Automatic") }, { value: "on", label: x("On") }, { value: "off", label: x("Off") }], onChange: set("xmasMode32") }) }),
    on ? p.jsx(prodiSxRow, { id: "xmas-snow", title: x("Snow"), hint: x("Light snow keeps only the small, distant flakes."), control: p.jsx(prodiSxSeg, { label: x("Snow"), value: n.xmasSnow32 === "light" || n.xmasSnow32 === "off" ? n.xmasSnow32 : "full", options: [{ value: "full", label: x("Full") }, { value: "light", label: x("Light") }, { value: "off", label: x("Off") }], onChange: set("xmasSnow32") }) }) : null,
    on ? p.jsx(prodiSxRow, { id: "xmas-lights", title: x("String lights"), hint: x("Glass bulbs along the top of the page that glow in turn."), control: p.jsx(prodiSxSwitch, { checked: n.xmasLights32 !== !1, label: x("String lights"), onChange: set("xmasLights32") }) }) : null,
    on ? p.jsx(prodiSxRow, { id: "xmas-tree", title: x("Christmas tree"), hint: x("A decorated fir with gifts in the bottom corner."), control: p.jsx(prodiSxSwitch, { checked: n.xmasTree32 !== !1, label: x("Christmas tree"), onChange: set("xmasTree32") }) }) : null,
    on ? p.jsx(prodiSxRow, { id: "xmas-santa", title: x("Santa"), hint: x("Click Santa, the sleigh or a reindeer as they pass. The first touch of a flight throws you a present. Click it in the air to catch it."), control: p.jsxs("div", { className: "xm-set-ctl", children: [
      santa !== "never" ? prodiSxButton({ label: x("Show Santa"), small: !0, onClick: () => window.prodiXmasSanta32 && window.prodiXmasSanta32() }) : null,
      p.jsx(prodiSxSelect, { value: santa, label: x("Santa"), options: [{ value: "10", label: x("Every 10 minutes") }, { value: "20", label: x("Every 20 minutes") }, { value: "30", label: x("Every 30 minutes") }, { value: "45", label: x("Every 45 minutes") }, { value: "60", label: x("Every hour") }, { value: "120", label: x("Every 2 hours") }, { value: "custom", label: x("Custom") }, { value: "never", label: x("Never") }], onChange: set("xmasSantaEvery32") }),
      santa === "custom" ? p.jsxs("label", { className: "xm-set-minutes", children: [p.jsx("input", { type: "number", min: 2, max: 600, step: 1, defaultValue: custom, "aria-label": x("Minutes between flights"), onChange: (event) => { const v = Math.round(Number(event.target.value)); if (v >= 2 && v <= 600) Gt("xmasSantaCustom32", v); } }), p.jsx("span", { children: x("min") })] }) : null,
    ] }) }) : null,
    on ? p.jsx(prodiSxRow, { id: "xmas-visitors", title: x("Christmas visitors"), hint: x("The Grinch, the elves, a snowman and a penguin drop by now and then. Nothing in your data is ever touched."), control: p.jsxs("div", { className: "xm-set-ctl", children: [n.xmasVisitors32 !== !1 ? prodiSxButton({ label: x("Show visitors"), small: !0, onClick: () => { if (window.prodiXmasVisitorsShow32) window.prodiXmasVisitorsShow32(); } }) : null, p.jsx(prodiSxSwitch, { checked: n.xmasVisitors32 !== !1, label: x("Christmas visitors"), onChange: set("xmasVisitors32") })] }) }) : null,
    on ? p.jsx(prodiSxRow, { id: "xmas-sound", title: x("Sounds"), hint: x("Sleigh bells as Santa passes, his voice, and the sounds of what you touch. The bells play only while you use the window."), control: p.jsxs("div", { className: "xm-set-ctl", children: [n.xmasSound32 !== !1 ? prodiSxButton({ label: x("sound@@Play"), small: !0, onClick: () => { prodiXmasSound.play("bells", { volume: 0.35, fadeAfter: 3 }); window.setTimeout(() => prodiXmasSound.say("Ho ho ho!"), 900); } }) : null, p.jsx(prodiSxSwitch, { checked: n.xmasSound32 !== !1, label: x("Sounds"), onChange: set("xmasSound32") })] }) }) : null,
    on && rewards ? p.jsx(prodiSxRow, { id: "xmas-gift", title: x("Daily gift"), hint: x("An elf brings one gift a day, a few minutes after your first task or focus session. It is paid in points."), control: p.jsx(prodiSxSwitch, { checked: n.xmasGiftOn32 !== !1, label: x("Daily gift"), onChange: set("xmasGiftOn32") }) }) : null,
  ] }), p.jsx(prodiOccasionSettings36, { settings: n })] });
}
