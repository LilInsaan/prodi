// Lines up every visitor on the stage for a look at the art: node xmas-figs.mjs <out.png>
import { ev, sleep, close, shot } from './drive.mjs';
const out = process.argv[2] || '/tmp/xmas-figs.png';
await ev(`(() => { const E = window.prodiXmasEngine32; E.clearStage(); const F = window.__prodiXmasFigure; const y = 520, sc = 2.2;
 F('elf', 'juniper', 160, y, sc, { lg: [6, -6], ar: [-10, 14], head: 0, grin: 1.3 });
 F('elf', 'tinsel', 380, y, sc, { lg: [0, 0], ar: [-20, -165], head: -10, grin: 1.3 });
 F('elf', 'pip', 600, y, sc, { sit: 1, lg: [0, 0], ar: [-12, 14], head: 14, lean: 6, grin: 0.6 });
 F('grinch', 'grinch', 900, y, sc * 0.9, { lg: [4, -4], ar: [-10, -118], head: 6, brow: [10, 10], lid: 0.42, grin: 1.6 });
 F('grinch', 'grinch', 1250, y, sc * 0.9, { lg: [0, 0], ar: [-38, -38], head: -8, brow: [-10, -10], lid: 0.05, grin: 1.9 });
 return 1; })()`);
await sleep(400); await shot(out);
await ev('window.prodiXmasEngine32.clearStage(); 1');
close();
