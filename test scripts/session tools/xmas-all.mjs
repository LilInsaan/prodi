// Christmas protocol: plays every visitor and every Santa gag once, and fails on any error thrown in the animation loop or the page.
// Run on a throwaway profile (up-min.sh). The whole list takes about two minutes; each part fits in one:
//   node xmas-all.mjs [visitors | santa1 | santa2]      (no part: everything)
import { ev, send, sleep, close } from './drive.mjs';
let bad = 0;
const check = (name, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
// Keep the natural schedule (random visitors, Santa, the daily gift) out of the way, so only what the test starts is on the stage.
const today = await ev(`new Date().toLocaleDateString('en-CA')`);
const doc = JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); return JSON.stringify(d.document || d); })()`));
doc.settings.xmasVisitors32 = false; doc.settings.xmasSanta32 = Date.now(); doc.settings.xmasGift32 = { d: today }; doc.updatedAt = Date.now() + 1e6;
await ev(`prodiBridge.save(${JSON.stringify(doc)}); 1`); await sleep(500);
await send('Page.reload'); await sleep(3000);
await ev(`window.__prodiXmasErrors = []; window.__pageErrors = []; window.addEventListener('error', (e) => window.__pageErrors.push(String(e.message))); 1`);
const wait = async (name, max) => { const t0 = Date.now(); while (Date.now() - t0 < max * 1000) { await sleep(500); if (!(await ev('window.prodiXmasEngine32.actors.size'))) return true; } return false; };
const part = process.argv[2] || 'all';
if (!['all', 'visitors', 'santa1', 'santa2'].includes(part)) { console.log('FAILED unknown part ' + part); process.exit(1); }
for (const [who, max] of part.startsWith('santa') ? [] : [['elf:wave', 16], ['snowman:peek', 14], ['penguin:slide', 14], ['raccoon:sneak', 16], ['santa:perch', 18]]) {
  await ev(`window.prodiXmasEngine32.clearStage(); window.prodiXmasVisApi32.setBusy(null); window.__prodiXmasForce(${JSON.stringify(who)})`);
  const done = await wait(who, max);
  check(who + ' plays to the end and leaves the stage empty', done && !(await ev('!!window.prodiXmasEngine32.stage')), done);
  await ev(`window.prodiXmasVisApi32.setBusy(null); 1`);
}
for (const gag of { all: ['cruise', 'map', 'crash', 'drop'], santa1: ['cruise', 'map'], santa2: ['crash', 'drop'], visitors: [] }[part]) {
  await ev(`window.prodiXmasEngine32.clearStage(); window.__prodiXmasForce('santa:${gag}')`);
  const done = await wait('santa:' + gag, 45);
  check('Santa ' + gag + ' plays to the end', done, done);
}
const errs = JSON.parse(await ev('JSON.stringify({ a: window.__prodiXmasErrors, p: window.__pageErrors })'));
check('no errors thrown while animating', !errs.a.length && !errs.p.length, errs);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
