// Undo of what Spark or an agent did takes back only that: a task the person ticks while it is still writing stays ticked. A run that fails
// half way can be undone too. Fresh profile, fake local service. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { fakeService, setupSpark, openSparkDock, ask } from './s-sec-lib.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const service = await fakeService((body) => {
  const names = (body.tools || []).map((t) => t.function && t.function.name); const messages = body.messages || [];
  const at = messages.map((m) => m.role).lastIndexOf('user'); const q = JSON.stringify(messages);
  const results = messages.slice(at).filter((m) => m.role === 'tool').length;
  const title = /JOB-BREAK/.test(q) ? 'Half done' : /JOB-SLOW/.test(q) ? 'By the agent' : 'By Spark';
  if (!results) return { tool_calls: [{ name: names.find((n) => /create_task$/.test(n || '')), args: { title } }] };
  if (title === 'Half done') return { status: 500, error: 'fake failure' };
  return { delay: 3000, content: 'Done.' };
});
await sleep(5000);
await setupSpark(service.port);
await ev(`(async () => {
  const d = await prodiBridge.load(); const doc = d.document || d; const day = new Date(); const today = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
  const base = { notes: '', notesHtml: '', tags: [], priority: 'none', date: today, time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, listId: null, createdAt: new Date().toISOString() };
  doc.tasks = [1, 2].map((n) => ({ ...base, id: 'aaaaaaaa-0000-4000-8000-00000000000' + n, title: 'Own ' + n, order: n }));
  const agent = (id, name, instructions) => ({ id, name, instructions, when: { kind: 'manual' }, mode: 'auto', scope: {}, enabled: true, createdAt: 1, lastRunAt: 5 });
  doc.settings.agents = [agent('agent-slow', 'Slowpoke', 'JOB-SLOW'), agent('agent-break', 'Breaker', 'JOB-BREAK')];
  doc.updatedAt = Date.now() + 1500; prodiBridge.save(doc);
})()`);
await sleep(1200); await ev('location.reload()'); await sleep(4500);
const state = () => ev(`prodiBridge.load().then((d) => { const doc = d.document || d; return { tasks: Object.fromEntries(doc.tasks.map((t) => [t.title, !!t.done])), agents: doc.settings.agents.map((a) => a.lastRunAt), runs: (doc.settings.agentRuns || []).map((r) => [r.agentName, r.status, r.changes && r.changes.count]) } })`);
const go = async (page) => { await ev(`[...document.querySelectorAll('nav.rail button')].find((b) => b.getAttribute('aria-label') === '${page}').click()`); await sleep(1000); };
const tick = (title) => ev(`(()=>{const b=[...document.querySelectorAll('main button')].find((b)=>/^Mark/.test(b.getAttribute('aria-label')||'')&&(b.getAttribute('aria-label').includes('${title}')||(b.closest('[class*=row]')||{textContent:''}).textContent.includes('${title}')));b&&b.click();return !!b})()`);
const undo = () => ev(`(()=>{const b=[...document.querySelectorAll('button')].filter((b)=>b.textContent.trim()==='Undo').pop();b&&b.click();return !!b})()`);
const runButton = (name) => ev(`(()=>{let b=[...document.querySelectorAll('main button')].filter((b)=>/^Run/.test((b.getAttribute('aria-label')||b.title||b.textContent).trim()));b=b.find((b)=>{let e=b;for(let i=0;i<6&&e;i++,e=e.parentElement){const has=e.textContent.includes('${name}');if(has)return !(e.textContent.includes('Slowpoke')&&e.textContent.includes('Breaker'))}return false});b&&b.click();return !!b})()`);

// Spark, with a task ticked while it still writes.
await openSparkDock('Home');
await ask('add it please'); await sleep(1500);
check('Spark added its task and is still writing', 'By Spark' in (await state()).tasks && await ev(`!!document.querySelector('.sp-dock [aria-label*="Stop"]')`), await state());
check('own task is ticked meanwhile', await tick('Own 1'), null); await sleep(3300);
check('there is an Undo', await undo(), null); await sleep(1000);
let s = await state();
check('Undo takes back what Spark added', !('By Spark' in s.tasks), s.tasks);
check('Undo keeps the task ticked meanwhile', s.tasks['Own 1'] === true, s.tasks);

// An agent, the same way.
await go('Agents');
check('the agent starts', await runButton('Slowpoke'), await ev(`document.querySelector('main').innerText.slice(0,600)`)); await sleep(900);
await go('Home'); check('own task is ticked during the run', await tick('Own 2'), null); await sleep(3500);
s = await state();
check('own task is saved as done', s.tasks['Own 2'] === true, [s.tasks, await ev(`[...document.querySelectorAll('nav.rail button')].map((b) => b.getAttribute('aria-label'))`)]);
check('the run holds one change, the agent\'s own', s.runs[0] && s.runs[0][1] === 'done' && s.runs[0][2] === 1, s.runs);
await go('Agents');
await runButton('Breaker'); await sleep(2000);
s = await state();
check('a run that failed half way keeps what it changed', s.runs[0][0] === 'Breaker' && s.runs[0][1] === 'failed' && s.runs[0][2] === 1, s.runs);
await ev(`[...document.querySelectorAll('main [role=tab]')].find((b)=>/^Activity/.test(b.textContent)).click()`); await sleep(700);
for (const name of ['Breaker', 'Slowpoke']) { await ev(`(()=>{const r=[...document.querySelectorAll('.ag6-run-row')].find((r)=>r.textContent.includes('${name}'));const b=r&&[...r.querySelectorAll('button')].find((b)=>b.textContent.trim()==='Undo');b&&b.click()})()`); await sleep(700); }
s = await state();
check('both runs are undone', !('Half done' in s.tasks) && !('By the agent' in s.tasks), s.tasks);
check('undoing a run keeps the task ticked meanwhile', s.tasks['Own 2'] === true, s.tasks);
service.close(); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close(); process.exit(0);
