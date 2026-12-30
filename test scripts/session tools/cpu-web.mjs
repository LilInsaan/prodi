// CPU of a built page in headless Chrome (web-up.sh draws real frames with no window). One scene per run, because headless Chrome
// quits on its own after about half a minute: idle (Home, Christmas on, focused) or active (a lit streak flame under the pointer and
// Santa flying). Usage: WEB_PORT=<port> ./web-up.sh && PORT=<port> node cpu-web.mjs idle|active [seconds]
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ev, send, close, sleep } from './drive.mjs';
const scene = process.argv[2] || 'idle', secs = String(process.argv[3] || 10);
const cpu = () => execFileSync('python3', [fileURLToPath(new URL('../cpu.py', import.meta.url)), 'prodi-web', secs], { encoding: 'utf8' }).trim();
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
await ev(`(()=>{try{prodiXmasEngine32.acquire()}catch{}window.dispatchEvent(new Event('focus'));return 1})()`);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
if (scene === 'active') {
  const fl = JSON.parse(await ev(`(()=>{const f=document.querySelector('.fl32');if(!f)return 'null';f.classList.remove('h0');f.classList.add('h2');const b=f.getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2])})()`));
  if (fl) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fl[0], y: fl[1] });
  await ev(`(()=>{try{window.__prodiXmasForce('santa:cruise')}catch{}return 1})()`);
}
// HIDE: a CSS selector to hide for the measurement, to find what costs what
if (process.env.HIDE) await ev(`(()=>{const st=document.createElement('style');st.textContent=${JSON.stringify(process.env.HIDE)}+'{display:none!important}';document.head.append(st);return 1})()`);
await sleep(2500);
console.log(scene.padEnd(7), cpu());
close();
