# The timer card's "Working on" dropdown offered today's tasks. It now offers lists only (plus "No list").
# If a task is the current focus (you opened a task and started focusing), that task shows as the selected item.
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''p.jsxs("select",{id:"timerTask",className:"working-select ltr",value:o?o.id:"",onChange:u=>V3(u.target.value||null),children:[p.jsx("option",{value:"",children:x("No task, just focus")}),o&&!a.some(u=>u.id===o.id)?p.jsx("option",{value:o.id,children:Yt(o.title)||x("Untitled task")}):null,a.map(u=>p.jsx("option",{value:u.id,children:u.title||x("Untitled task")},u.id))]})''',
'''p.jsxs("select",{id:"timerTask",className:"working-select ltr",value:o?"task:"+o.id:i.listId&&e.lists.some(u=>u.id===i.listId)?"list:"+i.listId:"",onChange:u=>{const v=u.target.value;if(v.indexOf("list:")===0)prodiSetFocusTarget("list",v.slice(5));else if(v==="")prodiSetFocusTarget("none",null)},children:[p.jsx("option",{value:"",children:x("No list")}),o?p.jsx("option",{value:"task:"+o.id,children:Yt(o.title)||x("Untitled task")}):null,e.lists.map(u=>p.jsx("option",{value:"list:"+u.id,children:u.name},u.id))]})''', 'timer card: lists only')
P.replace('''p.jsx("span",{className:"working-label",children:x("Working on")}),p.jsx("label",{className:"visually-hidden",htmlFor:"timerTask",children:x("Task for this session")})''',
'''p.jsx("span",{className:"working-label",children:o?x("Working on"):x("List")}),p.jsx("label",{className:"visually-hidden",htmlFor:"timerTask",children:x("List for this session")})''', 'timer card label')
P.save()
