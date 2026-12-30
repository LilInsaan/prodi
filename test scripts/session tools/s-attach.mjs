// Attachments on a Scratchbook page and in the task panel: the tiles, the hover and keyboard actions, Download, Download all,
// Show in Finder and Remove, end to end through the real bridge. Run on the Linux test app (up-linux.sh) or the Mac test copy.
// The Save and folder dialogs are answered from the main process through its inspector: start Electron with --inspect=<port> and
// pass INSPECT=<port>; without it those steps are skipped. SHOTS=<folder> saves pictures. Ends ALL OK or FAILED n.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ev, send, close, sleep, shot } from './drive.mjs';
import { clickAt, focusEmulation, press } from './input.mjs';

let bad = 0;
const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const SHOTS = process.env.SHOTS || '';
const pic = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await shot(path.join(SHOTS, name + '.png')); } };
const J = async (expr) => JSON.parse(await ev(`(async()=>JSON.stringify(await (async()=>{${expr}})()))()`));

// The main process, for the dialogs (optional).
let main = null;
if (process.env.INSPECT) {
  const targets = await (await fetch('http://127.0.0.1:' + process.env.INSPECT + '/json')).json();
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  let id = 0; const wait = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait[d.id]) { wait[d.id](d); delete wait[d.id]; } };
  await new Promise((r) => (ws.onopen = r));
  const call = (method, params = {}) => new Promise((r) => { const i = ++id; wait[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  main = { ws, run: async (expression) => { const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, includeCommandLineAPI: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; } };
}

await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await focusEmulation(true);

// Seeds files by dropping them on a host, the way Finder does. Two pictures and three files.
const SEED = `
  const png = (color) => new Promise((r) => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 320, 240); g.fillStyle = '#fff'; g.beginPath(); g.arc(200, 110, 50, 0, 7); g.fill(); c.toBlob(r, 'image/png'); });
  const files = [
    new File([await png('#3A7BD5')], 'Whiteboard.png', { type: 'image/png' }),
    new File([await png('#E2725B')], 'Screenshot 2026-12-10.png', { type: 'image/png' }),
    new File([new Uint8Array(184320).fill(37)], 'Quarterly report.pdf', { type: 'application/pdf' }),
    new File([new Uint8Array(23552).fill(65)], 'Meeting notes for the product launch review.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
    new File([new Uint8Array(2400000).fill(80)], 'Assets.zip', { type: 'application/zip' }),
  ];
  const dt = new DataTransfer(); files.forEach((f) => dt.items.add(f));
  host.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  return true;`;
const center = async (selector, nth = 0) => J(`const el = document.querySelectorAll(${JSON.stringify(selector)})[${nth}]; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];`);
const hover = async (selector, nth = 0) => { const [x, y] = await center(selector, nth); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }); await sleep(250); };
const actsShown = (nth) => J(`const a = document.querySelectorAll('.att40-tile')[${nth}].querySelector('.att40-acts'); return getComputedStyle(a).opacity === '1' && getComputedStyle(a).pointerEvents !== 'none';`);

// ------------------------------------------------------------------ Scratchbook page
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(n=>(n.getAttribute('aria-label')||'')==='Scratchbook');e&&e.click();return !!e})()`); await sleep(1200);
await ev(`document.querySelector('.scratch-sheet .ProseMirror').editor.commands.setContent('<h2>Launch plan</h2><p>Notes from the review with the files below.</p><p>Next: send the report to the team.</p>')`);
check('drop seeds files on the page', await J(`const host = document.querySelector('.scratch-sheet'); ${SEED}`), false);
await sleep(2500);
const page = await J(`const s = document.querySelector('.att40.att40-page'); if (!s) return null; const cs = getComputedStyle(s);
  return { tiles: s.querySelectorAll('.att40-tile').length, images: s.querySelectorAll('.att40-image').length, imgs: [...s.querySelectorAll('.att40-image img')].filter((i) => i.complete && i.naturalWidth > 0).length,
    files: s.querySelectorAll('.att40-file').length, types: [...s.querySelectorAll('.att40-file .att40-type')].map((e) => e.textContent), border: cs.borderTopWidth, bg: cs.backgroundColor,
    head: s.querySelector('.att40-head h3').textContent, count: (s.querySelector('.att40-count') || {}).textContent, all: !!s.querySelector('.att40-all'),
    size: [...s.querySelectorAll('.att40-file small')].map((e) => e.textContent), tip: s.querySelector('.att40-file .att40-open').title,
    imgBox: (() => { const r = s.querySelector('.att40-image .att40-open').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })(),
    old: document.querySelectorAll('.cm7-files, .att33-page').length };`);
check('page shows 5 tiles: 2 pictures with thumbnails, 3 files', page && page.tiles === 5 && page.images === 2 && page.imgs === 2 && page.files === 3, page);
check('file chips carry type labels PDF, DOCX, ZIP', page && page.types.join() === 'PDF,DOCX,ZIP', page && page.types);
check('sizes read 180 KB, 23 KB, 2.3 MB', page && page.size.join() === '180 KB,23 KB,2.3 MB', page && page.size);
check('the full name is the tooltip', page && page.tip === 'Quarterly report.pdf', page && page.tip);
check('pictures are 96 by 72', page && page.imgBox.join() === '96,72', page && page.imgBox);
check('no card: no border, no background', page && page.border === '0px' && /rgba\(0, 0, 0, 0\)|transparent/.test(page.bg), page && [page.border, page.bg]);
check('heading Attachments with the count 5 and Download all', page && page.head === 'Attachments' && page.count === '5' && page.all, page);
check('the old list is gone', page && page.old === 0, page && page.old);
await ev(`document.querySelector('.att40-page').scrollIntoView({ block: 'center' })`); await sleep(300);
await pic('page');

// Hover and keyboard
check('actions are hidden until hover', !(await actsShown(2)), true);
await hover('.att40-file .att40-open', 0);
check('hover on a file shows its actions', await actsShown(2), false);
const labels = await J(`return [...document.querySelectorAll('.att40-tile')[2].querySelectorAll('.att40-act')].map((b) => b.getAttribute('aria-label') + '|' + b.title);`);
check('actions: Download, Show in Finder, Remove with tooltips', labels.join() === 'Download|Download,Show in Finder|Show in Finder,Remove|Remove', labels);
await pic('hover-file');
await hover('.att40-image .att40-open', 0);
check('hover on a picture shows its actions', await actsShown(0), false);
await pic('hover-image');
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 450, button: 'none' }); await sleep(200);
await ev(`document.querySelectorAll('.att40-tile')[3].querySelector('.att40-open').focus()`);
check('keyboard focus on a tile shows its actions', await actsShown(3), false);
await press('Tab'); await sleep(100);
check('Tab moves into the actions (Download)', await ev(`document.activeElement.getAttribute('aria-label')`) === 'Download', await ev(`document.activeElement.className`));
await ev(`document.activeElement.blur()`);

// Clicking a tile opens the file (shell.openPath). Counted in the main process.
if (main) {
  await main.run(`(() => { const { shell } = process.mainModule.require('electron'); globalThis.__att = { opened: [], revealed: [] }; globalThis.__attShell = { openPath: shell.openPath, show: shell.showItemInFolder };
    shell.openPath = async (p) => { __att.opened.push(p); return ''; }; shell.showItemInFolder = (p) => { __att.revealed.push(p); }; return 1; })()`);
  const [x, y] = await center('.att40-file .att40-open', 0); await clickAt(x, y); await sleep(500);
  const opened = JSON.parse(await main.run(`JSON.stringify(__att.opened)`));
  check('clicking a file tile opens it', opened.length === 1 && /Quarterly report\.pdf$/.test(opened[0]), opened);
  await hover('.att40-file .att40-open', 0);
  const [rx, ry] = await center('.att40-tile:nth-child(3) .att40-act:nth-child(2)'); await clickAt(rx, ry); await sleep(400);
  const revealed = JSON.parse(await main.run(`JSON.stringify(__att.revealed)`));
  check('Show in Finder reveals the stored file', revealed.length === 1 && /Quarterly report\.pdf$/.test(revealed[0]), revealed);
}

// Download and Download all, end to end: the dialogs are answered in the main process, the bridge copies the real files.
if (main) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'att-dl-'));
  fs.writeFileSync(path.join(out, 'Quarterly report.pdf'), 'already here');
  await main.run(`(() => { const { dialog, app } = process.mainModule.require('electron'); globalThis.__attDialog = { save: dialog.showSaveDialog, open: dialog.showOpenDialog };
    __att.asked = []; dialog.showSaveDialog = async (...a) => { const o = a[a.length - 1]; __att.asked.push({ kind: 'save', defaultPath: o.defaultPath, props: o.properties, downloads: app.getPath('downloads') }); return { canceled: false, filePath: ${JSON.stringify(out)} + '/saved.pdf' }; };
    dialog.showOpenDialog = async (...a) => { const o = a[a.length - 1]; __att.asked.push({ kind: 'open', defaultPath: o.defaultPath, props: o.properties }); return { canceled: false, filePaths: [${JSON.stringify(out)}] }; }; return 1; })()`);
  await hover('.att40-file .att40-open', 0);
  const [dx, dy] = await center('.att40-tile:nth-child(3) .att40-act:nth-child(1)'); await clickAt(dx, dy); await sleep(800);
  const asked = JSON.parse(await main.run(`JSON.stringify(__att.asked)`));
  check('Download asks with a Save dialog defaulting to Downloads/<original name>', asked.length === 1 && asked[0].kind === 'save' && asked[0].defaultPath === path.join(asked[0].downloads, 'Quarterly report.pdf') && asked[0].props.includes('showOverwriteConfirmation'), asked);
  const saved = path.join(out, 'saved.pdf');
  check('Download copies the stored bytes', fs.existsSync(saved) && fs.statSync(saved).size === 184320 && fs.readFileSync(saved)[0] === 37, fs.existsSync(saved) && fs.statSync(saved).size);
  check('a toast says it was saved', /Saved saved\.pdf/.test(await ev(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join('|')`)), await ev(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join('|')`));
  fs.unlinkSync(saved);
  const [ax, ay] = await center('.att40-page .att40-all'); await clickAt(ax, ay); await sleep(1500);
  const asked2 = JSON.parse(await main.run(`JSON.stringify(__att.asked)`));
  check('Download all asks for a folder', asked2.length === 2 && asked2[1].kind === 'open' && asked2[1].props.includes('openDirectory'), asked2);
  const names = fs.readdirSync(out).sort();
  check('Download all copies every file, a clash gets " 2"', JSON.stringify(names) === JSON.stringify(['Assets.zip', 'Meeting notes for the product launch review.docx', 'Quarterly report 2.pdf', 'Quarterly report.pdf', 'Screenshot 2026-12-10.png', 'Whiteboard.png']), names);
  check('the file already there is untouched', fs.readFileSync(path.join(out, 'Quarterly report.pdf'), 'utf8') === 'already here', '');
  check('pictures arrive whole', fs.readFileSync(path.join(out, 'Whiteboard.png')).subarray(1, 4).toString() === 'PNG', '');
  check('a toast says 5 files were saved', /Saved 5 files/.test(await ev(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join('|')`)), await ev(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join('|')`));
  // Refused: anything outside the Attachments folder, before any dialog opens.
  const refused = await J(`const b = window.prodiBridge; return [await b.attachDownload({ path: '/etc/passwd', name: 'x' }), await b.attachDownload({ path: '/tmp/../etc/hosts', name: 'x' }), await b.attachDownloadAll([{ path: '/etc/passwd', name: 'p' }])];`);
  const asked3 = JSON.parse(await main.run(`JSON.stringify(__att.asked)`));
  check('a source outside the Attachments folder is refused without a dialog', refused[0].error === 'denied' && refused[1].error === 'denied' && asked3.length === 2 && refused[2].error === 'denied', { refused, n: asked3.length });
  // Canceled dialog
  await main.run(`(() => { const { dialog } = process.mainModule.require('electron'); dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' }); return 1; })()`);
  await hover('.att40-file .att40-open', 0);
  const [cx, cy] = await center('.att40-tile:nth-child(3) .att40-act:nth-child(1)'); await clickAt(cx, cy); await sleep(600);
  check('a canceled Save dialog copies nothing and says nothing new', fs.readdirSync(out).length === 6, fs.readdirSync(out));
  await main.run(`(() => { const { dialog, shell } = process.mainModule.require('electron'); dialog.showSaveDialog = __attDialog.save; dialog.showOpenDialog = __attDialog.open; shell.openPath = __attShell.openPath; shell.showItemInFolder = __attShell.show; return 1; })()`);
  fs.rmSync(out, { recursive: true, force: true });
} else console.log('skip Download and Download all end to end (no INSPECT port)');

// Remove (as before: at once, and the stored file goes)
// a new profile's one-time "Christmas mode is on" card sits in the corner over the last tile: keep it and close it first
await ev(`(() => { const k = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Keep it'); if (k) k.click(); return !!k; })()`); await sleep(500);
const before = await J(`return [...document.querySelectorAll('.att40-page .att40-tile')].length;`);
await hover('.att40-file .att40-open', 2);
const [qx, qy] = await center('.att40-tile:nth-child(5) .att40-act.danger'); await clickAt(qx, qy); await sleep(700);
const after = await J(`return { n: document.querySelectorAll('.att40-page .att40-tile').length, names: [...document.querySelectorAll('.att40-page .att40-file b')].map((b) => b.textContent) };`);
check('Remove takes the file off the page', before === 5 && after.n === 4 && !after.names.includes('Assets.zip'), { before, after });

// ------------------------------------------------------------------ Task panel
await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a, .sidebar button, .sidebar a')].find(n=>/^Today/.test((n.getAttribute('aria-label')||n.textContent||'').trim()));e&&e.click();return !!e})()`); await sleep(900);
const [ix, iy] = await center('.add-input'); await clickAt(ix, iy); await send('Input.insertText', { text: 'Prepare the launch deck' }); await press('Enter'); await sleep(700);
await ev(`(()=>{const r=[...document.querySelectorAll('.task-row, .task')].find(e=>/Prepare the launch deck/.test(e.textContent));if(!r)return false;(r.querySelector('.task-title, .title')||r).click();return true})()`); await sleep(1200);
check('task panel opens', await ev(`!!document.querySelector('.tp7-inner')`), false);
await J(`const host = document.querySelector('.tp7-inner'); ${SEED}`); await sleep(2500);
const task = await J(`const s = document.querySelector('.tp7-inner .att40'); if (!s) return null; const r = s.getBoundingClientRect(); const tiles = [...s.querySelectorAll('.att40-tile')].map((t) => t.getBoundingClientRect());
  return { tiles: tiles.length, add: !!s.querySelector('.att40-head .att33-add'), all: !!s.querySelector('.att40-all'), inside: tiles.every((t) => t.left >= r.left - 1 && t.right <= r.right + 1), width: Math.round(r.width), h3: getComputedStyle(s.querySelector('h3')).fontSize };`);
check('task panel shows the same tiles, Attach files and Download all, nothing past the edge', task && task.tiles === 5 && task.add && task.all && task.inside, task);
await ev(`document.querySelector('.tp7-inner .att40').scrollIntoView({ block: 'center' })`); await sleep(300);
await hover('.tp7-inner .att40-file .att40-open', 1);
await pic('task-hover');

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
if (main) main.ws.close();
close();
