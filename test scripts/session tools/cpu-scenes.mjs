// CPU of the test copy in three scenes, each measured for SECONDS (default 20) with cpu.py while this script holds the debug session
// (focus emulation lasts only while a session is attached): idle (Home, focused, Christmas on, nothing under the pointer), active (the
// pointer on the streak flame and Santa flying) and background (not focused). Usage: node cpu-scenes.mjs <profile> [seconds]
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ev, send, close, sleep } from './drive.mjs';
const profile = process.argv[2] || 'cpu1', secs = String(process.argv[3] || 20);
const cpu = () => execFileSync('python3', [fileURLToPath(new URL('../cpu.py', import.meta.url)), 'prodi-test/' + profile, secs], { encoding: 'utf8' }).trim();
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
await ev(`(()=>{try{prodiXmasEngine32.current.windowHidden(false)}catch{}window.dispatchEvent(new Event('focus'));const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Home');e&&e.click();return 1})()`);
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
await sleep(3000);
console.log('idle       ', cpu());
const fl = JSON.parse(await ev(`(()=>{const f=document.querySelector('.fl32:not(.h0)');if(!f)return 'null';const b=f.getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2])})()`));
if (fl) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fl[0], y: fl[1] });
await ev(`(()=>{try{window.__prodiXmasForce('santa:cruise')}catch{}return 1})()`);
await sleep(1500);
console.log('active     ', cpu(), fl ? '' : '(no lit flame)');
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
await send('Emulation.setFocusEmulationEnabled', { enabled: false });
await ev(`(()=>{window.dispatchEvent(new Event('blur'));try{prodiXmasEngine32.clearStage()}catch{}return 1})()`);
await sleep(2500);
console.log('background ', cpu());
close();
