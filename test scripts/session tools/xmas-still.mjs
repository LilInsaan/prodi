// A still frame of Santa's flight for judging the art: node xmas-still.mjs <out.png> [time] [gag] [scale]
import { ev, send, sleep, close, shot } from './drive.mjs';
const out = process.argv[2] || '/tmp/xmas-still.png', t = Number(process.argv[3] || 3), gag = process.argv[4] || 'cruise', scale = Number(process.argv[5] || 1);
await ev(`(() => { const E = window.prodiXmasEngine32; E.clearStage(); const W = innerWidth, H = innerHeight; E.startFlight({ dir: 1, edge: 'left', band: 'mid', y0: 0.3, arc: 'gentle', speed: 10, scale: ${scale}, approach: 0, phase: 0, second: false, gag: ${JSON.stringify(gag)}, W, H }, { hold: ${t} }); return 1; })()`);
await sleep(400); await shot(out);
await ev('window.prodiXmasEngine32.clearStage(); 1');
close();
