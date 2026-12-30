// Attachments through the team server, end to end with two real app instances and the REAL server (multiuser/server).
// Setup (separate fresh profiles, ports A and B):
//   on a Mac: PORT=9351 zsh up-min.sh attS-A ; PORT=9353 zsh up-min.sh attS-B, and PROFILES=${TMPDIR}prodi-test
//   ROOT=$PWD PORT=9351 up-linux.sh attS-A ; ROOT=$PWD PORT=9353 up-linux.sh attS-B
//   PORT_A=9351 PORT_B=9353 PROFILES=<folder holding the two profiles> PATH=<node 24>:$PATH node s-attach-sync.mjs
// Ana (A) signs up, makes a workspace, shares a list with a task, attaches a 5 MB file; the app uploads it. Ben (B) joins, sees the
// task with a cloud-only tile, opens it (fetch on demand) and the bytes must equal the original. Ends ALL OK or FAILED n.
// The shared list and the attachment are set through the bridge (the same calls the page makes); the tile states are read from B's page.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PA = Number(process.env.PORT_A || 9351), PB = Number(process.env.PORT_B || 9353);
const PROFILES = process.env.PROFILES || (process.env.TMPDIR||'/tmp')+'/prodi-test';
const SERVER_PORT = Number(process.env.SERVER_PORT || 18451);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let bad = 0;
const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000) { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await sleep(200); } return v; }

async function page(port) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const pg = list.find((p) => p.url.includes('index.html') && !p.url.includes('surface='));
  const ws = new WebSocket(pg.webSocketDebuggerUrl);
  let id = 0; const wait = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait[d.id]) { wait[d.id](d); delete wait[d.id]; } };
  await new Promise((r) => (ws.onopen = r));
  const call = (method, params = {}) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await call('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression }); if (r.result?.exceptionDetails) return 'ERR ' + (r.result.exceptionDetails.exception?.description || ''); return r.result?.result?.value; };
  const J = async (body) => JSON.parse(await ev(`(async()=>JSON.stringify(await (async()=>{${body}})()))()`));
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await call('Emulation.setFocusEmulationEnabled', { enabled: true });
  return { ev, J, call, close: () => ws.close() };
}

// The real server on a temp folder.
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'att-sync-'));
const server = spawn(process.execPath, [path.join(ROOT, 'multiuser/server/index.cjs')], { env: { ...process.env, DATA_DIR: data, REGISTRATION: 'open', PORT: String(SERVER_PORT), HOST: '127.0.0.1' }, stdio: process.env.DEBUG_SERVER ? 'inherit' : 'ignore' });
process.on('exit', () => server.kill('SIGKILL')); // also when a check throws: a server left behind would answer the next run
server.on('exit', (code) => { if (code) { console.log('FAIL the server did not start (is port ' + SERVER_PORT + ' in use?)'); process.exit(1); } });
const URL_ = `http://127.0.0.1:${SERVER_PORT}`;
await until(async () => { try { return (await fetch(URL_ + '/v1/me')).status > 0; } catch { return false; } }, 10000);
const finish = async () => { server.kill('SIGTERM'); await sleep(300); fs.rmSync(data, { recursive: true, force: true }); console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exit(bad ? 1 : 0); };

const A = await page(PA), B = await page(PB);
const rnd = Math.random().toString(36).slice(2, 8);
const signIn = (P, body) => P.J(`return await window.prodiBridge.syncCall('signIn', ${JSON.stringify({ server: URL_, password: 'correct horse battery', ...body })})`);
const a = await signIn(A, { create: true, name: 'Ana', email: `ana.${rnd}@example.test` });
check('Ana signs up', a.signedIn === true, a);
const ws = await A.J(`return await window.prodiBridge.syncCall('createWorkspace', { name: 'Acme' })`);
const org = ws.org && ws.org.id;
check('Ana makes a workspace', !!org, ws);
const inv = await A.J(`return await window.prodiBridge.syncCall('invite', { org: ${JSON.stringify(org)}, email: 'ben.${rnd}@example.test', role: 'member' })`);
const b = await signIn(B, { create: true, name: 'Ben', email: `ben.${rnd}@example.test`, invite: inv.link });
check('Ben joins with the invite', b.signedIn === true && b.orgs.some((o) => o.id === org), b);

// Ana: a shared list with a task, then the file.
const listId = 'list-' + rnd, taskId = 'task-' + rnd;
await A.J(`const b = window.prodiBridge; const d = await b.load();
  d.lists.push({ id: ${JSON.stringify(listId)}, name: 'Team plan', color: '#0E8798', order: 9, workspace: ${JSON.stringify(org)} });
  d.tasks.push({ id: ${JSON.stringify(taskId)}, title: 'Review the contract', notes: '', notesHtml: '', listId: ${JSON.stringify(listId)}, tags: [], priority: 'none', date: null, time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, createdAt: new Date().toISOString(), order: -9 });
  d.updatedAt = Math.max(Date.now(), d.updatedAt + 1); b.save(d); return 1;`);
await sleep(1500);
const bytes = crypto.randomBytes(5 * 1024 * 1024);
const want = crypto.createHash('sha256').update(bytes).digest('hex');
const saved = await A.J(`const b = window.prodiBridge; const bin = atob(${JSON.stringify(bytes.toString('base64'))}); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const s = await b.attachSave({ name: 'Contract draft.txt', data: u }); const d = await b.load();
  d.tasks.find((t) => t.id === ${JSON.stringify(taskId)}).attachments = [{ id: 'att-1', name: 'Contract draft.txt', type: 'text/plain', size: u.length, path: s.path, url: s.url, sha256: s.sha256 }];
  d.tasks.find((t) => t.id === ${JSON.stringify(taskId)}).notesHtml = '<p>See</p><div data-prodi-file="" data-id="blk1" data-name="Pasted plan.pdf" data-path="' + s.path + '" data-size="2048" data-type="application/pdf"></div><p>End</p>';
  d.updatedAt = Math.max(Date.now(), d.updatedAt + 1); b.save(d); return { sha: s.sha256, path: s.path };`);
check('the app hashes the file when it stores it', saved.sha === want, saved);

const blobFile = path.join(data, 'blobs', org, want.slice(0, 2), want.slice(2, 4), want);
const uploaded = await until(() => fs.existsSync(blobFile) && fs.statSync(blobFile).size === bytes.length, 30000);
check('the file went up to the server by itself (streamed, no whole-file read in the page)', uploaded, fs.existsSync(blobFile));
check('the bytes on the server equal the original', uploaded && fs.readFileSync(blobFile).equals(bytes), '');
const pend = await A.J(`return await window.prodiBridge.syncCall('blobs')`);
check('the queue is empty on Ana\'s side afterwards', Object.keys(pend.up || {}).length === 0, pend);
const usage = await A.J(`return await window.prodiBridge.syncCall('usage', { org: ${JSON.stringify(org)} })`);
check('usage reports the bytes', usage.blobBytes === bytes.length && usage.quotaBytes > 0, usage);

// Ben: the task arrives with the file as a cloud-only entry.
const bdoc = await until(async () => { const d = await B.J(`return await window.prodiBridge.load()`); const t = d.tasks.find((x) => x.id === taskId); return t && t.attachments && t.attachments.length ? t : null; }, 20000);
check('Ben sees the task with the attachment', !!bdoc, bdoc);
const entry = bdoc && bdoc.attachments[0];
check('the entry has name, size, hash and no local path (Ana\'s path never arrives)', entry && entry.name === 'Contract draft.txt' && entry.size === bytes.length && entry.sha256 === want && !entry.path && !JSON.stringify(bdoc).includes('/Attachments/'), entry);
const dirB = path.join(PROFILES, process.env.PROFILE_B || 'attS-B', 'Attachments');
check('nothing downloaded yet', !fs.existsSync(path.join(dirB, want)), '');

// Ben's page: open the task and look at the tile.
await B.ev(`(()=>{const r=[...document.querySelectorAll('button, a, .nav-item, .sidebar-item')].find(e=>/^Team plan/.test((e.textContent||'').trim()));if(r)r.click();return !!r})()`);
await sleep(1200);
await B.ev(`(()=>{const r=[...document.querySelectorAll('.hm-row, .task-row, .task')].find(e=>/Review the contract/.test(e.textContent));if(!r)return false;(r.querySelector('.hm-name, .task-title, .title')||r).click();return true})()`);
const tile = await until(() => B.J(`const t = document.querySelector('.att40-tile'); return t ? { cls: t.className, text: t.textContent } : null`), 8000);
check('the tile shows the file as in the cloud', tile && /att40-cloud/.test(tile.cls) && /Contract draft\.txt/.test(tile.text) && /In the cloud/.test(tile.text), tile);
if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); const r = await B.call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.SHOTS, 'ben-cloud-tile.png'), Buffer.from(r.result.data, 'base64')); }

// A file block pasted from the Scratchbook into the shared note: the team sees its name, never where it is on Ana's Mac.
const note = await B.J(`return (await window.prodiBridge.load()).tasks.find((t) => t.id === ${JSON.stringify(taskId)}).notesHtml`);
check('the file block in the note arrives without a path', /data-name="Pasted plan\.pdf"/.test(note) && !/data-path|\/Users\/|\/var\//.test(note), note);
const blk = await until(() => B.J(`const e = document.querySelector('.pf-block'); return e ? e.textContent : null`), 5000);
check('it shows as a card that says where the file is', blk && /Pasted plan\.pdf/.test(blk) && /Only on the Mac it was added from/.test(blk), blk);
await B.ev(`document.querySelector('.pf-block .pf-open').click()`);
check('clicking it says so too, instead of doing nothing', await until(() => B.J(`return [...document.querySelectorAll('.toast')].some((e) => /Only on the Mac it was added from/.test(e.textContent))`), 3000), '');
check('Ana still has the path of her file', (await A.J(`return (await window.prodiBridge.load()).tasks.find((t) => t.id === ${JSON.stringify(taskId)}).notesHtml`)).includes('data-path="' + saved.path + '"'), '');

// Click Open: the app fetches it to Attachments/<sha256>, checks the hash and renames it into place.
await B.ev(`document.querySelector('.att40-tile .att40-open').click()`);
const got = await until(() => fs.existsSync(path.join(dirB, want)), 20000);
check('opening the tile fetched the file to Attachments/<sha256>', got, fs.existsSync(dirB) && fs.readdirSync(dirB));
check('the downloaded bytes equal the original', got && fs.readFileSync(path.join(dirB, want)).equals(bytes), '');
check('no partial file is left', !fs.existsSync(dirB) || !fs.readdirSync(dirB).some((n) => n.endsWith('.part')), fs.readdirSync(dirB));
const after = await until(async () => { const d = await B.J(`return await window.prodiBridge.load()`); const t = d.tasks.find((x) => x.id === taskId); return t && t.attachments[0] && t.attachments[0].path ? t.attachments[0] : null; }, 8000);
check('afterwards the document entry points at the downloaded file', after && after.path === path.join(dirB, want), after);
const tile2 = await B.J(`const t = document.querySelector('.att40-tile'); return t ? t.className : null`);
check('the tile is an ordinary local tile again', tile2 && !/att40-cloud/.test(tile2), tile2);
// Refused: anything not a hash, and a file that is not there.
const bad1 = await B.J(`return await window.prodiBridge.syncCall('blobFetch', { org: ${JSON.stringify(org)}, sha256: '../../etc/passwd', size: 1 })`);
const bad2 = await B.J(`return await window.prodiBridge.syncCall('blobFetch', { org: ${JSON.stringify(org)}, sha256: ${JSON.stringify(crypto.createHash('sha256').update('nothing').digest('hex'))}, size: 7 })`);
check('a bad hash is refused', bad1.error === 'invalid', bad1);
check('a file that was never uploaded says so', bad2.error === 'not_uploaded', bad2);
const outsider = await B.J(`return await window.prodiBridge.syncCall('blobFetch', { org: '00000000-0000-4000-8000-000000000000', sha256: ${JSON.stringify(want)}, size: 7 })`);
check('another organisation is refused', !!outsider.error, outsider);

A.close(); B.close();
await finish();
