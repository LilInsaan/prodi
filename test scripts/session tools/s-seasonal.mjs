// Catching presents in the air: Santa's thrown present (the drop gag), the raccoon's dropped present and the daily gift in Juniper's
// hands. A real click on the moving present catches it at once, pays exactly once (one new entry in the Rewards log, no box left to open
// afterwards) and plays the catch. Run on the test app (bridge, real saves): PORT=<port> node s-seasonal.mjs. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
await ev(`(()=>{try{prodiXmasEngine32.acquire();prodiXmasEngine32.current&&prodiXmasEngine32.current.windowHidden(false)}catch{}return 1})()`);
await sleep(1500);
const click = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
// the Rewards log as saved (the document on disk when the bridge is there, else the live settings)
const log = async (reason) => Number(await ev(`(async()=>{await new Promise(r=>setTimeout(r,1500));let s;try{const d=await prodiBridge.load();s=(d.document||d).settings}catch{s=It().settings}return ((s.rw9||{}).log||[]).filter(e=>e.reason===${JSON.stringify(reason)}).length})()`));
const reset = () => ev(`(()=>{prodiXmasEngine32.clearStage();window.prodiXmasVisApi32&&window.prodiXmasVisApi32.reset();return 1})()`).then(async () => { for (let t = 0; t < 8000 && await ev(`!!document.querySelector('.xm-gift, .xm-gift-card')`); t += 250) await sleep(250); });
const centre = (sel) => ev(`(()=>{const n=document.querySelector(${JSON.stringify(sel)});if(!n)return null;const b=n.getBoundingClientRect();return JSON.stringify([b.left+b.width/2,b.top+b.height/2])})()`);
const waitFor = async (sel, ms) => { for (let t = 0; t < ms; t += 50) { const c = await centre(sel); if (c && c !== 'null') return JSON.parse(c); await sleep(50); } return null; };
const card = () => ev(`(document.querySelector('.xm-gift-card')||{}).textContent||''`);

// 1. Santa throws a present out of the back (the drop gag); catch it while it falls
await reset();
const santa0 = await log('Present from Santa');
await ev(`window.__prodiXmasForce('santa:drop')`);
let at = await waitFor('.xm-stage .xm-catchable image', 20000);
check('Santa throws a present and it can be caught', !!at, at);
if (at) {
  await sleep(120);
  at = JSON.parse(await centre('.xm-stage .xm-catchable image'));
  await click(at[0], at[1]);
  await sleep(250);
  check('the click catches it: it leaves the air at once', !(await ev(`!!document.querySelector('.xm-stage .xm-catchable')`)), null);
  check('the catch plays (pop, ring and sparks)', await ev(`!!document.querySelector('.xm-catch .xm-catch-ring')`), null);
  check('it pays at once', /^\+[\d,.KkM]+ points/.test(await card()), await card());
  await sleep(4000);
  check('it never lands as a box to open again', !(await ev(`!!document.querySelector('.xm-gift')`)), null);
  check('paid exactly once', (await log('Present from Santa')) === santa0 + 1, { before: santa0, after: await log('Present from Santa') });
  check('the catch is cleaned up', !(await ev(`!!document.querySelector('.xm-catch')`)), null);
}

// 2. The raccoon: click him, he drops the present, catch it while it falls
await reset();
const rac0 = await log('Present from Santa');
await ev(`window.__prodiXmasForce('raccoon')`);
await sleep(1800);
const rac = await centre('.xm-stage .xm-touch image');
if (rac) { const r = JSON.parse(rac); await click(r[0], r[1]); }
const box = await waitFor('.xm-gift.xm-falling', 1500);
check('the raccoon drops a present that falls', !!box, box);
if (box) {
  const b = JSON.parse(await centre('.xm-gift.xm-falling'));
  await click(b[0], b[1]);
  await sleep(300);
  check('caught in the fall: it opens at once', await ev(`!!(document.querySelector('.xm-gift')||{dataset:{}}).dataset.opened`), null);
  check('it pays', /^\+[\d,.KkM]+ points/.test(await card()), await card());
  await sleep(1000);
  check('paid exactly once', (await log('Present from Santa')) === rac0 + 1, { before: rac0, after: await log('Present from Santa') });
}

// 3. Juniper brings the daily gift (forced, so the daily cap is not used): catch it from her hands
await reset();
const gift0 = await log('Christmas gift');
await ev(`window.__prodiXmasForce('gift')`);
await sleep(2800);
const elf = await centre('.xm-stage .xm-touch image');
if (elf) { const e = JSON.parse(elf); await click(e[0], e[1]); }
await sleep(300);
check('Juniper: a click catches the gift from her hands', /^\+[\d,.KkM]+ points and \d tickets?/.test(await card()), await card());
await sleep(5000);
check('she does not put down a second one', !(await ev(`!!document.querySelector('.xm-gift')`)), null);
check('paid exactly once', (await log('Christmas gift')) === gift0 + 1, { before: gift0, after: await log('Christmas gift') });

check('no errors while animating', (await ev(`JSON.stringify(window.__prodiXmasErrors||[])`)) === '[]', await ev(`JSON.stringify(window.__prodiXmasErrors||[])`));
await reset();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
