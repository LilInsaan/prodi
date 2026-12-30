# The timer popover (prodiTimerPop), the one that opens from the title bar: lists only, no tasks.
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''          p.jsx("span", { children: x("Working on") }),
          p.jsxs("select", { value: current ? current.id : "", onChange: (event) => V3(event.target.value || null), children: [
            p.jsx("option", { value: "", children: x("No task, just focus") }),
            current && !open.some((task) => task.id === current.id) ? p.jsx("option", { value: current.id, children: Yt(current.title) || x("Untitled task") }) : null,
            ...open.map((task) => p.jsx("option", { value: task.id, children: Yt(task.title) || x("Untitled task") }, task.id)),
          ] }),''', '''          p.jsx("span", { children: current ? x("Working on") : x("List") }),
          p.jsxs("select", { "aria-label": x("List for this session"), value: current ? "task:" + current.id : timer.listId && documentState.lists.some((item) => item.id === timer.listId) ? "list:" + timer.listId : "", onChange: (event) => { const v = event.target.value; if (v.indexOf("list:") === 0) prodiSetFocusTarget("list", v.slice(5)); else if (v === "") prodiSetFocusTarget("none", null); }, children: [
            p.jsx("option", { value: "", children: x("No list") }),
            current ? p.jsx("option", { value: "task:" + current.id, children: Yt(current.title) || x("Untitled task") }) : null,
            ...documentState.lists.map((item) => p.jsx("option", { value: "list:" + item.id, children: item.name }, item.id)),
          ] }),''', 'timer popover: lists only')
P.save()
