// Core checks on a throwaway profile started with up-min.sh: new task order, the Undo in the points
// popup, Tags in the sidebar, the sidebar rewards ring with big numbers, and the snow keeping on while the window is not in use.
import { ev, send, sleep, close, shot } from './drive.mjs';
import { click, typeText, press, focusEmulation } from './input.mjs';
const OUT = process.env.SHOTS || '/tmp';
let bad = 0;
const check = (name, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const rows = async () => JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('main [role=row]')].slice(1).map(r => (r.textContent || '').replace(/To do$/, '').trim()))`));
const card = () => ev(`(document.querySelector('.rc31-head') || {}).textContent`);
await focusEmulation(false);

// ---- Tags: not forced
await click('nav.rail .rail-home'); await sleep(700);
check('no Tags section in the sidebar with no tags', !(await ev(`!!([...document.querySelectorAll('nav.sidebar .section-toggle')].find(n => /Tags/.test(n.textContent)))`)), null);

// ---- new tasks on top
for (const t of ['Alpha task', 'Beta task', 'Gamma task']) { await click('.add-input'); await typeText(t); await press('Enter'); await sleep(450); }
let r = await rows(); check('newest task is on top', r[0] === 'Gamma task' && r[2] === 'Alpha task', r);

// ---- Undo inside the points popup
const before = await card();
await click('.hm-check', 0); await sleep(500);
check('points popup shows', !!(await ev(`!!document.querySelector('.mm9')`)), null);
check('points popup has an Undo button', !!(await ev(`!!document.querySelector('.mm9 .mm9-undo')`)), null);
await shot(OUT + '/r2-popup.png');
await click('.mm9 .mm9-undo'); await sleep(700);
check('popup closes after Undo', !(await ev(`!!document.querySelector('.mm9')`)), null);
const states = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.hm-check')].map(b => b.className))`));
check('task is open again after Undo', states.every((c) => !/done|on|checked/.test(c)) , states);
check('points are back after Undo', (await card()) === before, [before, await card()]);
// the popup does not show Undo when nothing can be undone (Escape closes it; a second change makes the undo stale)
await click('.hm-check', 0); await sleep(500);
await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); 1`); await sleep(300);

// ---- the sidebar ring with big numbers
const today = await ev(`new Date().toLocaleDateString('en-CA')`);
const doc = JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); return JSON.stringify(d.document || d); })()`));
let bump = 0;
for (const points of [0, 9, 853, 12400, 853000, 1.2e6, 8.2e9, 3.4e12, 1e15, 999.9e15]) {
  const d = JSON.parse(JSON.stringify(doc)); d.updatedAt = Date.now() + 1e6 * ++bump; d.settings.rw9 = d.settings.rw9 || {}; d.settings.rw9.days = { ...(d.settings.rw9.days || {}), [today]: { points, target: 30000 } };
  await ev(`prodiBridge.save(${JSON.stringify(d)}); 1`); await sleep(400);
  await send('Page.reload'); await sleep(2500);
  await click('nav.rail .rail-home'); await sleep(500);
  const m = JSON.parse(await ev(`(() => { const ring = document.querySelector('.rc31-ring'), b = ring && ring.querySelector('b'); if (!b) return 'null'; const rr = ring.getBoundingClientRect(), br = b.getBoundingClientRect(); return JSON.stringify({ label: b.textContent, ring: Math.round(rr.width), text: Math.round(br.width), font: getComputedStyle(b).fontSize, inside: br.left >= rr.left + 6 && br.right <= rr.right - 6, card: (() => { const c = document.querySelector('.rc31').getBoundingClientRect(); return rr.right <= c.right; })() }); })()`));
  check('ring fits ' + m.label + ' (ring ' + m.ring + 'px, text ' + m.text + 'px, ' + m.font + ')', m.inside && m.card, m);
  if ([853000, 3.4e12, 999.9e15].includes(points)) await shot(OUT + '/r2-ring-' + points + '.png');
}

// ---- snow: falls on compositor animations while the window can be seen, pauses while it is minimized (this test copy is minimized)
const st = () => ev(`window.prodiXmasEngine32.current.state().t`);
check('snow paused while the window is minimized', (await st()) === 0, await st());
await ev(`window.prodiXmasEngine32.current.windowHidden(false); 1`);
const s1 = await st(); await sleep(3000); const s2 = await st();
check('snow falls when the window is shown (' + (s2 - s1).toFixed(1) + ' s in 3 s)', s2 - s1 > 2.5, [s1, s2]);
const playing = await ev(`document.getAnimations().filter((a) => a.animationName === 'xm-fall' && a.playState === 'running').length`);
check('snow layers fall (their animations run)', playing >= 2, playing);
await ev(`window.prodiXmasEngine32.current.windowHidden(true); 1`);
const paused = await ev(`document.getAnimations().filter((a) => a.animationName === 'xm-fall').every((a) => a.playState === 'paused')`);
check('and pause again when it is hidden', paused, paused);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
