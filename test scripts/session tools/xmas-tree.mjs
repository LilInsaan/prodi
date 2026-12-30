// A close look at the Christmas tree in its corner, at 3x: WEB_PORT=<port> ./web-up.sh && PORT=<port> node xmas-tree.mjs <out.png>
import { writeFileSync } from 'node:fs';
import { ev, send, close, sleep } from './drive.mjs';
const out = process.argv[2] || '/tmp/xmas-tree.png';
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 3, mobile: false });
await ev(`(()=>{try{prodiXmasEngine32.acquire()}catch{}return 1})()`); await sleep(2500);
const b = JSON.parse(await ev(`(()=>{const t=document.querySelector('.xm-tree');if(!t)return 'null';const r=t.getBoundingClientRect();return JSON.stringify({x:r.x-30,y:r.y-30,width:r.width+40,height:r.height+30})})()`));
if (!b) { console.log('FAIL no tree on the page'); process.exit(1); }
const r = await send('Page.captureScreenshot', { format: 'png', clip: { ...b, scale: 1 } });
writeFileSync(out, Buffer.from(r.result.data, 'base64'));
const on = b.x >= 0 && b.y >= 0 && b.x + b.width <= 1440 + 10 && b.y + b.height <= 900 + 10;
console.log('tree', JSON.stringify(b)); console.log(on ? 'ALL OK' : 'FAIL the tree is not inside the window');
close();
