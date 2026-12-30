// App icon opens/closes the sidebar and never goes Home; no extra rail icon when collapsed; toolbar starts with Font then Normal text; More menu footer visible. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const logo = () => ev(`document.querySelector('.s31-rail-mark').click()`);
const side = () => ev(`!!document.querySelector('nav.sidebar')`);
await ev(`[...document.querySelectorAll('nav.rail button')].find(n=>n.getAttribute('aria-label')==='Scratchbook').click()`); await sleep(1200);
await logo(); await sleep(700);
check('icon closes the sidebar', (await side()) === false);
check('it did not go Home', await ev(`!!document.querySelector('.sb2-sheet')`));
check('no extra icon on the rail', await ev(`!document.querySelector('.rail-toggle') || document.querySelector('.rail-toggle').getBoundingClientRect().width===0`));
await logo(); await sleep(700);
check('icon opens it again', await side());
await ev(`document.querySelector('.scratch-sheet .ProseMirror').focus()`); await sleep(300);
check('Font then text style lead the toolbar', await ev(`(()=>{const t=[...document.querySelectorAll('.editor-toolbar.prodi-format > *')].slice(0,2).map(e=>e.textContent.trim());return t[0]==='Font'&&/text|Heading/i.test(t[1])})()`));
await ev(`document.querySelector('.editor-toolbar.prodi-format .tool-spacer').previousElementSibling.querySelector('button').click()`); await sleep(500);
check('More menu: footer inside the window, no cut labels', await ev(`(()=>{const m=document.querySelector('.format-more'),f=m.querySelector('.format-footer').getBoundingClientRect();return f.bottom<=innerHeight&&f.top>=0&&m.scrollWidth<=m.clientWidth})()`));
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
