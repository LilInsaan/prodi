// The header picture: chosen in Settings, reached from Home, the person's own photo, colors that follow it, and kept after a reload.
// Fresh profile. OUT=<folder> also saves pictures. Ends ALL OK.
import fs from 'node:fs';
import { ev, send, sleep, close } from './drive.mjs';
import { click, focusEmulation } from './input.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const shot = async (n) => { if (!process.env.OUT) return; const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.OUT + '/' + n + '.png', Buffer.from(r.data || r.result.data, 'base64')); };
const look = () => ev(`(()=>{const c=document.body.style;return JSON.stringify({look:document.documentElement.style.getPropertyValue('--look'),pic:c.getPropertyValue('--look-pic').length,tail:c.getPropertyValue('--look-pic').slice(-40),at:c.getPropertyValue('--look-at'),dim:document.body.classList.contains('head-dim')})})()`).then(JSON.parse);
const rail = async (l) => { await ev(`[...document.querySelectorAll('nav.rail button')].find(b=>b.getAttribute('aria-label')==='${l}').click()`); await sleep(900); };
const pick = async (id) => { await ev(`document.querySelector('.zh-choice[data-head="${id}"]').click()`); await sleep(1300); };
const esc = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(1100); };
// The file window cannot open in a test: the picker's input gets a drawn photo instead (sky over dark ground, or a dark green one).
const photo = (top, bottom) => ev(`(async()=>{const c=document.createElement('canvas');c.width=1600;c.height=1200;const g=c.getContext('2d');g.fillStyle='${top}';g.fillRect(0,0,1600,600);g.fillStyle='${bottom}';g.fillRect(0,600,1600,600);const b=await new Promise(r=>c.toBlob(r,'image/png'));
HTMLInputElement.prototype.click=function(){if(this.type!=='file')return;const d=new DataTransfer();d.items.add(new File([b],'p.png',{type:'image/png'}));this.files=d.files;this.dispatchEvent(new Event('change'))};return 1})()`);
await rail('Home');
const first = await look(); check('a new user starts with Dunes', first.pic > 1000, first);
await ev(`document.querySelector('.zh-open').click()`); await sleep(1200);
check('the button on Home opens the choices', await ev(`document.querySelectorAll('.zh-choice').length`) === 6, await ev(`document.querySelectorAll('.zh-choice').length`));
await shot('settings');
for (const id of ['silk', 'sea', 'winter', 'none']) {
  await pick(id); const l = await look(); check(id + ' brings its picture and leaves the main color alone', l.look === first.look && (id === 'none' ? l.tail === 'none' : l.pic > 1000 && l.tail !== first.tail), l);
  await esc(); await shot(id); await ev(`document.querySelector('.zh-open').click()`); await sleep(1100);
}
await photo('#bfe3c8', '#0d2a18'); await pick('own'); await sleep(800);
let l = await look(); check('a photo of your own is used, and the main color stays', l.look === first.look && l.pic > 1000, l);
const part = async (n) => { await ev(`[...document.querySelectorAll('.zh-own [role=radio], .zh-own .sx-seg button, .zh-own button')].find(b=>b.textContent.trim()==='${n}').click()`); await sleep(500); };
await part('Top'); l = await look(); check('its light part keeps dark words', l.at === '0%' && !l.dim, l); await shot('settings-own'); await esc(); await shot('own-light');
await ev(`document.querySelector('.zh-open').click()`); await sleep(1100);
await part('Bottom'); l = await look(); check('its dark part turns the greeting white', l.at === '100%' && l.dim, l); await esc(); await shot('own-dark');
check('the greeting is white', await ev(`getComputedStyle(document.querySelector('.hm-greet')).color`) === 'rgb(255, 255, 255)', await ev(`getComputedStyle(document.querySelector('.hm-greet')).color`));
await sleep(1500); await send('Page.reload'); await sleep(6000);
const again = await look(); check('it is still there after a reload', again.pic === l.pic && again.at === '100%' && again.dim, again);
await rail('Home'); await ev(`document.querySelector('.zh-open').click()`); await sleep(1100); await pick('dunes'); l = await look();
check('Dunes comes back', l.look === first.look && !l.dim && l.tail === first.tail, l);
check('your photo stays among the choices', await ev(`!!document.querySelector('.zh-choice[data-head="own"] img')`));
await focusEmulation(); await pick('own'); await ev(`document.querySelector('.zh-remove').scrollIntoView({block:'center'})`); await sleep(300); await shot('remove');
const mine = () => ev(`JSON.stringify([!!document.querySelector('.zh-choice[data-head="own"] img'),!!document.querySelector('.zh-remove'),document.querySelector('.zh-choice.on').dataset.head])`);
await click('.zh-remove'); await sleep(900); l = await look();
check('the X removes your photo and Dunes comes back', await mine() === '[false,false,"dunes"]' && l.tail === first.tail, await mine());
await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Undo').click()`); await sleep(900);
check('Undo brings it back, still chosen', await mine() === '[true,true,"own"]', await mine());
await click('.zh-remove'); await sleep(2500); await send('Page.reload'); await sleep(6000);
await rail('Home'); await ev(`document.querySelector('.zh-open').click()`); await sleep(1100);
check('it stays removed after a reload', await mine() === '[false,false,"dunes"]', await mine());
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
