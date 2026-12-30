import { ev, shot, close, sleep, send } from './drive.mjs';
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await ev(`document.querySelector('.rail-item[aria-label="Settings"], [aria-label="Settings"]')?.click()`); await sleep(1200);
const r = await ev(`(()=>{const b=[...document.querySelectorAll('button, [role=tab], a')].find(e=>/^Preferences$/.test(e.textContent.trim()));if(b){b.click();return 'ok'}return [...document.querySelectorAll('button')].map(e=>e.textContent.trim()).filter(Boolean).slice(0,40).join('|')})()`);
console.log(r); await sleep(900); await shot('settings-app.png');
console.log(await ev(`getComputedStyle(document.body).getPropertyValue('--accent')`));
close();
