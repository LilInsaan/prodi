"""Trim: remove the cosmetic Settings rows (their values are fixed in 02-house-values.py), merge the Rail page into the
Sidebar page, send the rail's own Customize dialog to that one place, and cut the Rewards custom celebration editor
down to the four moods. See TRIM.md."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
def cut(start, end, new, name, limit=20000, within=None):
    s = P.s
    lo = 0
    if within:
        assert s.count(within) == 1, ('cut', name, 'scope matches', s.count(within))
        lo = s.find(within)
        hi = s.find('\nfunction ', lo + 10)
        n = s[lo:hi].count(start)
    else:
        n = s.count(start)
    if n == 0 or (new and new in s): print('already applied:', name); return
    assert n == 1, ('cut', name, 'start matches', n)
    a = s.find(start, lo); b = s.find(end, a + len(start))
    assert b > a and b - a < limit, ('cut', name, 'end not found or too far', b - a)
    P.s = s[:a] + new + s[b:]
    print('patched:', name)

# ---------------------------------------------------------------- Preferences
cut('  const presets = nL.map((item) => ({ id: item.color', '  return p.jsxs(prodiSxPage, { title: x("Preferences")', '', 'Preferences: dead accent and font variables')
cut('      null /* house style: fixed */,\n      pickOpen ? p.jsx("div", { className: "sx-picker"', '    ] }),\n    p.jsxs(prodiSxSection, { id: "text"', '', 'Preferences: dead accent picker')
P.replace('p.jsxs(prodiSxSection, { id: "text", title: x("Text"), action: p.jsx(prodiSxTextButton, { label: x("Reset text"), onClick: resetText }), children: [',
          'p.jsxs(prodiSxSection, { id: "text", title: x("Text"), children: [', 'Preferences: no Reset text')
cut('      p.jsx(prodiSxRow, { id: "text-size"', '      p.jsx(prodiSxRow, { id: "interface-size"', '', 'Preferences: Text size merged into Interface size')
P.replace('      null /* house style: fixed */,\n      null /* house style: fixed */,\n      null /* house style: fixed */,\n      null /* one Arabic font, Calvino */,\n', '', 'Preferences: empty font rows')
cut('      p.jsx(prodiSxRow, { id: "toolbar"', '      p.jsx(prodiSxRow, { id: "spelling"', '', 'Preferences: Formatting toolbar')
cut('      p.jsx(prodiSxRow, { id: "bday-mode"', '    ] }),\n    p.jsx(prodiSxSection, { id: "detail"', '', 'Preferences: Birthday mode switch (the birthday in Profile is the switch)')

# ---------------------------------------------------------------- Home
cut('  const home = { kind: "view", view: "today", home: !0 };', '  const toggleCol', '', 'Home: board group variables')
cut('    p.jsxs(prodiSxSection, { id: "home-page", title: x("Header")', '    p.jsx(prodiSxSection, { id: "home-columns"', '', 'Home: greeting and week number')
cut('    p.jsx(prodiSxSection, { id: "board", title: x("Board")', '  ] });\n}', '', 'Home: board grouping (lives in View options) and end of day cards')

# ---------------------------------------------------------------- Tasks
cut('  const [fine, setFine] = L.useState(!1);\n', '  const resetLayout', '', 'Tasks: Exact sizes state')
cut('    p.jsxs(prodiSxSection, { id: "lists", title: x("Lists"), children: [', '    p.jsxs(prodiSxSection, { id: "layout"', '', 'Tasks: row spacing and strike through')
cut('      p.jsx(prodiSxRow, { id: "timer-side"', '    ] }),\n  ] });\n}', '', 'Tasks: timer side (Edit the layout moves it) and empty Exact sizes')

# ---------------------------------------------------------------- Focus timer
cut('  const faceValue = n.timerFace || "ring";\n  const hasEnd = !!prodiReadSound("end");\n', '  const hasFocusOwn', '', 'Timer: face variables')
cut('  const resetFace = () =>', '  const reset = () => prodiSxConfirm', '', 'Timer: reset face')
cut('    p.jsxs(prodiSxSection, { id: "face", title: x("Face")', '    p.jsxs(prodiSxSection, { id: "sounds"', '', 'Timer: face section (unused since the focus rebuild)')
cut('      p.jsx(prodiSxRow, { id: "end-sound"', '      p.jsx(prodiSxRow, { id: "focus-sound"',
    '      p.jsx(prodiSxRow, { id: "end-sound", title: x("Sound when a session ends"), control: p.jsx(prodiSxSwitch, { checked: n.sound !== "none", label: x("Sound when a session ends"), onChange: (on) => { Gt("sound", on ? "chime" : "none"); if (on) prodiAudioReady().then(() => lh("chime", n.volume)); } }) }),\n',
    'Timer: session end sound is on or off')
cut('      p.jsx(prodiSxRow, { id: "focus-custom"', '    ] }),\n    p.jsxs("div", { className: "sx-block", "data-sx-section": "focus-screen"', '', 'Timer: own focus sound upload')
cut('    p.jsxs("div", { className: "sx-block", "data-sx-section": "focus-screen", children: [', '    p.jsx(prodiSxSection, { id: "reset-timer"', '', 'Timer: focus mode screen editor (unused since the focus rebuild)')

# ---------------------------------------------------------------- Mac
cut('    settings.notchBand !== !1 ? p.jsx("div", { className: "sx-block", "data-sx-section": "notch-look"', '    p.jsxs(prodiSxSection, { id: "opening"', '', 'Mac: notch look editor')
cut('      p.jsx(prodiSxRow, { id: "quit", title', '    ] }),\n  ] });\n}', '', 'Mac: Quit Prodi row (Command Q and the menu do it)')
P.replace('p.jsxs(prodiSxSection, { id: "prodi-app", title: x("Quick add and quit"), children: [', 'p.jsxs(prodiSxSection, { id: "prodi-app", title: x("Quick add"), children: [', 'Mac: section title')

# ---------------------------------------------------------------- Sidebar, with the rail folded in
cut('  const blocks = prodiSidebarBlockOrder(settings);', '  const filtersOn', '', 'Sidebar: section switch variables', within='function prodiSxSidebarView(')
cut('  const width = documentState.interface.sidebarWidth || 264;\n', '  const place = ', '', 'Sidebar: width variable', within='function prodiSxSidebarView(')
cut('  const reset = () => { ["viewOrder", "hiddenViews"', '  return p.jsxs(p.Fragment', '', 'Sidebar: reset of removed rows', within='function prodiSxSidebarView(')
cut('    p.jsx(prodiSxSection, { id: "sb-sections"', '    p.jsxs(prodiSxSection, { id: "sb-look"', '', 'Sidebar: section switches')
cut('    p.jsxs(prodiSxSection, { id: "sb-look"', '  ] });\n}\nfunction prodiSxGrip', '    p.jsx(prodiSxRailView, { settings }),\n', 'Sidebar: look rows out, rail sections in')
cut('  const look = prodiRailLook(settings);\n', '  const off = ', '', 'Rail: look variable', within='function prodiSxRailView(')
cut('  const colorId = prodiRailColors', '  const labelOf', '', 'Rail: color variable', within='function prodiSxRailView(')
cut('  const reset = () => { ["railItems", "railColor"', '  return p.jsxs(p.Fragment', '', 'Rail: reset of removed rows', within='function prodiSxRailView(')
cut('    off ? null : p.jsxs(prodiSxSection, { id: "rail-behavior"', '  ] });\n}', '', 'Rail: counts and drop switches', within='function prodiSxRailView(')
P.replace('{ label: "Workspace", pages: ["Home", "Sidebar", "Rail", "Tasks"] },', '{ label: "Workspace", pages: ["Home", "Sidebar", "Tasks"] },', 'Settings: no Rail page')
P.replace('if (tab === "Sidebar and rail") return { page: view === "rail" ? "Rail" : "Sidebar" };', 'if (tab === "Sidebar and rail" || tab === "Rail") return { page: "Sidebar" };', 'Settings: Rail opens Sidebar')
P.replace('if (entry.tab === "Sidebar and rail") return entry.view === "rail" || /^rail-/.test(entry.id) ? "Rail" : "Sidebar";', 'if (entry.tab === "Sidebar and rail") return "Sidebar";', 'search: rail rows live on Sidebar')
P.replace('    Rail: () => p.jsx(prodiSxPage, { title: x("Rail"), children: p.jsx(prodiSxRailView, { settings: n }) }),\n', '', 'Settings: Rail page body')
# the rail's own Customize dialog duplicated Settings and added looks; its entry points now open Settings, Sidebar
P.replace('className: "more-customize", onClick: () => prodiG6Set({ more: null, customize: !0 }),', 'className: "more-customize", onClick: () => { prodiG6Set({ more: null }); Et("settings", { settingsTab: "Sidebar" }); },', 'rail More menu opens Settings')
P.replace('    g6.customize ? p.jsx(prodiCustomizeNav, {}) : null,\n', '', 'rail Customize dialog not mounted')
cut('function prodiCustomizeNav() {', '\nif (typeof C0 === "object" && C0) {\n  Object.assign(C0, { "Close Spark"', '', 'rail Customize dialog code', 8000)
cut('// ---------------------------------------------------------------------------------------------- rail: right click opens Customize\n', '\n// -------', '', 'rail right click dialog', 600)

# ---------------------------------------------------------------- Rewards: moods only
cut('  // Every change plays a preview right away, so you see what you pick.', '  return p.jsxs(p.Fragment, {\n    children: [\n      p.jsxs("div", {\n        className: "level-card",', '', 'Rewards: custom editor helpers')
P.replace('        title: x("Mood"),\n        hint: x("A starting point. Change anything below and it becomes your own."),\n', '        title: x("Mood"),\n', 'Rewards: mood hint')
P.replace('            if (value === "custom") prodiSetCelebration("style", config.style);\n            else {\n              Gt("playfulness", value);\n              if (value !== "calm") window.setTimeout(() => prodiPreviewCelebration("task"), 60);\n            }',
          '            Gt("playfulness", value);\n            if (value !== "calm") window.setTimeout(() => prodiPreviewCelebration("task"), 60);', 'Rewards: mood change')
cut('      config.mood === "calm"\n        ? p.jsx("p", { className: "setting-hint calm-note"', '      p.jsx(prodiCustomizeSection, {\n        title: x("Points and levels"),',
    '      config.mood === "calm" ? p.jsx("p", { className: "setting-hint calm-note", children: x("Calm turns every celebration off. Points still add up quietly.") }) : null,\n',
    'Rewards: look, feel, words, sound and events editor')
cut('      config.mood !== "calm"\n        ? p.jsxs("div", {\n            className: "button-row try-row",', '    ],\n  });\n}', '', 'Rewards: try buttons')
cut('function prodiSetCelebration(key, value) {', '\nlet prodiPraiseBags', '', 'Rewards: custom celebration writer')
# unused helpers left by the removed rows
cut('  const set = (key) => (value) => Gt(key, value);\n', '  const order = prodiHomeOrder31(n);', '', 'Home: unused set', within='function prodiSxHome32(')
cut('  const set = (key) => (value) => Gt(key, value);\n  const num = (key, fallback)', '  const layout = n.taskLayout', '', 'Tasks: unused helpers', within='function prodiSxTasks32(')
cut('  const num = (key, fallback) => (typeof n[key] === "number" ? n[key] : fallback);\n', '  const hasFocusOwn', '', 'Timer: unused num', within='function prodiSxTimer(')
P.save()
