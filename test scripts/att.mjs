// Attachment test: drives the page over CDP. Usage: node att.mjs <step> ; prints JSON. Steps are small so a failure is easy to see.
import fs from 'node:fs';
const list = await (await fetch('http://127.0.0.1:'+(process.env.PORT||9333)+'/json')).json();
const pg = list.find((p) => p.url.includes('index.html') && !p.url.includes('surface='));
const ws = new WebSocket(pg.webSocketDebuggerUrl);
let id = 0; const wait = {}; const errs = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') errs.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300)); if (wait[d.id]) { wait[d.id](d); delete wait[d.id]; } };
await new Promise((r) => (ws.onopen = r));
const call = (method, params = {}) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
await call('Runtime.enable'); await call('DOM.enable'); await call('Page.enable');
export const ev = async (e) => { const r = await call('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: '(async()=>{' + e + '})()' }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
const w = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync('/tmp/att-' + name + '.png', Buffer.from(r.result.data, 'base64')); };
const setFiles = async (selector, files) => { const doc = await call('DOM.getDocument', { depth: 1 }); const q = await call('DOM.querySelectorAll', { nodeId: doc.result.root.nodeId, selector }); const nodes = q.result.nodeIds; return call('DOM.setFileInputFiles', { nodeId: nodes[nodes.length - 1], files }); };
const step = process.argv[2];
const arg = process.argv[3];
if (step === 'eval') console.log(await ev(arg));
if (step === 'shot') { await shot(arg); console.log('shot ' + arg); }
if (step === 'files') { const f = JSON.parse(arg); await setFiles(f.selector, f.files); await w(1200); console.log('set'); }
if (step === 'type') { const f = JSON.parse(arg); await ev(`const el=document.querySelector(${JSON.stringify(f.selector)}); el.focus(); return 1`); await call('Input.insertText', { text: f.text }); if (f.enter) { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }); } await w(700); console.log('typed'); }
if (step === 'mouse') { for (const e of JSON.parse(arg)) { if (e.wait) { await w(e.wait); continue; } await call('Input.dispatchMouseEvent', { type: e.type, x: e.x, y: e.y, button: e.button || (e.type === 'mouseMoved' && !e.down ? 'none' : 'left'), buttons: e.down ? 1 : 0, clickCount: 1 }); } console.log('mouse done'); }
console.log('ERRORS ' + JSON.stringify(errs));
ws.close();
