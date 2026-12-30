// The room below the last line of a Scratchbook page: scrolled to the end, the last line sits near the middle of the window, and a click
// in the empty room puts the caret at the end. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { clickAt } from './input.mjs';
import { openScratchbook, PM } from './scratch.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await openScratchbook();
await ev(`${PM}.editor.commands.setContent(${JSON.stringify(Array.from({ length: 80 }, (_, i) => '<p>line ' + i + '</p>').join(''))})`); await sleep(300);
const r = JSON.parse(await ev(`(()=>{const sc=document.querySelector('.scratch-sheet .rich-body');sc.scrollTop=sc.scrollHeight;const last=[...${PM}.querySelectorAll('p')].pop().getBoundingClientRect();const b=sc.getBoundingClientRect();return JSON.stringify({lastBottom:last.bottom,top:b.top,bottom:b.bottom})})()`));
const share = (r.lastBottom - r.top) / (r.bottom - r.top);
check('scrolled to the end, the last line sits around the middle', share > 0.4 && share < 0.65, { share, r });
await clickAt(640, Math.round(r.bottom - 80)); await sleep(250);
check('a click in the room below puts the caret at the end', await ev(`(()=>{const ed=${PM}.editor;return ed.isFocused && ed.state.selection.from >= ed.state.doc.content.size - 2})()`), await ev(`${PM}.editor.state.selection.from`));
await ev(`${PM}.editor.commands.setContent('<p></p>')`);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
