// A Scratchbook tab dragged past the first or last tab takes the first or last place. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
await focusEmulation(true);
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
await ev(`[...document.querySelectorAll('nav.rail button')].find(n=>n.getAttribute('aria-label')==='Scratchbook').click()`); await sleep(1200);
await ev(`(async()=>{const d=await prodiBridge.load();const s=d.settings;
  s.scratchPages={a:{html:'<p>A</p>',text:'A'},b:{html:'<p>B</p>',text:'B'},c:{html:'<p>C</p>',text:'C'}};
  s.scratchGroups=[];s.scratchTabs=[{id:'main',name:''},{id:'a',name:'Alpha'},{id:'b',name:'Beta'},{id:'c',name:'Gamma'}];
  d.updatedAt=Date.now(); prodiBridge.save(d); await new Promise(r=>setTimeout(r,800)); location.reload(); return 1})()`);
await sleep(5000);
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await ev(`[...document.querySelectorAll('nav.rail button')].find(n=>n.getAttribute('aria-label')==='Scratchbook').click()`); await sleep(1500);
const strip = () => ev(`[...document.querySelectorAll('.sb2-tabs > .sb2-tab')].map(e=>e.querySelector('.sb2-name').textContent).join(',')`);
const box = (name) => ev(`(()=>{const t=[...document.querySelectorAll('.sb2-tabs > .sb2-tab')].find(e=>e.querySelector('.sb2-name').textContent===${JSON.stringify(name)});const b=t.getBoundingClientRect();return [b.x,b.y+b.height/2,b.width]})()`);
async function drag(name, toX) {
  const [x, y, w] = await box(name); const sx = x + w / 2;
  await mouse('mouseMoved', sx, y); await mouse('mousePressed', sx, y);
  for (let i = 1; i <= 16; i++) { await mouse('mouseMoved', sx + (toX - sx) * i / 16, y); await sleep(30); }
  await mouse('mouseReleased', toX, y); await sleep(900);
}
check('seeded', (await strip()) === 'Scratchbook,Alpha,Beta,Gamma', await strip());
let [x0, , w0] = await box('Scratchbook');
await drag('Gamma', x0 - 40);
check('last tab dragged far left takes the first place', (await strip()).startsWith('Gamma,'), await strip());
let [xl, , wl] = await box((await strip()).split(',').pop());
await drag('Gamma', xl + wl + 200);
check('then far right takes the last place', (await strip()).endsWith(',Gamma'), await strip());
await drag('Alpha', x0 - 40);
check('a middle tab dragged far left takes the first place', (await strip()).startsWith('Alpha,'), await strip());
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
