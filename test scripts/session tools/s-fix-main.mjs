// The main process on its own: the real start.js and main.js with a stand-in for Electron (../main-stub.cjs), each case in a new
// process on a new folder. Saving, damaged files, backups, the key move, the connector, connected programs, links, windows.
// node s-fix-main.mjs [part of a case name]   -> ALL OK or FAILED n. Needs no running app and touches no real data.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const here = path.dirname(self);
const require = createRequire(import.meta.url);
const app = path.join(here, '..', '..', 'source', 'app');
const doc = (title, extra = {}) => ({ version: 2, tasks: [{ id: 't1', title, done: false }], lists: [], sessions: [], settings: { theme: 'light', longBreakEvery: 4 }, timer: { status: 'idle', mode: 'focus', cycle: 0 }, interface: {}, updatedAt: Date.now() - 1000, ...extra });
const day = (back) => { const d = new Date(Date.now() - back * 86400000); return 'Prodi ' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json'; };
// Fake keys, made here. None is real.
const KEY = 'sk-ant-' + 'fake'.repeat(6);
const KEY2 = 'gsk_' + 'fake'.repeat(6);

const cases = {
  async 'damaged file with a backup'({ dir, ok, stub }) {
    fs.mkdirSync(path.join(dir, 'Backups'));
    fs.writeFileSync(path.join(dir, 'Backups', day(2)), JSON.stringify(doc('older')));
    fs.writeFileSync(path.join(dir, 'Backups', day(1)), JSON.stringify(doc('yesterday')));
    const broken = JSON.stringify(doc('today')).slice(0, 60);
    fs.writeFileSync(path.join(dir, 'prodi.json'), broken);
    await stub.start();
    const loaded = await stub.invoke('document:load');
    if (!loaded) stub.send('document:save', doc('a new empty document', { updatedAt: Date.now() })); // what the page does when nothing loads
    await stub.wait(400);
    ok(loaded && loaded.tasks[0].title === 'yesterday', 'the newest good backup opens', loaded && loaded.tasks);
    const kept = fs.readdirSync(dir).filter((n) => n.startsWith('prodi.damaged-'));
    ok(kept.length === 1 && fs.readFileSync(path.join(dir, kept[0]), 'utf8') === broken, 'the damaged file is kept as it was', fs.readdirSync(dir));
    ok(JSON.parse(fs.readFileSync(path.join(dir, 'prodi.json'), 'utf8')).tasks[0].title === 'yesterday', 'the restored document is on disk');
    ok(stub.log.dialogs.length === 1, 'the person is told', stub.log.dialogs);
  },
  async 'empty file, no backup'({ dir, ok, stub }) {
    fs.writeFileSync(path.join(dir, 'prodi.json'), '');
    await stub.start();
    ok((await stub.invoke('document:load')) === null, 'nothing loads');
    ok(fs.readdirSync(dir).some((n) => n.startsWith('prodi.damaged-')), 'the empty file is kept', fs.readdirSync(dir));
    ok(stub.log.dialogs.length === 1, 'the person is told', stub.log.dialogs);
  },
  async 'a new user'({ dir, ok, stub }) {
    await stub.start();
    ok((await stub.invoke('document:load')) === null && !stub.log.dialogs.length && !fs.readdirSync(dir).some((n) => n.includes('damaged')), 'nothing is reported');
  },
  async 'a crash between writing and renaming'({ dir, ok, stub }) {
    fs.writeFileSync(path.join(dir, 'prodi.json'), '{"tasks":');
    fs.writeFileSync(path.join(dir, 'prodi.json.writing'), JSON.stringify(doc('the last save')));
    await stub.start();
    const loaded = await stub.invoke('document:load');
    ok(loaded && loaded.tasks[0].title === 'the last save', 'the finished temporary file is used', loaded);
  },
  async 'json of another shape'({ dir, ok, stub }) {
    fs.mkdirSync(path.join(dir, 'Backups'));
    fs.writeFileSync(path.join(dir, 'Backups', day(1)), JSON.stringify(doc('yesterday')));
    fs.writeFileSync(path.join(dir, 'prodi.json'), '[]');
    await stub.start();
    const loaded = await stub.invoke('document:load');
    ok(loaded && loaded.tasks && loaded.tasks[0].title === 'yesterday', 'a file that is not a document counts as damaged', loaded);
    ok(!stub.log.errors.length, 'no error', stub.log.errors);
  },
  async 'an old document without a timer'({ dir, ok, stub }) {
    const old = doc('old'); delete old.timer; delete old.settings;
    fs.writeFileSync(path.join(dir, 'prodi.json'), JSON.stringify(old));
    await stub.start();
    const loaded = await stub.invoke('document:load');
    ok(loaded && loaded.tasks[0].title === 'old' && stub.main(), 'it opens', loaded);
    ok(!stub.log.errors.length, 'no error', stub.log.errors);
  },
  async 'saves that are not documents'({ dir, ok, stub }) {
    fs.writeFileSync(path.join(dir, 'prodi.json'), JSON.stringify(doc('mine')));
    await stub.start();
    for (const bad of [{}, [], { updatedAt: Date.now() + 10 }, { tasks: 'x', updatedAt: Date.now() + 10 }]) { try { stub.send('document:save', bad); } catch (error) { ok(false, 'a bad save throws', error.message); } }
    ok((await stub.invoke('document:load')).tasks[0].title === 'mine', 'the document stays', await stub.invoke('document:load'));
    stub.send('document:save', doc('older', { updatedAt: 5 }));
    ok((await stub.invoke('document:load')).tasks[0].title === 'mine', 'an older save is refused');
    const answer = stub.log.sent.filter((m) => m.channel === 'document:changed').pop();
    ok(answer && answer.args[0].tasks[0].title === 'mine', 'and the window gets the current document back');
    let refused = false; try { await stub.invokeFrom('file:///tmp/other.html', 'document:load'); } catch { refused = true; }
    ok(refused, 'another page gets nothing');
  },
  async 'a disk that can not be written'({ dir, ok, stub }) {
    await stub.start();
    stub.send('document:save', doc('first', { updatedAt: Date.now() }));
    await stub.wait(400);
    const real = fs.renameSync; let failing = true;
    fs.renameSync = (...a) => { if (failing && String(a[1]).endsWith('prodi.json')) { const e = new Error('ENOSPC: no space left on device'); e.code = 'ENOSPC'; throw e; } return real(...a); };
    stub.send('document:save', doc('second', { updatedAt: Date.now() + 5 }));
    await stub.wait(500);
    ok(JSON.parse(fs.readFileSync(path.join(dir, 'prodi.json'), 'utf8')).tasks[0].title === 'first', 'the last good file is untouched');
    ok(!fs.existsSync(path.join(dir, 'prodi.json.writing')), 'the half written file is removed');
    await stub.wait(6000);
    ok(stub.log.dialogs.length === 1, 'the person is told once', stub.log.dialogs);
    stub.control.dialogAnswer = 0;
    stub.electron.app.quit();
    ok(!stub.main().isDestroyed(), 'quitting asks first and can be cancelled');
    failing = false;
    await stub.wait(5500);
    ok(JSON.parse(fs.readFileSync(path.join(dir, 'prodi.json'), 'utf8')).tasks[0].title === 'second', 'it is saved by itself once there is room', stub.log.errors);
    stub.main().close();
    ok(!stub.main().isDestroyed(), 'after a cancelled quit the close button hides the window again');
  },
  async 'quit right after an edit'({ dir, ok, stub }) {
    await stub.start();
    stub.send('document:save', doc('one', { updatedAt: Date.now() }));
    // A field the page only commits while its window closes.
    stub.control.whileClosing = () => stub.send('document:save', doc('typed while quitting', { updatedAt: Date.now() + 50 }));
    stub.electron.app.quit();
    ok(JSON.parse(fs.readFileSync(path.join(dir, 'prodi.json'), 'utf8')).tasks[0].title === 'typed while quitting', 'the last edit is on disk');
  },
  async 'edits without a pause'({ dir, ok, stub }) {
    await stub.start();
    for (let i = 0; i < 30; i += 1) { stub.send('document:save', doc('edit ' + i, { updatedAt: Date.now() + i })); await stub.wait(100); }
    ok(fs.existsSync(path.join(dir, 'prodi.json')), 'something is on disk after 3 seconds of typing');
  },
  async 'daily backups'({ dir, ok, stub }) {
    const folder = path.join(dir, 'Backups'); fs.mkdirSync(folder);
    for (let i = 1; i <= 20; i += 1) fs.writeFileSync(path.join(folder, day(i)), JSON.stringify(doc('day ' + i)));
    fs.writeFileSync(path.join(folder, 'My own copy.json'), '{}');
    fs.writeFileSync(path.join(folder, 'Prodi CRM 2020-01-01.sqlite'), 'x');
    const real = fs.copyFileSync; let half = true;
    fs.copyFileSync = (from, to, ...rest) => { if (half && String(to).includes('Backups')) { fs.writeFileSync(to, '{"tas'); throw new Error('ENOSPC'); } return real(from, to, ...rest); };
    await stub.start();
    stub.send('document:save', doc('today', { updatedAt: Date.now() }));
    await stub.wait(400);
    ok(!fs.existsSync(path.join(folder, day(0))), 'a backup that failed half way does not count as the backup of the day', fs.readdirSync(folder));
    half = false;
    stub.send('document:save', doc('today', { updatedAt: Date.now() + 5 }));
    await stub.wait(400);
    const left = fs.readdirSync(folder);
    ok(left.includes(day(0)) && JSON.parse(fs.readFileSync(path.join(folder, day(0)), 'utf8')).tasks[0].title === 'today', 'the next save makes it');
    ok(left.filter((n) => /^Prodi \d/.test(n)).length === 14 && left.includes(day(13)) && !left.includes(day(14)), '14 days are kept', left);
    ok(left.includes('My own copy.json') && left.includes('Prodi CRM 2020-01-01.sqlite'), 'other files stay', left);
  },
  async 'keys move to the keychain'({ dir, ok, stub }) {
    fs.mkdirSync(path.join(dir, 'Backups'));
    const withKeys = doc('t', { settings: { aiKey: KEY, deep: { groq: KEY2 }, longBreakEvery: 4 } });
    for (const name of ['prodi.json', path.join('Backups', day(1)), 'prodi.before-1.6.0.json']) fs.writeFileSync(path.join(dir, name), JSON.stringify(withKeys));
    await stub.start();
    await stub.wait(400);
    const files = fs.readdirSync(dir, { recursive: true }).filter((n) => String(n).endsWith('.json'));
    const leaking = files.filter((n) => { const text = fs.readFileSync(path.join(dir, String(n)), 'utf8'); return text.includes(KEY) || text.includes(KEY2); });
    ok(!leaking.length, 'no file holds a key', leaking);
    ok((await stub.invoke('secret:get', 'prodi.aiKey.anthropic')) === 'prodi-key:anthropic' && (await stub.invoke('secret:get', 'prodi.aiKey.groq')) === 'prodi-key:groq', 'both keys are stored');
    ok(JSON.parse(fs.readFileSync(path.join(dir, 'Backups', day(1)), 'utf8')).tasks.length === 1, 'the backup still opens');
    const loaded = await stub.invoke('document:load');
    ok(loaded.settings.longBreakEvery === 4 && loaded.settings.aiKey === undefined, 'the other settings stay', loaded.settings);
  },
  async 'keychain refused'({ dir, ok, stub }) {
    stub.control.keychain = false;
    fs.writeFileSync(path.join(dir, 'prodi.json'), JSON.stringify(doc('t', { settings: { aiKey: KEY } })));
    await stub.start();
    ok((await stub.invoke('document:load')).settings.aiKey === KEY, 'the key stays where it was');
    stub.electron.app.quit();
    ok(fs.readFileSync(path.join(dir, 'prodi.json'), 'utf8').includes(KEY), 'also on disk');
  },
  async 'the copy before the key move fails half way'({ dir, ok, stub }) {
    const text = JSON.stringify(doc('t', { settings: { aiKey: KEY } }));
    fs.writeFileSync(path.join(dir, 'prodi.json'), text);
    const real = fs.copyFileSync;
    fs.copyFileSync = (from, to, ...rest) => { if (String(to).includes('before-keymove')) { fs.writeFileSync(to, text.slice(0, 20)); throw new Error('ENOSPC'); } return real(from, to, ...rest); };
    await stub.start();
    ok((await stub.invoke('document:load')).settings.aiKey === KEY, 'nothing is changed');
    ok(!fs.existsSync(path.join(dir, 'prodi.before-keymove.json')), 'no broken copy is left to be trusted later', fs.readdirSync(dir));
  },
  async 'secrets.json that can not be read'({ dir, ok }) {
    const { createSecretStore } = require(path.join(app, 'secret-store.js'));
    const file = path.join(dir, 'secrets.json');
    const store = createSecretStore({ file: () => file, safeStorage: { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from(t), decryptString: (b) => b.toString() } });
    store.write('prodi.aiKey.openai', 'a'); 
    const before = fs.readFileSync(file, 'utf8');
    fs.chmodSync(file, 0o000);
    let result = null; try { result = store.write('prodi.aiKey.groq', 'b'); } catch {}
    fs.chmodSync(file, 0o600);
    ok(fs.readFileSync(file, 'utf8') === before && result !== true, 'the other keys are not wiped', fs.readFileSync(file, 'utf8'));
  },
  async 'the connector'({ dir, ok, stub }) {
    const http = require('node:http'); const net = require('node:net');
    const port = 47000 + (process.pid % 900);
    fs.writeFileSync(path.join(dir, 'connector.json'), JSON.stringify({ enabled: false, access: 'full', port }));
    await stub.start();
    const state = await stub.invoke('connector:set', { enabled: true });
    ok(state.running, 'it starts', state);
    const token = await stub.invoke('connector:token');
    const ask = (chunks, options = {}) => new Promise((resolve) => {
      const request = http.request({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: { authorization: 'Bearer ' + token, ...options.headers }, ...options.request }, (response) => { let text = ''; response.setEncoding('utf8'); response.on('data', (c) => { text += c; }); response.on('end', () => resolve({ status: response.statusCode, text })); });
      request.on('error', (error) => resolve({ error: error.code })); request.setTimeout(1500, () => { request.destroy(); resolve({ error: 'timeout' }); });
      (async () => { for (const c of chunks) { request.write(c); await stub.wait(60); } request.end(); })();
    });
    ok((await ask(['{}'], { headers: { authorization: 'Bearer wrong' } })).status === 401, 'a wrong token is refused');
    ok((await ask(['{}'], { headers: { origin: 'https://example.com' } })).status === 403, 'a web page is refused');
    ok((await ask(['{}'], { headers: { host: 'evil.example:' + port } })).status === 421, 'another host name is refused');
    const odd = await new Promise((resolve) => { const s = net.connect(port, '127.0.0.1', () => s.write('GET // HTTP/1.1\r\nHost: 127.0.0.1:' + port + '\r\nConnection: close\r\n\r\n')); let t = ''; s.on('data', (d) => { t += d; }); s.on('close', () => resolve(t)); setTimeout(() => { s.destroy(); resolve(t); }, 1000); });
    ok(/ 40[04] /.test(odd) && !stub.log.errors.length, 'an odd address is answered, not a crash', [odd.slice(0, 40), stub.log.errors[0]]);
    ok(/-32600/.test((await ask(['null'])).text || ''), 'null is answered', stub.log.errors.pop());
    ok(/-32600/.test((await ask(['[null]'])).text || ''), 'a list with null is answered', stub.log.errors.pop());
    // Arabic text cut in the middle of a letter by the network.
    const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_task', arguments: { title: 'مهمة' } } }));
    const at = body.indexOf(Buffer.from('مهمة')) + 1;
    const waiting = ask([body.subarray(0, at), body.subarray(at)]);
    await stub.wait(300);
    const call = stub.log.sent.filter((m) => m.channel === 'connector:call').pop();
    ok(call && call.args[2].title === 'مهمة', 'Arabic text arrives whole', call && call.args[2]);
    if (call) stub.send('connector:result', call.args[0], { ok: true, text: 'done' });
    ok(/done/.test((await waiting).text || ''), 'the answer comes back');
    // Fast switching: the last choice wins and no old port stays open.
    await stub.invoke('connector:set', { enabled: false });
    const all = await Promise.all([stub.invoke('connector:set', { enabled: true }), stub.invoke('connector:set', { port: port + 1000 }), stub.invoke('connector:set', { enabled: false })]);
    await stub.wait(100);
    const open = (p) => new Promise((resolve) => { const s = net.connect(p, '127.0.0.1', () => { s.destroy(); resolve(true); }); s.on('error', () => resolve(false)); });
    ok(!(await open(port)) && !(await open(port + 1000)), 'off means nothing listens', all.map((s) => s.running));
    const blocker = http.createServer(() => {}); await new Promise((r) => blocker.listen(port, '127.0.0.1', r));
    const busy = await stub.invoke('connector:set', { enabled: true, port });
    ok(!busy.running && /in use/.test(busy.error), 'a port in use is said', busy);
    await new Promise((r) => blocker.close(r));
    ok((await stub.invoke('connector:set', { enabled: true })).running, 'and works once it is free');
    stub.electron.app.quit();
  },
  async 'connector.json with a bad port'({ dir, ok, stub }) {
    fs.writeFileSync(path.join(dir, 'connector.json'), JSON.stringify({ enabled: true, port: 99999 }));
    await stub.start(); await stub.wait(100);
    ok(!stub.log.errors.length, 'no error', stub.log.errors);
    stub.electron.app.quit();
  },
  async 'a program that ends at once'({ ok, stub }) {
    await stub.start();
    for (let i = 0; i < 6; i += 1) await stub.invoke('mcp:save', { name: 'gone ' + i, command: '/usr/bin/true', args: [] });
    const { StdioTransport } = require(path.join(app, 'mcp-host.js'));
    const deaf = new StdioTransport({ command: '/bin/sh', args: ['-c', 'exec 0<&-; sleep 2'] }, () => {}, () => {});
    await deaf.start();
    await stub.wait(500);
    try { deaf.send({ jsonrpc: '2.0', id: 1, method: 'ping' }); } catch {}
    await stub.wait(6000);
    ok(!stub.log.errors.length, 'no error in the main process', stub.log.errors[0]);
    ok((await stub.invoke('mcp:list')).every((s) => s.status === 'error'), 'the connection says it stopped', (await stub.invoke('mcp:list')).map((s) => s.status));
  },
  async 'a program removed while it starts'({ dir, ok, stub }) {
    await stub.start();
    const pidFile = path.join(dir, 'pid');
    const id = await stub.invoke('mcp:save', { name: 'late', command: '/bin/sh', args: ['-c', 'echo $$ > "' + pidFile + '"; exec sleep 60'] });
    await stub.invoke('mcp:remove', id);
    await stub.wait(8000);
    const alive = fs.existsSync(pidFile) && (() => { try { process.kill(Number(fs.readFileSync(pidFile, 'utf8')), 0); return true; } catch { return false; } })();
    if (alive) process.kill(Number(fs.readFileSync(pidFile, 'utf8')), 'SIGKILL');
    ok(!alive, 'it does not keep running');
  },
  async 'a program that ignores the stop signal'({ dir, ok, stub }) {
    await stub.start();
    const pidFile = path.join(dir, 'pids');
    const child = "trap '' TERM; echo $$ >> \"" + pidFile + "\"; while :; do sleep 0.2; done";
    await stub.invoke('mcp:save', { name: 'stubborn', command: '/bin/sh', args: ['-c', "trap '' TERM; echo $$ >> \"" + pidFile + "\"; /bin/sh -c '" + child.replace(/'/g, "'\\''") + "' & wait"] });
    await stub.wait(1500);
    const pids = () => (fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8').trim().split('\n').map(Number) : []);
    ok(pids().length === 2, 'the program and its helper run', pids());
    stub.electron.app.quit();
    // The app is gone at this point; the parent process looks for leftovers.
    console.log('PIDS ' + pids().join(' '));
  },
  async 'connections while the keychain is locked'({ dir, ok, stub }) {
    await stub.start();
    const file = path.join(dir, 'mcp-servers.json');
    const keep = await stub.invoke('mcp:save', { name: 'keep', url: 'https://example.invalid/mcp', headers: { 'x-key': 'secret-one' }, enabled: false });
    const drop = await stub.invoke('mcp:save', { name: 'drop', url: 'https://example.invalid/b', headers: {}, enabled: false });
    const sealed = JSON.parse(fs.readFileSync(file, 'utf8')).servers[0].headers['x-key'];
    stub.control.sealBroken = true;
    await stub.invoke('mcp:remove', drop);
    ok(JSON.parse(fs.readFileSync(file, 'utf8')).servers[0].headers['x-key'] === sealed, 'removing one keeps the secrets of the others', JSON.parse(fs.readFileSync(file, 'utf8')).servers[0].headers);
    await stub.invoke('mcp:save', { id: keep, name: 'renamed', headers: { 'x-key': '••••' } });
    const after = JSON.parse(fs.readFileSync(file, 'utf8')).servers[0];
    ok(after.name === 'renamed' && after.headers['x-key'] === sealed, 'renaming keeps the secret too', after);
    stub.control.sealBroken = false;
    await stub.invoke('mcp:save', { id: keep, name: 'renamed', headers: { 'x-key': 'secret-two' } });
    ok(JSON.parse(fs.readFileSync(file, 'utf8')).servers[0].headers['x-key'] !== sealed, 'a new secret is stored');
  },
  async 'the widget on a display that is gone'({ dir, ok, stub }) {
    fs.writeFileSync(path.join(dir, 'windows.json'), JSON.stringify({ widget: { x: 5000, y: 200, width: 380, height: 400 } }));
    fs.writeFileSync(path.join(dir, 'prodi.json'), JSON.stringify(doc('t', { settings: { desktopWidget: true } })));
    await stub.start();
    const widget = stub.surface('widget');
    ok(widget && widget.bounds.x < 1440, 'it opens where it can be seen', widget && widget.bounds);
    const second = { id: 2, bounds: { x: 1440, y: 0, width: 1440, height: 900 }, workArea: { x: 1440, y: 0, width: 1440, height: 900 }, scaleFactor: 1 };
    stub.screen.displays.push(second);
    widget.setBounds({ x: 2000, y: 100 }); widget.shown = true;
    stub.screen.displays.pop(); stub.screen.emit('display-removed', {});
    await stub.wait(600);
    ok(widget.bounds.x < 1440, 'and comes back when its display is unplugged', widget.bounds);
  },
  async 'the main window hidden while its display goes'({ ok, stub }) {
    await stub.start();
    const win = stub.main();
    win.setBounds({ x: 3000, y: 100 }); win.shown = false;
    stub.screen.emit('display-removed', {});
    await stub.wait(500);
    stub.electron.app.emit('activate');
    await stub.wait(400);
    ok(win.bounds.x < 1440, 'it opens on a display that exists', win.bounds);
  },
  async 'the page process crashes'({ ok, stub }) {
    await stub.start();
    const contents = stub.main().webContents;
    contents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 5 });
    await stub.wait(1500);
    ok(contents.reloads === 1, 'the page loads again', contents.reloads);
    for (let i = 0; i < 6; i += 1) { contents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 5 }); await stub.wait(20); }
    await stub.wait(1500);
    ok(contents.reloads <= 3, 'but not for ever', contents.reloads);
    const before = contents.reloads;
    contents.emit('render-process-gone', {}, { reason: 'clean-exit', exitCode: 0 });
    await stub.wait(1200);
    ok(contents.reloads === before, 'a normal end is left alone');
  },
  async 'the spelling helper dies'({ ok, stub }) {
    if (process.platform !== 'darwin') return;
    await stub.start();
    await stub.invoke('spell:check', ['hello']);
    spawnSync('/usr/bin/pkill', ['-KILL', '-P', String(process.pid), 'osascript']);
    await stub.invoke('spell:check', ['wrold', 'again', 'three']);
    // The helper is stopped, then ended, while a question is on its way.
    const asking = stub.invoke('spell:check', ['another']);
    spawnSync('/usr/bin/pkill', ['-KILL', '-P', String(process.pid), 'osascript']);
    await asking; await stub.wait(300);
    ok(!stub.log.errors.length, 'no error in the main process', stub.log.errors[0]);
  },
  async 'copies of attachments'({ dir, ok }) {
    const copy = require(path.join(app, 'attach-copy.js'));
    const folder = path.join(dir, 'Attachments'); fs.mkdirSync(folder);
    const a = path.join(folder, 'abcdefgh12-Report.pdf'); fs.writeFileSync(a, 'one');
    ok(copy.attachCopyTo(folder, a, a).error === 'denied', 'a file is not copied onto itself');
    ok(copy.attachCopyTo(folder, a, path.join(folder, 'ABCDEFGH12-report.PDF')).error === 'denied' || process.platform !== 'darwin', 'nor through another spelling of its name');
    fs.symlinkSync(folder, path.join(dir, 'link'));
    ok(copy.attachCopyTo(folder, a, path.join(dir, 'link', path.basename(a))).error === 'denied', 'nor through a link');
    ok(fs.readFileSync(a, 'utf8') === 'one', 'the stored file is whole');
    const out = path.join(dir, 'out'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 'x.pdf'), 'the old one');
    const real = fs.copyFileSync;
    fs.copyFileSync = (from, to) => { fs.writeFileSync(to, 'ha'); const e = new Error('ENOSPC'); e.code = 'ENOSPC'; throw e; };
    let failed = false; try { failed = Boolean(copy.attachCopyTo(folder, a, path.join(out, 'x.pdf')).error); } catch { failed = true; }
    const many = copy.attachCopyAll(folder, [{ path: a, name: 'y.pdf' }], out);
    fs.copyFileSync = real;
    ok(failed && fs.readFileSync(path.join(out, 'x.pdf'), 'utf8') === 'the old one', 'a copy that fails keeps the file it would replace', fs.readFileSync(path.join(out, 'x.pdf'), 'utf8'));
    ok(many.failed === 1 && JSON.stringify(fs.readdirSync(out)) === '["x.pdf"]', 'and leaves no half file', fs.readdirSync(out));
  },
  async 'opening a team file by its name'({ dir, ok, stub }) {
    const folder = path.join(dir, 'Attachments'); fs.mkdirSync(folder);
    const stored = path.join(folder, 'a'.repeat(64)); fs.writeFileSync(stored, 'the original');
    let opened = ''; stub.electron.shell.openPath = async (full) => { opened = full; return ''; };
    await stub.start();
    await stub.invoke('attach:open', stored, 'Plan.txt');
    ok(path.basename(opened) === 'Plan.txt', 'it opens with its real name', opened);
    fs.writeFileSync(opened, 'edited in place');
    ok(fs.readFileSync(stored, 'utf8') === 'the original', 'editing it does not change the stored file');
    opened = '';
    ok((await stub.invoke('attach:open', path.join(folder, '..', 'prodi.json'), 'x')) === 'denied' && !opened, 'a path out of the folder is refused');
  },
  async 'a link that opens the app'({ ok, stub }) {
    await stub.start();
    const link = 'prodi://add?title=From%20a%20shortcut';
    stub.electron.app.emit('open-url', { preventDefault() {} }, link);
    stub.main().webContents.emit('did-finish-load');
    const sent = () => stub.log.sent.filter((m) => m.channel === 'menu:action').map((m) => m.args[0]);
    ok(!sent().length, 'it waits: the page has loaded but does not listen yet', sent());
    stub.send('command', 'page:ready');
    ok(sent().join() === 'link:' + link, 'it is delivered once, when the page listens', sent());
    stub.electron.app.emit('open-url', { preventDefault() {} }, 'https://example.com');
    ok(sent().length === 1, 'other addresses are ignored');
  },
  async 'the prodi command without node'({ dir, ok, stub }) {
    process.env.HOME = dir;
    require('node:os').homedir = () => dir;
    fs.writeFileSync(path.join(dir, 'connector-token'), stub.electron.safeStorage.encryptString('prodi_test').toString('base64'));
    const access = fs.accessSync; fs.accessSync = () => { throw new Error('not in tests'); }; // never link into the real PATH
    await stub.start();
    const result = await stub.invoke('cli:install');
    fs.accessSync = access;
    const text = fs.readFileSync(result.command, 'utf8');
    ok(!text.includes('ELECTRON_RUN_AS_NODE'), 'it never starts the app itself (the app can not run as Node)');
    const run = spawnSync(result.command, ['help'], { env: { HOME: dir, PATH: '/usr/bin:/bin' }, encoding: 'utf8' });
    ok(/from the command line/.test(run.stdout) || /Node/.test(run.stderr), 'with a short PATH it finds Node or says what is missing', [run.status, run.stdout.slice(0, 80), run.stderr.slice(0, 200)]);
  },
};

if (process.env.PRODI_MAIN_CASE) {
  const dir = process.env.PRODI_USER_DATA;
  const stub = require('../main-stub.cjs');
  const ok = (cond, label, got) => console.log((cond ? 'ok   ' : 'FAIL ') + process.env.PRODI_MAIN_CASE + ': ' + label + (cond || got === undefined ? '' : '  got: ' + String(JSON.stringify(got)).slice(0, 300)));
  try { await cases[process.env.PRODI_MAIN_CASE]({ dir, ok, stub }); } catch (error) { ok(false, 'it runs', String(error.stack || error).slice(0, 400)); }
  process.exit(0);
}

let bad = 0;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-main-'));
const run = (name) => new Promise((resolve) => {
  const dir = path.join(root, name.replace(/[^a-z0-9]+/gi, '-')); fs.mkdirSync(dir);
  const child = spawn(process.execPath, ['--no-warnings', self], { env: { ...process.env, PRODI_USER_DATA: dir, PRODI_MAIN_CASE: name }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; let err = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
  const timer = setTimeout(() => { out += '\nFAIL ' + name + ': took too long'; child.kill('SIGKILL'); }, 40000);
  child.on('exit', async () => {
    clearTimeout(timer);
    const pids = /^PIDS (.*)$/m.exec(out);
    if (pids) {
      await new Promise((r) => setTimeout(r, 3000));
      const left = pids[1].split(' ').filter(Boolean).map(Number).filter((pid) => { try { process.kill(pid, 0); return true; } catch { return false; } });
      for (const pid of left) { try { process.kill(pid, 'SIGKILL'); } catch {} }
      out = out.replace(pids[0], (left.length ? 'FAIL ' : 'ok   ') + name + ': nothing is left running after quitting' + (left.length ? '  ' + left.length + ' left' : ''));
    }
    const lines = out.trim().split('\n').filter((l) => /^(ok|FAIL)/.test(l));
    if (!lines.length) lines.push('FAIL ' + name + ': no result ' + err.slice(-300));
    console.log(lines.join('\n'));
    bad += lines.filter((l) => l.startsWith('FAIL')).length;
    if (process.env.VERBOSE) console.log(err);
    resolve();
  });
});
await Promise.all(Object.keys(cases).filter((name) => name.includes(process.argv[2] || '')).map(run));
fs.rmSync(root, { recursive: true, force: true });
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
