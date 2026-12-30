# Owner, 2 Dec 2026: remove the "Move all to today" button from the Overdue group on Home.
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''        g.id === "overdue" ? p.jsx("button", { type: "button", className: "hm-link", onClick: catchUp, children: x("Move all to today") }) : null,\n''',
          '''        null /* owner: no Move all to today */,\n''', 'remove Move all to today')
P.save()
