// Touching Santa's flight: a reindeer hops, the sleigh wobbles, Santa answers in a speech bubble, the first touch throws a present
// that lands as a real one, and poking on and on gets "That's enough!". Runs in headless Chrome (a minimized test copy draws no frames):
// WEB_PORT=<port> ./web-up.sh && PORT=<port> node xmas-touch.mjs. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await ev(`(()=>{try{prodiXmasEngine32.acquire()}catch{}return 1})()`); await sleep(2000);
await ev(`(()=>{const E=prodiXmasEngine32;E.clearStage();const p=E.rollFlight();p.gag='cruise';p.dir=1;p.y0=0.3;p.arc='gentle';p.scale=1;p.approach=0;p.speed=40;p.second=false;E.startFlight(p,{});return 1})()`);
await sleep(4200);
const hit = async (sel) => { const r = JSON.parse(await ev(`(()=>{const n=document.querySelector('.xm-santa ${sel}');if(!n)return 'null';const b=n.getBoundingClientRect();for(let i=0;i<40;i++){const x=b.x+b.width*(0.3+0.4*Math.random()),y=b.y+b.height*(0.3+0.4*Math.random());const e=document.elementFromPoint(x,y);if(e&&n.contains(e))return JSON.stringify([x,y])}return 'null'})()`)); if (!r) return false; for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r[0], y: r[1], button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); return true; };
const say = () => ev(`[...document.querySelectorAll('.xm-stage text')].map(t=>t.textContent).filter(Boolean).join('|')`);
const rootY = (i) => ev(`(()=>{const n=document.querySelector('.xm-santa [data-r="d${i}.root"]');return n?n.getAttribute('transform'):''})()`);
// a reindeer
const before = await rootY(2);
check('a reindeer can be touched', await hit('[data-r="d2.root"]'), null);
const ys = [];
for (let i = 0; i < 6; i++) { await sleep(80); const m = /translate\(\S+ (\S+)\)/.exec(await rootY(2)); if (m) ys.push(parseFloat(m[1])); }
const y0 = parseFloat(/translate\(\S+ (\S+)\)/.exec(before)[1]);
check('it hops (well above its usual bob of about 5)', Math.min(...ys) < y0 - 9, { before: y0, ys });
await sleep(500);
check('the first touch: Santa says catch', /Catch!/.test(await say()), await say());
await sleep(4500);
check('the present lands as a real one', await ev(`!!document.querySelector('.xm-gift')`), await ev(`JSON.stringify({rewards:(()=>{try{return It().settings.rewardsEnabled}catch(e){return String(e)}})(),api:typeof (window.prodiXmasGiftApi32||{}).santa})`));
// Santa himself: he sits behind three reindeer, so at this speed he comes into the window about 11 seconds after the start
let santa = false; for (let t = 0; t < 40 && !santa; t++) { santa = await hit('[data-r="santa"]'); if (!santa) await sleep(250); }
check('Santa can be touched', santa, null);
await sleep(300);
check('he answers', /Ho ho ho!|Hello there|tickles|Merry Christmas|Back to work|Nice list/.test(await say()), await say());
// poking on and on
for (let i = 0; i < 8; i++) { await hit('[data-r="santa"]'); await sleep(60); }
await sleep(300);
check('enough is enough', /That's enough!/.test(await say()), await say());
check('no errors while animating', (await ev(`JSON.stringify(window.__prodiXmasErrors||[])`)) === '[]', await ev(`JSON.stringify(window.__prodiXmasErrors||[])`));
await ev(`prodiXmasEngine32.clearStage(); 1`);
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
