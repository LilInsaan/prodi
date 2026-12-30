"""Tab switching: full per-tab snapshots (mod-nav.js), no clobbering sampler, Scratchbook remembers its last page."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('function prodiTabGo31(tab) {\n  prodiTabs31State.active = tab.id;',
          'function prodiTabGo31(tab) {\n  if (prodiNavSwitch(tab)) return;\n  prodiTabs31State.active = tab.id;', 'tab go uses snapshots')
P.replace('      if (!tab) return;\n      const here = prodiNavHere31();\n      const settings = !!document.querySelector(".settings-window");\n      const named',
          '      if (!tab || prodiNavBusy()) return;\n      const here = prodiNavHere31();\n      const settings = !!document.querySelector(".settings-window");\n      const named', 'old sampler waits during a switch')
P.replace('const active = tabs.some((t) => t.id === settings.scratchActive) ? settings.scratchActive : "main";\n  const [editing, setEditing] = L.useState(null);\n  const [editingGroup',
          'const active = prodiScratchActive(tabs, settings);\n  const [editing, setEditing] = L.useState(null);\n  const [editingGroup', 'scratch active fallback')
P.replace('const open = (id) => Gt("scratchActive", id);\n  // 2.31', 'const open = (id) => prodiScratchOpen(id);\n  // 2.31', 'scratch open persists')
P.save()
