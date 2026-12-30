// Slash commands: a list command changes only its own line, and the menu opens next to the slash (below it, or just above it near
// the bottom of the window), never at the top of the window. Real typing through the debug port. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { typeText, press, focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
await focusEmulation(true);
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200);
const PM = `document.querySelector('.scratch-sheet .ProseMirror')`;
const put = (html, word, extra = 0) => ev(`(()=>{const ed=${PM}.editor;ed.commands.setContent(${JSON.stringify(html)});let pos=null;ed.state.doc.descendants((n,p)=>{if(pos==null&&n.isText&&n.text.endsWith(${JSON.stringify(word)}))pos=p+n.text.length});ed.commands.focus();ed.commands.setTextSelection(pos+${extra});return pos})()`);
const shape = () => ev(`(()=>{const out=[];for(const b of ${PM}.children){if(b.tagName==='UL'||b.tagName==='OL'){out.push((b.dataset.type==='taskList'?'task':b.tagName.toLowerCase())+':'+[...b.querySelectorAll(':scope > li')].map(l=>(l.querySelector('p')||l).textContent.trim()).join(','))}else out.push(b.tagName.toLowerCase()+':'+b.textContent.trim())}while(out.length&&out[out.length-1]==='p:')out.pop();return out.join(' | ')})()`);
const menu = () => ev(`(()=>{const m=document.querySelector('.sl-menu');if(!m||m.hidden)return null;const r=m.getBoundingClientRect();return JSON.stringify({top:r.top,bottom:r.bottom,side:m.dataset.side,first:(m.querySelector('.sl-item.on b')||{}).textContent})})()`);
const caret = () => ev(`JSON.stringify(${PM}.editor.view.coordsAtPos(${PM}.editor.state.selection.from))`);
check('editor found', await ev(`!!(${PM} && ${PM}.editor)`), null);

// 1. a checklist typed on the second of three bullets: only that line becomes a checklist item
await put('<ul><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li></ul><p>plain</p>', 'two');
await typeText(' /checklist'); await sleep(250);
const m1 = await menu(); check('menu opens with Checklist first', m1 && JSON.parse(m1).first === 'Checklist', m1);
await press('Enter'); await sleep(250);
check('only the line became a checklist', (await shape()) === 'ul:one | task:two | ul:three | p:plain', await shape());

// 2. on a plain paragraph: one checklist item, the paragraphs around it stay
await put('<p>alpha</p><p>beta</p><p>gamma</p>', 'beta');
await typeText(' /todo'); await sleep(200); await press('Enter'); await sleep(250);
check('a plain line becomes one checklist item', (await shape()) === 'p:alpha | task:beta | p:gamma', await shape());

// 3. a bullet typed in a checklist: just that item, the checklist stays
await put('<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>a</p></li><li data-type="taskItem" data-checked="false"><p>b</p></li><li data-type="taskItem" data-checked="false"><p>c</p></li></ul>', 'b');
await typeText(' /bullet'); await sleep(200); await press('Enter'); await sleep(250);
check('a bullet inside a checklist changes one item', (await shape()) === 'task:a | ul:b | task:c', await shape());

// 4. checklist on a line that is already a checklist item: that line goes back to text
await put('<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>a</p></li><li data-type="taskItem" data-checked="false"><p>b</p></li></ul>', 'a');
await typeText(' /checklist'); await sleep(200); await press('Enter'); await sleep(250);
check('checklist again turns that line back to text', (await shape()) === 'p:a | task:b', await shape());

// 5. placement: menu right under the caret near the top, right above it near the bottom; never pinned to the window top
await put('<p>top line</p>', 'top line');
await typeText(' /'); await sleep(250);
let c = JSON.parse(await caret()), m = JSON.parse(await menu() || 'null');
check('near the top it opens below the caret', m && m.side === 'below' && Math.abs(m.top - c.bottom) < 12, { c, m });
await press('Escape');
const many = Array.from({ length: 60 }, (_, i) => '<p>line ' + i + '</p>').join('');
await put(many, 'line 59');
await ev(`(()=>{const ed=${PM}.editor;const at=ed.view.coordsAtPos(ed.state.selection.from);const sc=${PM}.closest('.sheet-scroll');sc.scrollTop+= at.bottom-(innerHeight-60);return 1})()`); await sleep(300);
await typeText(' /'); await sleep(300);
c = JSON.parse(await caret()); m = JSON.parse(await menu() || 'null');
check('near the bottom it opens just above the caret', m && (m.side === 'above' ? Math.abs(m.bottom - c.top) < 12 : Math.abs(m.top - c.bottom) < 12) && m.top > 20, { c, m });
await press('Escape');
// 6. the new commands: center one line, then clear its formatting
await put('<p>first</p><p><strong>second</strong></p>', 'second');
await typeText(' /center'); await sleep(200); await press('Enter'); await sleep(200);
check('center changes only its line', await ev(`[...${PM}.querySelectorAll('p')].map(p=>p.style.textAlign||'-').join(',')`) === '-,center', await ev(`${PM}.innerHTML`));
await typeText(' /clear'); await sleep(200); await press('Enter'); await sleep(200);
check('clear formatting removes bold and alignment', await ev(`!${PM}.querySelector('strong') && ![...${PM}.querySelectorAll('p')].some(p=>p.style.textAlign==='center')`), await ev(`${PM}.innerHTML`));
await ev(`${PM}.editor.commands.setContent('<p></p>')`);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
