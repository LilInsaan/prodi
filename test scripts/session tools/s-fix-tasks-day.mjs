// Prodi left open over midnight and over New Year: the sidebar count, Home, Today and the calendar follow the new day. A list that is gone
// is never an open page, from a tab, from Back or after it is deleted elsewhere, and its tasks stay findable. Very long titles stay inside
// the row. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
import { focusEmulation } from './input.mjs';
import { seedDoc } from './doc.mjs';
import { inner } from './inner.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const mk = (id, over = {}) => ({ id, title: 'Task ' + id, notes: '', notesHtml: '', listId: null, tags: [], priority: 'none', date: null, time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, createdAt: new Date().toISOString(), order: 10, ...over });
const long = 'Averylongtitlewithoutanyspace'.repeat(12);
await focusEmulation(true);
await seedDoc((d) => {
  d.lists.push({ id: 'DL', name: 'Doomed list', color: '#0E8798', order: 9 });
  d.tasks = [mk('m0', { date: day(0) }), mk('m1', { date: day(1), title: 'For tomorrow' }), mk('m2', { date: day(1) }), mk('dl1', { listId: 'DL' }), mk('orphan', { listId: 'no-such-list', title: 'Orphan task' }), mk('long', { date: day(0), title: long })];
});
await inner(['It', 'cn', 'xe', 'zt', 'Us', 'L3', 'Su', 'prodiNavGo29']);
const go = async (label) => { await ev(`(()=>{const b=[...document.querySelectorAll('nav.rail button, nav.rail a, nav.sidebar button')].find(e=>(e.getAttribute('aria-label')||e.textContent||'').trim().startsWith(${JSON.stringify(label)}));b&&b.click();return !!b})()`); await sleep(900); };
const route = async () => JSON.parse(await ev(`JSON.stringify(__in.Us.get().route)`));

// ---- a task whose list does not exist
check('a task of a list that is gone is on Today after a start', (await ev(`JSON.stringify([__in.It().tasks.find(t=>t.id==='orphan').listId,__in.It().tasks.find(t=>t.id==='orphan').date])`)) === JSON.stringify([null, day(0)]), await ev(`JSON.stringify(__in.It().tasks.find(t=>t.id==='orphan'))`));

// ---- long titles
await go('Home');
const wide = await ev(`(()=>{const m=document.querySelector('main');const r=[...document.querySelectorAll('.hm-row')].find(r=>r.textContent.includes('Averylong'));return r?[r.scrollWidth<=r.clientWidth+1,m.scrollWidth<=m.clientWidth+1]:null})()`);
check('a very long title stays inside its row on Home', JSON.stringify(wide) === '[true,true]', wide);
await go('Today');
check('  and on Today', await ev(`(()=>{const m=document.querySelector('main');return m.scrollWidth<=m.clientWidth+1})()`), null);

// ---- the deleted list
await ev(`__in.cn({kind:'list',listId:'DL'});1`); await sleep(700);
check('the list opens', (await route()).kind === 'list', await route());
await ev(`(()=>{const d=structuredClone(__in.It());d.lists=d.lists.filter(l=>l.id!=='DL');d.tasks.find(t=>t.id==='dl1').listId=null;d.updatedAt=Date.now()+5;__in.zt.set(d)})();1`); await sleep(600);
check('deleted in another window while open: Prodi goes Home', (await route()).kind === 'view', await route());
await go('Upcoming'); await ev(`__in.cn({kind:'list',listId:'DL'});1`); await sleep(600);
check('Back or a tab that remembers it does not open it', (await route()).kind === 'view', await route());
await ev(`__in.xe({route:{kind:'list',listId:'DL'}});1`); await sleep(400);
check('  nor does a restored tab', (await route()).kind === 'view', await route());

// ---- midnight: the clock of the page jumps to tomorrow
await go('Today');
const count = () => ev(`(()=>{const b=[...document.querySelectorAll('nav.sidebar button')].find(b=>/^Today/.test(b.textContent.trim()));return b?Number((b.textContent.match(/(\\d+)\\s*$/)||[])[1]||0):null})()`);
const before = await count();
await ev(`(()=>{const D=Date,by=864e5;globalThis.Date=class extends D{constructor(...a){if(a.length)super(...a);else super(D.now()+by)}static now(){return D.now()+by}};})();1`);
await sleep(32500);
check('the sidebar count follows the new day by itself', (await count()) === before + 2, [before, await count()]);
check("yesterday's tasks are under Overdue on Today", await ev(`(()=>{const r=document.querySelector('[data-task-id="m0"]');const s=r&&r.closest('section');return !!s&&/^Overdue/.test(s.textContent.trim())})()`), await ev(`document.querySelector('main').innerText.slice(0,300)`));
check('and tomorrow\'s are on Today', await ev(`!!document.querySelector('[data-task-id="m1"]')`), null);

// ---- ten to midnight: a time and a deadline just after midnight still get their reminder
await ev(`(()=>{const d=structuredClone(__in.It());const t=new Date();t.setDate(t.getDate()+1);const k=t.toLocaleDateString('en-CA');const base={...d.tasks[0],repeat:null,done:false,doneAt:null,deadline:null,deadlineTime:null};d.tasks.push({...base,id:'rt',date:k,time:'00:05'},{...base,id:'rd',date:null,time:null,deadline:k,deadlineTime:'00:12'});d.settings.reminders=true;d.settings.notifications=true;d.settings.reminderLead=30;d.updatedAt=Date.now()+5;__in.zt.set(d);
  const D=Date,now=new D(),m=new D(now);m.setHours(23,48,0,0);const by=m-now;globalThis.Date=class extends D{constructor(...a){if(a.length)super(...a);else super(D.now()+by)}static now(){return D.now()+by}}})();1`);
await sleep(21500);
const told = await ev(`Object.values(localStorage).filter(v=>/"(time|deadline):r[td]:/.test(v)).join()`);
check('a task at 00:05 with 30 minutes notice is announced before midnight', /time:rt:/.test(told), told);
check('a deadline at 00:12 is announced half an hour before', /deadline:rd:/.test(told), told);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
