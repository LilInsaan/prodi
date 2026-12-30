// Every button on every CRM page, clicked for real: it must be reachable, must change something, must not log an error, and
// what it opens must be a readable size inside the window. Run on a throwaway profile that has contacts, companies and a deal.
// Not clicked: links (they open the browser), Export (it saves a file) and the file picker.
import { ev, close, sleep, send } from './drive.mjs';
import { clickAt, press, focusEmulation } from './input.mjs';
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await focusEmulation();
await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Turn off');if(b)b.click();window.__errs=[];window.addEventListener('error',e=>__errs.push(e.message));window.addEventListener('unhandledrejection',e=>__errs.push(String(e.reason)));const o=console.error;console.error=(...a)=>{__errs.push(a.map(String).join(' ').slice(0,200));o(...a)};})()`);
const openCrm = async (tab) => {
  await press('Escape'); await press('Escape');
  await ev(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='CRM').click()`); await sleep(120);
  await ev(`(()=>{const b=[...document.querySelectorAll('main button')].find(e=>/^(Contacts|Companies|Deals)$/.test(e.textContent.trim())&&!e.closest('[role=tablist]'));if(b)b.click()})()`); await sleep(120);
  await ev(`(()=>{const b=[...document.querySelectorAll('[role=tab],button')].find(e=>e.textContent.trim()===${JSON.stringify(tab)}&&e.offsetParent&&e.closest('main'));if(b)b.click()})()`); await sleep(350);
};
const LIST = `[...document.querySelectorAll('main button, .crm-sheet button, [role=dialog] button')].filter(e=>e.offsetParent&&!e.disabled&&!(e.closest('tbody')&&e.closest('tr')!==e.closest('tbody').firstElementChild))`;
const NAME = `(e=>(e.getAttribute('aria-label')||e.textContent).trim().replace(/\\s+/g,' ').slice(0,60))`;
const mark = `(()=>{let h=0;const t=document.body.outerHTML.replace(/<tbody>[\\s\\S]*?<\\/tbody>/g,m=>m.length+m.slice(0,3000));for(let i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))|0;return h+'|'+[...document.querySelectorAll('*')].reduce((a,e)=>a+(e.scrollTop||0),0)})()`;
const bad = []; let clicked = 0;
const go = async (screen, reset) => {
  await reset();
  const names = JSON.parse(await ev(`JSON.stringify(${LIST}.map(${NAME}))`));
  const seen = {};
  for (let i = 0; i < names.length; i++) {
    const name = names[i]; seen[name] = (seen[name] || 0) + 1; const nth = seen[name] - 1;
    if (/^Export/.test(name) || nth > 2) continue;
    await reset();
    const p = JSON.parse(await ev(`(()=>{const e=${LIST}.filter(e=>${NAME}(e)===${JSON.stringify(name)})[${nth}];if(!e)return 'null';e.scrollIntoView({block:'center',inline:'center'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);return JSON.stringify({x,y,hit:!!h&&(e.contains(h)||h.contains(e)),top:h&&String(h.className.baseVal??h.className).slice(0,40),on:e.getAttribute('aria-selected')==='true'||e.getAttribute('aria-pressed')==='true'||e.classList.contains('on')})})()`));
    if (!p) continue;
    if (!p.hit) { bad.push([screen, name, 'covered by ' + p.top]); continue; }
    await ev('__errs.length=0'); await sleep(60); const before = await ev(mark);
    await clickAt(p.x, p.y); clicked++;
    let after = before; for (let n = 0; n < 12 && after === before; n++) { await sleep(60); after = await ev(mark); }
    if (after === before && !p.on) bad.push([screen, name, 'nothing happens']);
    const small = await ev(`[...document.querySelectorAll('.crm-layer')].filter(e=>e.offsetParent).map(e=>{const r=e.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height),out:r.right>innerWidth+1||r.left<-1||r.bottom>innerHeight+1||r.top<-1,cut:e.scrollWidth>e.clientWidth+2}}).filter(r=>r.w<120||r.h<30||r.out||r.cut).map(r=>JSON.stringify(r)).join()`);
    if (small) bad.push([screen, name, 'opens badly ' + small]);
    const errs = await ev('__errs.join(" / ")'); if (errs) bad.push([screen, name, 'error ' + errs]);
  }
  console.log(screen, names.length, 'buttons');
};
const only = process.argv[2];
const screens = { Overview: () => openCrm('Overview'), Contacts: () => openCrm('Contacts'), Companies: () => openCrm('Companies'), Deals: () => openCrm('Deals'), 'Follow-ups': () => openCrm('Follow-ups'),
  'a contact': async () => { await openCrm('Contacts'); await ev(`document.querySelector('main tbody tr').click()`); await sleep(450); },
  'a company': async () => { await openCrm('Companies'); await ev(`document.querySelector('main tbody tr').click()`); await sleep(450); } };
for (const [name, reset] of Object.entries(screens)) if (!only || only === name) await go(name, reset);
console.log(clicked + ' clicked'); for (const b of bad) console.log('BAD  ' + b.join(' | ')); console.log(bad.length ? 'FAILED ' + bad.length : 'ALL OK');
close(); process.exit(bad.length ? 1 : 0);
