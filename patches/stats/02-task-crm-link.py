"""A task's CRM link: chip on task rows and on Home rows, and a CRM row in the task panel (mod-stats.js)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace(
    'p.jsxs("div",{className:"task-meta",children:[null,n&&t.date',
    'p.jsxs("div",{className:"task-meta",children:[prodiCrmTaskChip(t),n&&t.date',
    'task row: CRM chip')
P.replace(
    'children: steps.filter((s) => s.done).length + "/" + steps.length }) : null] }),',
    'children: steps.filter((s) => s.done).length + "/" + steps.length }) : null, prodiCrmTaskChip(task)] }),',
    'Home row: CRM chip')
# The new text contains the old text, so patchlib cannot tell it was applied: look for the row itself.
TAGS = '["tags", () => row(prodiIcon("tag7", 16), x("Tags"), tagsValue, "tags")],'
ROW = '\n          ["crm", () => (prodiCrmKnown.has || t.crm ? row(prodiCrmIcon("contact", 16), x("CRM"), p.jsx(prodiTaskCrmRow, { task: t }), "crm") : null)],'
if ROW in P.s:
    print('already applied: task panel: CRM row')
else:
    P.replace(TAGS, TAGS + ROW, 'task panel: CRM row')
P.save()
