"""Christmas visitors: a switch under the Christmas mode row in Settings (Occasions). On by default; the key is xmasVisitors32.
Anchored on the trimmed Settings (no Birthday row after it)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
if 'x("Show visitors")' not in P.s:
    P.replace('''onChange: (v) => Gt("xmasMode32", v) })] }) }),
    ] }),''',
'''onChange: (v) => Gt("xmasMode32", v) })] }) }),
      prodiXmasMode32(n) !== "off" ? p.jsx(prodiSxRow, { id: "xmas-visitors", title: x("Christmas visitors"), hint: x("The Grinch and the elves drop by now and then. Nothing in your data is ever touched."), control: p.jsxs("div", { className: "xm-set-ctl", children: [prodiSxButton({ label: x("Show visitors"), small: !0, onClick: () => { if (window.prodiXmasVisitorsShow32 && !window.prodiXmasVisitorsShow32()) Ne(x("Someone is already visiting. Try again in a moment.")); } }), p.jsx(prodiSxSwitch, { checked: n.xmasVisitors32 !== !1, label: x("Christmas visitors"), onChange: (v) => Gt("xmasVisitors32", v) })] }) }) : null,
    ] }),''', 'visitors row')
P.save()
