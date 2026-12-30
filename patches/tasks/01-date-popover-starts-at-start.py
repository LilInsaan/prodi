import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
# The task page and the composer date popover (prodiDatePop7) opened on Due for most tasks. It always opens on Start now,
# the first pick sets the start and moves to Due, the second sets the due date.
P.replace('const [field, setField] = L.useState(t.date && !t.deadline ? "due" : t.deadline && !t.date ? "start" : "due");',
          'const [field, setField] = L.useState("start");', 'dp7 opens on start')
P.replace('const [phase, setPhase] = L.useState(t.date && t.deadline ? "fresh" : null);',
          'const [phase, setPhase] = L.useState(null);', 'dp7 no fresh phase')
# Picking a start keeps an existing due date that is not before it (a due-only task must not lose its due date).
P.replace('if (p0 === "fresh" || p0 === "start") { patchFn({ date: key, time: null, deadline: null, deadlineTime: null }); setField("due"); setPhase("due"); return; }',
          'if (p0 === "fresh" || p0 === "start") { patchFn(t.deadline && t.deadline >= key ? { date: key, time: null } : { date: key, time: null, deadline: null, deadlineTime: null }); setField("due"); setPhase("due"); return; }',
          'dp7 start pick keeps due')
# Older date field: the click on the field starts at Start.
P.replace('setSide(part ? part.dataset.side : task.date && !task.deadline ? "due" : "start");',
          'setSide(part ? part.dataset.side : "start");', 'old date field starts at start')
P.save()
