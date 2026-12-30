// About: the credit block in Settings, About Prodi. English and Arabic, light and dark; the link opens exactly the LinkedIn address.
import { ev, shot, close, sleep, send } from './drive.mjs';
import { press, typeText } from './input.mjs';
import { readFileSync } from 'node:fs';
const out = process.env.OUT || (process.env.TMPDIR||'/tmp')+'/prodi-about/';
(await import('node:fs')).mkdirSync(out, { recursive: true });
let bad = 0;
const ok = (name, cond, extra = '') => { console.log(cond ? 'ok  ' : 'FAIL', name, extra); if (!cond) bad++; };
const LINKEDIN = 'https://www.linkedin.com/in/adamsliprofile/';
// Settings come from the saved document, then the page reloads (the page keeps no global handles to its settings code).
const prefs = async (lang, theme) => { await ev(`(async()=>{const d=await window.prodiBridge.load();const doc=d.document||d;doc.settings.language='${lang}';doc.settings.theme='${theme}';await window.prodiBridge.save(doc)})()`); await send('Page.reload'); await sleep(4500); };
const text = () => ev(`document.querySelector('.sx-scroll')?.innerText || ''`);
// The app menu's About Prodi sends the command app.about; the command palette runs the same command.
const openAbout = async (word = 'About Prodi') => { await press('k', 2); await sleep(500); await typeText(word); await sleep(500); await press('Enter'); await sleep(1100); };
await prefs('en', 'light');
await openAbout();
ok('menu command opens About page', /About Prodi/.test(await ev(`document.querySelector('.sx-win')?.innerText || ''`)) && /Made with/.test(await text()));
let t = await text();
const version = await ev(`window.prodiBridge.version`);
ok('version shown from the app', !!version && t.includes('Version ' + version) , version);
ok('one credit line', /Made with ❤️ by\s+Adam AlMajd/.test(t) && /Part of Lil Insaan Initiative/.test(t));
ok('no separate love or licence rows', !(await ev(`!!document.querySelector('[data-sx=about-love],[data-sx=about-licence]')`)));
ok('no github row while the constant is empty', !(await ev(`!!document.querySelector('[data-sx=about-source]')`)));
ok('link href exact', await ev(`document.querySelector('[data-sx=about-maker] a.ab-link')?.getAttribute('href')`) === LINKEDIN);
await shot(out + 'en-light.png');

// Clicking the link: stub the opener in the test only, restore afterwards.
const click = await ev(`(()=>{ const calls=[]; const orig=window.open; window.open=(...a)=>{calls.push(a); return null;};
  const url0=location.href; document.querySelector('[data-sx=about-maker] a.ab-link').click();
  window.open=orig; return {calls, same: location.href===url0, restored: String(window.open).includes('[native code]')}; })()`);
ok('click opens exactly the LinkedIn address once', click.calls.length === 1 && click.calls[0][0] === LINKEDIN && click.calls[0][1] === '_blank', JSON.stringify(click.calls));
ok('the window did not navigate', click.same);
ok('opener restored', click.restored);
// The guard itself (only the two allowed https addresses), run in Node with the module's own code.
{
  const calls = [];
  const src = readFileSync(new URL('../../source/crm-page/mod-about.js', import.meta.url), 'utf8').replace('const prodiAboutRepoUrl = "";', 'const prodiAboutRepoUrl = "https://github.com/example/prodi";');
  const { open } = new Function('window', 'p', 'x', src + '; return { open: prodiAboutOpen };')({ open: (...a) => calls.push(a) }, {}, (t) => t);
  const r = [open('https://example.com/'), open('http://www.linkedin.com/in/adamsliprofile/'), open('javascript:alert(1)'), open(''), open(undefined), open('https://www.linkedin.com/in/adamsliprofile'), open('https://github.com/example/prodi/'), open(LINKEDIN), open('https://github.com/example/prodi')];
  ok('guard refuses everything except the two allowed addresses', JSON.stringify(r) === JSON.stringify([false, false, false, false, false, false, false, true, true]) && calls.length === 2 && calls[0][0] === LINKEDIN && calls[1][0] === 'https://github.com/example/prodi', JSON.stringify(r));
}

// Arabic, light
await prefs('ar', 'light'); await openAbout('حول برودي');
ok('rtl', await ev(`document.documentElement.dir`) === 'rtl');
t = await text();
ok('arabic credit line', /صُنع بـ ❤️ بواسطة\s+Adam AlMajd/.test(t), JSON.stringify(t.match(/صُنع[^\n]*/)));
const font = await ev(`getComputedStyle(document.querySelector('[data-sx=about-maker] a.ab-link')).fontFamily`);
const base = await ev(`getComputedStyle(document.querySelector('[data-sx=about-maker] .sx-name')).fontFamily`);
ok('arabic name uses the app font stack', font === base && /Calvino|Arab|SF|system/i.test(font), font.slice(0, 60));
const geo = await ev(`(()=>{const r=document.querySelector('[data-sx=about-maker] .ab-line').getBoundingClientRect(), s=document.querySelector('[data-sx=about-maker]').getBoundingClientRect(); return {lineRight:r.right, lineLeft:r.left, rowRight:s.right, rowLeft:s.left}})()`);
ok('rows start at the right edge in Arabic', geo.rowRight - geo.lineRight < geo.lineLeft - geo.rowLeft, JSON.stringify(geo));
await shot(out + 'ar-light.png');
await prefs('ar', 'dark'); await openAbout('حول برودي'); await shot(out + 'ar-dark.png');
await prefs('en', 'dark'); await openAbout(); await shot(out + 'en-dark.png');
await prefs('en', 'light');
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
