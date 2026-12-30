// Teams: every word of the team screens exists in Spanish, Turkish and Arabic, and each answer of the server has its own sentence.
// PORT=<port> node s-fix-server.mjs   ends ALL OK or FAILED n
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = Number(process.env.PORT);
let bad = 0;
const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad += 1; };
const src = fs.readFileSync(path.join(ROOT, 'source/crm-page/mod-sync.js'), 'utf8');
const errors = /const prodiSyncErrors = \{([\s\S]*?)\n\};/.exec(src)[1];
const keys = [...new Set([...src.matchAll(/(?<![\w$])x\(("(?:[^"\\]|\\.)*")/g), ...errors.matchAll(/^\s*\w+: ("(?:[^"\\]|\\.)*"),/gm)].map((m) => JSON.parse(m[1])))];
check('the words were found in the source', keys.length > 80, keys.length);

const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const ws = new WebSocket(pages.find((p) => p.url.includes('index.html') && !p.url.includes('surface=')).webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const wait = {};
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait[d.id]) wait[d.id](d); };
const ev = async (expression) => { const r = await new Promise((ok) => { const i = ++id; wait[i] = ok; ws.send(JSON.stringify({ id: i, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); }); return r.result?.exceptionDetails ? 'ERR ' + r.result.exceptionDetails.exception?.description : r.result?.result?.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The dictionaries are read from the page the app shipped, since the page keeps them to itself.
const html = await ev(`fetch(location.href).then((r) => r.text()).catch(() => document.documentElement.outerHTML)`);
const has = (key) => html.includes('[' + JSON.stringify(key) + ', "') || html.includes(JSON.stringify(key) + ':"') || html.includes(JSON.stringify(key) + ': "');
const missing = keys.filter((k) => !has(k));
check('every word of the team screens has its translations', typeof html === 'string' && html.length > 1e6 && missing.length === 0, missing.slice(0, 12));
for (const code of ['already_member', 'limit_reached', 'busy', 'forbidden', 'rate_limited']) check('the answer "' + code + '" has its own sentence', new RegExp('\\n\\s*' + code + ': "').test(html.slice(html.indexOf('const prodiSyncErrors = {'), html.indexOf('const prodiSyncErrors = {') + 3000)), '');

// And on screen: the account page in each language.
for (const [lang, word] of [['es', 'Iniciar sesión'], ['tr', 'Oturum aç'], ['ar', 'تسجيل الدخول']]) {
  await ev(`(async () => { const b = window.prodiBridge, d = await b.load(); d.settings.language = ${JSON.stringify(lang)}; d.updatedAt = Math.max(Date.now(), d.updatedAt + 1); b.save(d); })()`);
  await sleep(700); await ev('location.reload()'); await sleep(3500);
  await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ',', metaKey: true, bubbles: true }))`); await sleep(900);
  const seen = await ev(`(async () => { for (const b of [...document.querySelectorAll('button')].filter((e) => /Teams|Equipos|Ekipler|الفرق|Team|Equipo|Ekip|الفريق/.test(e.textContent) && e.textContent.length < 40)) { b.click(); await new Promise((r) => setTimeout(r, 500)); if (document.body.innerText.includes(${JSON.stringify(word)})) return true; } return document.body.innerText.slice(0, 400); })()`);
  check('the team page is in ' + lang, seen === true, seen);
}
await ev(`(async () => { const b = window.prodiBridge, d = await b.load(); d.settings.language = 'en'; d.updatedAt = Math.max(Date.now(), d.updatedAt + 1); b.save(d); })()`);
await sleep(500);
ws.close();
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
process.exit(bad ? 1 : 0);
