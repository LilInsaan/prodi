// The timer over a reload, a sleep past its end and midnight, and the season at its edges (24 to 26 December, 31 December, 1 and 2 January).
// The page's clock is moved, not the Mac's. Run on the test app: PORT=<port> node s-fix-days.mjs. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const load = async () => JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); return JSON.stringify(d.document || d); })()`));
const save = async (doc) => { doc.updatedAt = Math.max(Date.now(), doc.updatedAt || 0) + 1000; await ev(`prodiBridge.save(${JSON.stringify(doc)}); 1`); await sleep(400); await send('Page.reload'); await sleep(3500); };
const M = 6e4, pad = (n) => String(n).padStart(2, '0');
const left = async () => { const m = /(\d+):(\d\d)/.exec(await ev(`(document.querySelector('.tb-timer')||{}).textContent||''`)); return m ? +m[1] * 60 + +m[2] : null; };
const run = (at, minutes) => ({ mode: 'focus', status: 'running', durationMilliseconds: minutes * M, remainingMilliseconds: minutes * M, startedAt: at, endsAt: at + minutes * M, checkIn: null, taskId: null, listId: null, tag: null, cycle: 0, intention: '' });

let doc = await load(); doc.sessions = []; doc.settings.xmasMode32 = 'auto'; doc.settings.birthday = '';
Object.assign(doc.timer, run(Date.now() - 10 * M, 25)); await save(doc);
let want = (doc.timer.endsAt - Date.now()) / 1000, got = await left();
check('reload in a session: the clock shows the time that is really left', got !== null && Math.abs(got - want) <= 2, { got, want });
check('reload in a session: nothing is saved yet', (await load()).sessions.length === 0, null);

const end = Date.now() - 125 * M; doc = await load(); Object.assign(doc.timer, run(end - 25 * M, 25)); await save(doc); doc = await load();
check('asleep or closed past the end: one full session', doc.sessions.length === 1 && doc.sessions[0].minutes === 25 && doc.sessions[0].complete, doc.sessions);
check('it ended when the timer ended, not when the Mac woke', +new Date(doc.sessions[0].end) === end, doc.sessions[0]);
check('the timer is idle again', doc.timer.status === 'idle' && doc.timer.endsAt === null, doc.timer);

// move the page's clock
const clock = (y, m, d, h, min) => ev(`(()=>{window.RD=window.RD||Date;window.OFF=+new RD(${y},${m - 1},${d},${h},${min})-RD.now();if(Date===RD)window.Date=class extends RD{constructor(...a){a.length?super(...a):super(RD.now()+OFF)}static now(){return RD.now()+OFF}};window.prodiSeasonTick32&&prodiSeasonTick32();return 1})()`);
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
const season = async () => JSON.parse(await ev(`JSON.stringify({ on: document.body.classList.contains('season-xmas'), layer: document.querySelectorAll('.xm-root').length })`));
const y = new Date().getFullYear();
for (const [n, at, on] of [['30 November, 23:59', [y, 11, 30, 23, 59], false], ['1 December, 0:01', [y, 12, 1, 0, 1], true], ['24 December', [y, 12, 24, 12, 0], true], ['25 December, 0:00', [y, 12, 25, 0, 0], true], ['26 December', [y, 12, 26, 0, 1], true], ['31 December, 23:59', [y, 12, 31, 23, 59], true], ['1 January, 23:59', [y + 1, 1, 1, 23, 59], true], ['2 January, 0:01', [y + 1, 1, 2, 0, 1], false]]) {
  await clock(...at); await sleep(2200); const s = await season();
  check(n + (on ? ': Christmas is on, one set of layers' : ': no Christmas, every layer is gone'), s.on === on && s.layer === (on ? 1 : 0), s);
}
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
