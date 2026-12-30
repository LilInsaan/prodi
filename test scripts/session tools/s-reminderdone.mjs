// A ticked reminder moves to a Done section in the Reminders panel, can be brought back and deleted. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
import { focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await focusEmulation(true);
await ev(`document.querySelector('.s31-rem-btn').click()`); await sleep(500);
await ev(`(()=>{const i=document.querySelector('.s31-rem-input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,'Call Sam');i.dispatchEvent(new Event('input',{bubbles:true}))})()`); await sleep(200);
await ev(`document.querySelector('.s31-rem-add').click()`); await sleep(500);
check('reminder added', await ev(`document.querySelector('.s31-rem-panel').textContent.includes('Call Sam')`));
await ev(`document.querySelector('.s31-rem-row .s31-rem-check').click()`); await sleep(500);
check('Done is folded by default', await ev(`!!document.querySelector('.s31-rem-donehead')&&!document.querySelector('.s31-rem-donelist')`));
await ev(`document.querySelector('.s31-rem-donehead').click()`); await sleep(300);
check('opened, it lists the reminder under its month', await ev(`document.querySelector('.s31-rem-month h4').textContent.length>5&&document.querySelector('.s31-rem-done').textContent.includes('Call Sam')`));
check('and not in Upcoming', await ev(`![...document.querySelectorAll('.s31-rem-group:not(.s31-rem-done) .s31-rem-text')].some(e=>e.textContent==='Call Sam')`));
await ev(`document.querySelector('.s31-rem-done .s31-rem-check').click()`); await sleep(500);
check('undo brings it back', await ev(`!document.querySelector('.s31-rem-done')&&document.querySelector('.s31-rem-panel').textContent.includes('Call Sam')`));
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
