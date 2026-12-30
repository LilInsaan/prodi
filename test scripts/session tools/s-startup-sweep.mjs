// Stability sweep (no games): reloads the page, then visits every route and main surface while collecting page exceptions,
// unhandled rejections and console errors. Run on a fresh profile and on one seeded with s-startup-seed.mjs. Never opens Rewards.
// Ends ALL OK, or FAILED n with each error and the step it happened in.
import { ev, send, sleep, close } from './drive.mjs';
import { click, press } from './input.mjs';
const errors = []; let step = 'load';
const ws = (await import('./drive.mjs'));
// drive.mjs keeps its socket private, so listen through a second connection to the same page
const list = await (await fetch('http://127.0.0.1:' + (process.env.PORT || 9333) + '/json')).json();
const pg = list.find((p) => p.url.includes('index.html') && !p.url.includes('surface='));
const sock = new WebSocket(pg.webSocketDebuggerUrl);
await new Promise((r) => (sock.onopen = r));
sock.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.method === 'Runtime.exceptionThrown') { const x = d.params.exceptionDetails; errors.push([step, 'exception', ((x.exception && x.exception.description) || x.text || '').slice(0, 400)]); }
  if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'assert')) errors.push([step, 'console.' + d.params.type, JSON.stringify(d.params.args.map((a) => a.value ?? a.description)).slice(0, 400)]);
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push([step, 'log.' + d.params.entry.source, (d.params.entry.text || '').slice(0, 400) + ' ' + (d.params.entry.url || '')]);
};
let n = 0; const raw = (method, params = {}) => sock.send(JSON.stringify({ id: 1e6 + ++n, method, params }));
raw('Runtime.enable'); raw('Log.enable');
void ws;
await send('Page.enable');
await send('Page.reload'); await sleep(6000);
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const visited = [];
const go = async (name, fn, wait = 900) => { step = name; let ok; try { ok = await fn(); } catch (e) { ok = 'threw ' + e.message; } await sleep(wait); visited.push(name + (ok === false ? ' (not found)' : '')); };
const esc = async () => { await press('Escape'); await sleep(250); await press('Escape'); await sleep(250); };
const rail = (name) => ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')===${JSON.stringify(name)});e&&e.click();return !!e})()`);
const side = (name) => ev(`(()=>{const e=[...document.querySelectorAll('nav.sidebar button, nav.sidebar a')].find(b=>(b.getAttribute('aria-label')||b.textContent).trim().replace(/\\s*\\d+$/,'')===${JSON.stringify(name)});e&&e.click();return !!e})()`);
const label = (name) => ev(`(()=>{const e=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&(b.getAttribute('aria-label')||'')===${JSON.stringify(name)});e&&e.click();return !!e})()`);
const text = (sel, t) => ev(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(b=>b.offsetParent&&b.textContent.trim()===${JSON.stringify(t)});e&&e.click();return !!e})()`);
const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);

// SWEEP_PROBE=1 proves the listener works: one thrown error, one rejection and one console error must be reported
if (process.env.SWEEP_PROBE) await go('probe', () => ev(`setTimeout(()=>{throw new Error('probe throw')});Promise.reject(new Error('probe reject'));console.error('probe console');1`));
// Home: list, board, calendar
await go('Home', () => rail('Home'));
for (const [i, v] of ['List', 'Board', 'Calendar', 'List'].entries()) await go('Home ' + v + (i === 3 ? ' again' : ''), () => text('main .vt-tab', v));
// sidebar views
for (const v of ['Today', 'Scheduled', 'Anytime', 'Completed', 'Upcoming', 'Done']) await go(v, () => side(v));
// every list, its views, and a task panel on each
const lists = await ev(`[...document.querySelectorAll('nav.sidebar button, nav.sidebar a')].map(b=>b.getAttribute('aria-label')||'').filter(l=>l.startsWith('Edit list ')).map(l=>l.slice(10))`);
for (const l of lists) {
  await go('List ' + l, () => side(l));
  await go('List ' + l + ' board', () => text('main .vt-tab', 'Board'));
  await go('List ' + l + ' list', () => text('main .vt-tab', 'List'));
  if (await has('.task-row .task-body')) {
    await go('Task panel in ' + l, async () => { await click('.task-row .task-body', 0); return has('.tv-frame'); }, 1200);
    await go('Task panel close', esc, 500);
  }
}
// a task with notes, steps and attachments (seeded titles carry steps every 4th task): open the first few in Upcoming and Anytime
for (const v of ['Anytime', 'Today', 'Completed']) {
  await go(v, () => side(v));
  const rows = Math.min(4, await ev(`document.querySelectorAll('.task-row .task-body').length`));
  for (let i = 0; i < rows; i++) { await go(v + ' task ' + i, async () => { await click('.task-row .task-body', i); return has('.tv-frame'); }, 900); await go('close', esc, 300); }
}
// Scratchbook: every page
await go('Scratchbook', () => rail('Scratchbook'), 1200);
const pages = await ev(`document.querySelectorAll('.sb2-tab').length`);
for (let i = 0; i < pages; i++) await go('Scratchbook page ' + i, async () => { await click('.sb2-tab .sb2-name', i); return true; }, 700);
// Spark panel about the page, open and close
await go('Spark panel open', () => ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&/Ask Spark|Spark/.test(b.getAttribute('aria-label')||'')&&b.closest('.sb2-bar, .sb2-tabs, .sb2-strip, main'));b&&b.click();return !!b})()`), 1500);
await go('Spark panel close', esc, 800);
// Focus: open the menu, start, stop
await go('Focus menu', () => label('Focus'));
await go('Focus start', () => ev(`(()=>{const b=document.querySelector('.fx-primary');b&&b.click();return !!b})()`), 2500);
const stopNames = await ev(`[...document.querySelectorAll('button')].filter(b=>b.offsetParent).map(b=>(b.getAttribute('aria-label')||b.textContent).trim()).filter(t=>/^(Stop|End|End session|Stop focus|Finish)/i.test(t))`);
await go('Focus stop', async () => { if (!(await has('.fx-primary'))) await label('Focus'); await sleep(500); return ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&/^(Stop|End|End session|Stop focus|Finish)/i.test((b.getAttribute('aria-label')||b.textContent).trim()));b&&b.click();return !!b})()`); }, 1500);
await go('Focus close', esc, 500);
// other pages
for (const r of ['Statistics', 'Agents', 'CRM']) await go(r, () => rail(r), 1800);
if (await has('main')) {
  const crmTabs = await ev(`[...document.querySelectorAll('main [role=tab], main .crm-tab, main .vt-tab')].filter(b=>b.offsetParent).map(b=>b.textContent.trim()).slice(0,8)`);
  for (const t of crmTabs) await go('CRM ' + t, () => text('main [role=tab], main .crm-tab, main .vt-tab', t), 900);
}
// Settings: every page
await go('Settings', () => rail('Settings'), 1200);
const tabs = await ev(`[...document.querySelectorAll('.settings-window .sx-item')].map(b=>b.textContent.trim())`);
for (const t of tabs) await go('Settings ' + t, () => text('.settings-window .sx-item', t), 900);
await go('Settings close', esc, 700);
// search, quick add, command palette, reminders
await go('Search', () => rail('Search'), 1000); await go('Search type', () => send('Input.insertText', { text: 'Call' }), 900); await go('Search close', esc, 500);
await go('Create', () => rail('Create'), 1000); await go('Create close', esc, 500);
await go('Command palette', () => press('k', 2), 1000); await go('Command palette type', () => send('Input.insertText', { text: 'set' }), 700); await go('Command palette close', esc, 500);
await go('Command palette (meta)', () => press('k', 4), 1000); await go('close', esc, 500);
await go('Reminders', () => label('Reminders'), 1000); await go('Reminders close', esc, 500);
await go('Sidebar hide', () => label('Hide sidebar'), 700); await go('Sidebar show', () => ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&/sidebar/i.test(b.getAttribute('aria-label')||''));b&&b.click();return !!b})()`), 700);
await go('Back', () => label('Back'), 700); await go('Forward', () => label('Forward'), 700);
await go('New tab', () => label('New tab'), 900); await go('Close tab', () => ev(`(()=>{const b=[...document.querySelectorAll('.s31-tab.on button')].find(b=>(b.getAttribute('aria-label')||'')==='Close tab');b&&b.click();return !!b})()`), 900);
await go('Home end', () => rail('Home'), 1200);
step = 'idle'; await sleep(3000);
console.log('visited', visited.length, 'steps:', visited.filter((v) => v.includes('not found')).join(', ') || 'all found');
console.log('focus stop buttons seen:', JSON.stringify(stopNames));
for (const e of errors) console.log('ERROR', e[0], '|', e[1], '|', e[2]);
sock.close(); close();
console.log(errors.length ? 'FAILED ' + errors.length : 'ALL OK');
process.exit(0);
