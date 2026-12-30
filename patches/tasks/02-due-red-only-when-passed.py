import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
# rL(task) is the one rule: not done, due date before today, or due today with a due time that has passed.
P.replace('M=!t.done&&t.deadline!==null&&t.deadline<=S,E=["task-row"]', 'M=rL(t),E=["task-row"]', 'list row due red')
P.replace('const today = ve();\n  const due = !task.done && task.deadline && task.deadline <= today;\n  const startText',
          'const today = ve();\n  const due = rL(task);\n  const startText', 'old date field due red')
P.replace('task.checklist.filter((step) => step.done).length;\n  const due = !task.done && task.deadline && task.deadline <= today;',
          'task.checklist.filter((step) => step.done).length;\n  const due = rL(task);', 'board card due red')
P.replace('const late = t.deadline && t.deadline < today && !t.done;', 'const late = rL(t);', 'task page due red')
P.replace('const late = group === "overdue" || (group === "today" && !task.done && prodiHomeMinutes22(task.time) !== null && today === ve() && prodiHomeMinutes22(task.time) < new Date(clock).getHours() * 60 + new Date(clock).getMinutes());',
          'const late = rL(task);', 'home due red')
P.replace('const day = task.deadline && (group === "overdue" ? task.deadline < today : !0) ? task.deadline : task.date;',
          'const day = task.deadline ? task.deadline : task.date;', 'home due column shows the due date')
P.save()
