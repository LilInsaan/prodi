// Plays one Santa flight for real and takes frames: node xmas-play.mjs <prefix> <gag> <speed> <t1,t2,...> [scale] [y0]
import { ev, sleep, close, shot } from './drive.mjs';
const [prefix, gag = 'cruise', speed = '8', times = '2,4,6', scale = '1.1', y0 = '0.3'] = process.argv.slice(2);
await ev(`(() => { const E = window.prodiXmasEngine32; E.clearStage(); const W = innerWidth, H = innerHeight; E.startFlight({ dir: 1, edge: 'left', band: 'mid', y0: ${y0}, arc: 'gentle', speed: ${speed}, scale: ${scale}, approach: 0, phase: 0, second: false, gag: ${JSON.stringify(gag)}, W, H }); return 1; })()`);
let t = 0;
for (const at of times.split(',').map(Number)) { await sleep((at - t) * 1000); t = at; await shot(prefix + '-' + String(at).replace('.', '_') + '.png'); }
await sleep(1500);
await ev('window.prodiXmasEngine32.clearStage(); 1');
close();
