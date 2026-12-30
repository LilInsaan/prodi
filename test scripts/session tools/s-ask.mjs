// Ask Spark from the Scratchbook: the one sparkle in the text toolbar opens the docked Spark panel directly (no menu); the panel belongs to
// the page it was opened on (other pages and tabs do not show it); selecting text shows a sparkle that opens the panel with the text.
// Ends ALL OK. (Answers need an AI key, which test copies do not have.)
import { ev, send, close, sleep } from './drive.mjs';
import { clickAt, focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await focusEmulation(true);
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200);
const tool = `document.querySelector('.scratch-sheet .sb2-spark-tool button')`;
const dock = () => ev(`!!document.querySelector('.sp-dock') && document.body.classList.contains('sp-docked')`);
if (await dock()) { await ev(`${tool}.click()`); await sleep(500); }
check('one sparkle in the toolbar, a plain button', await ev(`document.querySelectorAll('.scratch-sheet .sb2-spark-tool').length === 1 && !!${tool} && !document.querySelector('.sb2-spark-menu')`), null);
check('no panel until it is pressed', !(await dock()));
await ev(`${tool}.click()`); await sleep(500);
check('one press opens the Spark panel beside the page', await dock());
const text = await ev(`(document.querySelector('.sp-dock')||{}).textContent||''`);
check('Scratchbook ideas, with Improve this page first', /Ask about this page/.test(text) && /Improve this page/.test(text) && /Turn this page into tasks/.test(text), text.slice(0, 300));
check('the sparkle shows it is on', await ev(`document.querySelector('.scratch-sheet .sb2-spark-tool').classList.contains('on')`));
// a second page does not show the panel
await ev(`document.querySelector('.sb2-icon[aria-label="New page"]').click()`); await sleep(700);
check('a new page does not show the panel', !(await dock()));
check('and its sparkle is off', await ev(`!document.querySelector('.scratch-sheet .sb2-spark-tool').classList.contains('on')`));
await ev(`${tool}.click()`); await sleep(500);
check('Spark opens on the new page too', await dock());
// back to the first page: the panel of page B is gone, page A has none (it was replaced)
await ev(`document.querySelectorAll('.sb2-tab .sb2-name')[0].click()`); await sleep(700);
check('back on the first page the panel is not shown', !(await dock()));
await ev(`${tool}.click()`); await sleep(500);
check('and opens again there', await dock());
// selection sparkle
await ev(`(()=>{const e=document.querySelector('.scratch-sheet .ProseMirror').editor;e.commands.setContent('<p>Hello brave new world</p>');e.commands.focus();e.commands.setTextSelection({from:1,to:12});})()`); await sleep(400);
const s = await ev(`(()=>{const b=document.querySelector('.sb2-sel-spark');if(!b)return null;const q=b.getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]})()`);
check('selecting text shows a small sparkle', !!s, s);
check('collapsing the selection hides it', await (async () => { await ev(`document.querySelector('.scratch-sheet .ProseMirror').editor.commands.setTextSelection(3)`); await sleep(300); return ev(`!document.querySelector('.sb2-sel-spark')`); })());
await ev(`${tool}.click()`); await sleep(500); // close the panel
await ev(`(()=>{const e=document.querySelector('.scratch-sheet .ProseMirror').editor;e.commands.focus();e.commands.setTextSelection({from:1,to:12});})()`); await sleep(400);
const s2 = await ev(`(()=>{const b=document.querySelector('.sb2-sel-spark');if(!b)return null;const q=b.getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]})()`);
if (s2) { await clickAt(s2[0], s2[1]); await sleep(600); }
check('pressing it opens Spark with the selected text ready', await dock() && await ev(`/Hello brave/.test((document.querySelector('.sp-dock textarea')||{}).value||'')`), await ev(`(document.querySelector('.sp-dock textarea')||{}).value`));
check('no floating "Make it a task" button', await ev(`!document.querySelector('.sb2-make')`));
console.log(bad ? 'FAILED ' + bad : 'ALL OK');

close();
