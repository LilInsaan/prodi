// Closing a Scratchbook page: the X asks first in a dialog in the middle of the window (Cancel keeps the page), Close moves it to
// Recently deleted (at the foot of All pages), which restores it with its text in the same place; Delete for good asks too. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { click, clickAt, focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
await focusEmulation(true);
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200);
const names = () => ev(`[...document.querySelectorAll('.sb2-tab .sb2-name')].map(b=>b.textContent).join(',')`);
// three pages: Scratchbook, Goals (with text), Ideas
for (const name of ['Goals', 'Ideas']) {
  await ev(`document.querySelector('.sb2-bar button[aria-label="New page"]').click()`); await sleep(500);
  await ev(`(()=>{const i=document.querySelector('.sb2-input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,${JSON.stringify(name)});i.dispatchEvent(new Event('input',{bubbles:true}));i.blur();return 1})()`); await sleep(500);
}
await clickAt(...JSON.parse(await ev(`(()=>{const b=[...document.querySelectorAll('.sb2-tab .sb2-name')].find(b=>b.textContent==='Goals').getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2])})()`))); await sleep(600);
await ev(`(()=>{const ed=document.querySelector('.scratch-sheet .ProseMirror').editor;ed.commands.setContent('<p>December goals text</p>');ed.commands.focus();ed.commands.insertContent(' ');return 1})()`); await sleep(1500);
// Ideas gets text too: an empty page is deleted at once, without the question (s-tabs-groups.mjs)
await clickAt(...JSON.parse(await ev(`(()=>{const b=[...document.querySelectorAll('.sb2-tab .sb2-name')].find(b=>b.textContent==='Ideas').getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2])})()`))); await sleep(600);
await ev(`(()=>{const ed=document.querySelector('.scratch-sheet .ProseMirror').editor;ed.commands.setContent('<p>Ideas text</p>');ed.commands.focus();ed.commands.insertContent(' ');return 1})()`); await sleep(1500);
check('three pages', (await names()) === 'Scratchbook,Goals,Ideas', await names());
const xOf = (name) => `[...document.querySelectorAll('.sb2-tab')].findIndex(t=>t.querySelector('.sb2-name').textContent===${JSON.stringify(name)})`;
const hover = async (name) => { const r = JSON.parse(await ev(`(()=>{const t=document.querySelectorAll('.sb2-tab')[${xOf(name)}].getBoundingClientRect();return JSON.stringify([t.x+t.width/2,t.y+t.height/2])})()`)); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r[0], y: r[1] }); await sleep(200); };
await hover('Goals'); await click('.sb2-tab .sb2-close', await ev(xOf('Goals')) - 1); await sleep(400);
const dialog = JSON.parse(await ev(`(()=>{const h=[...document.querySelectorAll('h2.dialog-title')].pop();if(!h)return 'null';const d=h.closest('[role=dialog]')||h.parentElement;const b=d.getBoundingClientRect();return JSON.stringify({title:h.textContent,cx:b.x+b.width/2,cy:b.y+b.height/2})})()`));
check('the X asks in a dialog', dialog && dialog.title === 'Delete Goals?', dialog);
check('the dialog is centred', dialog && Math.abs(dialog.cx - 640) < 4 && Math.abs(dialog.cy - 430) < 120, dialog);
await ev(`[...document.querySelectorAll('.dialog-actions button')].find(b=>b.textContent==='Cancel').click()`); await sleep(400);
check('Cancel keeps the page', (await names()) === 'Scratchbook,Goals,Ideas', await names());
await hover('Goals'); await click('.sb2-tab .sb2-close', await ev(xOf('Goals')) - 1); await sleep(400);
await ev(`[...document.querySelectorAll('.dialog-actions button')].find(b=>b.textContent==='Delete page').click()`); await sleep(1200);
check('Close page closes it', (await names()) === 'Scratchbook,Ideas', await names());
check('the toast offers Undo', await ev(`!![...document.querySelectorAll('button')].find(b=>/^Undo$/.test(b.textContent.trim()))`), null);
await ev(`document.querySelector('.sb2-bar button[aria-label="All pages"]').click()`); await sleep(400);
await ev(`document.querySelector('.sb2-finder .sb2-finder-trash').click()`); await sleep(400);
const rows = await ev(`[...document.querySelectorAll('.sb2-trash-row b')].map(b=>b.textContent).join(',')`);
check('Recently closed lists it', rows === 'Goals', rows);
check('it says how long it stays', /30 days left|29 days left/.test(await ev(`document.querySelector('.sb2-trash-row small').textContent`)), await ev(`document.querySelector('.sb2-trash-row small').textContent`));
await ev(`document.querySelector('.sb2-trash-restore').click()`); await sleep(1200);
check('Restore puts it back in its place', (await names()) === 'Scratchbook,Goals,Ideas', await names());
await clickAt(...JSON.parse(await ev(`(()=>{const b=[...document.querySelectorAll('.sb2-tab .sb2-name')].find(b=>b.textContent==='Goals').getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2])})()`))); await sleep(800);
check('with its text', /December goals text/.test(await ev(`document.querySelector('.scratch-sheet .ProseMirror').textContent`)), await ev(`document.querySelector('.scratch-sheet .ProseMirror').textContent`));
// Delete for good asks, then removes it from the list
await hover('Ideas'); await click('.sb2-tab .sb2-close', await ev(xOf('Ideas')) - 1); await sleep(400);
await ev(`[...document.querySelectorAll('.dialog-actions button')].find(b=>b.textContent==='Delete page').click()`); await sleep(1200);
await ev(`document.querySelector('.sb2-bar button[aria-label="All pages"]').click()`); await sleep(400);
await ev(`document.querySelector('.sb2-finder .sb2-finder-trash').click()`); await sleep(400);
await ev(`document.querySelector('.sb2-trash-delete').click()`); await sleep(400);
check('Delete for good asks', (await ev(`[...document.querySelectorAll('h2.dialog-title')].map(h=>h.textContent).pop()`)) === 'Delete Ideas for good?', await ev(`[...document.querySelectorAll('h2.dialog-title')].map(h=>h.textContent).pop()`));
await ev(`[...document.querySelectorAll('.dialog-actions button')].find(b=>b.textContent==='Delete for good').click()`); await sleep(1200);
check('then it is gone and the list closes', await ev(`!document.querySelector('.sb2-trash') && !document.querySelector('.sb2-finder-trash')`), await ev(`(async()=>JSON.stringify(((await prodiBridge.load()).document||{}).settings))()`));
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
