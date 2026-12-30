// Undo takes back what its own action changed and nothing else: work done after it (other tasks, settings, comments, notes, other fields of
// the same task) stays, points go with the task and are never paid twice or lost, a toast's Undo belongs to that toast. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
import { press, focusEmulation } from './input.mjs';
import { seedDoc, loadDoc } from './doc.mjs';
import { inner } from './inner.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const mk = (id, over = {}) => ({ id, title: 'Task ' + id, notes: '', notesHtml: '', listId: null, tags: [], priority: 'none', date: day(0), time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, createdAt: new Date(Date.now() - 864e5).toISOString(), order: 10, ...over });
await focusEmulation(true);
await seedDoc((d) => {
  d.lists.push({ id: 'UL', name: 'Undo list', color: '#0E8798', order: 9 });
  d.tasks = ['A', 'B', 'D', 'E', 'F', 'G'].map((id, i) => mk('u' + id, { order: i + 1 })).concat([mk('uL1', { listId: 'UL', date: null }), mk('uL2', { listId: 'UL', date: day(3) }), mk('uR', { repeat: { unit: 'day', every: 1 } }), mk('uX', { order: 20 }), mk('uY', { order: 21 })]);
  d.sessions = [{ id: 'S1', taskId: null, kind: 'focus', startedAt: new Date(Date.now() - 36e5).toISOString(), endedAt: new Date(Date.now() - 27e5).toISOString(), start: new Date(Date.now() - 36e5).toISOString(), end: new Date(Date.now() - 27e5).toISOString(), minutes: 15, complete: false, manual: true }];
});
const lost = await inner(['It', 'Pe', 'fp', 'rh', 'L3', 'fa', 'tM', 'nM', 'wi', 'Su', 'Gt', 'gp', 'Ne', 'I3', 'zt', 'prodiSetStatus9', 'prodiVoiceTasks30']);
check('page functions found', !lost.length, lost);
const T = async (id) => JSON.parse(await ev(`JSON.stringify(__in.It().tasks.find(t=>t.id===${JSON.stringify(id)})||null)`));
const run = (code) => ev(`(()=>{const {It,Pe,fp,rh,L3,fa,tM,nM,wi,Su,Gt,gp,Ne,I3,zt,prodiSetStatus9,prodiVoiceTasks30}=__in;${code}})()`);
const S = async (key) => JSON.parse(await ev(`JSON.stringify(__in.It().settings[${JSON.stringify(key)}]??null)`));
const cmdZ = async () => { await ev(`document.activeElement&&document.activeElement.blur();1`); await press('z', process.platform === 'darwin' ? 4 : 2); await sleep(250); };
const toastUndo = async (re) => { const r = await ev(`(()=>{const t=[...document.querySelectorAll('.toasts .toast')].find(t=>${re}.test(t.textContent)&&!t.className.includes('leaving'));const b=t&&t.querySelector('button');b&&b.click();return !!b})()`); await sleep(300); return r; };
const pts = async () => { const r = await S('rw9'); return { balance: (r || {}).balance || 0, lifetime: (r || {}).lifetime || 0, tickets: (r || {}).tickets || 0, day: (((r || {}).days || {})[day(0)] || {}).points || 0 }; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- the reported case, with the keyboard
await run(`rh(['uA'])`); const added = await run(`return Su({title:'Task C',date:${JSON.stringify(day(0))}})`);
await run(`Gt('dailyGoal',11);Gt('taskComments',{uB:[{id:'c1',text:'later comment',at:1}]});Gt('scratchPages',[...(It().settings.scratchPages||[]),{id:'sp1',name:'Later page',text:'kept'}]);wi('uB',{title:'Renamed later'})`);
const at = JSON.parse(await ev(`JSON.stringify(__in.It().updatedAt)`));
await cmdZ();
check('delete, then other work, then Undo: the task is back', !!(await T('uA')), null);
check('  a task added later stays', !!(await T(added)), null);
check('  a setting changed later stays', (await S('dailyGoal')) === 11, await S('dailyGoal'));
check('  a comment written later stays', !!((await S('taskComments')) || {}).uB, await S('taskComments'));
check('  a Scratchbook page written later stays', ((await S('scratchPages')) || []).some((p) => p.id === 'sp1'), await S('scratchPages'));
check('  another task renamed later stays renamed', (await T('uB')).title === 'Renamed later', (await T('uB')).title);
check('  the task is out of Recently deleted again', !((await S('trash')) || []).some((e) => e.task.id === 'uA'), await S('trash'));
await sleep(1300);
const saved = await loadDoc();
check('  the undone document was saved', saved.updatedAt > at && saved.tasks.some((t) => t.id === 'uA') && saved.tasks.some((t) => t.id === added), [at, saved.updatedAt]);

// ---- a finished task: points go back, later edits stay, doing it again pays once
const p0 = await pts();
await run(`fp('uB',true)`); await sleep(450); const p1 = await pts();
check('finishing a task pays points', p1.balance > p0.balance, [p0, p1]);
await run(`fp('uE',true)`); await sleep(450); const e1 = await pts(); await run(`Pe(d=>{const t=d.tasks.find(t=>t.id==='uE');t.notes='kept note';t.checklist.push({id:'k1',title:'kept step',done:false})})`);
await cmdZ(); await sleep(200); const e2 = await pts(); const tE = await T('uE');
check('Undo of done opens the task', tE && !tE.done && !tE.doneAt, tE && tE.done);
check('  notes and steps added to it since stay', tE.notes === 'kept note' && tE.checklist.length === 1, [tE.notes, tE.checklist]);
check('  exactly its own points are gone', same(e2, p1), [p1, e1, e2]);
await run(`fp('uE',true)`); await sleep(450); const e3 = await pts();
check('  finishing it again pays again', e3.balance > e2.balance, [e2, e3]);
await sleep(5300); check('  and nothing is taken back twice', same(await pts(), e3), [e3, await pts()]);

// ---- two finished, Undo in the first one's toast
await run(`fp('uF',true);Ne('Done: F',{undo:!0})`); await sleep(400); const f1 = await pts();
await run(`fp('uG',true);Ne('Done: G',{undo:!0})`); await sleep(400); const g1 = await pts();
await toastUndo('/Done: F/'); await sleep(200); const fg = await pts();
check("a toast's Undo takes back its own action", !(await T('uF')).done && (await T('uG')).done, [(await T('uF')).done, (await T('uG')).done]);
check('  and only its points', fg.balance === e3.balance + g1.balance - f1.balance, [e3, f1, g1, fg]);

// ---- reopening takes points, Undo of that brings them back
const r0 = await pts(); await run(`fp('uG',false)`); await sleep(5400); const r1 = await pts();
check('reopening soon after takes the points back', r1.balance < r0.balance, [r0, r1]);
await cmdZ(); const r2 = await pts();
check('Undo of the reopening: done again, points again', (await T('uG')).done && r2.balance === r0.balance && r2.lifetime === r0.lifetime, [r0, r1, r2]);

// ---- the same message twice is one toast, its Undo takes both back
await run(`rh(['uX']);Ne('Task deleted',{undo:!0})`); await sleep(200); await run(`rh(['uY']);Ne('Task deleted',{undo:!0})`); await sleep(200);
await toastUndo('/Task deleted/'); await sleep(300);
check('two deletes in one toast: Undo brings back both', !!(await T('uX')) && !!(await T('uY')), [!!(await T('uX')), !!(await T('uY'))]);

// ---- bulk date, bulk priority, reorder
await run(`rh(['uD'])`); await run(`fa(['uA','uE'],${JSON.stringify(day(1))})`); await sleep(30); await run(`wi('uA',{title:'A later'})`); await cmdZ();
let a = await T('uA'), e = await T('uE');
check('bulk move: Undo puts both dates back, not an older action', a.date === day(0) && e.date === day(0) && !(await T('uD')), [a.date, e.date, !!(await T('uD'))]);
check('  a rename since then stays', a.title === 'A later', a.title);
await run(`tM(['uA','uE'],'high')`); await cmdZ();
check('priority from the keyboard: Undo puts it back', (await T('uA')).priority === 'none' && (await T('uE')).priority !== undefined && !(await T('uD')), [(await T('uA')).priority, !!(await T('uD'))]);
const order = async () => JSON.parse(await ev(`JSON.stringify(__in.It().tasks.filter(t=>['uX','uY','uA'].includes(t.id)).sort((a,b)=>a.order-b.order).map(t=>t.id))`));
const o0 = await order(); await run(`const s=It().tasks.filter(t=>['uX','uY','uA'].includes(t.id)).sort((a,b)=>a.order-b.order).map(t=>t.id);nM(s[2],s[0],s)`); const o1 = await order(); await run(`wi('uX',{notes:'n'})`); await cmdZ();
check('reorder: Undo puts the order back', !same(o0, o1) && same(await order(), o0), [o0, o1, await order()]);

// ---- status: one step
await run(`prodiSetStatus9(It().tasks.find(t=>t.id==='uX'),'progress')`); await cmdZ();
check('status change: Undo puts it back', !['progress'].includes(((await T('uX'))||{}).status), ((await T('uX'))||{}).status);

// ---- a list with its tasks
await run(`L3('UL')`); const l2 = await run(`return Su({title:'After the list',date:${JSON.stringify(day(0))}})`); await run(`Pe(d=>{(d.tasks.find(t=>t.id==='uL2')||{}).listId=d.lists[0].id})`); await cmdZ();
const lists = JSON.parse(await ev(`JSON.stringify(__in.It().lists.map(l=>l.id))`)); const first = lists[0];
check('list delete: the list is back with its task', lists.includes('UL') && ((await T('uL1'))||{}).listId === 'UL' && ((await T('uL1'))||{}).date === null, [lists, await T('uL1')]);
check('  a task moved elsewhere since then stays there', ((await T('uL2'))||{}).listId === first, ((await T('uL2'))||{}).listId);
check('  a task added since then stays', !!(await T(l2)), null);

// ---- repeating
await run(`fp('uR',true)`); await sleep(200); const n1 = ((await T('uR'))||{}).repeatNextId; await run(`Gt('dailyGoal',9)`); await cmdZ();
check('repeating task: Undo removes the next one and gives the repeat back', !(await T(n1)) && !!((await T('uR'))||{}).repeat && !((await T('uR'))||{}).done, [!!(await T(n1)), await T('uR')]);

// ---- time entry
await run(`I3('S1')`); await cmdZ();
check('time entry removed: Undo brings it back', await ev(`__in.It().sessions.some(s=>s.id==='S1')`), null);

// ---- the document was replaced by another window or a sync in between
await run(`rh(['uE'])`); await run(`const d=structuredClone(It());d.tasks.push({...d.tasks[0],id:'uSync',title:'From sync'});d.settings.dailyGoal=5;d.updatedAt=Date.now()+5;zt.set(d)`); await cmdZ();
check('after a sync: the task is back and what came in stays', !!(await T('uE')) && !!(await T('uSync')) && (await S('dailyGoal')) === 5, [!!(await T('uE')), !!(await T('uSync')), await S('dailyGoal')]);

// ---- tasks said to Prodi: one Undo for all, one edited since stays
await run(`prodiVoiceTasks30('Buy milk')`); const v = await ev(`__in.It().tasks.filter(t=>/^Buy milk/.test(t.title)).length`); await run(`Gt('dailyGoal',6)`); await cmdZ();
check('spoken task: Undo removes it, a later setting stays', v === 1 && !(await ev(`__in.It().tasks.some(t=>/^Buy milk/.test(t.title))`)) && (await S('dailyGoal')) === 6, [v, await S('dailyGoal')]);
check('nothing left to undo says so', (await run(`gp()`), await sleep(100), /Nothing to undo/.test(await ev(`document.querySelector('.toasts').textContent`))), null);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
