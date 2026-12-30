// Tabs come back after quitting, Chrome style: run "node s-restore.mjs set" on a fresh profile, restart the same profile with
// up-min.sh, then "node s-restore.mjs check". The same tabs, in the same order, on the same pages, with the same one active. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const rail = (name) => ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')===${JSON.stringify(name)});e&&e.click();return !!e})()`);
const labels = () => ev(`[...document.querySelectorAll('.s31-tab .s31-tab-name')].map(e=>e.textContent).join(',')`);
const active = () => ev(`(document.querySelector('.s31-tab.on .s31-tab-name')||{}).textContent`);
const page = () => ev(`(document.querySelector('main h1#viewTitle, main h1')||{}).textContent`);
if (process.argv[2] === 'set') {
  await sleep(2500);
  await rail('Scratchbook'); await sleep(1500);
  await ev(`document.querySelector('.s31-tab-new').click()`); await sleep(1200);
  await rail('Statistics'); await sleep(1800);
  await ev(`document.querySelector('.s31-tab-new').click()`); await sleep(1200);
  await rail('Home'); await sleep(1800);
  // back to the Statistics tab, which stays active
  await ev(`[...document.querySelectorAll('button.s31-tab-main')][1].click()`); await sleep(2500);
  console.log('set', await labels(), '| active', await active(), '| page', await page());
} else {
  await sleep(3500);
  const l = await labels();
  check('three tabs, same order', l === 'Scratchbook,Statistics,Home', l);
  check('the same tab is active', (await active()) === 'Statistics', await active());
  check('and shows its page', (await page()) === 'Statistics', await page());
  await ev(`[...document.querySelectorAll('button.s31-tab-main')][0].click()`); await sleep(1800);
  check('the first tab still opens its page', (await page()) === 'Scratchbook', await page());
}
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
