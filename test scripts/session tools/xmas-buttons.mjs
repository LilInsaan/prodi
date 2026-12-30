// Show Santa / Show visitors: every press works at once (checked by calling what the buttons call), and nothing of Christmas is drawn over a popup.
import { ev, sleep, close, shot } from './drive.mjs';
let bad = 0;
const check = (name, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await ev(`window.__prodiXmasErrors = []; 1`);
// six presses of Show visitors in two seconds: each press adds a visitor straight away and the ones already out stay
const seen = [];
for (let i = 0; i < 6; i++) { await ev('window.prodiXmasVisitorsShow32()'); await sleep(300); seen.push(await ev('window.prodiXmasEngine32.actors.size')); }
check('Show visitors: every press adds a different visitor until all five are out', seen.slice(0, 5).every((n, i) => n === i + 1) && seen[5] === 5, seen);
await ev('window.prodiXmasEngine32.clearStage(); window.prodiXmasVisApi32.reset(); 1');
// four presses of Show Santa in a second
const flights = [];
for (let i = 0; i < 4; i++) { await ev('window.prodiXmasSanta32()'); await sleep(250); flights.push(JSON.stringify(await ev('window.prodiXmasEngine32.flightLog.slice(-1)[0].gag')) + ':' + await ev('window.prodiXmasEngine32.actors.size')); }
check('Show Santa: every press starts a flight at once, a different gag each time', flights.every((f) => /:1$/.test(f)) && new Set(flights.map((f) => f.split(':')[0])).size === 4, flights);
await ev('window.prodiXmasEngine32.clearStage(); window.prodiXmasVisApi32.reset(); 1');
// stacking: Christmas under every popup, and the stage and ornaments above the title bar
const z = JSON.parse(await ev(`JSON.stringify({ root: getComputedStyle(document.querySelector('.xm-root')).zIndex, orn: getComputedStyle(document.querySelector('.xm-orn')).zIndex, title: getComputedStyle(document.querySelector('.prodi-titlebar') || document.body).zIndex })`));
check('snow, lights and tree sit below every popup (21)', Number(z.root) === 21, z);
check('ornaments sit just above the title bar', Number(z.orn) > Number(z.title) && Number(z.orn) < 300, z);
const errs = JSON.parse(await ev('JSON.stringify(window.__prodiXmasErrors)'));
check('no errors', !errs.length, errs);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
