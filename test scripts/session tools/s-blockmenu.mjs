// The handle beside a line in the Scratchbook: a plain click opens a small menu (Duplicate, Delete) and a drag still moves the line.
// The menu closes on Escape and on an outside click; Delete is one Undo step; a list's last item takes its list with it. Ends ALL OK.
import { ev, send, sleep, close } from './drive.mjs';
import { clickAt, press, focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await focusEmulation(true);
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200);
const PM = `document.querySelector('.scratch-sheet .ProseMirror')`;
const html = () => ev(`(()=>{const t=[...${PM}.children].map(c=>c.tagName==='P'?c.textContent:c.tagName==='UL'?'['+[...c.querySelectorAll('li')].map(l=>l.querySelector('p').textContent).join(',')+']':c.tagName);while(t.length&&t[t.length-1]==='')t.pop();return t.join('|')})()`);
const put = async (h) => { await ev(`${PM}.editor.commands.setContent(${JSON.stringify(h)})`); await sleep(300); };
const lineRect = (n) => ev(`(()=>{const b=${PM}.children[${n}].getBoundingClientRect();return [b.left,b.top+Math.min(b.height,24)/2]})()`);
const hoverLine = async (n) => { const [x, y] = await lineRect(n); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 40, y }); await sleep(300); };
const grip = () => ev(`(()=>{const g=document.querySelector('.sb-grip.on');if(!g)return null;const b=g.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`);
const menu = () => ev(`!!document.querySelector('.sb-block-menu')`);
const items = () => ev(`[...document.querySelectorAll('.sb-block-menu button')].map(b=>b.textContent)`);
await put('<p>one</p><p>two</p><p>three</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>only item</p></li></ul>');
await hoverLine(1);
let g = await grip(); check('the handle shows beside a line', !!g, g);
await clickAt(g[0], g[1]); await sleep(300);
check('a click on the handle opens the menu', await menu(), null);
check('with Duplicate and Delete', JSON.stringify(await items()) === JSON.stringify(['Duplicate', 'Delete']), await items());
await press('Escape'); await sleep(200);
check('Escape closes it', !(await menu()));
await hoverLine(1); g = await grip(); await clickAt(g[0], g[1]); await sleep(300);
await clickAt(700, 700); await sleep(200);
check('an outside click closes it', !(await menu()));
await hoverLine(1); g = await grip(); await clickAt(g[0], g[1]); await sleep(300);
await ev(`[...document.querySelectorAll('.sb-block-menu button')].find(b=>b.textContent==='Duplicate').click()`); await sleep(300);
check('Duplicate copies the line below it', (await html()).startsWith('one|two|two|three'), await html());
await hoverLine(1); g = await grip(); await clickAt(g[0], g[1]); await sleep(300);
await ev(`[...document.querySelectorAll('.sb-block-menu button')].find(b=>b.textContent==='Delete').click()`); await sleep(300);
check('Delete removes just that line', (await html()) === 'one|two|three|[only item]', await html());
await ev(`${PM}.editor.commands.undo()`); await sleep(200);
check('one Undo brings it back', (await html()).startsWith('one|two|two|three'), await html());
// the only item of a checklist: the whole list goes, no empty list is left
await put('<p>a</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>only item</p></li></ul>');
await ev(`(()=>{const li=${PM}.querySelector('li');const b=li.getBoundingClientRect();window.__p=[b.left+80,b.top+10]})()`);
const p = await ev(`window.__p`); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1] }); await sleep(300);
g = await grip(); await clickAt(g[0], g[1]); await sleep(300);
await ev(`[...document.querySelectorAll('.sb-block-menu button')].find(b=>b.textContent==='Delete').click()`); await sleep(300);
check('deleting the last item removes its list', (await html()) === 'a', await html());
// a drag still moves a line and opens no menu
await put('<p>one</p><p>two</p><p>three</p>');
await hoverLine(0); g = await grip();
const [, y2] = await lineRect(2);
// (synthetic pointer events on the handle: the debug port's mouse events do not get pointer capture)
await ev(`(()=>{const g=document.querySelector('.sb-grip');const fire=(t,x,y)=>g.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerId:7,pointerType:'mouse',button:0,buttons:t==='pointerup'?0:1,clientX:x,clientY:y}));
  fire('pointerdown',${g[0]},${g[1]});for(let i=1;i<=8;i++)fire('pointermove',${g[0] + 20},${g[1]}+(${y2 + 14}-${g[1]})*i/8);fire('pointerup',${g[0] + 20},${y2 + 14})})()`);
await sleep(500);
check('a drag moves the line and opens no menu', (await html()) === 'two|three|one' && !(await menu()), await html());
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
