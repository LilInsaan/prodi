// Plays one visitor for real and takes frames: node xmas-vis.mjs <prefix> <visitor> <t1,t2,...>
import { ev, sleep, close, shot } from './drive.mjs';
const [prefix, who = 'snowman', times = '2,4,6'] = process.argv.slice(2);
await ev(`window.prodiXmasEngine32.clearStage(); window.prodiXmasVisApi32.setBusy(null); window.__prodiXmasForce(${JSON.stringify(who)})`);
let t = 0;
for (const at of times.split(',').map(Number)) { await sleep((at - t) * 1000); t = at; await shot(prefix + '-' + String(at).replace('.', '_') + '.png'); }
await sleep(800);
await ev('window.prodiXmasEngine32.clearStage(); window.prodiXmasVisApi32.setBusy(null); 1');
close();
