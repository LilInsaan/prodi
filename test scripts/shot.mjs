const list = await (await fetch('http://127.0.0.1:'+(process.env.PORT||9333)+'/json')).json();
const pg = list.find((p) => p.url.includes('index.html') && !p.url.includes('surface='));
const ws = new WebSocket(pg.webSocketDebuggerUrl);
let id = 0; const wait = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait[d.id]) { wait[d.id](d); delete wait[d.id]; } };
await new Promise((r) => (ws.onopen = r));
const call = (method, params = {}) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await call('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: e })).result?.result?.value;
const w = (ms) => new Promise((r) => setTimeout(r, ms));
await ev("document.querySelector('.rc31').click();1"); await w(900); await ev("[...document.querySelectorAll('.rp9-tab')][2].click();1"); await w(500);
const fs = await import('fs');
for (const g of process.argv.slice(2)) {
  const orig = ['plinko','mines','crash','limbo','hilo','towers','keno','slots'].includes(g);
  await ev(`document.querySelector('.gm32-tile.${orig ? 'orig.' : ''}${g}').click();1`); await w(800);
  const r = await ev("(()=>{const b=document.querySelector('.gm32-modal').getBoundingClientRect();return JSON.stringify({x:b.x,y:b.y,width:b.width,height:b.height})})()");
  const clip = JSON.parse(r);
  const shot = await call('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 0.6 } });
  fs.writeFileSync(`/tmp/game-${g}.png`, Buffer.from(shot.result.data, 'base64'));
  await ev("document.querySelector('.gm32-x').click();1"); await w(400);
}
ws.close();
