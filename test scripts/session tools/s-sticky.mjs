// Scratchbook: the name and the page tabs stay in view on a long page, the text toolbar sticks right under the tabs without covering
// them, and the active tab's outline is not clipped on the left. Ends ALL OK. SHOT=<file> also saves a picture (use with web-up.sh).
import { ev, send, close, sleep, shot } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200);
const PM = `document.querySelector('.scratch-sheet .ProseMirror')`;
await ev(`${PM}.editor.commands.setContent(${JSON.stringify(Array.from({ length: 120 }, (_, i) => '<p>line ' + i + ' of a long page</p>').join(''))})`); await sleep(300);
const box = (sel) => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return {top:Math.round(b.top),bottom:Math.round(b.bottom),left:b.left,right:b.right}})()`;
const read = async () => JSON.parse(await ev(`JSON.stringify({title:${box('.sb2-sheet h1#viewTitle')},bar:${box('.sb2-sheet .sb2-bar')},tool:${box('.sb2-sheet .rich-top')},sheet:${box('.sb2-sheet .scratch-sheet')}})`));
const before = await read();
await ev(`(()=>{const s=document.querySelector('.sb2-sheet .rich-body');s.scrollTop=1500;s.dispatchEvent(new Event('scroll'));return 1})()`); await sleep(300);
await ev(`document.querySelector('.sb2-sheet .rich-body').scrollTop=1520`); await sleep(300);
const after = await read();
check('the name stays in view', after.title && after.title.top >= after.sheet.top && after.title.top <= before.title.top + 2, { before: before.title, after: after.title });
check('the tabs stay in view', after.bar && Math.abs(after.bar.top - before.bar.top) <= 24 && after.bar.top > after.title.bottom - 1, { before: before.bar, after: after.bar });
check('the toolbar sticks under the tabs', after.tool && after.tool.top >= after.bar.bottom && after.tool.top - after.bar.bottom <= 24 && Math.abs(after.tool.top - before.tool.top) <= 1, { bar: after.bar, tool: after.tool, before: before.tool });
const hidden = await ev(`(()=>{const bar=document.querySelector('.sb2-sheet .sb2-bar').getBoundingClientRect();const x=bar.left+200,y=bar.top+bar.height/2;const e=document.elementFromPoint(x,y);return !!(e&&e.closest('.sb2-bar'))})()`);
check('nothing paints over the tab bar', hidden, null);
if (process.env.SHOT) await shot(process.env.SHOT);
const clip = JSON.parse(await ev(`(()=>{const strip=document.querySelector('.sb2-tabs');strip.scrollLeft=0;const s=strip.getBoundingClientRect();const t=document.querySelector('.sb2-tabs .sb2-tab').getBoundingClientRect();const cs=getComputedStyle(strip);return JSON.stringify({room:t.left-s.left-parseFloat(cs.borderLeftWidth), top:t.top-s.top})})()`));
check('the first tab has room for its outline and shadow', clip.room >= 3 && clip.top >= 3, clip);
await ev(`${PM}.editor.commands.setContent('<p></p>')`);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
