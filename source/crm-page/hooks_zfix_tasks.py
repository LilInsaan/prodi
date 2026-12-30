"""Tasks and lists fixes on the merged 1.6.5: Undo that keeps later work (mod-undo.js), repeats at the end of a month, search letters,
damaged imports. Runs after the other hook files (alphabetical order)."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    # ---- Undo: an action keeps what it changed, so taking it back leaves later work alone.
    hook('e.undoLabel&&(qf={document:n,label:e.undoLabel}),zt.set(i),ZN(i)}',
         'prodiUndoNote(n,i,e.undoLabel),zt.set(i),ZN(i)}', 'undo notes the action')
    hook('function Bb(t){const e=', 'function Bb(t){qf=null;const e=', 'no undo across an import')
    hook('function T3(){if(!qf)return null;const{document:t,label:e}=qf;qf=null;const n=zt.get(),i={...t,timer:n.timer,sessions:n.sessions,scratchbook:n.scratchbook,scratchbookHtml:n.scratchbookHtml};return Bb(i),e}',
         'function T3(){return prodiUndoTake(qf)}', 'undo takes back one action')
    hook('''  prodiRwLatest9 = next; prodiRwLatestAt9 = Date.now();
  Gt("rw9", next);''', '''  prodiRwLatest9 = next; prodiRwLatestAt9 = Date.now();
  prodiUndoNoteRw(current, next);
  Gt("rw9", next);''', 'points noted for undo')
    # Bulk changes, reordering and status had no undo of their own, so Undo took back something older.
    hook('t.includes(i.id)&&(i.priority=e)})}', 't.includes(i.id)&&(i.priority=e)},{undoLabel:"Task changed"})}', 'bulk priority undo')
    hook('e||(i.time=null),prodiKeepDue(i),wu(i))})}', 'e||(i.time=null),prodiKeepDue(i),wu(i))},{undoLabel:"Task changed"})}', 'bulk date undo')
    hook('m&&(m.order=u+h)})})}', 'm&&(m.order=u+h)})},{undoLabel:"Task changed"})}', 'reorder undo')
    hook('"tags","repeat"].includes(prodiKey))?"Task changed"', '"tags","repeat","status"].includes(prodiKey))?"Task changed"', 'status undo')

    # ---- Repeats: the end of a month, 29 February, and a task that only has a due date.
    hook('let o=e;const r=nt(e).getDate(),a=d=>', 'let o=e;const r=prodiRepeatDay(t,e),a=d=>', 'repeat keeps its day')
    hook('{day:d3(nt(e).getDate())}', '{day:d3(prodiRepeatDay(t,e))}', 'repeat label keeps its day')
    hook('for(;o<=n&&u<1e3;)', 'for(;o<=n&&u<1e5;)', 'repeat left for years')
    hook('r=i.date??o,a=f3(i.repeat,r,o<r?r:o),u=i.deadline?Db(a,r):0,d={...i,id:hi(),date:a,deadline:i.deadline?Be(i.deadline,u):null,',
         'r=prodiRepeatNext(i,o),d={...i,id:hi(),date:r.date,deadline:r.deadline,repeat:r.repeat,', 'next of a repeat')
    hook('return r.getMonth()!==e?null:(i===void 0', 'if(i===void 0&&e===1&&n===29)for(let y=o.getFullYear();y<o.getFullYear()+9;y+=1){r=new Date(y,1,29,12);if(r.getMonth()===1&&pn(r)>=t)return pn(r)}return r.getMonth()!==e?null:(i===void 0', '29 February typed')
    # ---- The calendar file: a semicolon is escaped, and a task with only a due date is in it.
    hook('.replace(/;/g,";")', '.replace(/;/g,"\\\\;")', 'calendar file semicolon')
    hook('for(const o of t.tasks){if(o.done||!o.date)continue;const r=o.date.replace(/-/g,"");',
         'for(const task of t.tasks){const o=task.date?task:{...task,date:task.deadline,time:task.deadlineTime};if(o.done||!o.date)continue;const r=o.date.replace(/-/g,"");', 'calendar file due dates')
    # ---- Counts and Home: a task with only a due date counts where the page shows it.
    hook('today:n.filter(i=>i.date!==null&&i.date<=e).length', 'today:n.filter(i=>wa(i,e)).length', 'sidebar today count')
    hook('const nextWeek = documentState.tasks.filter((t) => !t.done && t.date && t.date > today && t.date <= Be(today, 7)).sort((a, b) => a.date.localeCompare(b.date) || byTime(a, b));',
         'const nextDay = (t) => t.date || t.deadline;\n  const nextWeek = documentState.tasks.filter((t) => !t.done && nextDay(t) && !wa(t, today) && nextDay(t) <= Be(today, 7)).sort((a, b) => nextDay(a).localeCompare(nextDay(b)) || byTime(a, b));', 'next 7 days with due dates')
    # ---- Search letters.
    hook('const r=e.kind==="search"?e.query.trim().toLowerCase():"",a=i.filter(h=>r.length>0&&(h.title.toLowerCase().includes(r)||h.notes.toLowerCase().includes(r)||h.tags.some(m=>m.toLowerCase().includes(r))||o(h.listId).toLowerCase().includes(r)||h.checklist.some(m=>m.title.toLowerCase().includes(r))))',
         'const r=e.kind==="search"?prodiFold(e.query.trim()):"",a=i.filter(h=>r.length>0&&(prodiFold(h.title).includes(r)||prodiFold(h.notes).includes(r)||h.tags.some(m=>prodiFold(m).includes(r))||prodiFold(o(h.listId)).includes(r)||h.checklist.some(m=>prodiFold(m.title).includes(r))))', 'search page letters')
    hook('''  const index = source.toLowerCase().indexOf(query);
  if (index < 0) return null;
  const size = radius || 42;
  const start = Math.max(0, index - size),
    end = Math.min(source.length, index + query.length + size);''', '''  const hit = prodiFoldFind(source, query);
  if (!hit) return null;
  const [index, stop] = hit;
  const size = radius || 42;
  const start = Math.max(0, index - size),
    end = Math.min(source.length, stop + size);''', 'search hit')
    hook('''    match = source.slice(index, index + query.length),
    after = source.slice(index + query.length, end)''', '''    match = source.slice(index, stop),
    after = source.slice(stop, end)''', 'search hit marked')
    hook('''  const lower = scratch.toLowerCase();
  while (groups.scratch.length < 6) {
    const index = lower.indexOf(query, from);
    if (index < 0) break;''', '''  while (groups.scratch.length < 6) {
    const hit = prodiFoldFind(scratch, query, from);
    if (!hit) break;
    const index = hit[0];''', 'search in the Scratchbook')
    hook(r'''  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return prodiCommandList().filter((command) => {
    const hay = (x(command.label) + " " + command.label + " " + (command.keywords || "")).toLowerCase();''', r'''  const words = prodiFold(query).split(/\s+/).filter(Boolean);
  return prodiCommandList().filter((command) => {
    const hay = prodiFold(x(command.label) + " " + command.label + " " + (command.keywords || ""));''', 'command letters')
    hook('''  const q = query.trim().toLowerCase();
  const rows = q ? all.filter((entry) => (Yt(entry.task.title) || "").toLowerCase().includes(q)) : all;''', '''  const q = prodiFold(query.trim());
  const rows = q ? all.filter((entry) => prodiFold(Yt(entry.task.title)).includes(q)) : all;''', 'trash letters')
    hook('''  const text = query.trim().toLowerCase();
  const rows = text ? all.filter((entry) => (Yt(entry.task.title) || "").toLowerCase().includes(text)) : all;''', '''  const text = prodiFold(query.trim());
  const rows = text ? all.filter((entry) => prodiFold(Yt(entry.task.title)).includes(text)) : all;''', 'trash list letters')
    # ---- Import: a damaged file is cleaned row by row before it replaces anything.
    hook('throw new Error("shape"); Rr(raw); }', 'throw new Error("shape"); const had = raw.tasks.length; raw = prodiImportClean(raw); if (had && !raw.tasks.length) throw new Error("shape"); Rr(raw); }', 'import cleaned')
    # ---- A restored task with no list and no day would not be on any page.
    hook('task.listId = null;\n      draft.tasks.push(task);', 'task.listId = null;\n      wu(task);\n      draft.tasks.push(task);', 'restored task is findable')

    # ---- A task whose list no longer exists was on no page at all: on load it goes back to Today.
    hook('const m=!!d.done,g=d.listId??null;', 'const m=!!d.done,g=d.listId!=null&&(!Array.isArray(n.lists)||n.lists.some(l=>l&&l.id===d.listId))?d.listId:null;', 'task of a missing list')
    # ---- A reminder for just after midnight is due the evening before.
    hook('if(h.date===a&&h.time){const g=sh(h.time)-i.reminderLead,', 'if(h.date&&h.time&&(h.date===a||h.date===Be(a,1))){const g=sh(h.time)-i.reminderLead+(h.date===a?0:1440),', 'reminder before midnight')
    hook('if(h.deadline===a&&h.deadlineTime){const g=sh(h.deadlineTime)-30,', 'if(h.deadline&&h.deadlineTime&&(h.deadline===a||h.deadline===Be(a,1))){const g=sh(h.deadlineTime)-30+(h.deadline===a?0:1440),', 'deadline before midnight')

    # A task opens over any page: from the CRM, Statistics and the scratchbook too, not only from a task list.
    hook('r&&!d?p.jsxs(p.Fragment,{children:[g?null:p.jsx(u0,{panel:"detailWidth"',
         'r?p.jsxs(p.Fragment,{children:[g?null:p.jsx(u0,{panel:"detailWidth"', 'task opens on every page')
    hook('b&&!(r&&!d&&g&&n<980)', 'b&&!(r&&g&&n<980)', 'task on every page, narrow window')
    return s
