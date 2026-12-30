// A link in a Scratchbook page opens when clicked (mod-links); javascript: links never do. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
import { clickAt, focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await focusEmulation(true);
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click()})()`); await sleep(1200);
const PM = `document.querySelector('.scratch-sheet .ProseMirror')`;
await ev(`${PM}.editor.commands.setContent('<p><a href="https://example.com/x">site</a> and <a href="javascript:alert(1)">bad</a></p>')`); await sleep(300);
await ev(`window.__open=[];window.open=(u)=>{window.__open.push(u)}`);
const at = (i) => ev(`(()=>{const b=${PM}.querySelectorAll('a')[${i}].getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`);
let [x, y] = await at(0); await clickAt(x, y); await sleep(300);
check('a click opens the link', JSON.stringify(await ev(`window.__open`)) === '["https://example.com/x"]', await ev(`window.__open`));
await ev(`window.__open=[]`); [x, y] = await at(1); await clickAt(x, y); await sleep(300);
check('a javascript: link is not opened', (await ev(`window.__open.length`)) === 0);
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
