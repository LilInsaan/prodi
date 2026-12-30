// Right-click on a title-bar tab: New, Duplicate, Close, Close others, Close to the right. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const count = () => ev(`document.querySelectorAll('.s31-tab').length`);
const menu = async (i) => { await ev(`(()=>{const t=document.querySelectorAll('.s31-tab')[${i}];const r=t.getBoundingClientRect();t.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.x+20,clientY:r.y+10}))})()`); await sleep(200); };
const pick = async (label) => { await ev(`[...document.querySelectorAll('.prodi-ctx button')].find(b=>b.textContent===${JSON.stringify(label)}).click()`); await sleep(500); };
const n0 = await count();
await menu(0); check('the menu opens with the usual items', await ev(`[...document.querySelectorAll('.prodi-ctx button')].map(b=>b.textContent).join('|')`) === 'New tab|Duplicate tab|Close tab|Close other tabs|Close tabs to the right');
await pick('New tab'); check('New tab adds one', (await count()) === n0 + 1, await count());
await menu(0); await pick('Duplicate tab'); check('Duplicate adds one', (await count()) === n0 + 2, await count());
await menu(0); await pick('Close tabs to the right'); check('Close to the right leaves the first', (await count()) === 1, await count());
await menu(0); check('a lone tab cannot be closed', await ev(`[...document.querySelectorAll('.prodi-ctx button')].find(b=>b.textContent==='Close tab').disabled`)); await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(200);
check('Escape closes the menu', await ev(`!document.querySelector('.prodi-ctx')`));
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
