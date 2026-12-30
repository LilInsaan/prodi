// A picture of each visitor in the middle of its scene, in headless Chrome: WEB_PORT=<port> ./web-up.sh && PORT=<port> node xmas-visitors-look.mjs <dir>
import { writeFileSync } from 'node:fs';
import { ev, send, close, sleep } from './drive.mjs';
const dir = process.argv[2] || '/tmp';
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await ev(`(()=>{try{prodiXmasEngine32.acquire()}catch{}return 1})()`); await sleep(1500);
for (const [who, at] of [['elf:wave', 4.5], ['snowman:peek', 3], ['penguin:slide', 1.5], ['raccoon:sneak', 2.5], ['santa:perch', 3.5]]) {
  await ev(`(()=>{prodiXmasEngine32.clearStage();window.prodiXmasVisApi32.setBusy(null);window.__prodiXmasForce(${JSON.stringify(who)});return 1})()`);
  await sleep(at * 1000);
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(dir + '/v-' + who.replace(':', '-') + '.png', Buffer.from(r.result.data, 'base64'));
  console.log(who, await ev(`JSON.stringify({figures: document.querySelectorAll('.xm-stage .xm-touch').length, errors: (window.__prodiXmasErrors||[]).length})`));
}
close();
