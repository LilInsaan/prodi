// Visits every main page and lists running animations + CPU (xmas off). PORT=... node perf-survey.mjs [out.json]
import { connect, sleep, click, measure, seed, key } from './perf-lib.mjs';
import fs from 'node:fs';
const c = await connect(); const { ev } = c;
await seed(c); await c.call('Page.reload'); await sleep(5000);
await ev('window.__prodiSeasonForce="off";1');
const rows = [];
const visit = async (label, fn, secs = 5) => {
  try { await fn(); } catch (e) { console.log('!! ' + label, e.message); }
  await sleep(900);
  const r = await measure(c, label, secs);
  const an = await ev(`(()=>{const m={};for(const a of document.getAnimations()){const t=a.effect&&a.effect.target;const k=(a.animationName||a.transitionProperty||'?')+' @ '+(t?(t.className&&t.className.baseVal===undefined?String(t.className).split(' ').slice(0,2).join('.'):t.tagName):'?')+(a.effect&&a.effect.getTiming().iterations===Infinity?' (infinite)':'');m[k]=(m[k]||0)+1}return Object.entries(m)})()`);
  const row = { label, rend: r.cpu.renderer, gpu: r.cpu.gpu, main: r.cpu.main, fps: r.fps, anim: an, dom: r.dom, iv: r.iv, ivRate: r.perSec.iv, toRate: r.perSec.to, rafRate: r.perSec.raf, mut: r.perSec.mut };
  rows.push(row); console.log(`${label.padEnd(26)} rend ${row.rend}% gpu ${row.gpu}% main ${row.main}% fps ${row.fps} dom ${row.dom} iv ${r.iv}(${row.ivRate}/s) to ${row.toRate}/s raf ${row.rafRate}/s mut ${row.mut}/s | ${an.map(([k, v]) => k + (v > 1 ? ' x' + v : '')).join('; ') || 'no animations'}`);
};
const rail = await ev(`[...document.querySelectorAll('nav.rail button, nav.rail a')].map(b=>b.getAttribute('aria-label')||b.textContent.trim())`);
console.log('rail:', JSON.stringify(rail));
const clickRail = (re) => ev(`const b=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(b=>${re}.test(b.getAttribute('aria-label')||b.textContent));b&&b.click();!!b`);
await visit('Home list', async () => { await ev(`document.querySelector('.s31-rail-mark')?.click();1`); });
for (const v of ['Board', 'Calendar', 'List']) await visit('Home ' + v, () => ev(`[...document.querySelectorAll('[role=tab],button')].find(e=>e.textContent.trim()==='${v}')?.click();1`));
await visit('Sidebar: Today', () => ev(`[...document.querySelectorAll('.sidebar *, nav *')].find(e=>e.children.length===0&&e.textContent.trim()==='Today')?.click();1`));
for (const [n, re] of [['Scratchbook', '/Scratchbook/i'], ['Statistics', '/Statistics/i'], ['Agents', '/Agents/i'], ['CRM', '/CRM|People/i']]) await visit(n, () => clickRail(re));
await visit('Spark', () => clickRail('/Spark/i'));
await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));1`);
await visit('Settings', () => ev(`document.querySelector('nav.rail [aria-label=Settings]')?.click();1`));
await key(c, 'Escape'); await sleep(500);
await visit('Home', async () => { await ev(`document.querySelector('.s31-rail-mark')?.click();1`); });
// a task open
await ev(`window.prodiBridge.load().then(async d=>{d.tasks.push({id:'t1',title:'Perf test task',notes:'',notesHtml:'',listId:null,tags:[],priority:'high',date:new Date().toISOString().slice(0,10),time:null,deadline:null,deadlineTime:null,checklist:[],repeat:null,done:false,doneAt:null,createdAt:new Date().toISOString(),order:1});d.updatedAt=Date.now()+9;await window.prodiBridge.save(d)});1`);
await c.call('Page.reload'); await sleep(4500); await ev('window.__prodiSeasonForce="off";1');
await visit('Home with a task', async () => {});
await visit('task opened', () => ev(`[...document.querySelectorAll('*')].find(e=>e.children.length===0&&e.textContent.trim()==='Perf test task')?.click();1`));
await key(c, 'Escape'); await sleep(400);
await visit('timer running', () => ev(`document.querySelector('.s31-timer, [class*=timer] button, button[aria-label*=imer]')?.click();1`));
await visit('Rewards overview', async () => { await click(c, '.rc31'); });
for (let i = 1; i < 8; i++) await visit('Rewards tab ' + i, () => ev(`[...document.querySelectorAll('.rp9-tab')][${i}].click();1`));
console.log('errors', c.errs.length, JSON.stringify(c.errs.slice(0, 4)));
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(rows, null, 1));
c.close();
