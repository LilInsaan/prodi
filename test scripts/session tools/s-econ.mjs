// The rewards economy: one fixed unit (40 points), no wealth tiers, and old tiered data rebased once. Run on a profile seeded with
// old large balances (see the session notes) or a fresh one. Reads only; never opens a game. Ends ALL OK.
import { ev, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await sleep(2500);
const e = JSON.parse(await ev(`(()=>{const E=window.prodiEcon33;const rw=E.rw();const days=Object.entries(rw.days||{}).map(([k,d])=>[k,d.points,d.target]);return JSON.stringify({mult:E.mult(),ticket:E.ticketPrice(),balance:rw.balance,lifetime:rw.lifetime,econ35:rw.econ35,biggest:rw.biggest,days,log:(rw.log||[]).slice(0,6).map(l=>[l.reason,l.amount]),maxLog:Math.max(0,...(rw.log||[]).map(l=>Math.abs(l.amount||0))),level:E.level(rw.lifetime).level})})()`));
console.log(JSON.stringify(e).slice(0, 900));
check('the unit is 40 points', e.mult === 40, e.mult);
check('a ticket is 280 points', e.ticket === 280, e.ticket);
check('rebased once', e.econ35 === 1, e.econ35);
check('balance under a million', e.balance >= 0 && e.balance < 1e6, e.balance);
check('lifetime holds the balance and stays sane', e.lifetime >= e.balance && e.lifetime < 1e7, e.lifetime);
check('no history line over a million', e.maxLog < 1e6, e.maxLog);
check('day targets read 800 to 4,000', e.days.every(([, , t]) => !t || (t >= 800 && t <= 4000)), e.days);
check('biggest win sane (none yet on a fresh profile)', (e.biggest || 0) < 1e6, e.biggest);
const saved = await ev(`(async()=>{const d=await prodiBridge.load();return ((d.document||d).settings.rw9||{}).econ35||0})()`);
check('the rebased state was written back', saved === 1, saved);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
