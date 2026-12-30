// Dates, search letters, counts and imports of tasks: repeats at the end of a month and on 29 February, repeats with only a due date done
// late, "29 feb" typed, the calendar file, Turkish and Arabic letters in search, the sidebar count against the page, and a damaged import
// that must leave a working app. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
import { focusEmulation } from './input.mjs';
import { seedDoc } from './doc.mjs';
import { inner } from './inner.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const mk = (id, over = {}) => ({ id, title: 'Task ' + id, notes: '', notesHtml: '', listId: null, tags: [], priority: 'none', date: null, time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, createdAt: new Date().toISOString(), order: 10, ...over });
await focusEmulation(true);
await seedDoc((d) => {
  d.lists.push({ id: 'FL', name: 'Fix list', color: '#0E8798', order: 9 });
  d.tasks = [mk('f1', { listId: 'FL', deadline: day(0), title: 'Only due today' }), mk('f2', { listId: 'FL', deadline: day(-2), title: 'Only due before' }), mk('f3', { listId: 'FL', deadline: day(3), title: 'Only due soon' }), mk('f4', { date: day(0), title: 'Planned today' }), mk('f5', { date: day(2), title: 'Planned soon' }),
    mk('w1', { listId: 'FL', deadline: day(-3), repeat: { unit: 'week', every: 1 }, title: 'Weekly due' }),
    mk('s1', { listId: 'FL', title: 'İstanbul gezisi' }), mk('s2', { listId: 'FL', title: 'ISPANAK al' }), mk('s3', { listId: 'FL', title: 'ışık tamiri' }), mk('s4', { listId: 'FL', title: 'إرسال الرسالة إلى أحمد' }), mk('s5', { listId: 'FL', title: 'قراءة الكِتَاب' }), mk('s6', { listId: 'FL', title: 'Café meeting', notes: 'first; second' })];
});
const lost = await inner(['It', 'fp', 'f3', 'ua', 'yp', 'cL', 'xM', 'Bb', 'Rr', 'prodiSearchResults', 'prodiImportClean', 'prodiRepeatNext']);
const J = async (code) => { const r = await ev(`(()=>{const __=globalThis.__in;const v=(${code});return JSON.stringify(v===undefined?null:v)})()`); try { return JSON.parse(r); } catch { return r; } };
const chain = (repeat, date, n) => J(`(()=>{let t={date:'${date}',deadline:null,repeat:${JSON.stringify(repeat)}};const o=[];for(let i=0;i<${n};i++){if(__.prodiRepeatNext){t=__.prodiRepeatNext(t,t.date)}else{t={...t,date:__.f3(t.repeat,t.date,t.date)}}o.push(t.date)}return o})()`);

// ---- repeats
let c = await chain({ unit: 'month', every: 1 }, '2026-12-31', 5);
check('monthly on the 31st stays on the last days', JSON.stringify(c) === JSON.stringify(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']), c);
c = await chain({ unit: 'month', every: 1 }, '2027-01-30', 3);
check('monthly on the 30th comes back to the 30th', c.join() === '2027-02-28,2027-03-30,2027-04-30', c);
c = await chain({ unit: 'year', every: 1 }, '2024-02-29', 4);
check('yearly on 29 February comes back in the leap year', c.join() === '2025-02-28,2026-02-28,2027-02-28,2028-02-29', c);
c = await chain({ unit: 'month', every: 1 }, '2027-01-15', 2);
check('monthly in the middle of a month is as before', c.join() === '2027-02-15,2027-03-15', c);
check('the label says the real day', /31st/.test(await J(`__.ua({unit:'month',every:1,day:31},'2027-02-28')`)), await J(`__.ua({unit:'month',every:1,day:31},'2027-02-28')`));
check('a daily task left for years moves past today', (await J(`__.f3({unit:'day',every:1},'2020-01-01','2026-12-22')`)) === '2026-12-23', await J(`__.f3({unit:'day',every:1},'2020-01-01','2026-12-22')`));
await ev(`__in.fp('w1',true);1`); await sleep(200);
let w = await J(`__.It().tasks.find(t=>t.id===__.It().tasks.find(t=>t.id==='w1').repeatNextId)`);
check('weekly by due date, done three days late: the next is due four days from now', w && w.deadline === day(4), w && [w.date, w.deadline]);
check('  and gets no planned day of its own', w && w.date === null, w && w.date);
// ---- typed dates
const typed = async (text, today) => (await J(`__.yp(${JSON.stringify(text)},[],'${today}')`));
let t = await typed('Party 29 feb', '2026-12-22'); check('"29 feb" typed in 2026 means the next one there is', t.date === '2028-02-29', t);
t = await typed('Party 31 dec', '2026-12-22'); check('"31 dec" in late December is this year', t.date === '2026-12-31', t);
t = await typed('Party 2 jan', '2026-12-22'); check('"2 jan" in late December is next year', t.date === '2027-01-02', t);

// ---- counts and pages
const n = await J(`(()=>{const d=__.It(),today='${day(0)}';const v=__.cL(d,{kind:'view',view:'today'},today);return [__.xM(d,today).today,v.sections.filter(s=>!/completed/.test(s.key)).flatMap(s=>s.tasks).filter(t=>!t.done).length]})()`);
check('the sidebar count of Today is what the page shows', n[0] === n[1], n);
await ev(`document.querySelector('nav.rail .rail-home').click();1`); await sleep(900);
const groupOf = (title) => ev(`(()=>{const r=[...document.querySelectorAll('main .hm-row')].find(r=>r.textContent.includes(${JSON.stringify(title)}));if(!r)return null;const s=r.closest('section,[class*=group]');return s?s.textContent.trim().slice(0,12):'?'})()`);
check('Home shows a task due in three days under Next 7 days', /^Next 7 days/.test((await groupOf('Only due soon')) || ''), await groupOf('Only due soon'));
check('  and one planned in two days still', /^Next 7 days/.test((await groupOf('Planned soon')) || ''), await groupOf('Planned soon'));
check('  each task once', (await ev(`[...document.querySelectorAll('main .hm-row')].filter(r=>/Only due|Planned/.test(r.textContent)).length`)) === 5, null);

// ---- search letters
const hits = (q) => J(`(__.prodiSearchResults(${JSON.stringify(q)}).find(g=>g[0]==='Tasks')||[0,[]])[1].map(h=>h.id+':'+(/<mark>(.*?)<.mark>/.exec(h.html)||[])[1])`);
const page = (q) => J(`__.cL(__.It(),{kind:'search',query:${JSON.stringify(q)}},'${day(0)}').sections.flatMap(s=>s.tasks).map(t=>t.id)`);
for (const [q, id, mark] of [['istanbul', 's1', 'İstanbul'], ['İSTANBUL', 's1', 'İstanbul'], ['ıspanak', 's2', 'ISPANAK'], ['isik', 's3', 'ışık'], ['ارسال', 's4', 'إرسال'], ['احمد', 's4', 'أحمد'], ['الكتاب', 's5', 'الكِتَاب'], ['cafe', 's6', 'Café']]) {
  const h = await hits(q); check('search ' + q + ' finds and marks ' + mark, h.length === 1 && h[0] === id + ':' + mark, h);
  const pg = await page(q); check('  and so does the search page', pg.length === 1 && pg[0] === id, pg);
}
check('a word that is not there finds nothing', (await hits('zzq')).length === 0, await hits('zzq'));

// ---- import
const round = await J(`(()=>{if(!__.prodiImportClean)return 'no';const d=__.Rr(__.It());const c=__.Rr(__.prodiImportClean(structuredClone(d)));const k=[];for(const key of ['tasks','lists','sessions','settings'])if(JSON.stringify(d[key])!==JSON.stringify(c[key]))k.push(key);return k})()`);
check('a healthy file comes through unchanged', Array.isArray(round) && !round.length, round);
// ---- a damaged import: cleaned, the good rows kept, the app still opens every page
const damaged = { version: 2, lists: [null, { id: 'L1', name: 'Good list', color: '#123456', order: 1 }, 'x', { id: 'L1', name: 5 }], sessions: [null, { id: 'q', start: 'nonsense', end: null }, { id: 'ok', kind: 'focus', start: '2026-12-20T10:00:00.000Z', end: '2026-12-20T10:25:00.000Z', minutes: 25, complete: true }],
  tasks: [null, 7, { id: 'g', title: 'Good one', listId: 'L1', date: '2026-12-22' }, { id: 'b1', title: 'Bad date', date: 'tomorrow-ish', time: '99:99', deadline: '2026-02-31' }, { id: 'b2', title: { a: 1 }, checklist: [null, { title: 'step' }], tags: 'x' }, { id: 'b3', title: 'Lost list', listId: 'nowhere', repeat: { unit: 'month', every: 'x' } }, { id: 'g', title: 'Same id' }, { id: 'b4', title: 'Done', done: true, doneAt: 'never' }],
  settings: { language: 'en', trash: 'x', reminderItems: [null], taskComments: { g: 'x' }, pinnedTasks: {}, scratchPages: [null] }, interface: 'x', timer: { status: 'running', endsAt: 1 } };
await ev(`(()=>{try{const raw=${JSON.stringify(damaged)};__in.Bb(__in.prodiImportClean?__in.prodiImportClean(raw):raw)}catch(e){return String(e)}})()`); await sleep(1200);
const after = await J(`__.It().tasks.map(t=>[t.title,t.date,t.deadline,t.listId])`);
check('damaged import: the good tasks are in', Array.isArray(after) && after.length === 6 && after[0][0] === 'Good one' && after[0][3] === 'L1', after);
check('  a date that is none is left empty', after[1] && after[1][2] === null && after[1][1] === day(0), after[1]);
check('  a list that is not in the file is let go', after[3] && after[3][3] === null, after[3]);
for (const label of ['Home', 'Today', 'Upcoming', 'Statistics', 'Scratchbook', 'Home']) {
  await ev(`(()=>{const b=[...document.querySelectorAll('nav.rail button, nav.rail a, nav.sidebar button')].find(e=>(e.getAttribute('aria-label')||e.textContent||'').trim().startsWith(${JSON.stringify(label)}));b&&b.click();return !!b})()`); await sleep(500);
  check('  ' + label + ' opens after it', await ev(`!!document.querySelector('nav.rail')&&(document.querySelector('main')||{textContent:''}).textContent.trim().length>0&&!/went wrong/i.test(document.body.innerText)`), await ev(`document.body.innerText.slice(0,200)`));
}
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
