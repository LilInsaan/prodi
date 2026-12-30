// Tabs drag like Chrome's, in the Scratchbook strip and the title bar: once lifted the tab follows the pointer pixel for pixel (no
// snapping), its neighbours slide aside as it passes their middle, and the new order is saved on release. Escape puts it back. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
await focusEmulation(true);
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200);
const names = () => ev(`[...document.querySelectorAll('.sb2-tab .sb2-name')].map(b=>b.textContent).join(',')`);
for (const name of ['Alpha page', 'Beta page', 'Gamma page']) {
  await ev(`document.querySelector('.sb2-bar button[aria-label="New page"]').click()`); await sleep(500);
  await ev(`(()=>{const i=document.querySelector('.sb2-input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,${JSON.stringify(name)});i.dispatchEvent(new Event('input',{bubbles:true}));i.blur();return 1})()`); await sleep(400);
}
check('pages', (await names()) === 'Scratchbook,Alpha page,Beta page,Gamma page', await names());
const boxOf = async (sel, i) => JSON.parse(await ev(`(()=>{const b=document.querySelectorAll(${JSON.stringify(sel)})[${i}].getBoundingClientRect();return JSON.stringify({x:b.x,y:b.y,w:b.width,h:b.height})})()`));
const tx = (sel, i) => ev(`(()=>{const m=getComputedStyle(document.querySelectorAll(${JSON.stringify(sel)})[${i}]).transform;return m==='none'?0:Math.round(new DOMMatrix(m).m41)})()`);
async function dragCheck(label, sel, from, steps, grab) {
  const b = await boxOf(grab || sel, from), y = b.y + b.h / 2;
  let x = b.x + b.w * (grab ? 0.4 : 0.5);
  await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y);
  const seen = [];
  for (const dx of steps) { await mouse('mouseMoved', x + dx, y); await sleep(40); seen.push([dx, await tx(sel, from)]); }
  const follows = seen.filter(([dx]) => Math.abs(dx) >= 10).every(([dx, t], i, all) => Math.abs(t - dx) <= 1 || (i === all.length - 1 && Math.abs(t) > 0 && Math.abs(t) < Math.abs(dx)));
  check(label + ': the tab follows the pointer pixel for pixel', follows, seen);
  return { x, y, last: steps[steps.length - 1] };
}
// Scratchbook: drag A to the right past B (but not C)
const a = await boxOf('.sb2-tab', 1), bb = await boxOf('.sb2-tab', 2);
const an = await boxOf('.sb2-tab .sb2-name', 1);
const past = Math.round(bb.x + bb.w / 2 - (a.x + a.w / 2) + 8);
const st = await dragCheck('Scratchbook', '.sb2-tab', 1, [3, 8, 14, 23, 37, 51, past], '.sb2-tab .sb2-name');
await sleep(300);
const lifted = await boxOf('.sb2-tab', 1), slid = await tx('.sb2-tab', 2);
check('Scratchbook: Beta slid aside by about Alpha\'s width', slid < 0 && Math.abs(-slid - lifted.w) <= 12, { slid, width: lifted.w });
check('Scratchbook: Gamma did not move', (await tx('.sb2-tab', 3)) === 0, await tx('.sb2-tab', 3));
await mouse('mouseReleased', st.x + st.last, st.y); await sleep(700);
check('Scratchbook: saved order on release', (await names()) === 'Scratchbook,Beta page,Alpha page,Gamma page', await names());
check('Scratchbook: no transform left behind', (await ev(`[...document.querySelectorAll('.sb2-tab')].every(t=>!t.style.transform)`)), null);
// Escape cancels
const c = await dragCheck('Scratchbook cancel', '.sb2-tab', 3, [-10, -30, -60, -120], '.sb2-tab .sb2-name');
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await mouse('mouseReleased', c.x + c.last, c.y); await sleep(600);
check('Scratchbook: Escape puts it back', (await names()) === 'Scratchbook,Beta page,Alpha page,Gamma page', await names());
// a short click still opens a page
const cb = await boxOf('.sb2-tab .sb2-name', 3);
await mouse('mouseMoved', cb.x + cb.w * 0.4, cb.y + 8); await mouse('mousePressed', cb.x + cb.w * 0.4, cb.y + 8); await mouse('mouseReleased', cb.x + cb.w * 0.4, cb.y + 8); await sleep(500);
check('a click still opens the page', (await ev(`(document.querySelector('.sb2-tab.on .sb2-name')||{}).textContent`)) === 'Gamma page', await ev(`(document.querySelector('.sb2-tab.on .sb2-name')||{}).textContent`));
// without dragging: Move right in the tab's menu
const nb = await boxOf('.sb2-tab .sb2-name', 1);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: nb.x + nb.w * 0.4, y: nb.y + 8, button: 'right', buttons: 2, clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nb.x + nb.w * 0.4, y: nb.y + 8, button: 'right', buttons: 0, clickCount: 1 }); await sleep(400);
await ev(`(()=>{const b=[...document.querySelectorAll('.sb2-menu button')].find(b=>b.textContent.trim()==='Move right');b&&b.click();return !!b})()`); await sleep(700);
check('Move right in the menu moves the page one place', (await names()) === 'Scratchbook,Alpha page,Beta page,Gamma page', await names());
// title bar: three tabs, drag the first to the end
const t31 = () => ev(`[...document.querySelectorAll('.s31-tab')].length`);
if (await ev(`!!document.querySelector('.s31-tab-new')`)) {
  await ev(`document.querySelector('.s31-tab-new').click()`); await sleep(900);
  await ev(`document.querySelector('.s31-tab-new').click()`); await sleep(900);
  const ids = () => ev(`(()=>{try{return JSON.parse(localStorage.getItem('prodi.tabs31')).tabs.map(t=>t.id).join(',')}catch{return ''}})()`);
  const before = (await ids()).split(',');
  const t0 = await boxOf('.s31-tab', 0), t2 = await boxOf('.s31-tab', 2);
  const far = Math.round(t2.x + t2.w / 2 - (t0.x + t0.w / 2) + 10);
  const tb = await dragCheck('Title bar', '.s31-tab', 0, [4, 12, 30, Math.round(far / 2), far]);
  await mouse('mouseReleased', tb.x + tb.last, tb.y); await sleep(700);
  const after = (await ids()).split(',');
  check('Title bar: first tab moved to the end', (await t31()) === 3 && after[2] === before[0] && after[0] === before[1], { before, after });
} else console.log('skip title bar (no tabs in this build)');
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
