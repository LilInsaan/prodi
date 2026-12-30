// Plays every Rewards game N times with real mouse clicks, measuring before / after / after leaving Rewards.
// Usage: PORT=9341 node "test scripts/perf-run.mjs" [rounds=3] [xmas=off|on] [outfile.json] [only=g1,g2]
import { connect, sleep, click, drag, key, measure, brief, seed, snap, cpuOver, procTimes } from './perf-lib.mjs';
const FPSQ = `new Promise(r=>{let n=0;const t=performance.now();setTimeout(()=>r(n),1500);const f=()=>{n++;if(performance.now()-t<600)window.__pf.rafNative(f);else r(Math.round(n/0.6))};window.__pf.rafNative(f)})`;
const LEAN0 = process.env.NOHOOK === '1';
const PERGAME = process.env.PERGAME === '1'; const pergame = [];
import fs from 'node:fs';
const ROUNDS = +(process.argv[2] || 3), XMAS = process.argv[3] || 'off', OUT = process.argv[4] || '', ONLY = (process.argv[5] || '').split(',').filter(Boolean);
const c = await connect();
const { ev, call } = c;
const results = [];
const log = (r) => { results.push(r); console.log(brief(r)); };

await seed(c);
await call('Page.reload'); await sleep(5000);
if (XMAS === 'on') await ev('window.__prodiSeasonForce="xmas";1'); else await ev('window.__prodiSeasonForce="off";1');
await sleep(1200);
log(await measure(c, 'A home idle (' + XMAS + ')', 10));
const snapMaps = `JSON.stringify({ev:[...window.__pf.ev],iv:[...window.__pf.iv.values()].map(v=>v.s+'@'+v.d),to:[...window.__pf.to.values()].filter(v=>v.d>=1000).map(v=>v.s+'@'+v.d)})`;
const maps0 = LEAN0 ? null : JSON.parse(await ev(snapMaps));

const toGames = async () => {
  await click(c, '.rc31'); await sleep(1000);
  await ev(`[...document.querySelectorAll('.rp9-tab')][2].click();1`); await sleep(600);
};
if (!(await click(c, '.rc31'))) throw new Error('rc31 missing'); await sleep(1200);
log(await measure(c, 'B rewards overview idle', 8));
await ev(`[...document.querySelectorAll('.rp9-tab')][2].click();1`); await sleep(800);
log(await measure(c, 'C rewards games tab idle', 8));

const tile = (g) => ['plinko', 'mines', 'crash', 'limbo', 'hilo', 'towers', 'keno', 'slots'].includes(g) ? `.gm32-tile.orig.${g}` : `.gm32-tile.${g}`;
const primary = '.gm32-stage .gm32-btn.primary';
const rect = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}})()`);
const games = {
  wheel: async () => { await click(c, primary); await sleep(5500); },
  scratch: async (i) => {
    if (i % 2) { await click(c, primary); await sleep(1500); } else {
      const r = await rect('.gm32-scratch-cover'); const pts = [];
      for (let k = 0; k < 14; k++) { const y = r.y + 10 + k * (r.h - 20) / 13; for (let j = 0; j < 12; j++) pts.push([r.x + 10 + (k % 2 ? 11 - j : j) * (r.w - 20) / 11, y]); }
      await drag(c, pts); await sleep(600);
    }
  },
  cards: async () => { await click(c, '.gm32-card-row .gm32-card:nth-child(2)'); await sleep(1800); },
  dice: async () => { await click(c, primary); await sleep(1800); },
  plinko: async () => { await click(c, primary); await sleep(3800); },
  mines: async () => { await click(c, primary); await sleep(300); for (const n of [1, 6, 12]) { await click(c, `.cs32-mines .cs32-tile:nth-child(${n})`); await sleep(250); } await click(c, primary); await sleep(400); },
  crash: async (i) => { await click(c, primary); await sleep(i % 2 ? 4000 : 1500); await click(c, primary); await sleep(500); },
  limbo: async () => { await click(c, primary); await sleep(1200); },
  hilo: async () => { await click(c, primary); await sleep(300); await click(c, '.cs32-calls .gm32-btn:nth-child(1)'); await sleep(300); await click(c, primary); await sleep(400); },
  towers: async () => { await click(c, primary); await sleep(300); await click(c, '.cs32-floor.active .cs32-door:nth-child(2)'); await sleep(300); await click(c, primary); await sleep(400); },
  keno: async () => { await ev(`[...document.querySelectorAll('.cs32-row .cs32-chip')].find(b=>/Pick for me/.test(b.textContent))?.click();1`); await sleep(200); await click(c, primary); await sleep(2200); },
  slots: async () => { await click(c, primary); await sleep(2600); },
};
const ensure = async () => {
  if (await ev(`!!document.querySelector('.gm32-modal')`)) { await key(c, 'Escape'); await sleep(500); }
  if (!(await ev(`!!document.querySelector('.rp9-tab')`))) { await click(c, '.rc31'); await sleep(1100); }
  await ev(`[...document.querySelectorAll('.rp9-tab')][2]?.click();1`); await sleep(500);
};
const order = ONLY.length ? ONLY : Object.keys(games);

for (let round = 1; round <= ROUNDS; round++) {
  for (const g of order) {
    await ensure();
    const ok = await click(c, tile(g)); await sleep(900);
    const open = await ev(`!!document.querySelector('.gm32-modal')`);
    if (!ok || !open) console.log('!! could not open', g, ok, open);
    if (PERGAME && round === 1) {
      await c.call('Page.bringToFront');
      const idle = await cpuOver(c, 4);
      const fpsIdle = await ev(FPSQ);
      const t0 = await procTimes(c); const w0 = Date.now(); await games[g](round); const t1 = await procTimes(c); const dt = (Date.now() - w0) / 1000;
      const pct = (type) => { const a = t0.filter((p) => p.type === type), b = t1.filter((p) => p.type === type); return +b.reduce((x, p) => x + p.cpu - (a.find((q) => q.id === p.id)?.cpu || 0), 0).toFixed(3) * 100 / dt; };
      const audio = t1.filter((p) => /audio/.test(p.type)).reduce((x, p) => x + p.cpu - (t0.find((q) => q.id === p.id)?.cpu || 0), 0) * 100 / dt;
      const modalIdle = `${g.padEnd(8)} modal open idle: rend ${idle.renderer.pct.toFixed(1)}% gpu ${(idle.gpu?.pct || 0).toFixed(1)}% audio ${(idle.audio?.pct || 0).toFixed(1)}% fps ${fpsIdle} | during round (${dt.toFixed(1)}s): rend ${pct('renderer').toFixed(1)}% gpu ${pct('GPU').toFixed(1)}% audio ${audio.toFixed(1)}%`;
      console.log(modalIdle); pergame.push(modalIdle);
    } else
    await games[g](round);
    if (await ev(`!!document.querySelector('.gm32-modal')`)) { await key(c, 'Escape'); await sleep(500); }
    const still = await ev(`!!document.querySelector('.gm32-modal')`);
    if (still) { console.log('!! modal still open after Escape', g); await ev(`document.querySelector('.gm32-x')?.click();1`); await sleep(300); }
  }
  log(await measure(c, 'D after round ' + round + ' (games tab, nothing open)', 6));
}
// packs
await ev(`[...document.querySelectorAll('.rp9-tab')][3].click();1`); await sleep(700);
for (let i = 0; i < Math.min(ROUNDS, 2); i++) {
  await click(c, '.rw32-pack-card .rw32-btn'); await sleep(600);
  await click(c, '.rw32-pk'); await sleep(3200);
  for (let k = 0; k < 4; k++) { await click(c, '.rw32-pk'); await sleep(500); }
  await key(c, 'Escape'); await sleep(500);
}
log(await measure(c, 'E after packs (packs tab)', 6));
// leave Rewards
await ev(`document.querySelector('.s31-rail-mark')?.click();1`); await sleep(1500);
if (await ev(`!!document.querySelector('.rp9-tab')`)) { await key(c, 'Escape'); await sleep(800); }
log(await measure(c, 'F home, immediately after', 8));
await sleep(30000);
log(await measure(c, 'G home, 30 s later', 10));
if (maps0) { const m1 = JSON.parse(await ev(snapMaps)); const a = new Map(maps0.ev); console.log('EV GROWTH', JSON.stringify(m1.ev.map(([k, v]) => [k, v - (a.get(k) || 0)]).filter(([k, d]) => d !== 0))); const cnt = (arr) => arr.reduce((o, k) => (o[k] = (o[k] || 0) + 1, o), {}); const i0 = cnt(maps0.iv), i1 = cnt(m1.iv); console.log('IV GROWTH', JSON.stringify(Object.keys({ ...i0, ...i1 }).map((k) => [k, (i1[k] || 0) - (i0[k] || 0)]).filter(([k, d]) => d))); const t0 = cnt(maps0.to), t1 = cnt(m1.to); console.log('TO GROWTH', JSON.stringify(Object.keys({ ...t0, ...t1 }).map((k) => [k, (t1[k] || 0) - (t0[k] || 0)]).filter(([k, d]) => d))); }
console.log('PAGE ERRORS', c.errs.length, JSON.stringify([...new Set(c.errs)].slice(0, 8)));
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ results, pergame, errs: c.errs }, null, 1));
c.close();
