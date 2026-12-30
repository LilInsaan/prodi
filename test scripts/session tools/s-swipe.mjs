// Swipe back and forward (mod-swipe): a two-finger sideways swipe steps through the places visited, once per swipe; vertical scrolling and
// sideways-scrolling areas are left alone. Ends ALL OK.
import { ev, send, sleep, close } from './drive.mjs';
import { focusEmulation, press } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await focusEmulation(true);
const go = async (label) => { await ev(`(()=>{const b=[...document.querySelectorAll('nav.rail button, nav.rail a, .rail-item, .view-link')].find(e=>(e.getAttribute('aria-label')||e.textContent||'').trim().startsWith(${JSON.stringify(label)}));b&&b.click();return !!b})()`); await sleep(1700); };
const title = () => ev(`(document.querySelector('.s31-tab.on, .s31-tab[aria-selected=true], .prodi-titlebar [aria-selected=true]')||{}).textContent||''`);
const heading = () => ev(`(document.querySelector('.s31-tab-name')||{}).textContent||''`);
const wheel = async (dx, dy = 0, x = 900, y = 500, n = 6) => { for (let i = 0; i < n; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: dx, deltaY: dy }); await sleep(16); } await sleep(1600); };
await go('Home'); await go('Scratchbook'); await go('Statistics'); await sleep(1500);
const at = async () => ev(`(()=>{const a=document.querySelector('.rail-item.on, nav.rail .on, nav.rail [aria-current=page]');return a?(a.getAttribute('aria-label')||a.textContent||'').trim():''})()`);
const h0 = await heading(); check('on Statistics', /Statistics/.test(h0), h0);
await wheel(-40);                                   // fingers right: back
const h1 = await heading(); check('a swipe right goes back one place', /Scratchbook/.test(h1), h1);
await wheel(40);                                    // fingers left: forward
const h2 = await heading(); check('a swipe left goes forward one place', /Statistics/.test(h2), h2);
await wheel(-40, 0, 900, 500, 40);                  // a long swipe with momentum: one step only
const h3 = await heading(); check('one step per swipe, however long', /Scratchbook/.test(h3), h3);
await sleep(500);
await wheel(0, -60);                                // vertical scrolling does nothing
const h4 = await heading(); check('vertical scrolling does not navigate', h4 === h3, h4);
await wheel(-10);                                   // a small touch is not a swipe
const h5 = await heading(); check('a small sideways touch does not navigate', h5 === h3, h5);
// a sideways scroller keeps its swipe
await ev(`(()=>{const d=document.createElement('div');d.id='sw-test';d.style.cssText='position:fixed;left:300px;top:300px;width:300px;height:80px;overflow-x:auto;z-index:99999;background:#fff';d.innerHTML='<div style="width:1200px;height:60px"></div>';document.body.append(d);d.scrollLeft=100})()`);
await wheel(-40, 0, 400, 340);
check('a swipe over a sideways scroller scrolls it, not the page', (await heading()) === h3, await heading());
await ev(`document.getElementById('sw-test').remove()`);
// Settings is a place too: open it from Home, swipe back to Home, swipe forward to Settings, close it and swipe back to it
const inSettings = () => ev(`!!document.querySelector('.settings-window')`);
const wheelIn = (dx) => wheel(dx, 0, 700, 450);
await go('Home'); await sleep(1200); const home = await heading(); await go('Settings');
check('Settings is open', await inSettings());
await wheelIn(-40); check('a swipe right in Settings goes back to Home', !(await inSettings()) && (await heading()) === home, [await inSettings(), await heading()]);
await wheelIn(40); check('a swipe left on Home goes forward to Settings', await inSettings());
await press('Escape'); await sleep(900);
check('Settings closed', !(await inSettings()));
await wheelIn(-40); check('a swipe right after closing Settings opens it again', await inSettings());
await wheelIn(-40); check('and one more goes back to Home', !(await inSettings()) && (await heading()) === home, [await inSettings(), await heading()]);
await go('Settings'); await sleep(0);
await ev(`document.querySelector('.tb-nav button').click()`); await sleep(900); check('the Back arrow leaves Settings too', !(await inSettings()));
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
