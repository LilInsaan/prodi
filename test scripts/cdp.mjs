const list = await (await fetch('http://127.0.0.1:'+(process.env.PORT||9333)+'/json')).json();
const pg = list.find((p) => p.url.includes('index.html') && !p.url.includes('surface='));
const ws = new WebSocket(pg.webSocketDebuggerUrl);
let id = 0; const wait = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait[d.id]) { wait[d.id](d); delete wait[d.id]; } };
await new Promise((r) => (ws.onopen = r));
const call = (method, params = {}) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
if (process.argv[2]) { const ev = await call('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: process.argv[2] }); console.log(typeof (ev.result?.result?.value) === 'string' ? ev.result.result.value : JSON.stringify(ev.result?.result?.value ?? ev.result?.exceptionDetails?.exception?.description ?? ev)); }
ws.close();
