// Perf harness for Prodi (CDP). Used by perf-run.mjs. Needs PORT.
// Measures per-process CPU (SystemInfo cpuTime deltas, exact), RSS (ps), JS heap, DOM nodes, animations, canvases,
// listeners, outstanding rAF loops / intervals / timeouts, audio nodes (via an init-script hook).
import { execSync } from 'node:child_process';
const PORT = process.env.PORT || 9341;
const base = 'http://127.0.0.1:' + PORT;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mkClient(url) {
  const ws = new WebSocket(url);
  let id = 0; const wait = {}; const handlers = [];
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait[d.id]) { wait[d.id](d); delete wait[d.id]; } else if (d.method) handlers.forEach((h) => h(d)); };
  const ready = new Promise((r) => (ws.onopen = r));
  const call = (method, params = {}) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  return { ready, call, ws, on: (h) => handlers.push(h) };
}

export const HOOK = `(()=>{
if(window.__pf) return;
const pf=window.__pf={t0:performance.now(),raf:new Map(),rafFired:0,rafCalls:0,iv:new Map(),ivFired:0,to:new Map(),toCalls:0,toFired:0,
 ac:{ctx:0,created:{},started:0,ended:0,finReg:0,finDone:0},ev:new Map(),evAdd:0,evRem:0,ro:{n:0,d:0},mo:{n:0,d:0},clones:0,ls:0,mut:0,errs:[]};
const site=()=>{const st=(new Error().stack||'').split('\\n');for(let i=3;i<st.length;i++){const l=st[i];if(l&&!/__pf|perf-hook/.test(l)){return l.trim().replace(/^at /,'').replace(/\\(?file:[^)]*\\/([^\\/]*:\\d+:\\d+)\\)?/,'$1').slice(0,110)}}return '?'};
const raf=window.requestAnimationFrame.bind(window),caf=window.cancelAnimationFrame.bind(window);pf.rafNative=raf;
window.requestAnimationFrame=function(f){pf.rafCalls++;const s=site();let id;const w=function(t){pf.raf.delete(id);pf.rafFired++;return f.apply(this,arguments)};id=raf(w);pf.raf.set(id,s);return id};
window.cancelAnimationFrame=function(id){pf.raf.delete(id);return caf(id)};
const si=window.setInterval.bind(window),ci=window.clearInterval.bind(window);
window.setInterval=function(f,d,...a){const s=site();let id;const w=function(){pf.ivFired++;return typeof f==='function'?f.apply(this,arguments):void 0};id=si(w,d,...a);pf.iv.set(id,{d,s});return id};
window.clearInterval=function(id){pf.iv.delete(id);return ci(id)};
const st=window.setTimeout.bind(window),ct=window.clearTimeout.bind(window);
window.setTimeout=function(f,d,...a){pf.toCalls++;const s=site();let id;const w=function(){pf.to.delete(id);pf.toFired++;return typeof f==='function'?f.apply(this,arguments):void 0};id=st(w,d,...a);pf.to.set(id,{d:d||0,s});return id};
window.clearTimeout=function(id){pf.to.delete(id);return ct(id)};
// event listeners
const tid=new WeakMap();let tn=0;const nameOf=(t)=>t===window?'window':t===document?'document':t===document.documentElement?'html':t===document.body?'body':(t&&t.nodeType===1?'el':(t&&t.constructor&&t.constructor.name)||'other');
const reg=new WeakMap();
const ael=EventTarget.prototype.addEventListener,rel=EventTarget.prototype.removeEventListener;
EventTarget.prototype.addEventListener=function(type,l,o){try{if(l){const cap=typeof o==='boolean'?o:!!(o&&o.capture);let m=reg.get(this);if(!m){m=new Map();reg.set(this,m)}const k=type+'|'+cap;let a=m.get(k);if(!a){a=new Set();m.set(k,a)}if(!a.has(l)){a.add(l);pf.evAdd++;const n=nameOf(this)+' '+type;pf.ev.set(n,(pf.ev.get(n)||0)+1)}}}catch{}return ael.apply(this,arguments)};
EventTarget.prototype.removeEventListener=function(type,l,o){try{if(l){const cap=typeof o==='boolean'?o:!!(o&&o.capture);const m=reg.get(this);const a=m&&m.get(type+'|'+cap);if(a&&a.delete(l)){pf.evRem++;const n=nameOf(this)+' '+type;pf.ev.set(n,(pf.ev.get(n)||0)-1)}}}catch{}return rel.apply(this,arguments)};
// observers
for(const [K,key] of [['ResizeObserver','ro'],['MutationObserver','mo']]){const O=window[K];if(!O)continue;window[K]=class extends O{constructor(...a){super(...a);pf[key].n++}disconnect(){pf[key].d++;return super.disconnect()}}}
// structuredClone = one whole-document write (Pe)
const sc=window.structuredClone.bind(window);window.structuredClone=function(v){pf.clones++;return sc(v)};
try{const si2=Storage.prototype.setItem;Storage.prototype.setItem=function(){pf.ls++;return si2.apply(this,arguments)}}catch{}
// audio
const fin=new FinalizationRegistry(()=>{pf.ac.finDone++});
const AC=window.AudioContext;
if(AC){window.AudioContext=class extends AC{constructor(...a){super(...a);pf.ac.ctx++;(pf.ac.stacks=pf.ac.stacks||[]).push((new Error().stack||'').split('\\n').slice(2,5).join(' | '));pf.ac.list=(pf.ac.list||[]);pf.ac.list.push(new WeakRef(this))}};
 const proto=BaseAudioContext.prototype;
 for(const m of Object.getOwnPropertyNames(proto)){if(!/^create/.test(m)||typeof proto[m]!=='function')continue;const o=proto[m];proto[m]=function(){pf.ac.created[m]=(pf.ac.created[m]||0)+1;const r=o.apply(this,arguments);try{if(r&&typeof r==='object'&&m!=='createBuffer'){pf.ac.finReg++;fin.register(r,0)}}catch{}return r}}
 for(const K of ['OscillatorNode','AudioBufferSourceNode','ConstantSourceNode']){const P=window[K]&&window[K].prototype;if(!P)continue;const s=P.start;P.start=function(){pf.ac.started++;this.addEventListener('ended',()=>{pf.ac.ended++},{once:true});return s.apply(this,arguments)}}}
// mutation rate
try{new window.MutationObserver((l)=>{pf.mut+=l.length}).observe(document,{subtree:true,childList:true,attributes:true,characterData:true})}catch{}
window.addEventListener('error',(e)=>pf.errs.push(String(e.message).slice(0,160)));
window.addEventListener('unhandledrejection',(e)=>pf.errs.push('rej '+String(e.reason).slice(0,160)));
})()`;

export const LEAN = process.env.NOHOOK === '1';
const HOOK_LITE = `(()=>{if(window.__pf)return;window.__pf={rafNative:window.requestAnimationFrame.bind(window),lite:1}})()`;
export async function connect({ hook = true } = {}) {
  const list = await (await fetch(base + '/json')).json();
  const pg = list.find((p) => p.url.includes('index.html') && !p.url.includes('surface='));
  const page = mkClient(pg.webSocketDebuggerUrl); await page.ready;
  const ver = await (await fetch(base + '/json/version')).json();
  const br = mkClient(ver.webSocketDebuggerUrl); await br.ready;
  const errs = [];
  await page.call('Page.bringToFront');
  page.on((d) => { if (d.method === 'Runtime.exceptionThrown') errs.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 220)); if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errs.push('console.error ' + JSON.stringify(d.params.args.map((a) => a.value || a.description)).slice(0, 220)); });
  page.on((d) => { if (d.method === 'Inspector.targetCrashed') console.log('!! RENDERER CRASHED'); if (d.method === 'Page.frameNavigated' && !d.params.frame.parentId) console.log('!! main frame navigated ' + d.params.frame.url.slice(-60)); });
  await page.call('Runtime.enable'); await page.call('Page.enable'); await page.call('Inspector.enable');
  if (hook) await page.call('Page.addScriptToEvaluateOnNewDocument', { source: LEAN ? HOOK_LITE : HOOK });
  const ev = async (e) => { const r = await page.call('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: e }); if (r.result?.exceptionDetails) return 'ERR ' + (r.result.exceptionDetails.exception?.description || '').slice(0, 300); return r.result?.result?.value; };
  return { page, br, ev, errs, call: page.call, bcall: br.call, close() { page.ws.close(); br.ws.close(); } };
}

// real mouse
export async function click(c, sel, opts = {}) {
  const r = await c.ev(`(()=>{const e=${typeof sel === 'string' && sel.startsWith('(') ? sel : 'document.querySelector(' + JSON.stringify(sel) + ')'};if(!e)return null;e.scrollIntoView({block:'center'});const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2,dis:!!e.disabled}})()`);
  if (!r) return false; if (r.dis && !opts.force) return false;
  await mouse(c, r.x, r.y); return true;
}
export async function mouse(c, x, y) {
  await c.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await c.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await c.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}
export async function drag(c, pts) {
  await c.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[0][0], y: pts[0][1] });
  await c.call('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button: 'left', clickCount: 1 });
  for (const [x, y] of pts.slice(1)) { await c.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }); await sleep(12); }
  const l = pts[pts.length - 1]; await c.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: l[0], y: l[1], button: 'left', clickCount: 1 });
}
export async function key(c, k) {
  const code = { Escape: 27, Enter: 13, ' ': 32 }[k] || 0;
  await c.call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: code });
  await c.call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: code });
}

function psRss(pids) {
  const out = execSync('ps -axo pid=,rss=').toString(); const m = {};
  for (const l of out.split('\n')) { const [p, r] = l.trim().split(/\s+/); if (pids.includes(+p)) m[p] = +r / 1024; }
  return m;
}
export async function procTimes(c) {
  const r = await c.bcall('SystemInfo.getProcessInfo');
  const info = r.result?.processInfo || []; const rss = psRss(info.map((p) => p.id));
  return info.map((p) => ({ type: p.type, id: p.id, cpu: p.cpuTime, rss: rss[p.id] || 0 }));
}
// CPU% (of one core) per process over `secs`
export async function cpuOver(c, secs) {
  const a = await procTimes(c); const t0 = Date.now(); await sleep(secs * 1000); const b = await procTimes(c); const dt = (Date.now() - t0) / 1000;
  const out = {}; const rend = [];
  for (const p of b) { const q = a.find((x) => x.id === p.id); if (!q) continue; const pct = ((p.cpu - q.cpu) / dt) * 100; if (p.type === 'renderer') rend.push({ pct, rss: p.rss, id: p.id }); else if (p.type === 'GPU') out.gpu = { pct, rss: p.rss }; else if (p.type === 'browser') out.main = { pct, rss: p.rss }; else if (/audio/.test(p.type)) out.audio = { pct, rss: p.rss }; }
  rend.sort((x, y) => y.rss - x.rss); // biggest is the main window
  out.renderer = rend[0]; out.renderer2 = rend[1];
  return out;
}

export const SNAP = `(()=>{const pf=window.__pf;if(pf.lite)return {dom:document.getElementsByTagName('*').length,canvas:document.querySelectorAll('canvas').length,anim:document.getAnimations().length,raf:0,iv:0,to:0,toLong:0,evTotal:0,ro:0,mo:0,ac:null,perSecNA:1};const g=(m)=>{const o={};for(const [k,v] of m){const key=(v&&v.s)||v;o[key]=(o[key]||0)+1}return Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,8)};
const an=document.getAnimations();const am={};for(const a of an){const k=(a.animationName||a.transitionProperty||'?')+'@'+((a.effect&&a.effect.target&&(a.effect.target.className&&a.effect.target.className.baseVal===undefined?String(a.effect.target.className).split(' ')[0]:a.effect.target.tagName))||'?');am[k]=(am[k]||0)+1}
const ev=[...pf.ev].filter(([k,v])=>v>0&&/^(window|document|html|body) /.test(k));
let evTotal=0;for(const [k,v] of pf.ev)evTotal+=v;
let ac='n/a';try{const live=pf.ac.list?pf.ac.list.map(w=>w.deref()).filter(Boolean):[];ac={stacks:pf.ac.stacks,ctx:pf.ac.ctx,liveCtx:live.length,state:live.map(c=>c.state).join(','),created:pf.ac.created,started:pf.ac.started,ended:pf.ac.ended,runningSources:pf.ac.started-pf.ac.ended,regNodes:pf.ac.finReg,finalized:pf.ac.finDone,liveNodes:pf.ac.finReg-pf.ac.finDone}}catch(e){ac=String(e)}
return {dom:document.getElementsByTagName('*').length,canvas:document.querySelectorAll('canvas').length,anim:an.length,animTop:Object.entries(am).sort((a,b)=>b[1]-a[1]).slice(0,6),
 raf:pf.raf.size,rafTop:g(pf.raf),rafFired:pf.rafFired,iv:pf.iv.size,ivTop:g(pf.iv),ivFired:pf.ivFired,to:pf.to.size,toLong:[...pf.to.values()].filter(v=>v.d>=1000).length,toTop:g(new Map([...pf.to].filter(([k,v])=>v.d>=500))),toCalls:pf.toCalls,toFired:pf.toFired,
 evTotal,evRoot:ev.filter(([k,v])=>v>0).map(([k,v])=>k+'='+v).sort().join('; '),ro:pf.ro.n-pf.ro.d,mo:pf.mo.n-pf.mo.d,clones:pf.clones,ls:pf.ls,mut:pf.mut,ac,errs:pf.errs.slice(-4),
 styles:document.querySelectorAll('style').length,svg:document.querySelectorAll('svg').length}})()`;

export async function snap(c) {
  await c.call('HeapProfiler.collectGarbage'); await sleep(150);
  const h = (await c.call('Runtime.getHeapUsage')).result;
  const s = await c.ev(SNAP);
  return { heapMB: +(h.usedSize / 1048576).toFixed(1), ...s };
}
// idle measurement: cpu over secs + in-page rates over the same window
const FPS = `new Promise(r=>{let n=0;const t=performance.now();setTimeout(()=>r(n),1500);const f=()=>{n++;if(performance.now()-t<600)window.__pf.rafNative(f);else r(Math.round(n/0.6))};window.__pf.rafNative(f)})`;
export async function measure(c, label, secs = 8) {
  // The window can be hidden behind other workers' windows (then Chrome draws nothing and CPU reads falsely low).
  for (let k = 0; k < 6; k++) { await c.call('Page.bringToFront'); await sleep(300); const f = await c.ev(FPS); if (f >= 30) break; console.log('  (window occluded, fps ' + f + ', retry)'); await sleep(1500); }
  return measure1(c, label, secs);
}
async function measure1(c, label, secs) {
  const lite = LEAN; const cnt = '(()=>{const p=window.__pf;return {raf:p.rafFired||0,iv:p.ivFired||0,to:p.toFired||0,clones:p.clones||0,mut:p.mut||0}})()';
  const before = await c.ev(cnt);
  const cpu = await cpuOver(c, secs);
  const after = await c.ev(cnt);
  const rate = {}; for (const k of Object.keys(before)) rate[k] = +(((after[k] - before[k]) / secs)).toFixed(1);
  const fps = await c.ev(FPS);
  const s = await snap(c);
  const dc = (await c.call('Memory.getDOMCounters')).result || {};
  const tp = await topSample(c);
  const row = { jsListeners: dc.jsEventListeners, domNodes: dc.nodes, top: tp, label, fps, cpu: { audio: +(cpu.audio?.pct || 0).toFixed(1), main: +cpu.main.pct.toFixed(1), renderer: +cpu.renderer.pct.toFixed(1), renderer2: cpu.renderer2 ? +cpu.renderer2.pct.toFixed(1) : null, gpu: +(cpu.gpu?.pct || 0).toFixed(1) }, rssMB: { main: Math.round(cpu.main.rss), renderer: Math.round(cpu.renderer.rss), gpu: Math.round(cpu.gpu?.rss || 0) }, perSec: rate, ...s };
  return row;
}
import { spawn } from 'node:child_process';
const topOne = (pid) => new Promise((res) => { let o = ''; const ch = spawn('top', ['-l', '3', '-s', '2', '-pid', String(pid), '-stats', 'pid,cpu,mem']); ch.stdout.on('data', (d) => (o += d)); ch.on('close', () => { const rows = o.split('\n').filter((l) => new RegExp('^' + pid + '\\s').test(l.trim())); const last = rows[rows.length - 1] || ''; const f = last.trim().split(/\s+/); res({ pid, cpu: parseFloat(f[1]), mem: f[2] }); }); });
export async function topSample(c) {
  const info = (await c.bcall('SystemInfo.getProcessInfo')).result?.processInfo || [];
  const rend = info.filter((p) => p.type === 'renderer'); const gpu = info.find((p) => p.type === 'GPU');
  const psr = psRss(rend.map((p) => p.id)); rend.sort((a, b) => (psr[b.id] || 0) - (psr[a.id] || 0));
  const jobs = [topOne(rend[0].id)]; if (gpu) jobs.push(topOne(gpu.id));
  const [r, g] = await Promise.all(jobs); return { rendCpu: r.cpu, rendMem: r.mem, gpuCpu: g && g.cpu, gpuMem: g && g.mem };
}
export const brief = (r) => `${r.label}: TOP rend ${r.top?.rendCpu}% gpu ${r.top?.gpuCpu}% | jsListeners ${r.jsListeners} nodes ${r.domNodes} | CPU main ${r.cpu.main}% rend ${r.cpu.renderer}% gpu ${r.cpu.gpu}% | RSS rend ${r.rssMB.renderer} gpu ${r.rssMB.gpu} | heap ${r.heapMB}MB dom ${r.dom} canv ${r.canvas} anim ${r.anim} | fps ${r.fps} audioProc ${r.cpu.audio}% | raf ${r.raf} (${r.perSec.raf}/s) iv ${r.iv} (${r.perSec.iv}/s) to ${r.to}/${r.toLong}long (${r.perSec.to}/s) ev ${r.evTotal} ro ${r.ro} mo ${r.mo} clones ${r.perSec.clones}/s mut ${r.perSec.mut}/s | audio ${JSON.stringify(r.ac && { ctx: r.ac.liveCtx, st: r.ac.state, run: r.ac.runningSources, liveNodes: r.ac.liveNodes })}`;

export async function seed(c, extra = {}) {
  // Plenty of tickets and points, Christmas off, fair-play clock ok.
  const r = await c.ev(`(async()=>{const d=await window.prodiBridge.load();d.settings=d.settings||{};d.settings.rewardsFresh32=true;d.settings.xmasMode32='off';d.settings.rewardSounds=${extra.sounds === false ? 'false' : 'true'};
   const rw=d.settings.rw9||{};d.settings.rw9={balance:2000000,lifetime:5000,awarded:{},log:[],reveals:[],pity:0,shields:1,days:{},shielded:[],offDays:[],flags:[],recent:[],manualTarget:0,migrated:true,econ33:1,tickets:300,ticketProgress:0,...(${JSON.stringify(extra.rw || {})})};
   d.updatedAt=Date.now()+5;await window.prodiBridge.save(d);return 'ok'})()`);
  return r;
}
