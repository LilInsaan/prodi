"""Christmas mode v2: mounts mod-xmas.js in place of the old snow canvas and string lights, removes the old bulb animation,
updates the Settings row and the intro card text, and adds the tree and countdown to the Home greeting."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()

# 1. prodiSnow32: Christmas gets the new host; the canvas and decor stay for the birthday.
P.replace('''    p.jsx("canvas", { ref, className: "s32-snow " + kind, "aria-hidden": "true" }, kind),
    p.jsx(prodiDecor32, { kind }),''',
'''    kind === "xmas" ? p.jsx(prodiXmasHost32, {}, "xmas2") : p.jsx("canvas", { ref, className: "s32-snow " + kind, "aria-hidden": "true" }, kind),
    kind === "xmas" ? null : p.jsx(prodiDecor32, { kind }),''', 'snow host')

# 2. The old Christmas string lights (SVG with a bulb filter animated forever) are gone.
a = P.s.find('  if (kind === "xmas") {\n    const span = 190, bulbs = [], wire = [];')
if a < 0:
    print('already applied: old string lights')
else:
    b = P.s.index('  if (kind !== "bday") return null;', a)
    old = P.s[a:b]
    assert 'prodiBulbColors32' in old and old.count('s32-bulb') == 1
    P.replace(old, '', 'old string lights')
P.replace('html body:not(#p):not(#q) .s32-decor.xmas .s32-bulb {animation: s32-bulb 2.4s ease-in-out infinite!important}\n', '', 'old bulb css')
P.replace('@keyframes s32-bulb { 0%, 100% { opacity: 1; filter: drop-shadow(0 0 4px var(--glow)) drop-shadow(0 0 9px var(--glow)); } 50% { opacity: 0.45; filter: none; } }\n', '', 'old bulb keyframes')
P.replace('@keyframes s32-twinkle { 0%, 100% { opacity: 1; filter: drop-shadow(0 0 3px rgba(255, 200, 90, 0.6)); } 50% { opacity: 0.35; filter: none; } }\n', '', 'old twinkle keyframes')

# 3. Settings: the hint, and a Show Santa button beside the Automatic / On / Off choice.
P.replace('hint: x("Automatic runs from 1 December to 1 January. Snow, a hat for Prodi, lights and a winter glow."), control: p.jsx(prodiSxSeg, { label: x("Christmas mode"), value: prodiXmasMode32(n), options: [{ value: "auto", label: x("Automatic") }, { value: "on", label: x("On") }, { value: "off", label: x("Off") }], onChange: (v) => Gt("xmasMode32", v) }) }),',
 'hint: x("Automatic runs from 1 December to 1 January. Snow, garlands, lights, a hat for Prodi and a visit from Santa now and then."), control: p.jsxs("div", { className: "xm-set-ctl", children: [prodiXmasMode32(n) !== "off" ? prodiSxButton({ label: x("Show Santa"), small: !0, onClick: () => window.prodiXmasSanta32 && window.prodiXmasSanta32() }) : null, p.jsx(prodiSxSeg, { label: x("Christmas mode"), value: prodiXmasMode32(n), options: [{ value: "auto", label: x("Automatic") }, { value: "on", label: x("On") }, { value: "off", label: x("Off") }], onChange: (v) => Gt("xmasMode32", v) })] }) }),', 'settings row')

# 4. The intro card.
P.replace('x("Snow, a hat for Prodi and a winter glow until 1 January.")', 'x("Snow, garlands, a hat for Prodi and a visit from Santa until 1 January.")', 'intro text')

# 5. Home: a small tree beside the greeting and the days to Christmas under it.
P.replace('prodiSeasonNow32(settings) === "bday" ? prodiCakeSvg32(40) : null] }),\n        p.jsx("p", { className: "hm-summary", children: summary }),',
 'prodiSeasonNow32(settings) === "bday" ? prodiCakeSvg32(40) : null, prodiSeasonNow32(settings) === "xmas" ? prodiXmasGreetArt32() : null] }),\n        p.jsx("p", { className: "hm-summary", children: summary }),\n        prodiSeasonNow32(settings) === "xmas" ? prodiXmasCountdown32() : null,', 'home greeting')
P.save()
