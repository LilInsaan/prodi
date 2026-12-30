// Statistics, streaks, points and the timer's task, against values worked out by hand from the dates seeded here.
// Run on the test app: PORT=<port> node s-fix-focus.mjs. Ends ALL OK. On a month's last day the Year case cannot tell the two rules apart.
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const load = async () => JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); return JSON.stringify(d.document || d); })()`));
const save = async (doc) => { doc.updatedAt = Math.max(Date.now(), doc.updatedAt || 0) + 1000; await ev(`prodiBridge.save(${JSON.stringify(doc)}); 1`); await sleep(400); await send('Page.reload'); await sleep(3500); };
const pad = (n) => String(n).padStart(2, '0'), key = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const now = new Date(), day = (n, h = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, h, 0, 0);
let id = 0;
const session = (at, minutes, taskId = null) => ({ id: 'zf' + ++id, taskId, listId: null, tag: null, kind: 'focus', start: at.toISOString(), end: new Date(+at + minutes * 6e4).toISOString(), minutes, intention: '', complete: true, manual: false });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

// ---- seed
let doc = await load();
const base = { ...doc.tasks[0], notes: '', notesHtml: '', listId: null, tags: [], priority: 'none', date: null, time: null, deadline: null, checklist: [], repeat: null, done: false, doneAt: null };
const task = (tid, title, more) => ({ ...base, id: tid, title, createdAt: day(-30, 8).toISOString(), order: 1, ...more });
const work = (d) => d.getDay() > 0 && d.getDay() < 6;
doc.tasks = [task('live', 'Still here'), task('one', 'First finished'), task('two', 'Second finished'), task('mid', 'Finished in its session')];
// the last 7 workdays, one finished task each: 7 days in a row for Rewards, whatever the weekday
for (let n = 0, left = 7; left; n--) if (work(day(n))) { doc.tasks.push(task('w' + left, 'Workday ' + left, { done: true, doneAt: day(n, 0).toISOString() })); left--; }
const start = new Date(now.getFullYear(), now.getMonth() - 11, 1, 9);
const before = new Date(now.getFullYear(), now.getMonth() - 11, 0, 9);
doc.sessions = [...[1, 2, 3, 4, 5].map((n) => session(day(0), 6, 'gone' + n)), session(day(0), 5, 'live'), session(start, 100), session(before, 200)];
doc.settings.statsCards = ['focus', 'streak', 'points', 'toptasks'];
doc.settings.workDays = null;
doc.settings.rw9 = { ...doc.settings.rw9, days: { [key(day(0))]: { points: 480 }, [key(day(-2))]: { points: 240 }, [key(day(-7))]: { points: 9000 } } };
await save(doc);
await ev(`(()=>{const b=[...document.querySelectorAll('.rail-item, .view-link')].find(e=>/Statistics/.test(e.getAttribute('aria-label')||e.textContent||''));b&&b.click();return !!b})()`);
await sleep(1500);
const range = async (name) => { await ev(`(()=>{const b=[...document.querySelectorAll('.sb-range button')].find(e=>e.textContent.trim()===${JSON.stringify(name)});b&&b.click();return !!b})()`); await sleep(700); };
const card = (name) => ev(`(()=>{const c=[...document.querySelectorAll('.sb-card')].find(e=>(e.querySelector('h2')||{}).textContent===${JSON.stringify(name)});return c?c.innerText.replace(/\\s+/g,' '):null})()`);

await range('Week');
check('week: 35 minutes of focus', /\b35\s?m/.test(await card('Focus time')), await card('Focus time'));
check('week: +720 points (480 today, 240 two days ago, not the 9000 of eight days ago)', /\+720\b/.test(await card('Points')), await card('Points'));
check('streak: 7 days, weekends do not break it', /\b7 days/.test(await card('Streak')), await card('Streak'));
check('most focused tasks: deleted tasks do not hide the one that is there', /Still here/.test(await card('Most focused tasks')), await card('Most focused tasks'));
await range('Year');
check('year: 2h 15m, the twelve months of the bars and not the month before', /2\s?h\s?15\s?m/.test(await card('Focus time')), await card('Focus time'));

// ---- points changed elsewhere (another window, a synced device) are kept by the next award
const other = async () => {
  const list = await (await fetch('http://127.0.0.1:' + (process.env.PORT || 9333) + '/json')).json();
  const target = list.find((t) => t.url.includes('surface=')); if (!target) return null;
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  return { run: (expression) => new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true } })); }), close: () => ws.close() };
};
const finish = (title) => ev(`(()=>{const row=[...document.querySelectorAll('.task-row, .task, [data-task-id]')].find(e=>e.textContent.includes(${JSON.stringify(title)}));const b=row&&row.querySelector('[role=checkbox], .task-check, input[type=checkbox], button[aria-label*="done" i], button[aria-label*="complete" i]');b&&b.click();return b?1:(row?row.outerHTML.slice(0,400):'no row')})()`);
doc = await load(); for (const t of doc.tasks) if (t.id === 'one' || t.id === 'two') t.date = key(now); await save(doc);
await ev(`(()=>{const b=[...document.querySelectorAll('.rail-item, .view-link')].find(e=>/^(Today|Home)$/.test((e.getAttribute('aria-label')||e.textContent||'').trim()));b&&b.click();return !!b})()`); await sleep(1200);
const win = await other();
check('a second window is there', !!win, null);
if (win) {
  const b0 = (await load()).settings.rw9.balance;
  check('finish the first task', (await finish('First finished')) === 1, null);
  await sleep(1200);
  const b1 = (await load()).settings.rw9.balance;
  await win.run(`(async()=>{const r=await prodiBridge.load(),d=r.document||r;d.settings.rw9={...d.settings.rw9,balance:d.settings.rw9.balance+5000};d.updatedAt=Math.max(Date.now(),d.updatedAt)+1;prodiBridge.save(d);return 1})()`);
  await sleep(300);
  check('finish the second task', (await finish('Second finished')) === 1, null);
  await sleep(900);
  const b2 = (await load()).settings.rw9.balance;
  check('the first task paid', b1 > b0, { b0, b1 });
  check('both the 5000 from the other window and the second task are kept', b2 === b1 + 5000 + (b1 - b0), { b0, b1, b2 });
  win.close();
}

// ---- a task finished while its session runs
doc = await load();
Object.assign(doc.timer, { mode: 'focus', status: 'running', durationMilliseconds: 25 * 6e4, remainingMilliseconds: 25 * 6e4, startedAt: Date.now() - 25 * 6e4 + 6000, endsAt: Date.now() + 6000, checkIn: null, taskId: 'mid', listId: null });
Object.assign(doc.tasks.find((t) => t.id === 'mid'), { done: true, doneAt: new Date().toISOString() });
await save(doc); await sleep(5500);
doc = await load();
check('the session is saved for the finished task', doc.sessions.at(-1).taskId === 'mid' && doc.sessions.at(-1).minutes === 25, doc.sessions.at(-1));
check('the finished task is not the target of the next session', doc.timer.status === 'idle' && doc.timer.taskId === null, doc.timer);
// an open task stays the target
Object.assign(doc.timer, { mode: 'focus', status: 'running', durationMilliseconds: 25 * 6e4, remainingMilliseconds: 25 * 6e4, startedAt: Date.now() - 25 * 6e4 + 6000, endsAt: Date.now() + 6000, checkIn: null, taskId: 'live', listId: null });
await save(doc); await sleep(5500);
doc = await load();
check('an open task stays the target', doc.timer.status === 'idle' && doc.timer.taskId === 'live', doc.timer);

// ---- midnight with Statistics open (last: the page's clock is moved)
await ev(`(()=>{const b=[...document.querySelectorAll('.rail-item, .view-link')].find(e=>/Statistics/.test(e.getAttribute('aria-label')||e.textContent||''));b&&b.click();return !!b})()`); await sleep(1200);
await range('Today');
const sub = () => ev(`(document.querySelector('.sb-page .subtitle')||{}).textContent`);
const today = await sub();
await ev(`(()=>{const D=Date,by=864e5;window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+by)}static now(){return D.now()+by}};return 1})()`);
await sleep(2500);
check('after midnight the page shows the new day', (await sub()) !== today, today);
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
