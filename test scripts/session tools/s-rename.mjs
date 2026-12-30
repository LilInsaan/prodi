// Scratchbook page tabs: the protocol for naming and renaming. Run on a throwaway profile (up-min.sh), never the real data.
// Every step checks two things: what the strip shows (the DOM) and what was saved (settings.scratchTabs).
import { ev, send, sleep, close } from './drive.mjs';
import { click, dblclick, rightclick, typeText, press, rectOf, focusEmulation, selectAll } from './input.mjs';
// Routes apply at once (no view transition), so the first click lands on the Scratchbook and not on the page it is leaving.
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await focusEmulation(true);
let bad = 0;
const check = (name, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const names = async () => JSON.parse(await ev(`JSON.stringify((window.prodiBridge && 0) || [...document.querySelectorAll('.sb2-name')].map(n => n.textContent))`));
const saved = async () => { await sleep(900); return JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); const t = ((d.document || d).settings || {}).scratchTabs || []; return JSON.stringify(t.map((x) => x.name)); })()`)); };
const inputOpen = async () => !!(await rectOf('.sb2-input'));
const LONG = 'Quarterly planning notes for the whole Acme team and the launch checklist';

await click('nav.rail [aria-label="Scratchbook"]'); await sleep(600);
check('scratchbook open', !!(await rectOf('.sb2-tabs')), null);

// 1. a new page opens its name box, a long name is kept whole
await click('.sb2-icon[aria-label="New page"]'); await sleep(300);
check('new page opens the name box', await inputOpen(), null);
check('name box has focus', await ev('document.activeElement && document.activeElement.classList.contains("sb2-input")'), null);
await typeText(LONG); await press('Enter'); await sleep(300);
let s = await saved(); check('long name saved whole', s[s.length - 1] === LONG, s);
let n = await names(); check('long name shown in full (not cut by an ellipsis)', await ev(`(() => { const e = [...document.querySelectorAll('.sb2-name')].pop(); return e.scrollWidth <= e.clientWidth + 1; })()`), n);

// 2. double click renames and the box stays open until Enter
const last = (await names()).length - 1;
await dblclick('.sb2-name', last); await sleep(500);
check('double click opens the name box and keeps it open', await inputOpen(), null);
await selectAll(); await typeText('Renamed by double click'); await press('Enter'); await sleep(300);
s = await saved(); check('double click rename saved', s[s.length - 1] === 'Renamed by double click', s);

// 3. context menu > Rename
await rightclick('.sb2-tab', last); await sleep(300);
const items = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.sb2-menu button')].map(b => b.textContent))`));
const at = items.findIndex((t) => /^Rename/.test(t));
check('menu has Rename', at >= 0, items);
await click('.sb2-menu button', at); await sleep(500);
check('Rename from the menu opens the name box and keeps it open', await inputOpen(), null);
await selectAll(); await typeText('Renamed from menu'); await press('Enter'); await sleep(300);
s = await saved(); check('menu rename saved', s[s.length - 1] === 'Renamed from menu', s);

// 4. clicking away commits, Escape cancels
await dblclick('.sb2-name', last); await sleep(400);
await selectAll(); await typeText('Committed by click away');
await click('.sheet-header h1'); await sleep(300);
s = await saved(); check('click away commits', s[s.length - 1] === 'Committed by click away', s);
await dblclick('.sb2-name', last); await sleep(400);
await selectAll(); await typeText('Should not stick'); await press('Escape'); await sleep(300);
s = await saved(); check('Escape cancels', s[s.length - 1] === 'Committed by click away', s);

// 5. renaming a page that is not the open one
await click('.sb2-name', 0); await sleep(400);
await dblclick('.sb2-name', last); await sleep(500);
check('rename of another page opens its box', await inputOpen(), null);
await selectAll(); await typeText('Other page'); await press('Enter'); await sleep(300);
s = await saved(); check('rename of another page saved', s[s.length - 1] === 'Other page', s);

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
