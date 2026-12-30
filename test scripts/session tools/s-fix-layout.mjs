// The frame holds at every size: Agents and Spark open and close without taking the window down, every page ends inside the window and
// scrolls to its last line, Spark beside a page never covers it or squeezes it away, and the dark theme reaches Spark and the open list
// in the sidebar. Fresh profile. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { checker } from './scratch.mjs';
import { seedDoc } from './doc.mjs';
const { check, done } = checker();
const size = async (width, height = 900) => { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await sleep(500); };
const calm = () => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await calm(); await size(1440);
await seedDoc((d) => {
  const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA');
  d.lists.push({ id: 'big', name: 'Big list', color: '#3D9BE0', order: 50 });
  d.tasks = Array.from({ length: 60 }, (_, i) => ({ id: 'aaaaaaaa-0000-4000-8000-' + String(i).padStart(12, '0'), title: 'Task number ' + i, order: i, notes: '', notesHtml: '', tags: [], priority: 'none', date: day([0, 0, 1, 3, -2][i % 5]), time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, listId: i % 2 ? 'big' : null, createdAt: new Date().toISOString() }));
  d.settings.xmasMode32 = 'off'; d.scratchbookHtml = Array.from({ length: 100 }, (_, i) => '<p>line ' + i + '</p>').join('');
});
const rail = async (name) => { await ev(`(()=>{const b=[...document.querySelectorAll('nav.rail button')].find((b)=>b.getAttribute('aria-label')==='${name}');b&&b.click()})()`); await sleep(1100); };
const tab = async (name) => { await ev(`(()=>{const b=[...document.querySelectorAll('.vt-tab')].find((b)=>b.textContent.trim()==='${name}');b&&b.click()})()`); await sleep(1000); };
const list = async (name) => { await ev(`(()=>{const b=[...document.querySelectorAll('nav.sidebar button')].find((b)=>b.textContent.trim().startsWith('${name}'));b&&b.click()})()`); await sleep(1000); };
const dock = async (on) => { if (await ev(`!!document.querySelector('.sp-dock')`) !== on) { await ev(`document.querySelector('.tb-spark').click()`); await sleep(1100); } };
const alive = () => ev(`!!document.querySelector('nav.rail') && !!document.querySelector('main')`);

for (const step of ['Agents', 'Home', 'Agents', 'Scratchbook']) await rail(step);
check('opening and leaving Agents keeps the window alive', await alive(), null);

// Every scroller of a page: at its end the last thing in it is inside the window. Returns what is wrong.
const ends = () => ev(`(()=>{const out=[];for(const e of document.querySelectorAll('main, main *')){const c=getComputedStyle(e);if(!/auto|scroll/.test(c.overflowY)||e.scrollHeight<=e.clientHeight+1||e.clientHeight<80)continue;const t=e.scrollTop;e.scrollTop=1e6;const r=e.getBoundingClientRect();if(r.bottom>innerHeight+1)out.push(String(e.className).slice(0,40)+' ends '+Math.round(r.bottom-innerHeight)+' px below');e.scrollTop=t}const m=document.querySelector('main').getBoundingClientRect();if(m.bottom>innerHeight+1)out.push('main below');return out})()`);
await rail('Home');
for (const view of ['List', 'Board', 'Calendar']) { await tab(view); check(view + ' ends inside the window', (await ends()).length === 0, await ends()); }
const columns = await (async () => { await tab('Board'); return ev(`Math.max(0,...[...document.querySelectorAll('main [class*=col]')].filter(e=>e.getBoundingClientRect().height>200).map(e=>Math.round(e.getBoundingClientRect().bottom-innerHeight)))`); })();
check('board columns end inside the window', columns <= 0, columns);
await tab('List');
await rail('Statistics');
check('Statistics ends inside the window', (await ends()).length === 0, await ends());
check('and scrolls to its last card', await ev(`(()=>{const s=[...document.querySelectorAll('main, main *')].filter(e=>/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+40).sort((a,b)=>b.scrollHeight-a.scrollHeight)[0];if(!s)return document.querySelector('main').scrollHeight<=innerHeight+1;s.scrollTop=1e6;const last=[...s.querySelectorAll('section, article, [class*=card]')].filter(e=>e.offsetHeight>20).map(e=>e.getBoundingClientRect().bottom);return s.scrollTop>0&&Math.max(...last)<=innerHeight+1})()`), null);

// Spark beside a page
for (const width of [1000, 1280, 1281, 1440]) {
  await size(width);
  for (const [name, go] of [['Scratchbook', () => rail('Scratchbook')], ['a list', () => list('Big list')], ['Upcoming', () => list('Upcoming')]]) {
    await go(); await dock(true);
    const r = JSON.parse(await ev(`JSON.stringify((()=>{const m=document.querySelector('main').getBoundingClientRect();const d=document.querySelector('.sp-dock').getBoundingClientRect();const c=document.querySelector('.scratch-sheet .ProseMirror')||[...document.querySelectorAll('main [class*=row]')].find(e=>/Task number/.test(e.textContent)&&e.offsetHeight<90);const b=c&&c.getBoundingClientRect();return{main:Math.round(m.width),dockRight:Math.round(d.right),text:b&&Math.round(b.width),page:document.scrollingElement.scrollWidth}})())`));
    check(name + ' keeps its width beside Spark at ' + width, r.text > 260 && r.page <= width + 1 && r.dockRight <= width + 1, r);
  }
}
await size(1440); await dock(false);

// Dark
await ev(`(async()=>{const d=await prodiBridge.load();d.settings.theme='dark';d.settings.appearance='dark';d.updatedAt=Date.now()+2000;prodiBridge.save(d);await new Promise(r=>setTimeout(r,500));location.reload()})()`); await sleep(4500); await calm();
if (!(await ev(`document.body.classList.contains('theme-dark')`))) await ev(`document.body.classList.add('theme-dark');1`);
await list('Big list'); await dock(true);
const light = (sel) => ev(`(()=>{const e=${sel};if(!e)return null;const n=(c)=>(c.match(/[\\d.]+/g)||[]).map(Number);let p=e,a=[0,0,0,0];const stack=[];while(p){const c=n(getComputedStyle(p).backgroundColor);if(c.length){const al=c.length>3?c[3]:1;if(al>0)stack.push([c,al]);if(al===1)break}p=p.parentElement}let r=[20,20,20];for(const [c,al] of stack.reverse())r=r.map((v,i)=>v*(1-al)+c[i]*al);const f=n(getComputedStyle(e).color);const L=(v)=>{const q=v.map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*q[0]+.7152*q[1]+.0722*q[2]};const x=L(r),y=L(f);return Math.round(10*(Math.max(x,y)+.05)/(Math.min(x,y)+.05))/10})()`);
const row = await light(`document.querySelector('.sidebar .list-link.active')`);
check('dark: the open list in the sidebar can be read', row >= 4.5, row);
const box = await light(`document.querySelector('.sp-dock textarea')`);
check('dark: Spark\'s box can be read', box >= 4.5, box);
done(); close(); process.exit(0);
