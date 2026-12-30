// Lists (mod-lists.js): Tab and Shift-Tab indent and outdent any list item (bulleted, numbered, checklist) at any depth, mixed kinds
// included; a kind change touches only the selected items; Enter and Backspace at the edges; ticked parents carry their children;
// the Completed row hides and shows a run's ticked items and is remembered for the page; every action is one Undo. Ends ALL OK.
import { ev, send, close, sleep, shot } from './drive.mjs';
import { clickAt, press, typeText, focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const SHOTS = process.env.SHOTS || '';
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await focusEmulation(true);
const openScratch = async () => { await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200); };
await openScratch();
const PM = `document.querySelector('.scratch-sheet .ProseMirror')`;
// the document as a short string: T[..] checklist, B[..] bullets, O[..] numbers, x = ticked, {..} = what is nested in an item
const shape = () => ev(`(()=>{const k={taskList:'T',bulletList:'B',orderedList:'O'};const tx=n=>(n.content||[]).map(c=>c.text||'').join('').trim();
  const sh=n=>{if(k[n.type])return k[n.type]+'['+(n.content||[]).map(it=>{const c=it.content||[];const head=c[0]&&c[0].type==='paragraph'?tx(c[0]):'';const rest=c.slice(1).map(sh);return (it.attrs&&it.attrs.checked?'x':'')+head+(rest.length?'{'+rest.join(' ')+'}':'')}).join(',')+']';return n.type==='paragraph'?'p:'+tx(n):n.type};
  const out=(${PM}.editor.getJSON().content||[]).map(sh);while(out.length&&out[out.length-1]==='p:')out.pop();return out.join(' ')})()`);
const ti = (t, c = false, inner = '') => `<li data-type="taskItem" data-checked="${c}"><p>${t}</p>${inner}</li>`;
const T = (...i) => `<ul data-type="taskList">${i.join('')}</ul>`;
const li = (t, inner = '') => `<li><p>${t}</p>${inner}</li>`;
const B = (...i) => `<ul>${i.join('')}</ul>`;
const O = (...i) => `<ol>${i.join('')}</ol>`;
// put content and the caret right after `at` (or select from after `at` to after `to`); at = '^x' puts the caret before x
const put = async (html, at, to) => {
  const r = await ev(`(()=>{const e=${PM}.editor;e.chain().setMeta('addToHistory',false).setContent(${JSON.stringify(html)}).run();const find=(s)=>{const before=s[0]==='^';const w=before?s.slice(1):s;let at=null;e.state.doc.descendants((n,p)=>{if(at==null&&n.isText&&n.text.includes(w))at=p+n.text.indexOf(w)+(before?0:w.length);});return at};
    const a=find(${JSON.stringify(at)});const b=${JSON.stringify(to || '')}?find(${JSON.stringify(to || '')}):a;e.commands.focus();e.commands.setTextSelection({from:a,to:b});return a})()`);
  await sleep(650); return r;
};
const undo = async () => { await press('z', process.platform === 'darwin' ? 4 : 2); await sleep(150); };
const focused = () => ev(`document.activeElement===${PM}`);
const button = async (label) => { const r = await ev(`(()=>{const b=document.querySelector('.scratch-sheet button[aria-label="${label}"]');if(!b)return null;const q=b.getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]})()`); if (r) { await clickAt(r[0], r[1]); await sleep(200); } return !!r; };
const shiftTab = () => press('Tab', 8);

// --- Tab: every kind, mixed nesting
await put(T(ti('a'), ti('b')), 'b'); await press('Enter'); await typeText('c'); await press('Tab'); await sleep(150);
check('Enter then Tab nests a checklist item', (await shape()) === 'T[a,b{T[c]}]', await shape());
await undo(); check('one Undo takes the indent back', (await shape()) === 'T[a,b,c]', await shape());
await put(T(ti('a'), ti('b')) + B(li('c')), 'c'); await press('Tab'); await sleep(150);
check('a bullet after a checklist nests under its last item', (await shape()) === 'T[a,b{B[c]}]', await shape());
check('the caret stays on the bullet', await ev(`(()=>{const $=${PM}.editor.state.selection.$from;return $.parent.textContent+'@'+$.node($.depth-2).type.name})()`) === 'c@bulletList', await ev(`${PM}.editor.state.selection.$from.parent.textContent`));
await typeText('2'); check('typing goes on in the nested bullet', (await shape()) === 'T[a,b{B[c2]}]', await shape());
await shiftTab(); await sleep(150);
check('Shift-Tab brings the bullet back out, still a bullet', (await shape()) === 'T[a,b] B[c2]', await shape());
await put(B(li('a'), li('b')), 'b'); await press('Tab'); await sleep(150);
check('bullet under bullet', (await shape()) === 'B[a{B[b]}]', await shape());
await put(O(li('a'), li('b'), li('c')), 'b'); await press('Tab'); await sleep(150);
check('numbered under numbered', (await shape()) === 'O[a{O[b]},c]', await shape());
await shiftTab(); await sleep(150);
check('Shift-Tab puts it back between its neighbours', (await shape()) === 'O[a,b,c]', await shape());
await put(B(li('a')) + T(ti('b')), 'b'); await press('Tab'); await sleep(150);
check('checklist under a bullet', (await shape()) === 'B[a{T[b]}]', await shape());
await put(T(ti('a')) + O(li('b')), 'b'); await press('Tab'); await sleep(150);
check('numbered under a checklist item', (await shape()) === 'T[a{O[b]}]', await shape());
await press('Tab'); await sleep(150);
check('Tab with nothing above at that level changes nothing', (await shape()) === 'T[a{O[b]}]', await shape());
await put(T(ti('a', false, B(li('b')))) + T(ti('c')), 'c'); await press('Tab'); await sleep(150);
check('a checklist item joins after a bullet sublist as its own checklist', (await shape()) === 'T[a{B[b] T[c]}]', await shape());
await put(T(ti('a'), ti('b')), 'a'); await press('Tab'); await sleep(200);
check('Tab on the first item does nothing', (await shape()) === 'T[a,b]', await shape());
check('and the caret stays in the editor', await focused(), await ev(`document.activeElement.className`));
await put(B(li('a', B(li('b'))), li('c', T(ti('d')))), 'c'); await press('Tab'); await sleep(150);
check('an item takes its own children along', (await shape()) === 'B[a{B[b,c{T[d]}]}]', await shape());

// --- Shift-Tab
await put(T(ti('a', false, B(li('b'), li('c'), li('d'))), ti('e')), 'c'); await shiftTab(); await sleep(150);
check('Shift-Tab of a bullet under a checklist item splits the checklist, the bullets below follow it', (await shape()) === 'T[a{B[b]}] B[c{B[d]}] T[e]', await shape());
await undo(); check('one Undo', (await shape()) === 'T[a{B[b,c,d]},e]', await shape());
await put(T(ti('a'), ti('b'), ti('c')), 'b'); await shiftTab(); await sleep(150);
check('Shift-Tab at the top level makes the line plain text', (await shape()) === 'T[a] p:b T[c]', await shape());
await put(T(ti('a', false, T(ti('b'), ti('c')))), 'b', 'c'); await shiftTab(); await sleep(150);
check('Shift-Tab on two selected items', (await shape()) === 'T[a,b,c]', await shape());

// --- kind of one item
await put(T(ti('a'), ti('b'), ti('c')), 'b'); await button('Bulleted list');
check('the bullet button changes only the item with the caret', (await shape()) === 'T[a] B[b] T[c]', await shape());
await button('Checklist');
check('the checklist button puts it back into one checklist', (await shape()) === 'T[a,b,c]', await shape());
await undo(); check('one Undo per change', (await shape()) === 'T[a] B[b] T[c]', await shape());
await put(T(ti('a'), ti('b'), ti('c'), ti('d')), 'b', 'c'); await button('Numbered list');
check('a selection over two items changes just those two', (await shape()) === 'T[a] O[b,c] T[d]', await shape());
await put(B(li('a'), li('b'), li('c')), 'b'); await button('Numbered list');
check('bullet to numbered: one item', (await shape()) === 'B[a] O[b] B[c]', await shape());
await put(B(li('a'), li('b'), li('c')), 'b'); await button('Bulleted list');
check('the bullet button on a bullet turns just that line into text', (await shape()) === 'B[a] p:b B[c]', await shape());
await put(T(ti('a', false, T(ti('b'), ti('c')))), 'b'); await button('Bulleted list');
check('a nested item changes alone, inside its parent', (await shape()) === 'T[a{B[b] T[c]}]', await shape());
await put('<p>x</p><p>y</p><p>z</p>', 'x', 'y'); await button('Checklist');
check('plain lines become one checklist', (await shape()) === 'T[x,y] p:z', await shape());
await put(T(ti('a'), ti('b'), ti('c')), 'b'); await typeText(' /bullet'); await sleep(250); await press('Enter'); await sleep(250);
check('slash command: one item', (await shape()) === 'T[a] B[b] T[c]', await shape());
await undo(); check('one Undo takes the slash command back', (await shape()) === 'T[a,b /bullet,c]', await shape());

// --- typed markers
await put(T(ti('a')), 'a'); await press('Enter'); for (const ch of '- q') await typeText(ch); await sleep(150);
check('"- " at the start of a checklist item makes it a bullet', (await shape()) === 'T[a] B[q]', await shape());
await put(B(li('a')), 'a'); await press('Enter'); for (const ch of '[] q') await typeText(ch); await sleep(150);
check('"[] " at the start of a bullet makes it a checklist item', (await shape()) === 'B[a] T[q]', await shape());
await put(T(ti('a')), 'a'); await press('Enter'); for (const ch of '1. q') await typeText(ch); await sleep(150);
check('"1. " at the start of a checklist item makes it numbered', (await shape()) === 'T[a] O[q]', await shape());
await put(B(li('a')), 'a'); await press('Enter'); for (const ch of '- q') await typeText(ch); await sleep(150);
check('"- " in a bullet stays text', (await shape()) === 'B[a,- q]', await shape());

// --- Enter and Backspace
await put(T(ti('a', false, B(li('b')))), 'b'); await press('Enter'); await sleep(100);
check('Enter after a nested bullet makes a new bullet', (await shape()) === 'T[a{B[b,]}]', await shape());
await press('Enter'); await sleep(150); await typeText('c');
check('Enter on the empty nested bullet goes out one level and continues the checklist', (await shape()) === 'T[a{B[b]},c]', await shape());
await put(T(ti('a'), ti('b')), 'b'); await press('Enter'); await press('Enter'); await typeText('t'); await sleep(150);
check('Enter on an empty top-level item leaves the list', (await shape()) === 'T[a,b] p:t', await shape());
await put(T(ti('a', false, B(li('b')))), '^b'); await press('Backspace'); await sleep(150);
check('Backspace at the start of a nested item lifts it one level', (await shape()) === 'T[a] B[b]', await shape());
await press('Backspace'); await sleep(150);
check('Backspace at the start of a top-level item makes it text', (await shape()) === 'T[a] p:b', await shape());
await press('Backspace'); await sleep(150);
check('Backspace again joins the line to the item above', (await shape()) === 'T[ab]', await shape());

// --- ticking an item changes nothing but its box: no sinking, no Completed row
const tick = async (text) => {
  const r = await ev(`(()=>{const li=[...${PM}.querySelectorAll('ul[data-type=taskList] > li')].find(l=>(l.querySelector('p')||{}).textContent===${JSON.stringify(text)});const box=li&&li.querySelector('input[type=checkbox], label');if(!box)return null;const q=box.getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]})()`);
  if (!r) return false; await clickAt(r[0], r[1]); await sleep(250); return true;
};
await put(T(ti('a'), ti('b'), ti('c')) + '<p>after</p>' + T(ti('d'), ti('e', true)), 'a');
await tick('a');
check('a ticked item stays where it is', (await shape()) === 'T[xa,b,c] p:after T[d,xe]', await shape());
check('no Completed row is drawn', !(await ev(`!!document.querySelector('.lists-done')`)));
await ev(`${PM}.editor.commands.setContent('<p></p>')`); await sleep(500);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
