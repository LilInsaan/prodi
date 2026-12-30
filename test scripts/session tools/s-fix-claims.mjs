// Records and Challenges, Claim all: pays each reached tier and each finished challenge exactly once (two clicks at once, a second round,
// a restart, one Undo in between), and never a tier that was not reached. Only these two pages of Rewards are opened.
// Run on the test app: PORT=<port> node s-fix-claims.mjs. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const load = async () => JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); return JSON.stringify(d.document || d); })()`));
const save = async (doc) => { doc.updatedAt = Math.max(Date.now(), doc.updatedAt || 0) + 1000; await ev(`prodiBridge.save(${JSON.stringify(doc)}); 1`); await sleep(400); await send('Page.reload'); await sleep(3500); };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const pad = (n) => String(n).padStart(2, '0'), now = new Date(), key = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
const at = (h, m) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).toISOString();
let doc = await load();
const base = { ...doc.tasks[0], notes: '', notesHtml: '', listId: null, tags: [], priority: 'high', date: '2020-01-01', time: null, deadline: null, checklist: [], repeat: null, done: true, doneAt: at(0, 1), createdAt: '2020-01-01T09:00:00.000Z' };
doc.tasks = Array.from({ length: 12 }, (_, i) => ({ ...base, id: 'c' + i, title: 'Claimed ' + i, order: i }));
doc.tasks.push({ ...base, id: 'open', title: 'Undo me', order: 99, date: key, done: false, doneAt: null, priority: 'none' });
// 6 hours of focus this week: tiers 1 and 5 of Hours focused, not 10
doc.sessions = Array.from({ length: 6 }, (_, i) => ({ id: 'cs' + i, taskId: null, listId: null, tag: null, kind: 'focus', start: at(0, i), end: at(0, i), minutes: 60, intention: '', complete: true, manual: false }));
const awarded = Object.fromEntries(doc.tasks.filter((t) => t.done).map((t) => [t.id, 1])); for (const s of doc.sessions) awarded['s:' + s.id] = 1;
doc.settings.rw9 = { ...doc.settings.rw9, awarded, balance: 1000, lifetime: 0, tickets: 0, recClaimed: {}, ch: {}, chCount: 0, log: [], recent: [], flags: [], reveals: [], days: { [key]: { points: 1300, target: 1200, won: true } } };
await save(doc);
const rw = async () => { await sleep(500); return (await load()).settings.rw9; };
const open = async (tab) => { await ev(`(()=>{if(!document.querySelector('.rp9-tabs, .rw32-challenges, .rc32')){const b=document.querySelector('.rc9.rc31');b&&b.click()}return 1})()`); await sleep(900); const hit = await ev(`(()=>{const b=[...document.querySelectorAll('button')].filter(e=>e.textContent.trim()===${JSON.stringify(tab)}).at(-1);b&&b.click();return !!b})()`); await sleep(900); return hit; };
const claim = (n) => ev(`(()=>{const b=document.querySelector('.rw-claim-all');if(!b)return 0;for(let i=0;i<${n};i++)b.click();return 1})()`);

check('Records opens', await open('Records') && await ev(`!!document.querySelector('.rc32')`), null);
const r0 = await rw();
check('Claim all is offered', (await claim(2)) === 1, null);
const r1 = await rw();
const sum = (log) => log.reduce((a, l) => a + l.amount, 0);
check('two clicks at once: the balance grew by exactly what the log says', r1.balance - r0.balance === sum(r1.log), { grew: r1.balance - r0.balance, log: r1.log });
check('one line in the log for each record', new Set(r1.log.map((l) => l.reason)).size === r1.log.length && r1.log.length === Object.keys(r1.recClaimed).length, r1.log);
// by hand: 12 tasks = 1 tier (10), 12 high = 1 tier (5), 6 hours = 2 tiers (1, 5), one day won = 1 tier; streak 1, level and points: none; before 9: 12 = 1 tier (5)
const want = { tasks: 1, high: 1, focus: 2, won: 1, early: 1 };
check('only the tiers that were reached', JSON.stringify(Object.entries(r1.recClaimed).sort()) === JSON.stringify(Object.entries(want).sort()), r1.recClaimed);
check('the pay: 25 x tier x 40, so 7000 for these six tiers', r1.balance - r0.balance === (25 * 5 + 50) * 40, r1.balance - r0.balance);
check('one ticket for each tier', (r1.tickets || 0) === 6, r1.tickets);
// the pay itself can reach a tier of Points earned and Level: that one is claimed once more, then nothing is left
for (let i = 0; i < 4; i++) { await claim(1); await ev(`(()=>{const b=[...document.querySelectorAll('.rc32-card.ready button')];b.forEach(e=>e.click());return b.length})()`); await sleep(400); }
const r2 = await rw(); await claim(3); await sleep(300); const r3 = await rw();
check('nothing left to claim, nothing paid', r3.balance === r2.balance && !(await ev(`document.querySelectorAll('.rc32-card.ready').length`)), { a: r2.balance, b: r3.balance });
await send('Page.reload'); await sleep(3500); await open('Records');
check('after a reload nothing is offered again', !(await ev(`!!document.querySelector('.rw-claim-all')`)) && (await rw()).balance === r3.balance, null);

check('Challenges opens', await open('Challenges') && await ev(`!!document.querySelector('.rw32-challenges')`), null);
const c0 = await rw();
check('Claim all is offered for the challenges', (await claim(2)) === 1, null);
const c1 = await rw(), keys = Object.keys(c1.ch || {});
check('two clicks at once: as many claims as log lines', keys.length === c1.chCount && c1.log.length - c0.log.length === keys.length, { keys, n: c1.chCount });
check('the balance grew by exactly those lines', c1.balance - c0.balance === sum(c1.log.slice(0, keys.length)), { grew: c1.balance - c0.balance, log: c1.log.slice(0, keys.length) });
check('all three of today are claimed', keys.filter((k) => k.startsWith(key + ':d-')).length === 3, keys);
for (let i = 0; i < 2; i++) { await claim(1); await ev(`(()=>{const b=[...document.querySelectorAll('.rw32-challenges .rw32-sweep button:not([disabled])')];b.forEach(e=>{e.click();e.click()});return b.length})()`); await sleep(300); }
const c2 = await rw();
check('the clean sweep is paid once', c2.log.filter((l) => l.reason === 'Clean sweep').length === 1, c2.log.slice(0, 6));
check('nothing is over the goal: weekly ones that are not done are not claimed', !Object.keys(c2.ch).some((k) => /w-(won4|tasks20)$/.test(k)), Object.keys(c2.ch));

// finish a task, claim, Undo, claim again: the claim may stay or come back to be claimed, but each challenge is paid once
doc = await load();
doc.settings.rw9 = { ...doc.settings.rw9, balance: 1000, lifetime: 0, tickets: 0, ch: {}, chCount: 0, log: [], recent: [] };
await save(doc);
await ev(`(()=>{const b=[...document.querySelectorAll('.rail-item, .view-link')].find(e=>/^(Today|Home)$/.test((e.getAttribute('aria-label')||e.textContent||'').trim()));b&&b.click();return 1})()`); await sleep(1200);
check('finish a task', await ev(`(()=>{const row=[...document.querySelectorAll('.task-row, .task, [data-task-id]')].find(e=>e.textContent.includes('Undo me'));const b=row&&row.querySelector('[role=checkbox], .task-check, input[type=checkbox], button[aria-label*="done" i], button[aria-label*="complete" i]');b&&b.click();return !!b})()`), null);
await sleep(900); await open('Challenges');
check('claim', (await claim(1)) === 1, null); await sleep(400);
await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true})); 1`); await sleep(900);
check('Undo reopened the task', (await load()).tasks.find((t) => t.id === 'open').done === false, null);
await claim(2); await sleep(400);
const c3 = await rw(), paid = c3.log.filter((l) => !/Undo me|Taken back/.test(l.reason)).map((l) => l.reason);
check('after an Undo each challenge is paid once', paid.length >= 3 && new Set(paid).size === paid.length && Object.keys(c3.ch).length === paid.length, paid);
check('and the balance is what the log says', c3.balance - 1000 === sum(c3.log), { grew: c3.balance - 1000, log: c3.log });
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
