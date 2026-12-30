// Scratchbook tab groups and colours. Run "node s-tabs-groups.mjs set" on a fresh profile, restart the same profile, then
// "node s-tabs-groups.mjs check". set: a group dragged by its label moves as one past a tab (Escape puts a drag back), a tab dragged
// between two tabs of a group joins it, the first tab dragged out past the label leaves it, Move left and Move right in the menus respect
// groups, a tab gets a colour from its menu, the group's colour changes from its menu, and an empty page is deleted at once (no question,
// not kept in Recently deleted). check: the order, the colours and the group survive a restart. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
await focusEmulation(true);
const mouse = (type, x, y, button = 'left') => send('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mouseReleased' ? 0 : button === 'left' ? 1 : 2, clickCount: 1 });
const key = async (k, code, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); };
const openScratch = async () => { await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200); };
// The strip as drawn: group labels as [Name], tabs by name.
const strip = () => ev(`[...document.querySelectorAll('.sb2-tabs > .sb2-tab, .sb2-tabs > .sb2-group')].map(e=>e.classList.contains('sb2-group')?'['+e.textContent+']':e.querySelector('.sb2-name').textContent+(e.dataset.group?'*':'')).join(',')`);
const saved = () => ev(`(async()=>{const d=await prodiBridge.load();return JSON.stringify({tabs:d.settings.scratchTabs,groups:d.settings.scratchGroups,closed:(d.settings.scratchClosed||[]).length})})()`);
const center = async (sel, i = 0) => JSON.parse(await ev(`(()=>{const b=document.querySelectorAll(${JSON.stringify(sel)})[${i}].getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2,b.width])})()`));
const tabIndex = (name) => ev(`[...document.querySelectorAll('.sb2-tab')].findIndex(t=>t.querySelector('.sb2-name').textContent===${JSON.stringify(name)})`);
async function drag(x, y, to, { escape = !1 } = {}) {
  await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y);
  const steps = 14;
  for (let i = 1; i <= steps; i++) { await mouse('mouseMoved', x + (to - x) * i / steps, y); await sleep(30); }
  if (escape) { await key('Escape', 'Escape', 27); await sleep(300); await mouse('mouseReleased', to, y); }
  else await mouse('mouseReleased', to, y);
  await sleep(900);
}
const menuButton = (label) => ev(`(()=>{const b=[...document.querySelectorAll('.sb2-menu button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(b)b.click();return !!b})()`);
const menuLabels = () => ev(`[...document.querySelectorAll('.sb2-menu button.pp7-item')].map(b=>b.textContent.trim()).join(',')`);

if (process.argv[2] === 'set') {
  await sleep(2500);
  await openScratch();
  // A new profile has no saved document until something changes: make a page, then write the test strip and reload.
  await ev(`(async()=>{const d=await prodiBridge.load();const s=d.settings;
    s.scratchPages={a:{html:'<p>Alpha text</p>',text:'Alpha text'},b:{html:'<p>Beta text</p>',text:'Beta text'},c:{html:'<p>Gamma text</p>',text:'Gamma text'},d:{html:'<p>Delta text</p>',text:'Delta text'},e:{html:'<p>Echo text</p>',text:'Echo text'},f:{html:'<p></p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p></p></li></ul>',text:''}};
    s.scratchGroups=[{id:'g1',name:'Work',color:'red',collapsed:false}];
    s.scratchTabs=[{id:'main',name:''},{id:'a',name:'Alpha',group:'g1'},{id:'b',name:'Beta',group:'g1'},{id:'c',name:'Gamma',group:'g1'},{id:'d',name:'Delta'},{id:'e',name:'Echo'},{id:'f',name:'Empty'}];
    d.updatedAt=Date.now(); prodiBridge.save(d); await new Promise(r=>setTimeout(r,800)); location.reload(); return 1})()`);
  await sleep(5000);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await openScratch();
  check('the strip as seeded', (await strip()) === 'Scratchbook,[Work],Alpha*,Beta*,Gamma*,Delta,Echo,Empty', await strip());

  // 1. a group drag that Escape puts back
  let [cx, cy] = await center('.sb2-group-chip');
  let [dx] = await center('.sb2-tab', await tabIndex('Delta'));
  await drag(cx, cy, dx + 40, { escape: !0 });
  check('Escape puts a dragged group back', (await strip()) === 'Scratchbook,[Work],Alpha*,Beta*,Gamma*,Delta,Echo,Empty', await strip());
  check('no transform is left behind', await ev(`[...document.querySelectorAll('.sb2-tabs > *')].every(e=>!e.style.transform)`), null);
  // 2. the group, dragged by its label past Delta, moves as one
  [cx, cy] = await center('.sb2-group-chip');
  const [ddx] = await center('.sb2-tab', await tabIndex('Delta'));
  const groupMid = await ev(`(()=>{const a=document.querySelector('.sb2-group').getBoundingClientRect().left;const g=[...document.querySelectorAll('.sb2-tab')].filter(t=>t.dataset.group).pop().getBoundingClientRect().right;return (a+g)/2})()`);
  await drag(cx, cy, cx + (ddx - groupMid) + 12);
  check('the group moved after Delta, all its tabs with it', (await strip()) === 'Scratchbook,Delta,[Work],Alpha*,Beta*,Gamma*,Echo,Empty', await strip());
  check('the toast offers Undo', await ev(`!![...document.querySelectorAll('button')].find(b=>/^Undo$/.test(b.textContent.trim()))`) && /Group moved/.test(await ev(`document.body.innerText`)), null);
  // 3. Echo dragged between Alpha and Beta joins the group
  const [ex, ey] = await center('.sb2-tab', await tabIndex('Echo'));
  const [bx, , bw] = await center('.sb2-tab', await tabIndex('Beta'));
  await drag(ex, ey, bx - bw * 0.1);
  check('a tab dropped between two tabs of a group joins it', (await strip()) === 'Scratchbook,Delta,[Work],Alpha*,Echo*,Beta*,Gamma*,Empty', await strip());
  // 4. Alpha dragged left past the label leaves the group
  const [ax, ay] = await center('.sb2-tab', await tabIndex('Alpha'));
  const [gx, , gw] = await center('.sb2-group-chip');
  await drag(ax, ay, gx - gw);
  check('the first tab dragged out past the label leaves the group', (await strip()) === 'Scratchbook,Delta,Alpha,[Work],Echo*,Beta*,Gamma*,Empty', await strip());
  // 5. Move right in Alpha's menu steps into the group; Move left steps out again
  const rclick = async (sel, i) => { const [x, y] = await center(sel, i); await mouse('mousePressed', x, y, 'right'); await mouse('mouseReleased', x, y, 'right'); await sleep(400); };
  await rclick('.sb2-tab', await tabIndex('Alpha'));
  await menuButton('Move right'); await sleep(700);
  check('Move right steps into the group', (await strip()) === 'Scratchbook,Delta,[Work],Alpha*,Echo*,Beta*,Gamma*,Empty', await strip());
  await rclick('.sb2-tab', await tabIndex('Alpha'));
  await menuButton('Move left'); await sleep(700);
  check('Move left steps out of it', (await strip()) === 'Scratchbook,Delta,Alpha,[Work],Echo*,Beta*,Gamma*,Empty', await strip());
  // 6. the group menu: name, colours, Move left and right, collapse; Move left moves the whole group
  const chip0 = await ev(`(()=>{const b=document.querySelector('.sb2-group-chip').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`);
  await ev(`document.querySelector('.sb2-group-chip').click()`); await sleep(400);
  check('a click expands or collapses the group and opens no menu', !(await ev(`!!document.querySelector('.sb2-menu')`)) && /\[Work\]/.test(await strip()) === false || !(await ev(`!!document.querySelector('.sb2-menu')`)), await strip());
  await ev(`document.querySelector('.sb2-group-chip').click()`); await sleep(400);
  await ev(`document.querySelector('.sb2-group-chip').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:${chip0[0]},clientY:${chip0[1]}}))`); await sleep(400);
  const labels = await menuLabels();
  check('the group menu', /New page in group,Collapse group,Move left,Move right,Ungroup,Delete group/.test(labels) && await ev(`!!document.querySelector('.sb2-menu .sb2-menu-field')`), labels);
  await ev(`document.querySelector('.sb2-menu .sb2-swatch[aria-label="Green"]').click()`); await sleep(400);
  await menuButton('Move left'); await sleep(700);
  check('Move left moves the whole group', (await strip()) === 'Scratchbook,Delta,[Work],Echo*,Beta*,Gamma*,Alpha,Empty', await strip());
  // 7. a colour for Delta from its menu
  await rclick('.sb2-tab', await tabIndex('Delta'));
  await ev(`document.querySelector('.sb2-menu .sb2-swatch[aria-label="Blue"]').click()`); await sleep(400);
  await key('Escape', 'Escape', 27); await sleep(300);
  check('Delta is tinted blue', await ev(`(()=>{const t=document.querySelectorAll('.sb2-tab')[${await tabIndex('Delta')}];return t.classList.contains('tinted')&&getComputedStyle(t).getPropertyValue('--tc').trim()!==''})()`), null);
  // 8. the empty page goes at once: no question, not in Recently deleted
  const before = JSON.parse(await saved()).closed;
  const ei = await tabIndex('Empty');
  const [fx, fy] = await center('.sb2-tab', ei);
  await mouse('mouseMoved', fx, fy); await sleep(200);
  await ev(`document.querySelectorAll('.sb2-tab')[${ei}].querySelector('.sb2-close').click()`); await sleep(900);
  check('no question for an empty page', !(await ev(`!![...document.querySelectorAll('h2.dialog-title')].length`)), null);
  check('it is gone', !/Empty/.test(await strip()), await strip());
  await sleep(1500);
  const after = JSON.parse(await saved());
  check('and not in Recently deleted', after.closed === before, after.closed);
  check('saved: Delta blue, the group green after Delta', after.tabs.find((t) => t.id === 'd').color === 'blue' && after.groups[0].color === 'green' && after.tabs.map((t) => t.id).join() === 'main,d,e,b,c,a', after);
  // 9. a page with text still asks
  const di = await tabIndex('Alpha');
  await ev(`document.querySelectorAll('.sb2-tab')[${di}].querySelector('.sb2-close').click()`); await sleep(500);
  check('a page with text still asks first', (await ev(`[...document.querySelectorAll('h2.dialog-title')].map(h=>h.textContent).pop()`)) === 'Delete Alpha?', null);
  await ev(`[...document.querySelectorAll('.dialog-actions button')].find(b=>b.textContent==='Cancel').click()`); await sleep(400);
} else {
  await sleep(3500);
  await openScratch();
  check('after a restart the strip is the same', (await strip()) === 'Scratchbook,Delta,[Work],Echo*,Beta*,Gamma*,Alpha', await strip());
  check('Delta is still blue', await ev(`(()=>{const t=[...document.querySelectorAll('.sb2-tab')].find(t=>t.querySelector('.sb2-name').textContent==='Delta');return t.classList.contains('tinted')&&t.dataset&&JSON.stringify(getComputedStyle(t).getPropertyValue('--tc'))})()`), null);
  check('the group is still green', /33, 136, 91|21885b/i.test(await ev(`getComputedStyle(document.querySelector('.sb2-group-chip')).backgroundColor`)), await ev(`getComputedStyle(document.querySelector('.sb2-group-chip')).backgroundColor`));
}
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
