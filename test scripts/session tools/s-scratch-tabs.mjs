import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
// a focused window, as in use: a minimized, unfocused one cannot focus the new page's name field, so naming would never finish
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const stored = async () => { await sleep(1300); return ev(`(async () => { const d = await prodiBridge.load(); return (d.document || d).settings.scratchActive || null; })()`); };
const active = async () => ev(`(document.querySelector('.sb2-tab.on .sb2-name')||{}).textContent || null`);
const rail = (name) => ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')===${JSON.stringify(name)});e&&e.click();return !!e})()`);
const page = async (last) => { const r = await ev(`(()=>{const t=[...document.querySelectorAll('.sb2-tab .sb2-name')];const b=t[${last ? 't.length-1' : '0'}];if(!b)return null;const q=b.getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]})()`); if (!r) return; for (const type of ['mouseMoved','mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r[0], y: r[1], button: 'left', clickCount: 1 }); };
const tabs = () => ev(`[...document.querySelectorAll('.s31-tab .s31-tab-main, button.s31-tab-main')].filter(b=>b.offsetParent).length`);
const tabClick = (i) => ev(`(()=>{const b=[...document.querySelectorAll('button.s31-tab-main')].filter(b=>b.offsetParent)[${i}];b&&b.click();return !!b})()`);
// a new profile saves itself several times in its first seconds; wait until that settles, or page switches get overwritten
for (let last = 0, still = 0; still < 4; ) { const u = await ev(`(async () => { const d = await prodiBridge.load(); return (d.document || d).updatedAt; })()`); still = u === last ? still + 1 : 0; last = u; await sleep(500); }
await rail('Scratchbook'); await sleep(800);
// two pages: the first and a new one
await ev(`(()=>{const b=document.querySelector('.sb2-bar button[aria-label="New page"], button[aria-label="New page"]');b&&b.click();return !!b})()`); await sleep(800);
await ev(`document.activeElement && document.activeElement.blur(); 1`); await sleep(300);
const pages = await ev(`[...document.querySelectorAll('.sb2-tab')].length`);
check('two pages', pages >= 2, pages);
// open the first page in tab A, then the new one
await page(false); await sleep(500);
const first = await active();
await page(true); await sleep(500);
const second = await active(); const secondId = await stored();
check('pages differ', first !== second, [first, second]);
// tab B: open it, put the Scratchbook on the first page there, then leave it on Home
const n0 = await tabs();
await ev(`(()=>{const b=document.querySelector('.s31-tab-new');b&&b.click();return !!b})()`); await sleep(1200);
check('a second title bar tab', (await tabs()) === n0 + 1, await tabs());
await rail('Scratchbook'); await sleep(700);
await page(false); await sleep(500);
await rail('Home'); await sleep(2600);
// back in tab A, open the second page again
await tabClick(0); await sleep(1800);
await page(true); await sleep(2600);
check('tab A shows the second page', (await active()) === second, await active());
// to tab B (on Home): the open Scratchbook page must not change
await tabClick(1); await sleep(1800);
check('switching to a Home tab keeps the Scratchbook page', (await stored()) === secondId, [await stored(), secondId]);
await rail('Scratchbook'); await sleep(800);
check('opening the Scratchbook there shows the last page', (await active()) === second, await active());
await rail('Home'); await sleep(2600);
await tabClick(0); await sleep(1800);
check('back to tab A: still the second page', (await active()) === second, await active());
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
