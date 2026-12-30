# Focus rebuild: the old timer functions delegate to the one engine in mod-focus.js (fx*), every old surface is replaced at its
# render site (title-bar popover, Home timer card, Focus mode, session done dialog), and the notch gets slim sizes.
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
def head(old, new, name):
    P.replace(old, new, name)
# engine: rename each old head and put a delegate in front
head('function sM(){Cu()||Pe(', 'function sM(){return fxPause()}function sMUnused(){Cu()||Pe(', 'engine: pause')
head('function qs(t){Pe(', 'function qs(t){return fxStart(t)}function qsUnused(t){Pe(', 'engine: start')
head('function _3(t){Cu()||Pe(', 'function _3(t){return fxSetMode(t)}function _3Unused(t){Cu()||Pe(', 'engine: set mode')
head('function oM(){Cu()||Pe(', 'function oM(){return fxReset()}function oMUnused(){Cu()||Pe(', 'engine: reset')
head('function _b(){Cu()||Pe(', 'function _b(){return fxSkip()}function _bUnused(){Cu()||Pe(', 'engine: skip')
head('function U3(t){Pe(', 'function U3(t){return fxExtend(t)}function U3Unused(t){Pe(', 'engine: extend')
head('function Hb(){Cu()||Pe(', 'function Hb(){return fxEnd()}function HbUnused(){Cu()||Pe(', 'engine: end')
head('function rM(){Pe(', 'function rM(){return fxNextRound()}function rMUnused(){Pe(', 'engine: next round')
if 'prodiStartBreakUnused' not in P.s: head('function prodiStartBreak(minutes, nextMode) {', 'function prodiStartBreak(minutes, nextMode) { return fxBreakNow(minutes, nextMode); }\nfunction prodiStartBreakUnused(minutes, nextMode) {', 'engine: start break')
# surfaces
head('g6.timer ? p.jsx(prodiTimerPop, {}) : null', 'g6.timer ? p.jsx(prodiFocusPop, {}) : null', 'surface: popover')
n = P.s.count('return p.jsx(VL, { compact });')
assert n in (0, 2)
if n:
    P.s = P.s.replace('return p.jsx(VL, { compact });', 'return p.jsx(prodiFocusCard, { compact });'); print('patched: surface: home card x2')
head('function qL(){return p.jsx(prodiFocusMode,{})}', 'function qL(){return p.jsx(prodiFocusView,{})}', 'surface: focus view')
head('function _L({secondsLeft:t}){return p.jsx(prodiCheckIn,{secondsLeft:t})}', 'function _L({secondsLeft:t}){return p.jsx(prodiFocusWrapDialog,{secondsLeft:t})}', 'surface: session done dialog')
# notch check-in card: the old component is renamed, the new one lives in mod-focus.js
head('function prodiNotchCheckIn({ checkIn, task }) {\n  const settings = et().settings;', 'function prodiNotchCheckInUnused({ checkIn, task }) {\n  const settings = et().settings;', 'notch: check-in card')
# notch: slim ears, band = camera + 4 + 2 ears, narrower panels
head('dq=Math.max(44,Math.min(140,Number(uq.get("ear"))||60))', 'dq=Math.max(24,Math.min(140,Number(uq.get("ear"))||40))', 'notch: ear width')
head('XD=Math.max(0,Math.min(380,uq.has("camera")?Number(uq.get("camera"))+12:190))', 'XD=Math.max(0,Math.min(380,uq.has("camera")?Number(uq.get("camera"))+4:190))', 'notch: camera slack')
head('IN=336,BN=350', 'IN=300,BN=320', 'notch: panel widths')
# notch size setting: add a Slim step
head('options: [{ value: "compact", label: "Compact" }, { value: "wide", label: "Wide, for names and longer text" }]', 'options: [{ value: "slim", label: "Slim" }, { value: "compact", label: "Compact" }, { value: "wide", label: "Wide, for names and longer text" }]', 'notch: slim option')
# slim ear is 32 px: the right side shows whole minutes only (seconds in the last minute), so the number is never clipped
head('  const color = view.paused ? { opacity: 0.55 } : void 0;\n  if (look.right === "minutes") return p.jsx("span", { className: "island-clock notch-clock", style: color, children: Math.ceil((view.remaining || 0) / 60000) + x("m") });',
     '  const color = view.paused ? { opacity: 0.55 } : void 0;\n  if (look.ears === "slim") return p.jsx("span", { className: "island-clock notch-clock", style: color, children: (view.remaining || 0) < 60000 ? Math.ceil((view.remaining || 0) / 1000) + "s" : Math.ceil((view.remaining || 0) / 60000) });\n  if (look.right === "minutes") return p.jsx("span", { className: "island-clock notch-clock", style: color, children: Math.ceil((view.remaining || 0) / 60000) + x("m") });', 'notch: slim ear clock')
P.save()
