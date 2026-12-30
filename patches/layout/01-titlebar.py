"""Window drag: the title bar's own mouse code (2.28) moves into mod-layout.js, which also excludes tabs and handles full screen.
Adds the Move to next display button to the title bar (it only shows when two or more displays are connected)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('if (typeof window !== "undefined" && !window.location.search.includes("surface=")) {\n  const empty = (target) => target && target.closest && target.closest(".prodi-titlebar")',
          'if (!1 /* moved to mod-layout.js */ && typeof window !== "undefined" && !window.location.search.includes("surface=")) {\n  const empty = (target) => target && target.closest && target.closest(".prodi-titlebar")', 'old titlebar drag off')
P.replace('      p.jsx(prodiNextButton31, {}),\n      p.jsx(prodiReminderButton31, {}),\n    ] }),\n    p.jsx(prodiAutoHost31, {}),',
          '      p.jsx(prodiLxDisplayButton, {}),\n      p.jsx(prodiNextButton31, {}),\n      p.jsx(prodiReminderButton31, {}),\n    ] }),\n    p.jsx(prodiAutoHost31, {}),', 'display button')
P.save()
