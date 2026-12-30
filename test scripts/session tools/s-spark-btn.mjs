// Spark has its own button in the title bar: it opens Spark beside the page and closes it again, the "..." menu of a page has no Spark entry,
// and with the panel open Home and Today leave room for it (no agenda under or over the panel). Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { click } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const rail = (n) => ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(n)});e&&e.click();return !!e})()`);
const side = (n) => ev(`(()=>{const e=[...document.querySelectorAll('.sidebar button, .sidebar a, nav button, nav a')].find(b=>b.textContent.trim()===${JSON.stringify(n)});e&&e.click();return !!e})()`);
await rail('Home'); await sleep(900);
check('one Spark button in the title bar', await ev(`document.querySelectorAll('.tb-right .tb-spark').length === 1 && document.querySelector('.tb-spark').getAttribute('aria-label') === 'Spark'`), await ev(`document.querySelectorAll('.tb-spark').length`));
check('no panel until it is pressed', await ev(`!document.querySelector('.sp-dock') && !document.body.classList.contains('sp-docked')`), null);
await ev(`document.querySelector('.view-menu-body, [aria-label="View options"]') && 0`); await click('[aria-label="View options"]'); await sleep(400);
check('the "..." menu has no Spark entry', await ev(`[...document.querySelectorAll('.view-menu button')].length > 0 && ![...document.querySelectorAll('.view-menu button')].some(b => b.textContent.trim() === 'Spark')`), await ev(`[...document.querySelectorAll('.view-menu button')].map(b=>b.textContent.trim()).join('|')`));
await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await click('.tb-spark'); await sleep(900);
check('it opens Spark beside the page', await ev(`!!document.querySelector('.sp-dock') && document.body.classList.contains('sp-docked')`), null);
check('the button says Close Spark and is pressed', await ev(`document.querySelector('.tb-spark').getAttribute('aria-label') === 'Close Spark' && document.querySelector('.tb-spark').getAttribute('aria-pressed') === 'true'`), null);
check('Home leaves room for the panel', await ev(`(() => { const sc = document.querySelector('.hm-scroll'); const dock = document.querySelector('.sp-dock').getBoundingClientRect(); const grid = document.querySelector('.hm-grid').getBoundingClientRect(); return !!sc && grid.right <= dock.left + 1; })()`), await ev(`JSON.stringify([document.querySelector('.hm-grid').getBoundingClientRect().right, document.querySelector('.sp-dock').getBoundingClientRect().left])`));
check('Home agenda goes under the list, not beside it', await ev(`document.querySelector('.hm-agenda').getBoundingClientRect().top > document.querySelector('.hm-grid').getBoundingClientRect().top + 200`), null);
await side('Today'); await sleep(900);
check('Today: no fixed agenda over the panel', await ev(`(() => { const a = document.querySelector('.s31-agenda'); return !a || getComputedStyle(a).display === 'none'; })()`), null);
await click('.tb-spark'); await sleep(900);
check('the same button closes it', await ev(`!document.querySelector('.sp-dock') && !document.body.classList.contains('sp-docked') && document.querySelector('.tb-spark').getAttribute('aria-label') === 'Spark'`), null);
check('Today: the agenda is back beside the list', await ev(`(() => { const a = document.querySelector('.s31-agenda'); return !!a && getComputedStyle(a).display !== 'none'; })()`), null);
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close(); process.exit(bad ? 1 : 0);
