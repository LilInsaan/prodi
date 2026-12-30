// The text toolbar: strikethrough and alignment are on the bar, "Customize toolbar" reorders/removes/adds tools and the layout survives a reload; Copy format copies a look. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
import { clickAt, focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await focusEmulation(true);
await ev(`[...document.querySelectorAll('nav.rail button')].find(n=>n.getAttribute('aria-label')==='Scratchbook').click()`); await sleep(1500);
const bar = () => ev(`[...document.querySelectorAll('.scratch-sheet .editor-toolbar .tool-button')].map(b=>b.getAttribute('aria-label')).join('|')`);
const b0 = await bar();
check('strikethrough and the three alignments are on the bar', ['Strikethrough', 'Align left', 'Center', 'Align right', 'Copy format'].every((l) => b0.includes(l)), b0);
// open More > Customize toolbar
await ev(`document.querySelector('.scratch-sheet .editor-toolbar [aria-label="More formatting"]').click()`); await sleep(400);
check('Customize toolbar is in the More menu', await ev(`[...document.querySelectorAll('.format-footer button')].some(b=>b.textContent==='Customize toolbar')`));
await ev(`[...document.querySelectorAll('.format-footer button')].find(b=>b.textContent==='Customize toolbar').click()`); await sleep(500);
check('the panel opens', await ev(`!!document.querySelector('.tbx-panel')`));
const drop = (from, to, zone, slot) => ev(`(()=>{const dt=new DataTransfer();const src=document.querySelector(${JSON.stringify(from)});src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));const tgt=document.querySelector(${JSON.stringify(to)});tgt.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt}));tgt.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));return 1})()`);
const chips = () => ev(`[...document.querySelectorAll('.tbx-bar-zone .tbx-chip')].map(c=>c.dataset.tool).join(',')`);
const before = await chips();
// move Strikethrough to the front
await drop('.tbx-bar-zone .tbx-chip[data-tool="strike"]', '.tbx-bar-zone .tbx-slot:first-child'); await sleep(300);
check('dragging a tool onto the first slot moves it first', (await chips()).startsWith('strike,'), await chips());
// remove Link by dragging to the tray
await drop('.tbx-bar-zone .tbx-chip[data-tool="link"]', '.tbx-tray'); await sleep(300);
check('dragging a tool to the tray removes it', !(await chips()).includes('link') && (await ev(`!!document.querySelector('.tbx-tray .tbx-chip[data-tool="link"]')`)), await chips());
// add Justify from the tray by drag
await drop('.tbx-tray .tbx-chip[data-tool="justify"]', '.tbx-bar-zone'); await sleep(300);
check('dragging a tray tool onto the bar adds it', (await chips()).endsWith('justify'), await chips());
await ev(`document.querySelector('.tbx-backdrop').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))`); await sleep(400);
const b1 = await bar();
check('the bar now follows the layout', b1.startsWith('Strikethrough') && !b1.includes('Link') && b1.includes('Justify'), b1);
// survives reload
await ev(`(async()=>{await new Promise(r=>setTimeout(r,1000));location.reload()})()`); await sleep(6000);
await ev(`[...document.querySelectorAll('nav.rail button')].find(n=>n.getAttribute('aria-label')==='Scratchbook').click()`); await sleep(1500);
check('the layout is still there after a reload', (await bar()) === b1, b1 + '  ||  ' + await bar());
// copy format
const PM = `document.querySelector('.scratch-sheet .ProseMirror')`;
await ev(`${PM}.editor.commands.setContent('<p><strong>alpha</strong> beta</p>')`); await sleep(300);
await ev(`${PM}.editor.commands.setTextSelection({from:1,to:6})`); await sleep(200);
await ev(`document.querySelector('.scratch-sheet .editor-toolbar [aria-label="Copy format"]').click()`); await sleep(200);
check('Copy format is armed', await ev(`document.querySelector('.scratch-sheet [aria-label="Copy format"]').classList.contains('active')`));
await ev(`${PM}.editor.commands.setTextSelection({from:7,to:11})`);
await ev(`document.dispatchEvent(new Event('x'));${PM}.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}))`); await sleep(400);
check('the next selection gets the bold look', await ev(`${PM}.innerHTML.includes('<strong>alpha</strong> <strong>beta</strong>')||/<strong>alpha beta<\\/strong>/.test(${PM}.innerHTML)`), await ev(`${PM}.innerHTML`));
check('and it is disarmed', !(await ev(`document.querySelector('.scratch-sheet [aria-label="Copy format"]').classList.contains('active')`)));
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
