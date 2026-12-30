// The main color: black for a new user, picked from a swatch, the color window or a hex code in Settings, followed by the main buttons
// with readable letters, and kept. Fresh profile. `kept <hex>` only checks the color after a restart. OUT=<folder> saves pictures. Ends ALL OK.
import fs from 'node:fs';
import { ev, send, sleep, close } from './drive.mjs';
import { click, focusEmulation, press, typeText, selectAll } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const shot = async (n) => { if (!process.env.OUT) return; const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.OUT + '/' + n + '.png', Buffer.from(r.result.data, 'base64')); };
const v = (n) => ev(`getComputedStyle(document.documentElement).getPropertyValue('${n}').trim()`);
const rail = async (l) => { await ev(`[...document.querySelectorAll('.rail-item')].find(b=>b.getAttribute('aria-label')==='${l}').click()`); await sleep(1000); };
const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await focusEmulation();
await ev(`[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Turn off')?.click()`);
if (process.argv[2] === 'kept') { check('kept after a restart', await v('--accent') === process.argv[3], await v('--accent')); }
else {
  check('black by default', await v('--accent') === '#000000' && await v('--btn') === '#000000', await v('--accent'));
  await rail('Agents'); await shot('black');
  const button = () => ev(`(()=>{const c=getComputedStyle(document.querySelector('.tb-primary'));return c.color+'|'+c.backgroundImage+'|'+c.boxShadow})()`);
  let b = await button(); check('the button is black with white letters', b.startsWith('rgb(255, 255, 255)') && b.includes('rgb(0, 0, 0) 30%'), b);
  await rail('Settings'); await ev(`document.querySelector('[data-sx-page="Preferences"]').click()`); await sleep(900);
  check('the row is in Preferences', await ev(`document.querySelectorAll('.mc-swatch').length`) === 7 && await ev(`document.querySelector('.mc-swatch.on').title`) === 'Black', await ev(`document.querySelectorAll('.mc-swatch').length`));
  await ev(`document.querySelector('.mc-row').scrollIntoView({block:'center'})`); await sleep(300); await shot('settings');
  const hex = async (t) => { await click('.mc-hex'); await selectAll(); await typeText(t); await press('Enter'); await sleep(350); };
  for (const [typed, want] of [['#e11d48', '#E11D48'], ['fc0', '#FFCC00'], ['1a73be', '#1A73BE'], ['#777777', '#777777'], ['#ffffff', '#FFFFFF']]) {
    await hex(typed); const got = await v('--accent'), ink = await v('--btn-ink'), lift = +(await v('--btn-lift')).match(/([\d.]+)\)$/)[1];
    const r = ratio(rgb(want), rgb(ink)), h = ratio(rgb(want).map((x) => Math.round(x + (255 - x) * lift)), rgb(ink));
    check(`hex ${typed}: letters ${ink}, ${r.toFixed(1)} to 1, hover ${h.toFixed(1)}`, got === want && r >= 4.5 && h >= 4.5, got);
  }
  await hex('zzz'); check('a wrong code says so and changes nothing', await v('--accent') === '#FFFFFF' && await ev(`!!document.querySelector('.mc-bad')`), await v('--accent')); await shot('wrong');
  await ev(`(()=>{const e=document.querySelector('.mc-well');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'#0e6e73');e.dispatchEvent(new Event('input',{bubbles:true}))})()`); await sleep(500);
  check('the color window works', await v('--accent') === '#0E6E73' && !await ev(`!!document.querySelector('.mc-bad')`), await v('--accent'));
  await click('.mc-swatch', 0); await sleep(400); check('a swatch works', await v('--accent') === '#000000', await v('--accent'));
  await hex('#e11d48'); await shot('picked'); await press('Escape'); await sleep(900);
  // Everything follows: the same shade on every page and in Settings, Christmas or not, and every filled button and icon.
  await rail('Settings'); await ev(`document.querySelector('[data-sx-page="Preferences"]').click()`); await sleep(700);
  await ev(`document.querySelector('.zh-choice[data-head="none"]').click()`); await sleep(500);
  const shade = (sel) => ev(`(()=>{const e=document.querySelector('${sel}');const c=getComputedStyle(e,'::before'),m=getComputedStyle(e);return c.backgroundImage+c.height+c.opacity+c.filter+(e.matches('main')?m.backgroundImage:'none')})()`);
  for (const dark of [false, true]) {
    await ev(`document.body.classList.toggle('theme-dark',${dark})`); const theme = dark ? 'dark' : 'light';
    await rail('Settings'); const want = await shade('.settings-window .sx-scroll'); check(theme + ': Settings has the shade', /0\.88|0\.[89]\d+|srgb/.test(want) && want.endsWith('none'), want);
    for (const page of ['Home', 'Scratchbook', 'Statistics', 'CRM']) for (const xmas of [true, false]) {
      await rail(page); await ev(`document.body.classList.toggle('season-xmas',${xmas})`); const got = await shade('.layout > main.sheet');
      check(theme + ': ' + page + (xmas ? ' at Christmas' : '') + ' has the same shade', got === want, got);
    }
    await rail('Home'); const fill = await ev(`(()=>{const p=document.querySelector('.prodi-app');return getComputedStyle(p).getPropertyValue('--btn').trim()})()`);
    const seen = await ev(`JSON.stringify([getComputedStyle(document.querySelector('.hm-wrap')).backgroundColor,getComputedStyle(document.querySelector('.sidebar .view-icon svg')).color,getComputedStyle(document.querySelector('.sidebar .category-icon svg')).color])`);
    check(theme + ': Wrap up and sidebar icons take it', JSON.parse(seen).every((c) => c === 'rgb(' + rgb(fill).join(', ') + ')'), [fill, seen]);
  }
  await ev(`document.body.classList.remove('theme-dark')`);
  await rail('Agents'); await shot('red'); b = await button(); check('the button follows', b.includes('rgb(225, 29, 72) 30%'), b);
}
console.log(bad ? bad + ' FAILED' : 'ALL OK'); close();
