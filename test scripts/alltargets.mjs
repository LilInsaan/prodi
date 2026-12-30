const list = await (await fetch('http://127.0.0.1:'+(process.env.PORT||9333)+'/json')).json();
const w = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
await Promise.all(list.filter((p) => p.type === 'page').map(async (pg) => {
  const ws = new WebSocket(pg.webSocketDebuggerUrl);
  let id = 0; const wait = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait[d.id]) { wait[d.id](d); delete wait[d.id]; } };
  await new Promise((r) => (ws.onopen = r));
  const call = (method, params = {}) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  await call('Performance.enable');
  const get = (arr, n) => (arr.find((x) => x.name === n) || {}).value || 0;
  const a = (await call('Performance.getMetrics')).result.metrics; await w(8000);
  const b = (await call('Performance.getMetrics')).result.metrics;
  const vis = (await call('Runtime.evaluate', { expression: "document.visibilityState+' anims='+document.getAnimations().length+' canvases='+document.querySelectorAll('canvas').length", returnByValue: true })).result.result.value;
  out.push(pg.url.split('?')[1] || 'MAIN WINDOW', 'task ' + (((get(b, 'TaskDuration') - get(a, 'TaskDuration')) / 8) * 100).toFixed(0) + '% script ' + (((get(b, 'ScriptDuration') - get(a, 'ScriptDuration')) / 8) * 100).toFixed(0) + '% | ' + vis);
  ws.close();
}));
for (let i = 0; i < out.length; i += 2) console.log(out[i].padEnd(46), out[i + 1]);
