// The Christmas settings section: every part has its own control and a change applies at once (less snow, no tree, Santa never).
// Uses the real Settings page. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
await ev(`(()=>{const b=document.querySelector('nav.rail button[aria-label="Settings"], button[aria-label="Settings"]');b&&b.click();return !!b})()`); await sleep(1200);
await ev(`(()=>{const b=[...document.querySelectorAll('button, [role=tab], a')].find(e=>/^Preferences$/.test(e.textContent.trim()));b&&b.click();return !!b})()`); await sleep(1000);
const rows = await ev(`[...document.querySelectorAll('[id^="xmas"], [data-id^="xmas"], .sx-row')].map(r=>(r.querySelector('h4,b,.sx-row-title,strong')||r).textContent.trim().split('\\n')[0]).filter(t=>/Christmas mode|Snow|String lights|Christmas tree|Santa|Christmas visitors|Daily gift/.test(t)).join('|')`);
check('one row for each part', ['Christmas mode', 'Snow', 'String lights', 'Christmas tree', 'Santa', 'Christmas visitors', 'Daily gift'].every((t) => rows.includes(t)), rows);
const layers = () => ev(`document.querySelectorAll('.xm-snow .xm-sl').length`);
const crystals = () => ev(`document.querySelectorAll('.xm-cr').length`);
check('full snow: three layers', (await layers()) === 3, await layers());
check('full snow: crystals near the eye', (await crystals()) === 11, await crystals());
const seg = (rowText, label) => ev(`(()=>{const row=[...document.querySelectorAll('.sx-row, [class*=sx-row]')].find(r=>r.textContent.includes(${JSON.stringify(rowText)})&&r.querySelector('[role=radio], button'));if(!row)return 'no row';const b=[...row.querySelectorAll('[role=radio], button')].find(e=>e.textContent.trim()===${JSON.stringify(label)});if(!b)return 'no option';b.click();return 'ok'})()`);
console.log('snow light', await seg('Light snow keeps', 'Light')); await sleep(700);
check('light snow: two layers, at once', (await layers()) === 2, await layers());
check('light snow: no crystals', (await crystals()) === 0, await crystals());
const tree = () => ev(`!!document.querySelector('.xm-tree')`);
check('the tree is there', await tree(), null);
console.log('tree off', await ev(`(()=>{const row=[...document.querySelectorAll('.sx-row, [class*=sx-row]')].find(r=>r.textContent.includes('decorated fir'));const s=row&&row.querySelector('[role=switch], input[type=checkbox], button');if(!s)return 'none';s.click();return 'ok'})()`)); await sleep(700);
check('tree off: gone at once', !(await tree()), null);
const sel = await ev(`(()=>{const row=[...document.querySelectorAll('.sx-row, [class*=sx-row]')].find(r=>r.textContent.includes('first touch of a flight'));const s=row&&row.querySelector('select');if(!s)return 'none';const set=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;set.call(s,'never');s.dispatchEvent(new Event('change',{bubbles:true}));return 'ok'})()`);
console.log('santa never', sel); await sleep(700);
check('Santa never: no flight is due', await ev(`(()=>{const st=prodiXmasEngine32.current&&prodiXmasEngine32.current.state();return !!st && st.santaDue <= 0})()`), await ev(`JSON.stringify(prodiXmasEngine32.current&&prodiXmasEngine32.current.state())`));
const saved = await ev(`(async()=>{await new Promise(r=>setTimeout(r,1300));const d=await prodiBridge.load();const s=(d.document||d).settings;return JSON.stringify([s.xmasSnow32,s.xmasTree32,s.xmasSantaEvery32])})()`);
check('saved', saved === '["light",false,"never"]', saved);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
