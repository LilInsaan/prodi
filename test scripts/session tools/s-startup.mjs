// Prodi opens straight on the page that was open when it quit: no Home first. Ends ALL OK or FAILED n.
//   node s-startup.mjs set      on a fresh profile: makes three Scratchbook pages and leaves the second one open (page and tab saved)
//   then restart the same profile (SIGTERM, as up-linux.sh / up-min.sh do) and, while it starts:
//   node s-startup.mjs early    started BEFORE the app: connects the moment the page exists and records every state it shows
//   node s-startup.mjs check    the app is up: reloads the page with a recorder installed before any page script runs, so every
//                               DOM state from the first one on is seen; none may be Home, the first one with content is the Scratchbook
//                               on the same page. "check" also accepts the log that "early" wrote.
//   node s-startup.mjs fresh    a brand new profile still opens on Home.
import fs from 'node:fs';
import os from 'node:os';
const PORT = process.env.PORT || 9333;
const FILE = os.tmpdir() + '/prodi-s-startup-' + PORT + '.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
// What the page shows, in one line: Home, the Scratchbook and its open page, another heading, or nothing yet.
const SIG = `(()=>{const m=document.querySelector('main');if(!m)return 'none';if(m.querySelector('.hm-greet, .hm-sheet')||m.classList.contains('hm-sheet'))return 'home';
const sb=document.querySelector('.sb2-tab.on');if(sb)return 'scratch:'+(sb.getAttribute('data-id')||'')+':'+((sb.querySelector('.sb2-name')||{}).textContent||'');
const h=m.querySelector('h1');return h?'view:'+h.textContent:'main'})()`;
const RECORDER = `(()=>{window.__prodiStart=[];let last='';const t0=performance.now();const note=()=>{try{const s=${SIG};if(s!==last){last=s;window.__prodiStart.push([Math.round(performance.now()-t0),s])}}catch{}};
new MutationObserver(note).observe(document,{subtree:true,childList:true,attributes:true,characterData:true});})()`;
async function connect(wait) {
  const until = Date.now() + wait;
  for (;;) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json();
      const pg = list.find((p) => p.type === 'page' && p.url.includes('index.html') && !p.url.includes('surface='));
      if (pg) {
        const ws = new WebSocket(pg.webSocketDebuggerUrl);
        let id = 0; const wait = {}; const events = [];
        ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } else if (d.method) events.push(d); };
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        const call = (method, params = {}) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
        const ev = async (expression) => { const r = await call('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression }); return r.result?.result?.value; };
        return { ws, call, ev, events };
      }
    } catch {}
    if (Date.now() > until) throw new Error('no page on port ' + PORT);
    await sleep(15);
  }
}
const mode = process.argv[2] || 'check';
if (mode === 'early') {
  // Connect as soon as the page target exists, record from then on (DOM polls every 10 ms plus a mutation recorder).
  const t0 = Date.now();
  const c = await connect(60000);
  const seen = []; let last = '';
  await c.ev(RECORDER);
  for (let i = 0; i < 600; i++) { // 6 s
    const s = await c.ev(SIG);
    if (s && s !== last) { last = s; seen.push([Date.now() - t0, s]); }
    await sleep(10);
  }
  const rec = (await c.ev('window.__prodiStart')) || [];
  fs.writeFileSync(FILE + '.early', JSON.stringify({ seen, rec }));
  console.log('early polls  ', JSON.stringify(seen));
  console.log('early records', JSON.stringify(rec));
  check('no Home while starting (polled)', !seen.some((s) => s[1] === 'home'), seen);
  check('no Home while starting (recorded)', !rec.some((s) => s[1] === 'home'), rec);
  c.ws.close();
  console.log(bad ? 'FAILED ' + bad : 'ALL OK');
  process.exit(0);
}
const c = await connect(20000);
const { ev, call } = c;
await call('Page.enable');
await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await call('Emulation.setFocusEmulationEnabled', { enabled: true });
const stored = () => ev(`(async () => { const d = await prodiBridge.load(); return (d.document || d).settings.scratchActive || null; })()`);
const rail = (name) => ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')===${JSON.stringify(name)});e&&e.click();return !!e})()`);
if (mode === 'set') {
  // a new profile saves itself several times in its first seconds; wait until that settles
  for (let last = 0, still = 0; still < 4; ) { const u = await ev(`(async () => { const d = await prodiBridge.load(); return (d.document || d).updatedAt; })()`); still = u === last ? still + 1 : 0; last = u; await sleep(500); }
  await rail('Scratchbook'); await sleep(900);
  for (let i = 0; i < 2; i++) {
    await ev(`(()=>{const b=document.querySelector('.sb2-bar button[aria-label="New page"], button[aria-label="New page"]');b&&b.click();return !!b})()`); await sleep(900);
    await ev(`document.activeElement && document.activeElement.blur(); 1`); await sleep(400);
  }
  const n = await ev(`document.querySelectorAll('.sb2-tab').length`);
  check('three Scratchbook pages', n >= 3, n);
  // open the second page with a real click
  const r = await ev(`(()=>{const b=document.querySelectorAll('.sb2-tab .sb2-name')[1];if(!b)return null;const q=b.getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]})()`);
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x: r[0], y: r[1], button: 'left', clickCount: 1 });
  await sleep(2600); // the tab tracker samples once a second
  const sig = await ev(SIG); const id = await stored();
  check('the second page is open', sig.startsWith('scratch:') && id && id !== 'main', [sig, id]);
  fs.writeFileSync(FILE, JSON.stringify({ sig, id }));
  fs.rmSync(FILE + '.early', { force: true });
  console.log('set', sig, id);
} else if (mode === 'fresh') {
  await call('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
  await call('Page.reload', {}); await sleep(5000);
  const rec = (await ev('window.__prodiStart')) || [];
  console.log('recorded', JSON.stringify(rec));
  const firstReal = rec.find((s) => s[1] !== 'none' && s[1] !== 'main');
  check('a new user starts on Home', firstReal && firstReal[1] === 'home', rec);
  check('and stays there', rec.length && rec[rec.length - 1][1] === 'home', rec);
} else {
  const want = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const now = await ev(SIG);
  check('the app shows the same page it was quit on', now === want.sig, [now, want.sig]);
  check('the same Scratchbook page is stored', (await stored()) === want.id, await stored());
  if (fs.existsSync(FILE + '.early')) {
    const e = JSON.parse(fs.readFileSync(FILE + '.early', 'utf8'));
    const all = [...e.seen, ...e.rec];
    check('real restart: Home never shown', !all.some((s) => s[1] === 'home'), all);
    const firstReal = e.seen.find((s) => s[1] !== 'none' && s[1] !== 'main');
    check('real restart: first page seen is the Scratchbook page', firstReal && firstReal[1] === want.sig, e.seen);
  }
  // The page again from its first script: a recorder runs before any page code and logs every state the DOM takes.
  const frames = [];
  await call('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });
  await call('Page.reload', {}); await sleep(4500);
  const rec = (await ev('window.__prodiStart')) || [];
  console.log('reload states', JSON.stringify(rec));
  check('reload: Home is never in the page', !rec.some((s) => s[1] === 'home'), rec);
  const firstReal = rec.find((s) => s[1] !== 'none' && s[1] !== 'main');
  check('reload: the first page drawn is the Scratchbook page', firstReal && firstReal[1] === want.sig, rec);
  check('reload: it stays there', rec.length && rec[rec.length - 1][1] === want.sig, rec);
  void frames;
}
c.ws.close();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(0);
