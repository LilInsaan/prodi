// Every switch, list, step button and choice in Settings changes when it is used and is still so after a restart. Run it twice on one
// profile with a restart in between: node s-fix-settings.mjs, then node s-fix-settings.mjs check. Ends ALL OK both times.
// Left alone because they reach outside the test copy: Open at login, During focus (macOS Shortcuts), Desktop widget, the MCP server,
// and the choices of Team, Spark, Connections, CRM and Your data. Language is left alone so the names stay readable, and so are
// the filters of Safety (Who, Outcome, Who the rules are for): they only choose what the page shows.
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const again = process.argv[2] === 'check';
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const pages = ['Profile', 'Preferences', 'Notifications', 'Home', 'Sidebar', 'Tasks', 'Focus timer', 'Rewards', 'Spark', 'Safety', 'Mac'];
const helpers = `
const W=document.querySelector('.settings-window');
const rowOf=(e)=>{let r=e.closest('.sx-row')||e.parentElement;for(let i=0;i<4&&r&&!r.textContent.trim();i++)r=r.parentElement;return r};
const nameOf=(e)=>(e.getAttribute('aria-label')||(rowOf(e)||{}).textContent||'?').trim().slice(0,60);
const list=()=>{const out=[];const seen={};const add=(kind,e,value)=>{let n=kind+' '+nameOf(e);seen[n]=(seen[n]||0)+1;if(seen[n]>1)n+=' #'+seen[n];out.push({n,kind,e,value})};
 W.querySelectorAll('[role=switch]').forEach(e=>add('switch',e,e.getAttribute('aria-checked')));
 W.querySelectorAll('select').forEach(e=>add('select',e,e.value));
 W.querySelectorAll('[role=radiogroup]').forEach(e=>{const on=e.querySelector('[role=radio][aria-checked=true]');add('choice',e,on?(on.getAttribute('aria-label')||on.textContent).trim():null)});
 W.querySelectorAll('[role=spinbutton], .sx-stepper').forEach(e=>add('steps',e,((e.querySelector('input')||{}).value||e.getAttribute('aria-valuenow')||e.value||e.textContent).trim()));
 return out};`;
const run = (body) => ev(`(()=>{${helpers}${body}})()`);
const state = async () => JSON.parse(await run(`return JSON.stringify(Object.fromEntries(list().map(i=>[i.n,i.value])))`));
await ev(`document.querySelector('nav.rail button[aria-label="Settings"], button[aria-label="Settings"]').click()`); await sleep(1300);
const go = async (page) => { await ev(`(()=>{const b=[...document.querySelectorAll('.settings-window .sx-item')].find(e=>e.textContent.trim()===${JSON.stringify(page)});b&&b.click()})()`); await sleep(500); };
const skip = /Open at login|During focus|Desktop widget|language|Use AI in Prodi|^select (Who|Outcome)$|^choice Who the rules are for/;
if (!again) {
  const all = {};
  for (const page of pages) {
    await go(page);
    const names = Object.keys(await state()).filter((n) => !skip.test(n) && !(page === 'Spark' && !n.startsWith('switch')));
    const dead = [];
    for (const n of names) {
      const before = (await state())[n];
      if (before === undefined) continue; // hidden by a switch above it
      const did = await run(`const i=list().find(i=>i.n===${JSON.stringify(n)});if(!i)return 'gone';const e=i.e;
        if(i.kind==='switch'){if(e.disabled)return 'off';e.click();return 1}
        if(i.kind==='select'){const o=[...e.options].filter(o=>!o.disabled&&o.value!==e.value);if(!o.length)return 'one';const v=o[0].value;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('change',{bubbles:true}));return 1}
        if(i.kind==='choice'){const o=[...e.querySelectorAll('[role=radio]')].filter(r=>r.getAttribute('aria-checked')!=='true'&&!r.disabled);if(!o.length)return 'one';o[0].click();return 1}
        const b=[...e.querySelectorAll('button')].filter(b=>!b.disabled);if(!b.length)return 'field';b.at(-1).click();return 1`);
      if (did !== 1) continue;
      await sleep(350);
      const after = (await state())[n];
      if (after === before) dead.push(n + ' = ' + before);
    }
    check(page + ': ' + names.length + ' controls, each one changes', !dead.length, dead);
  }
  // read once everything is set: a switch on one page can hide a row on another (Rewards off hides the daily gift)
  for (const page of pages) { await go(page); all[page] = await state(); }
  await ev(`localStorage.setItem('zf.settings', ${JSON.stringify(JSON.stringify(all))}); 1`); await sleep(2500);
} else {
  const all = JSON.parse(await ev(`localStorage.getItem('zf.settings')`) || '{}');
  check('the first run left its notes', Object.keys(all).length === pages.length, Object.keys(all));
  for (const page of pages) {
    await go(page);
    const nowState = await state(), want = all[page] || {};
    const diff = Object.keys(want).filter((n) => nowState[n] !== want[n]).map((n) => n + ': ' + want[n] + ' became ' + nowState[n]);
    check(page + ': the same after a restart', !diff.length, diff);
  }
}
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
