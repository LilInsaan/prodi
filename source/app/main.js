// Prodi for the Mac. The window shows the same interface as the web version; this file adds
// the file on disk, the menu bar countdown, the notch band, quick add, the desktop widget,
// Do Not Disturb during focus and the native menus.
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen, globalShortcut, dialog, shell, nativeTheme, session, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { registerMcp } = require('./mcp-host');
const { writeFileAtomically, copyFileAtomically, temporaryOf } = require('./atomic-write');
const { registerConnector } = require('./connector-server');
// autocorrect: begin
const { registerSpell } = require('./spell');
const menuWords = require('./menu-words');
const prodiSpell = registerSpell({ app, ipcMain, BrowserWindow });
// autocorrect: end
let mcpHost = null;
let connector = null;

// The Dock icon can follow the theme: the page draws it and sends a PNG.
ipcMain.on('dock:icon', (event, dataUrl) => {
  try {
    if (process.platform !== 'darwin' || !app.dock) return;
    if (dataUrl && (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,') || dataUrl.length > 3 * 1024 * 1024)) return;
    keepAppIcon(dataUrl);
    if (!dataUrl) {
      app.dock.setIcon(nativeImage.createFromPath(path.join(__dirname, 'assets', 'Prodi.icns')));
      return;
    }
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,') || dataUrl.length > 3 * 1024 * 1024) return;
    const image = nativeImage.createFromDataURL(dataUrl);
    if (!image.isEmpty()) app.dock.setIcon(image);
  } catch {}
});

// Every font family installed on this Mac, for the notes font menu. AppKit knows them all.
let fontFamilies = null;
const prodiAttachDir = () => path.join(app.getPath('userData'), 'Attachments');
// 1.0: files Prodi writes carry the macOS quarantine flag, like a download, so Gatekeeper still checks them.
const prodiQuarantine = (full) => { if (process.platform !== 'darwin') return; try { execFile('/usr/bin/xattr', ['-w', 'com.apple.quarantine', '0081;' + Math.floor(Date.now() / 1000).toString(16) + ';Prodi;', full], () => {}); } catch {} };
const prodiAttachInside = (target) => { const full = path.resolve(String(target || '')); return full.startsWith(prodiAttachDir() + path.sep) ? full : null; };
// A file fetched from the team is stored under its hash (no extension). To open or show it with its real name, a copy with
// that name goes in Attachments/named/<hash>/ (a clone, so it takes no space). Never a hard link: a program that saves in place would
// change the stored file too, and then it no longer matches its hash.
const prodiAttachNamed = (full, name) => {
  if (!full || !name || !/^[0-9a-f]{64}$/.test(path.basename(full))) return full;
  try {
    const folder = path.join(prodiAttachDir(), 'named', path.basename(full).slice(0, 16));
    const target = path.join(folder, require('./attach-copy').attachFileName(name, full));
    if (!fs.existsSync(target)) { fs.mkdirSync(folder, { recursive: true }); fs.copyFileSync(full, target, fs.constants.COPYFILE_FICLONE); prodiQuarantine(target); }
    return prodiAttachInside(target) || full;
  } catch { return full; }
};
ipcMain.handle('attach:save', (_event, file) => {
  const data = file && file.data ? Buffer.from(file.data) : null;
  if (!data || data.length > 50 * 1024 * 1024) return { error: 'too big' };
  fs.mkdirSync(prodiAttachDir(), { recursive: true });
  const safe = String((file && file.name) || 'file').replace(/[\/:*?"<>|\x00-\x1f]/g, '_').slice(-120) || 'file';
  const full = path.join(prodiAttachDir(), Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '-' + safe);
  fs.writeFileSync(full, data);
  prodiQuarantine(full);
  // The content hash names the file to teammates (sync/blobs.cjs); it is computed here, once, where the bytes already are.
  return { path: full, url: require('node:url').pathToFileURL(full).href, size: data.length, sha256: require('node:crypto').createHash('sha256').update(data).digest('hex') };
});
ipcMain.handle('attach:open', (_event, target, name) => { const full = prodiAttachNamed(prodiAttachInside(target), name); if (!full) return 'denied'; if (require('./attach-copy').attachNeedsReveal(full)) { shell.showItemInFolder(full); return ''; } return shell.openPath(full); });
// 1.1: the page may only show data: images (Content-Security-Policy), so a picture is sent as a small data URL.
ipcMain.handle('attach:thumb', (_event, target) => {
  const full = prodiAttachInside(target);
  if (!full) return null;
  try {
    const image = nativeImage.createFromPath(full);
    if (image.isEmpty()) return null;
    return (image.getSize().width > 480 ? image.resize({ width: 480 }) : image).toDataURL();
  } catch { return null; }
});
ipcMain.handle('attach:reveal', (_event, target, name) => { const full = prodiAttachNamed(prodiAttachInside(target), name); if (full) shell.showItemInFolder(full); return !!full; });
// A file fetched from the team (named by its hash) may serve other tasks too, so only files Prodi stored itself are deleted.
ipcMain.handle('attach:remove', (_event, target) => { const full = prodiAttachInside(target); try { if (full && !/^[0-9a-f]{64}$/.test(path.basename(full))) fs.unlinkSync(full); return !!full; } catch { return false; } });
// Download: a copy of a stored file goes where the person picks in the Save dialog (Downloads by default; the dialog asks
// before replacing a file). Download all: every file into one chosen folder, never replacing ("Report 2.pdf"). The source must
// be a file inside the Attachments folder (attach-copy.js).
const prodiAttachCopy = require('./attach-copy');
ipcMain.handle('attach:download', async (event, file) => {
  const source = prodiAttachCopy.attachSource(prodiAttachDir(), file && file.path);
  if (!source) return { error: 'denied' };
  const name = prodiAttachCopy.attachFileName(file.name, source);
  const owner = BrowserWindow.fromWebContents(event.sender);
  const options = { defaultPath: path.join(app.getPath('downloads'), name), properties: ['createDirectory', 'showOverwriteConfirmation'] };
  const pick = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
  if (!pick || pick.canceled || !pick.filePath) return { canceled: true };
  try {
    const done = prodiAttachCopy.attachCopyTo(prodiAttachDir(), source, pick.filePath);
    if (done.ok) prodiQuarantine(done.path);
    return done;
  } catch { return { error: 'failed' }; }
});
ipcMain.handle('attach:download-all', async (event, files) => {
  if (!Array.isArray(files) || !files.length || files.length > 500) return { error: 'denied' };
  const list = files.map((f) => ({ path: prodiAttachCopy.attachSource(prodiAttachDir(), f && f.path), name: f && f.name })).filter((f) => f.path);
  if (!list.length) return { error: 'denied' };
  const owner = BrowserWindow.fromWebContents(event.sender);
  const options = { defaultPath: app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] };
  const pick = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  if (!pick || pick.canceled || !pick.filePaths || !pick.filePaths[0]) return { canceled: true };
  const done = prodiAttachCopy.attachCopyAll(prodiAttachDir(), list, pick.filePaths[0]);
  for (const full of done.paths || []) prodiQuarantine(full);
  return { ok: done.ok, folder: done.folder, count: done.count, failed: done.failed + files.length - list.length };
});

// Voice: push to talk for Spark. Only the helper in the app bundle runs, with a language from a short list.
let prodiVoiceProc = null;
let prodiVoiceCancelled = false;
const prodiVoiceLocales = new Set(['en-US', 'es-ES', 'ar-SA', 'tr-TR']);
function prodiVoiceSend(payload) {
  for (const window of BrowserWindow.getAllWindows()) { try { if (!window.isDestroyed() && window === mainWindow) window.webContents.send('voice:event', payload); } catch {} }
}
function prodiVoiceHelper() {
  const candidates = [path.join(process.resourcesPath || '', 'prodi-listen'), path.join(__dirname, '..', 'prodi-listen'), path.join(__dirname, 'prodi-listen')];
  return candidates.find((file) => { try { return fs.statSync(file).isFile(); } catch { return false; } }) || null;
}
ipcMain.handle('voice:start', (_event, locale) => {
  const helper = prodiVoiceHelper();
  if (!helper) return { ok: false, error: 'missing' };
  if (prodiVoiceProc) { try { prodiVoiceProc.kill('SIGKILL'); } catch {} prodiVoiceProc = null; }
  const language = prodiVoiceLocales.has(locale) ? locale : 'en-US';
  let child;
  try { child = require('node:child_process').spawn(helper, [language], { stdio: ['pipe', 'pipe', 'ignore'] }); } catch { return { ok: false, error: 'missing' }; }
  prodiVoiceProc = child;
  prodiVoiceCancelled = false;
  let buffer = '';
  let ended = false;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (!line || prodiVoiceCancelled || prodiVoiceProc !== child) continue;
      try { const event = JSON.parse(line); if (event && typeof event.type === 'string') prodiVoiceSend(event); } catch {}
    }
  });
  child.stdin.on('error', () => {});
  child.on('error', () => { if (prodiVoiceProc === child) { prodiVoiceProc = null; prodiVoiceSend({ type: 'error', message: 'The listener could not start.' }); } });
  child.on('exit', (code) => {
    if (ended) return;
    ended = true;
    const mine = prodiVoiceProc === child;
    if (mine) prodiVoiceProc = null;
    if (mine && !prodiVoiceCancelled) prodiVoiceSend({ type: 'exit', code });
  });
  return { ok: true };
});
ipcMain.handle('voice:stop', () => { if (prodiVoiceProc) { try { prodiVoiceProc.kill('SIGTERM'); } catch {} } return true; });
ipcMain.handle('voice:cancel', () => { prodiVoiceCancelled = true; if (prodiVoiceProc) { try { prodiVoiceProc.kill('SIGKILL'); } catch {} prodiVoiceProc = null; } return true; });
app.on('before-quit', () => { if (prodiVoiceProc) { try { prodiVoiceProc.kill('SIGKILL'); } catch {} } });
function prodiVoiceShortcut() {
  if (testing) return;
  try {
    globalShortcut.register('Control+Alt+Space', () => {
      if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      const tell = () => { try { mainWindow.webContents.send('voice:shortcut'); } catch {} };
      if (mainWindow.webContents.isLoading()) mainWindow.webContents.once('did-finish-load', () => setTimeout(tell, 400)); else tell();
    });
  } catch (error) { console.error('Voice shortcut unavailable', error); }
}
ipcMain.handle('attach:pack', () => {
  const dir = prodiAttachDir();
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  let total = 0;
  const out = [];
  for (const name of names) {
    const full = path.join(dir, name);
    try { const stat = fs.statSync(full); if (!stat.isFile()) continue; total += stat.size; if (total > 400 * 1024 * 1024) break; out.push({ path: full, url: require('node:url').pathToFileURL(full).href, name, data: fs.readFileSync(full).toString('base64') }); } catch {}
  }
  return out;
});
ipcMain.handle('attach:restore', (_event, file) => {
  const data = file && typeof file.data === 'string' ? Buffer.from(file.data, 'base64') : null;
  if (!data) return null;
  fs.mkdirSync(prodiAttachDir(), { recursive: true });
  const safe = String((file && file.name) || 'file').replace(/[\/:*?"<>|\x00-\x1f]/g, '_').slice(-140) || 'file';
  let full = path.join(prodiAttachDir(), safe);
  if (fs.existsSync(full)) full = path.join(prodiAttachDir(), Date.now().toString(36) + '-' + safe);
  fs.writeFileSync(full, data);
  prodiQuarantine(full);
  return { path: full, url: require('node:url').pathToFileURL(full).href };
});
// 2.27: the prodi command. Copies the CLI out of the app, writes its access details to a private file and a
// small launcher that runs it with Node, then links it onto the PATH.
ipcMain.handle('cli:install', () => {
  const os = require('node:os');
  const userData = app.getPath('userData');
  let token = '';
  try { const raw = fs.readFileSync(path.join(userData, 'connector-token'), 'utf8'); token = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(raw, 'base64')) : ''; } catch {}
  if (!token) return { error: 'Turn the connector on above first, so there is an access token to use.' };
  let port = 47320;
  try { port = JSON.parse(fs.readFileSync(path.join(userData, 'connector.json'), 'utf8')).port || 47320; } catch {}
  const home = path.join(os.homedir(), '.prodi', 'cli');
  const bin = path.join(home, 'bin');
  fs.mkdirSync(bin, { recursive: true, mode: 0o700 });
  const tmpConfig = path.join(home, '.config-' + process.pid + '.tmp');
  fs.writeFileSync(tmpConfig, JSON.stringify({ port, token }), { mode: 0o600 });
  fs.chmodSync(tmpConfig, 0o600);
  fs.renameSync(tmpConfig, path.join(home, 'config.json'));
  fs.writeFileSync(path.join(home, 'prodi.js'), fs.readFileSync(path.join(__dirname, 'cli', 'prodi.js')));
  if (process.platform === 'win32') {
    const command = path.join(bin, 'prodi.cmd');
    fs.writeFileSync(command, '@node "%USERPROFILE%\\.prodi\\cli\\prodi.js" %*\r\n');
    return { command, folder: bin, onPath: false };
  }
  const launcher = path.join(bin, 'prodi');
  // Apps opened from the Finder start programs with a short PATH, so the usual places are tried too. Prodi itself can not run the
  // script (its Run as Node switch is off for safety): without Node the command says so.
  fs.writeFileSync(launcher, '#!/bin/sh\nfor node in node /opt/homebrew/bin/node /usr/local/bin/node "$HOME/.volta/bin/node" "$HOME"/.nvm/versions/node/*/bin/node; do\n  if command -v "$node" >/dev/null 2>&1; then exec "$node" "$HOME/.prodi/cli/prodi.js" "$@"; fi\ndone\necho "prodi: Node.js is needed for this command and was not found. Install it from nodejs.org." >&2\nexit 1\n', { mode: 0o755 });
  let onPath = false;
  for (const dir of ['/usr/local/bin', '/opt/homebrew/bin']) {
    try { fs.accessSync(dir, fs.constants.W_OK); const link = path.join(dir, 'prodi'); let other = false; try { other = fs.readlinkSync(link) !== launcher; } catch (error) { other = error.code !== 'ENOENT'; } if (other) continue; try { fs.unlinkSync(link); } catch {} fs.symlinkSync(launcher, link); onPath = true; break; } catch {}
  }
  return { command: launcher, folder: bin, onPath };
});
// 1.2 layout worker: moving the window, in every state. The title bar is not a native drag region (a drag region swallows
// clicks), so the page tells us when a press on its empty part turns into a drag and this code follows the cursor.
// macOS cannot drag a native full screen window to another display; instead a drag out of full screen leaves full
// screen, carries the window, and puts it back in full screen on the display where it was dropped.
const winLayout = require('./window-layout');
let prodiDragTimer = null;
let prodiDrag = null;
let prodiBeforeMax = null;
// PRODI_SIM_DISPLAYS (a JSON list of {id, bounds, workArea, scaleFactor}) replaces the real displays. It is for tests only:
// nobody has it set, and the page cannot set it.
let prodiSimDisplays = null;
try { if (process.env.PRODI_SIM_DISPLAYS) prodiSimDisplays = JSON.parse(process.env.PRODI_SIM_DISPLAYS); } catch {}
function prodiDisplays() {
  return Array.isArray(prodiSimDisplays) && prodiSimDisplays.length ? prodiSimDisplays : screen.getAllDisplays();
}
function prodiPrimaryDisplay() {
  return Array.isArray(prodiSimDisplays) && prodiSimDisplays.length ? prodiSimDisplays[0] : screen.getPrimaryDisplay();
}
function prodiDisplayAt(bounds) {
  const list = prodiDisplays();
  let best = list[0] || null;
  let area = -1;
  for (const display of list) {
    const w = Math.min(bounds.x + bounds.width, display.bounds.x + display.bounds.width) - Math.max(bounds.x, display.bounds.x);
    const h = Math.min(bounds.y + bounds.height, display.bounds.y + display.bounds.height) - Math.max(bounds.y, display.bounds.y);
    const overlap = w > 0 && h > 0 ? w * h : 0;
    if (overlap > area) { area = overlap; best = display; }
  }
  return best;
}
function prodiWindowInfo(win) {
  const list = prodiDisplays();
  const here = prodiDisplayAt(win.getBounds());
  return { displays: list.length, display: here ? here.id : null, scale: here ? here.scaleFactor : 1, fullScreen: win.isFullScreen(), maximized: win.isMaximized() && !win.isFullScreen(), hidden: win.isMinimized() || !win.isVisible() };
}
let prodiInfoTimer = null;
function prodiPushWindowInfo(win, soon) {
  const send = () => { try { if (win && !win.isDestroyed()) win.webContents.send('window:info', prodiWindowInfo(win)); } catch {} };
  if (!soon) { send(); return; }
  clearTimeout(prodiInfoTimer);
  prodiInfoTimer = setTimeout(send, 120);
}
// Moves the window to another display. From full screen it leaves full screen, moves, and goes back in, so the state is kept.
// macOS ignores a move or a full screen request while the full screen animation still runs, so each step is checked and retried.
const prodiWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let prodiMoving = false;
async function prodiMoveToDisplay(win, wanted) {
  if (!win || win.isDestroyed() || prodiMoving) return false;
  const list = prodiDisplays();
  const from = prodiDisplayAt(win.getBounds());
  const target = wanted || winLayout.nextDisplay(list, from && from.id);
  if (!target || !from || list.length < 2 || target.id === from.id) return false;
  prodiMoving = true;
  const trace = (...a) => { if (process.env.PRODI_TEST_WINDOW) console.log('move', ...a); };
  try {
    const wasFull = win.isFullScreen();
    const wasMax = !wasFull && win.isMaximized();
    if (wasFull) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 3000);
        win.once('leave-full-screen', () => { clearTimeout(timer); resolve(); });
        win.setFullScreen(false);
      });
      await prodiWait(500);
    }
    if (win.isDestroyed()) return false;
    if (wasMax) win.unmaximize();
    const here = prodiDisplayAt(win.getBounds()) || from;
    const wanted = winLayout.moveBoundsToDisplay(win.getBounds(), here.workArea, target.workArea);
    for (let i = 0; i < 6; i += 1) {
      win.setBounds(wanted);
      await prodiWait(250);
      const now = prodiDisplayAt(win.getBounds());
      trace('try', i, JSON.stringify(win.getBounds()), now && now.id);
      if (now && now.id === target.id) break;
    }
    if (wasMax) win.maximize();
    if (wasFull) {
      for (let i = 0; i < 4 && !win.isFullScreen(); i += 1) {
        win.setFullScreen(true);
        await prodiWait(1200);
        trace('full', i, win.isFullScreen());
      }
    }
    prodiPushWindowInfo(win, true);
    return true;
  } finally {
    prodiMoving = false;
  }
}
// A window that is off every screen (a monitor was unplugged, or its resolution dropped) comes back to the main display.
let prodiKeepTimer = null;
function prodiKeepOnScreen(soon) {
  const run = () => {
    if (widgetWindow && !widgetWindow.isDestroyed() && !winLayout.isReachable(widgetWindow.getBounds(), prodiDisplays())) {
      const work = prodiPrimaryDisplay().workArea;
      widgetWindow.setPosition(work.x + 32, work.y + 32);
    }
    const win = mainWindow;
    if (!win || win.isDestroyed() || win.isFullScreen() || win.isMinimized() || !win.isVisible()) return;
    if (win.isMaximized()) return;
    const list = prodiDisplays();
    const bounds = win.getBounds();
    if (!winLayout.isReachable(bounds, list)) win.setBounds(winLayout.centerIn(bounds, prodiPrimaryDisplay().workArea));
    else {
      const here = prodiDisplayAt(bounds);
      if (here && (bounds.width > here.workArea.width || bounds.height > here.workArea.height)) win.setBounds(winLayout.fitToWorkArea(bounds, here.workArea));
    }
    prodiPushWindowInfo(win);
  };
  if (!soon) { run(); return; }
  clearTimeout(prodiKeepTimer);
  prodiKeepTimer = setTimeout(run, 300);
}
ipcMain.handle('window:info', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  return win ? prodiWindowInfo(win) : null;
});
// The displays for the title bar's display button, in reading order (left to right), each with its name and whether the window is on it.
function prodiDisplayList(win) {
  const here = prodiDisplayAt(win.getBounds());
  const primary = prodiPrimaryDisplay();
  return winLayout.sortDisplays(prodiDisplays()).map((display, index) => ({
    id: display.id, index, label: typeof display.label === 'string' ? display.label : '',
    current: !!here && here.id === display.id, primary: !!primary && primary.id === display.id,
  }));
}
ipcMain.handle('window:displays', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  return win ? prodiDisplayList(win) : [];
});
// With an id the window goes to that display; without one, to the next display in reading order.
ipcMain.handle('window:move-display', (event, id) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return false;
  const target = Number.isFinite(id) ? prodiDisplays().find((display) => display.id === id) : null;
  if (Number.isFinite(id) && !target) return false;
  return prodiMoveToDisplay(win, target || undefined);
});
ipcMain.on('window:leave-full-screen', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && win.isFullScreen()) win.setFullScreen(false);
});
// The traffic lights are native and do not scale with the page, so the page tells us where the title bar's middle is.
ipcMain.on('window:buttons', (event, zoom) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || !isMac || typeof win.setWindowButtonPosition !== 'function') return;
  const z = Math.min(2, Math.max(0.75, Number(zoom) || 1));
  try { win.setWindowButtonPosition({ x: Math.round(14 * z), y: Math.round(18 * z + 6 * (z - 1)) }); } catch {}
});
// Tests only (PRODI_SIM_DISPLAYS or PRODI_TEST_WINDOW set in the environment, which nobody has): swap the displays the window
// logic sees, or put the window in a state (full screen, maximized, bounds), then run the keep-on-screen check.
ipcMain.handle('window:sim', (event, list, command) => {
  if (!process.env.PRODI_SIM_DISPLAYS && !process.env.PRODI_TEST_WINDOW) return null;
  const win = BrowserWindow.fromWebContents(event.sender);
  if (Array.isArray(list) && list.length) prodiSimDisplays = list;
  else if (list === 'real') prodiSimDisplays = null;
  if (win && command) {
    if (command.focus) { win.show(); win.focus(); if (isMac) app.focus({ steal: true }); }
    if (typeof command.fullScreen === 'boolean') win.setFullScreen(command.fullScreen);
    if (command.bounds) win.setBounds(command.bounds);
    if (command.menu) win.webContents.send('menu:action', String(command.menu));
    if (command.maximize === true) win.maximize();
    if (command.maximize === false) win.unmaximize();
  }
  if (!command) prodiKeepOnScreen();
  return win ? { bounds: win.getBounds(), info: prodiWindowInfo(win), displays: prodiDisplays().map((d) => ({ id: d.id, bounds: d.bounds, workArea: d.workArea, scale: d.scaleFactor })) } : null;
});
ipcMain.on('window:titlebar', (event, action) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (process.env.PRODI_TEST_WINDOW) console.log('titlebar', action, win && win.isMaximized(), win && win.isFullScreen(), JSON.stringify(screen.getCursorScreenPoint()));
  if (!win) return;
  if (action === 'double') {
    let pref = '';
    try { pref = require('electron').systemPreferences.getUserDefault('AppleActionOnDoubleClick', 'string') || ''; } catch {}
    if (pref === 'Minimize') { win.minimize(); return; }
    if (pref === 'None') return;
    if (win.isFullScreen()) return;
    if (win.isMaximized()) {
      // unmaximize() can leave a zoomed macOS window as it is; if so, put the saved size back by hand.
      win.unmaximize();
      const back = prodiBeforeMax;
      setTimeout(() => {
        if (win.isDestroyed() || !win.isMaximized()) return;
        const work = (prodiDisplayAt(win.getBounds()) || prodiPrimaryDisplay()).workArea;
        win.setBounds(back && back.width < work.width ? back : winLayout.centerIn({ width: Math.round(work.width * 0.8), height: Math.round(work.height * 0.8) }, work));
      }, 350);
    } else { prodiBeforeMax = win.getBounds(); win.maximize(); }
    return;
  }
  if (action === 'start') {
    clearInterval(prodiDragTimer);
    const drag = { cancelled: false, fromFull: win.isFullScreen(), origin: (prodiDisplayAt(win.getBounds()) || {}).id };
    prodiDrag = drag;
    const follow = (grab) => {
      if (drag.cancelled || win.isDestroyed()) return;
      clearInterval(prodiDragTimer);
      const began = Date.now();
      prodiDragTimer = setInterval(() => {
        if (drag.cancelled || win.isDestroyed() || Date.now() - began > 120000) { clearInterval(prodiDragTimer); return; }
        const now = screen.getCursorScreenPoint();
        win.setPosition(Math.round(now.x - grab.x), Math.round(now.y - grab.y));
      }, 16);
    };
    const cursor = screen.getCursorScreenPoint();
    if (drag.fromFull) {
      // Full screen cannot move. Leave it, pick the window up by its top bar, and carry it.
      win.once('leave-full-screen', () => setTimeout(() => {
        if (drag.cancelled || win.isDestroyed()) return;
        const now = screen.getCursorScreenPoint();
        const b = win.getBounds();
        const grab = { x: Math.round(b.width / 2), y: 20 };
        win.setBounds(winLayout.bounds_under_cursor(b, now, 0.5, grab.y));
        follow(grab);
      }, 120));
      win.setFullScreen(false);
      return;
    }
    if (win.isMaximized()) {
      const b = win.getBounds();
      const rel = b.width ? (cursor.x - b.x) / b.width : 0.5;
      win.unmaximize();
      const r = win.getBounds();
      win.setBounds(winLayout.bounds_under_cursor(r, cursor, rel, Math.max(10, cursor.y - b.y)));
      const after = win.getBounds();
      follow({ x: cursor.x - after.x, y: cursor.y - after.y });
      return;
    }
    const [x0, y0] = win.getPosition();
    follow({ x: cursor.x - x0, y: cursor.y - y0 });
    return;
  }
  if (action === 'end') {
    clearInterval(prodiDragTimer);
    prodiDragTimer = null;
    const drag = prodiDrag;
    prodiDrag = null;
    if (drag) {
      drag.cancelled = true;
      // Picked up out of full screen and dropped on another display: full screen again there.
      if (drag.fromFull && !win.isDestroyed() && !win.isFullScreen()) {
        const here = prodiDisplayAt(win.getBounds());
        if (here && here.id !== drag.origin) setTimeout(() => { if (!win.isDestroyed()) win.setFullScreen(true); }, 150);
      }
    }
  }
});
ipcMain.handle('fonts:list', () => {
  if (fontFamilies) return fontFamilies;
  if (process.platform !== 'darwin') return [];
  return new Promise((resolve) => {
    const script = "ObjC.import('AppKit'); JSON.stringify(ObjC.deepUnwrap($.NSFontManager.sharedFontManager.availableFontFamilies))";
    execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
      try {
        fontFamilies = error ? [] : JSON.parse(stdout).filter((name) => typeof name === 'string');
      } catch {
        fontFamilies = [];
      }
      resolve(fontFamilies);
    });
  });
});

app.commandLine.appendSwitch('lang', 'en-GB');
nativeTheme.themeSource = 'system';
// Data lives in ~/Library/Application Support/Prodi. A throwaway test folder is given through PRODI_USER_DATA.
const prodiDataOverride = process.env.PRODI_USER_DATA || '';
const prodiHomeData = path.join(app.getPath('appData'), 'Prodi');
const prodiReal = (target) => { try { return fs.realpathSync(target); } catch { return path.resolve(target); } };
if (app.isPackaged && ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk'].some((name) => app.commandLine.hasSwitch(name))) {
  if (!prodiDataOverride || prodiReal(prodiDataOverride) === prodiReal(prodiHomeData)) { console.error('Prodi does not open a debugging port on your own data.'); app.exit(1); }
}
// A test copy with a debugging port only ever runs on a throwaway data folder (checked above). It must not touch the Mac's keychain,
// whose prompt would block the app: sync keeps its session in that throwaway folder instead.
const prodiDebugCopy = app.isPackaged && Boolean(prodiDataOverride) && ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk'].some((name) => app.commandLine.hasSwitch(name));
if (!prodiDataOverride) fs.mkdirSync(prodiHomeData, { recursive: true, mode: 0o700 });
app.setPath('userData', prodiDataOverride || prodiHomeData);

// 1.0: the test switch (developer tools, no keychain on Linux) only works in a development run, never in the packed app.
const testing = process.env.DAYBOOK_TESTING === '1' && !app.isPackaged;
const isMac = process.platform === 'darwin';
const pagePath = path.join(__dirname, 'app', 'index.html');
const quickShortcut = 'Control+Alt+Space';
// The notch window is transparent and click-through. While the island is a thin band, the window is only as
// big as the band, so app switchers and Mission Control never see a large empty window. Before the island
// grows (pointer over it, or the session done card), the window takes its full size first.
const notchWindowSize = { width: 340, height: 250 };
// focus rebuild: slimmer notch (band = camera + 4 + two ears, window = band width, nothing wider)
const notchEarWidths = { slim: 32, compact: 46, wide: 80 };
let notchPreview = false;
let notchSessionLive = false;
let notchLoadedEar = null;
function notchEarWidthNow() {
  const look = documentState && documentState.settings && documentState.settings.notchLook;
  const size = documentState && documentState.settings && documentState.settings.notchSize; // notch size setting
  return notchEarWidths[size] || (look && notchEarWidths[look.ears]) || notchEarWidths.slim;
}
// The real camera housing, measured from macOS. Null until measured; 0 on a screen without a notch.
let notchCamera = null;
let notchExpanded = false;
let notchShrinkTimer = null;
let notchHideTimer = null;

let documentState = null;
// The language of the menus this process draws; the page keeps its own words.
const menuLanguage = () => String(documentState?.settings?.language || 'en').slice(0, 2);
const say = (text, values) => menuWords.menuText(menuLanguage(), text, values);
let mainWindow = null;
let notchWindow = null;
let widgetWindow = null;
let quickWindow = null;
let tray = null;
let quitting = false;
let writeTimer = null;
let notchMouseInside = false;
// The session done card in the notch: which card was dismissed, and the timer that hides it on its own.
let notchDismissedFor = null;
let notchCheckInShown = null;
let notchAutoHide = null;
const notchAutoHideMilliseconds = 45000;
let focusShortcutActive = false;
let trayMenuKey = '';

// Files

const dataFile = () => path.join(app.getPath('userData'), 'prodi.json');
const stateFile = () => path.join(app.getPath('userData'), 'windows.json');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// An AI key that an older build or a hand edit left in the document moves into the keychain once. The document, the daily
// backups and the copy made first lose it. The copy (prodi.before-keymove.json) is made before anything changes, a key is
// removed from the document only after it was stored and read back, and one the keychain could not keep stays where it was.
function prodiKeepKeysOut(document, first) {
  try {
    const keys = require('./secret-store');
    if (!document || typeof document !== 'object' || !document.settings || !keys.findKeys(document.settings).length) return document;
    const folder = app.getPath('userData');
    const copy = path.join(folder, 'prodi.before-keymove.json');
    if (first && !fs.existsSync(copy) && fs.existsSync(dataFile())) copyFileAtomically(dataFile(), copy, 0o600);
    const result = keys.moveKeysOut(document, prodiSecrets);
    if (!result.moved.length) return document;
    const backups = path.join(folder, 'Backups');
    // Every copy of the document in the data folder: this one, the ones made before an update, damaged ones that were kept.
    let files = fs.readdirSync(folder).filter((name) => /^prodi\.(before|damaged)-.*\.json$/.test(name)).map((name) => path.join(folder, name));
    try { files = files.concat(fs.readdirSync(backups).filter((name) => name.endsWith('.json')).map((name) => path.join(backups, name))); } catch {}
    keys.scrubFiles(files, result.moved.map((item) => item.value));
    return result.document;
  } catch (error) {
    console.error('Key move failed', error && error.message);
    return document;
  }
}

function writeJsonAtomically(file, value, options) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileAtomically(file, JSON.stringify(value), options);
}

// A document has a list of tasks. Settings and the timer can be missing in a very old file (the page fills them in), but this
// file reads them everywhere, so they are always objects here. Anything else is not a document: null.
const prodiPlain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
function prodiAsDocument(value) {
  if (!prodiPlain(value) || !Array.isArray(value.tasks)) return null;
  if (prodiPlain(value.settings) && prodiPlain(value.timer)) return value;
  return { ...value, settings: prodiPlain(value.settings) ? value.settings : {}, timer: prodiPlain(value.timer) ? value.timer : { status: 'idle', mode: 'focus' } };
}

// Reading the document at start. No file means a new user. A file that is there but can not be read must never be treated as
// "nothing yet": the page would save an empty document over it. It is kept as prodi.damaged-<time>.json, and the newest good copy
// opens instead (a finished temporary file from a save that was cut off, or the newest daily backup).
let prodiDamage = null;
function prodiLoadDocument() {
  const file = dataFile();
  let text = null;
  try { text = fs.readFileSync(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return null; }
  try { const found = prodiAsDocument(JSON.parse(text)); if (found) return found; } catch {}
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  const kept = path.join(path.dirname(file), 'prodi.damaged-' + now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate()) + '-' + two(now.getHours()) + two(now.getMinutes()) + two(now.getSeconds()) + '.json');
  try { copyFileAtomically(file, kept, 0o600); } catch {
    try { fs.renameSync(file, kept); } catch (error) {
      // It can not even be set aside. Going on would replace it, so Prodi stops.
      console.error('Prodi data can not be read', error);
      dialog.showErrorBox('Prodi', prodiText('stop') + '\n\n' + file + '\n' + error.message);
      app.exit(1);
      return null;
    }
  }
  const good = (target) => prodiAsDocument(readJson(target));
  let best = good(temporaryOf(file));
  const folder = path.join(path.dirname(file), 'Backups');
  let names = [];
  try { names = fs.readdirSync(folder).filter((name) => prodiBackupName.test(name)).sort().reverse(); } catch {}
  for (const name of names) {
    const backup = good(path.join(folder, name));
    if (!backup) continue;
    if (!best || (Number(backup.updatedAt) || 0) > (Number(best.updatedAt) || 0)) best = backup;
    break;
  }
  prodiDamage = { kept, document: best };
  console.error('Prodi data was damaged. Kept as ' + kept + (best ? ', opened the newest good copy.' : '.'));
  return best;
}

// The few sentences this file says itself, in the document's language.
const prodiTexts = {
  stop: ['Your data file could not be read or moved. Prodi closed so nothing is replaced.', 'No se pudo leer ni mover tu archivo de datos. Prodi se cerró para no reemplazar nada.', 'Veri dosyanız okunamadı veya taşınamadı. Hiçbir şeyin üzerine yazılmasın diye Prodi kapandı.', 'تعذرت قراءة ملف بياناتك أو نقله. أُغلق Prodi حتى لا يُستبدل أي شيء.'],
  damaged: ['Your data file was damaged', 'Tu archivo de datos estaba dañado', 'Veri dosyanız hasarlıydı', 'ملف بياناتك كان تالفًا'],
  restored: ['Prodi opened your newest good copy. Changes made after it may be missing. The damaged file was kept here:', 'Prodi abrió tu copia válida más reciente. Pueden faltar los cambios posteriores. El archivo dañado se guardó aquí:', 'Prodi en yeni sağlam kopyanızı açtı. Sonraki değişiklikler eksik olabilir. Hasarlı dosya burada saklandı:', 'فتح Prodi أحدث نسخة سليمة لديك. قد تنقص التغييرات التي أُجريت بعدها. حُفظ الملف التالف هنا:'],
  empty: ['No good copy was found, so Prodi started empty. The damaged file was kept here:', 'No se encontró ninguna copia válida, así que Prodi empezó vacío. El archivo dañado se guardó aquí:', 'Sağlam bir kopya bulunamadı, bu yüzden Prodi boş başladı. Hasarlı dosya burada saklandı:', 'لم يُعثر على نسخة سليمة، لذلك بدأ Prodi فارغًا. حُفظ الملف التالف هنا:'],
  unsaved: ['Prodi could not save your changes', 'Prodi no pudo guardar tus cambios', 'Prodi değişikliklerinizi kaydedemedi', 'تعذر على Prodi حفظ تغييراتك'],
  retry: ['Your disk may be full. Prodi keeps trying. Do not quit until there is free space.', 'Puede que el disco esté lleno. Prodi sigue intentándolo. No salgas hasta que haya espacio libre.', 'Diskiniz dolu olabilir. Prodi denemeye devam ediyor. Boş alan açılana kadar çıkmayın.', 'قد يكون القرص ممتلئًا. يواصل Prodi المحاولة. لا تُنهِ التطبيق حتى تتوفر مساحة.'],
  lose: ['If you quit now, your latest changes are lost.', 'Si sales ahora, se pierden tus últimos cambios.', 'Şimdi çıkarsanız son değişiklikleriniz kaybolur.', 'إذا أنهيت التطبيق الآن فستفقد آخر تغييراتك.'],
  cancel: ['Cancel', 'Cancelar', 'Vazgeç', 'إلغاء'],
  quit: ['Quit anyway', 'Salir de todos modos', 'Yine de çık', 'إنهاء على أي حال'],
  ok: ['OK', 'Aceptar', 'Tamam', 'حسنًا']
};
function prodiText(name) {
  const language = documentState && documentState.settings && documentState.settings.language;
  return prodiTexts[name][Math.max(0, ['en', 'es', 'tr', 'ar'].indexOf(language))];
}
function prodiTell(message, detail) {
  if (prodiDebugCopy) return; // a test copy never puts a dialog in front of the owner
  const options = { type: 'warning', message, detail, buttons: [prodiText('ok')] };
  const owner = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
  (owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options)).catch(() => {});
}
function prodiTellDamage() {
  if (prodiDamage) prodiTell(prodiText('damaged'), prodiText(prodiDamage.document ? 'restored' : 'empty') + '\n' + prodiDamage.kept);
}

// Saving. A save waits for a short pause in the changes, but never longer than two seconds. One that fails (a full disk) stays
// waiting, is tried again every five seconds, and is reported once.
let writeWaitingSince = 0;
let prodiUnsaved = false;
let prodiSaveFailures = 0;
function flushDocument() {
  clearTimeout(writeTimer);
  writeTimer = null;
  writeWaitingSince = 0;
  if (!documentState) return true;
  try {
    writeJsonAtomically(dataFile(), documentState, { durable: true });
  } catch (error) {
    console.error('Could not save Prodi data', error);
    prodiUnsaved = true;
    prodiSaveFailures += 1;
    if (prodiSaveFailures === 2) prodiTell(prodiText('unsaved'), prodiText('retry') + '\n' + error.message);
    writeTimer = setTimeout(flushDocument, 5000);
    return false;
  }
  prodiUnsaved = false;
  prodiSaveFailures = 0;
  try { backupOncePerDay(); } catch (error) { console.error('Could not make the daily backup', error); }
  return true;
}

function scheduleWrite() {
  prodiUnsaved = true;
  const now = Date.now();
  if (!writeWaitingSince) writeWaitingSince = now;
  clearTimeout(writeTimer);
  writeTimer = setTimeout(flushDocument, Math.max(0, Math.min(250, writeWaitingSince + 2000 - now)));
}

const prodiBackupName = /^Prodi \d{4}-\d{2}-\d{2}\.json$/;
function backupOncePerDay() {
  const folder = path.join(app.getPath('userData'), 'Backups');
  const today = new Date();
  const name = 'Prodi ' + today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0') + '.json';
  const target = path.join(folder, name);
  if (fs.existsSync(target)) return;
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  copyFileAtomically(dataFile(), target, 0o600);
  const backups = fs.readdirSync(folder).filter((file) => prodiBackupName.test(file)).sort();
  for (const old of backups.slice(0, Math.max(0, backups.length - 14))) fs.rmSync(path.join(folder, old), { force: true });
}

function windowState() {
  return readJson(stateFile()) || {};
}

function saveWindowState(key, bounds) {
  const state = windowState();
  state[key] = bounds;
  try {
    writeJsonAtomically(stateFile(), state);
  } catch {
    // Window positions are a convenience.
  }
}

// Windows

// Right click, or Control click, on text: spelling suggestions like in Word and Pages, then the usual editing items.
function attachTextMenu(window) {
  window.webContents.on('context-menu', async (_event, params) => {
    const items = [];
    if (params.misspelledWord) items.push(...(await prodiSpell.menuItems(window, params)).map((item) => ({ ...item, own: true }))); // autocorrect
    if (params.linkURL && /^(https?|mailto|tel):/i.test(params.linkURL)) {
      items.push({ label: 'Open Link', click: () => shell.openExternal(params.linkURL) });
      items.push({ label: 'Copy Link', click: () => require('electron').clipboard.writeText(params.linkURL.replace(/^(mailto|tel):/i, '')) });
      items.push({ type: 'separator' });
    }
    if (params.mediaType === 'image') {
      items.push({ label: 'Copy Image', click: () => window.webContents.copyImageAt(params.x, params.y) });
      items.push({ type: 'separator' });
    }
    if (params.isEditable) {
      items.push({ role: 'undo', label: 'Undo', enabled: params.editFlags.canUndo });
      items.push({ role: 'redo', label: 'Redo', enabled: params.editFlags.canRedo });
      items.push({ type: 'separator' });
      items.push({ role: 'cut', label: 'Cut', enabled: params.editFlags.canCut });
      items.push({ role: 'copy', label: 'Copy', enabled: params.editFlags.canCopy });
      items.push({ role: 'paste', label: 'Paste', enabled: params.editFlags.canPaste });
      items.push({ role: 'pasteAndMatchStyle', label: 'Paste and Match Style', enabled: params.editFlags.canPaste });
      items.push({ role: 'selectAll', label: 'Select All' });
    } else if (params.selectionText && params.selectionText.trim()) {
      items.push({ role: 'copy', label: 'Copy' });
    }
    if (params.selectionText && params.selectionText.trim() && isMac) {
      items.push({ type: 'separator' });
      items.push({ own: true, label: say('Look Up "{text}"', { text: params.selectionText.trim().slice(0, 24) }), click: () => window.webContents.showDefinitionForSelection() });
    }
    while (items.length && items[items.length - 1].type === 'separator') items.pop();
    if (items.length) Menu.buildFromTemplate(menuWords.menuItems(menuLanguage(), items)).popup({ window, x: params.x, y: params.y });
  });
}

function webPreferences(background) {
  return {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    spellcheck: false, // autocorrect: spelling comes from spell.js through the preload's spell check provider
    backgroundThrottling: background,
    additionalArguments: ['--prodi-version=' + app.getVersion()]
  };
}

function loadSurface(window, surface, extra = {}) {
  const query = { ...extra };
  if (surface !== 'main') query.surface = surface;
  if (testing) query.testing = '1';
  window.loadFile(pagePath, { query });
}

function allWindows() {
  return [mainWindow, notchWindow, widgetWindow, quickWindow].filter((window) => window && !window.isDestroyed());
}

// Sends a message to every Prodi window, except the one whose webContents id is skipId.
function sendToWindows(channel, data, skipId) {
  for (const window of allWindows()) {
    if (window.webContents.id !== skipId) window.webContents.send(channel, data);
  }
}

// The saved theme, as the page's start up skeleton reads it (light, dark or the system's).
function prodiStartDark() {
  const theme = documentState && documentState.settings && documentState.settings.theme;
  return theme === 'dark' || (theme !== 'light' && nativeTheme.shouldUseDarkColors);
}

function createMainWindow() {
  let saved = windowState().main;
  // A saved position on a monitor that is no longer there would open the window out of sight.
  if (saved && !winLayout.isReachable(saved, prodiDisplays())) saved = { width: saved.width, height: saved.height };
  if (saved && saved.width && saved.height) {
    const work = prodiPrimaryDisplay().workArea;
    saved = { ...saved, width: Math.min(saved.width, Math.max(900, work.width)), height: Math.min(saved.height, Math.max(620, work.height)) };
  }
  mainWindow = new BrowserWindow({
    width: saved?.width || 1440,
    height: saved?.height || 900,
    x: saved?.x,
    y: saved?.y,
    minWidth: 900,
    minHeight: 620,
    title: 'Prodi',
    show: false,
    // The same colour as the start up skeleton (index.html, .boot-skeleton), so the first frame is never a different colour.
    backgroundColor: prodiStartDark() ? '#0E1014' : '#EFF1F2',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    ...(isMac ? {} : { icon: path.join(__dirname, 'assets', 'icon.png'), autoHideMenuBar: true }),
    trafficLightPosition: { x: 14, y: 18 },
    acceptFirstMouse: true,
    webPreferences: webPreferences(false)
  });
  loadSurface(mainWindow, 'main');
  attachTextMenu(mainWindow);
  // The macOS three-finger swipe (Settings, Trackpad, "Swipe between pages") steps back and forward through the places in the page.
  mainWindow.on('swipe', (_event, direction) => {
    if (direction === 'left') mainWindow.webContents.send('menu:action', 'nav.back');
    else if (direction === 'right') mainWindow.webContents.send('menu:action', 'nav.forward');
  });
  pageReady = false;
  mainWindow.webContents.on('did-start-navigation', (details) => { if (details.isMainFrame && !details.isSameDocument) pageReady = false; });
  mainWindow.once('ready-to-show', () => {
    // A debug test copy (throwaway data plus a debug port) can start minimized so it never takes over the screen.
    if (prodiDebugCopy && process.env.PRODI_TEST_MINIMIZED === '1') { mainWindow.minimize(); return; }
    if (!testing || process.env.DAYBOOK_SHOW === '1') mainWindow.show();
  });
  const remember = () => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMinimized() && !mainWindow.isFullScreen()) saveWindowState('main', mainWindow.getBounds());
  };
  mainWindow.on('resize', remember);
  mainWindow.on('move', remember);
  // The page needs to know about full screen, maximize and display changes (it shows a Move to next display button).
  for (const name of ['enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize']) mainWindow.on(name, () => prodiPushWindowInfo(mainWindow, true));
  // The page pauses its animations while the window is minimized or hidden.
  for (const name of ['minimize', 'restore', 'hide', 'show']) mainWindow.on(name, () => prodiPushWindowInfo(mainWindow, false));
  mainWindow.on('moved', () => prodiPushWindowInfo(mainWindow, true));
  mainWindow.on('leave-full-screen', () => prodiKeepOnScreen(true));
  mainWindow.on('close', (event) => {
    // The window hides instead of closing so the timer keeps running from the menu bar.
    if (!quitting && isMac && !(documentState && documentState.settings && documentState.settings.closeQuits)) {
      event.preventDefault();
      mainWindow.hide();
    } else if (!quitting && isMac) {
      // Closing the window quits Prodi when that setting is on.
      setImmediate(() => app.quit());
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  // A page process that crashed leaves an empty window for good. The document lives in this process, so the page loads again
  // (at most three times in a minute, in case it crashes at once).
  const crashes = [];
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (quitting || !details || details.reason === 'clean-exit') return;
    console.error('The page process ended', details.reason, details.exitCode);
    const now = Date.now();
    while (crashes.length && now - crashes[0] > 60000) crashes.shift();
    if (crashes.length >= 3) return;
    crashes.push(now);
    pageReady = false;
    setTimeout(() => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reload(); }, 500);
  });
  // Links and navigation for every window are handled once, in web-contents-created below.
}

function showMain() {
  if (!mainWindow) createMainWindow();
  mainWindow.show();
  prodiKeepOnScreen(); // the display it was on may have gone while it was hidden
  mainWindow.focus();
  if (isMac) app.focus({ steal: true });
}

function sendMenuAction(action) {
  if (!mainWindow) createMainWindow();
  if (pageReady) mainWindow.webContents.send('menu:action', action);
  else pendingActions.push(action);
}

function notchMenuBar() {
  const display = screen.getPrimaryDisplay();
  const menuBar = Math.round(display.workArea.y - display.bounds.y);
  return menuBar > 0 ? menuBar : 32;
}
function notchBounds(expanded = notchExpanded) {
  const display = screen.getPrimaryDisplay();
  const camera = notchCamera === null ? 200 : notchCamera;
  const band = camera + 4 + notchEarWidthNow() * 2; // focus rebuild
  const size = expanded ? { width: Math.max(notchWindowSize.width, band), height: notchWindowSize.height } : { width: band, height: notchMenuBar() + 6 };
  return {
    x: Math.round(display.bounds.x + (display.bounds.width - size.width) / 2),
    y: display.bounds.y,
    width: size.width,
    height: size.height
  };
}
// Reads the camera housing from macOS (NSScreen auxiliary areas, macOS 12 and later), so the band's
// clock and ring sit fully beside the notch instead of under it.
function measureNotch() {
  return new Promise((resolve) => {
    if (!isMac) return resolve(0);
    const script = "ObjC.import('AppKit');var s=$.NSScreen.screens.objectAtIndex(0);var r='';" +
      "if(s.respondsToSelector('auxiliaryTopLeftArea')){var a=s.auxiliaryTopLeftArea,b=s.auxiliaryTopRightArea;" +
      "r=JSON.stringify({w:s.frame.size.width,l:a.size.width,r:b.size.width})}r";
    execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], { timeout: 3000 }, (error, stdout) => {
      try {
        const area = JSON.parse(String(stdout).trim());
        const camera = Math.round(area.w - area.l - area.r);
        resolve(area.l > 0 && area.r > 0 && camera > 40 && camera < 400 ? camera : 0);
      } catch {
        resolve(0);
      }
    });
  });
}
// The island slides in and out with CSS. The window only hides after the island has gone.
function setNotchPresence(state) {
  if (!notchWindow || notchWindow.isDestroyed() || notchWindow.webContents.isLoading()) return Promise.resolve();
  return notchWindow.webContents.executeJavaScript("document.body.dataset.presence='" + state + "';0", true).catch(() => {});
}
function setNotchExpanded(expanded) {
  if (!notchWindow || notchWindow.isDestroyed()) return;
  clearTimeout(notchShrinkTimer);
  notchShrinkTimer = null;
  if (expanded) {
    if (!notchExpanded) {
      notchExpanded = true;
      notchWindow.setBounds(notchBounds(true));
    }
    return;
  }
  if (!notchExpanded) return;
  // Wait for the island to finish shrinking before the window does.
  notchShrinkTimer = setTimeout(() => {
    notchShrinkTimer = null;
    if (!notchWindow || notchWindow.isDestroyed() || notchMouseInside) return;
    notchExpanded = false;
    notchWindow.setBounds(notchBounds(false));
  }, 520);
}

function createNotchWindow() {
  notchWindow = new BrowserWindow({
    ...notchBounds(),
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    skipTaskbar: true,
    show: false,
    // A non-activating panel, like a menu bar item: its buttons work on the first click,
    // but clicking them never brings Prodi or its main window to the front.
    focusable: false,
    acceptFirstMouse: true,
    alwaysOnTop: true,
    enableLargerThanScreen: true,
    type: isMac ? 'panel' : undefined,
    hiddenInMissionControl: true,
    backgroundColor: '#00000000',
    // The notch is never the focused window, so throttling would slow its animation. Keep it at full speed.
    webPreferences: webPreferences(false)
  });
  notchWindow.setAlwaysOnTop(true, 'screen-saver');
  // skipTransformProcessType: without it Electron turns Prodi into a background app with no Dock icon and no Command Tab entry.
  notchWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  notchWindow.setIgnoreMouseEvents(true, { forward: true });
  notchWindow.excludedFromShownWindowsMenu = true;
  // The band matches the menu bar height and the real camera width, so it sits around the notch and no lower.
  loadSurface(notchWindow, 'notch', { bar: String(notchMenuBar()), camera: String(notchCamera === null ? 200 : notchCamera), ear: String(notchEarWidthNow()) });
  notchLoadedEar = notchEarWidthNow();
  notchWindow.webContents.on('did-finish-load', () => setNotchPresence(notchWindow && notchWindow.isVisible() ? 'in' : 'out'));
  keepDockIcon();
  // A click anywhere outside the session done card takes the focus away from the notch, which closes the card.
  notchWindow.on('blur', () => {
    const checkIn = documentState && documentState.timer && documentState.timer.checkIn;
    if (checkIn && notchCheckInShown === checkIn.createdAt) dismissNotchCheckIn();
  });
  // Never let the notch stand in for the main window: if it ever takes the focus without a session done
  // card, hand the focus back.
  notchWindow.on('focus', () => {
    const checkIn = documentState && documentState.timer && documentState.timer.checkIn;
    if (!(checkIn && notchCheckInShown === checkIn.createdAt)) notchWindow?.setFocusable(false);
  });
  notchWindow.on('closed', () => {
    notchWindow = null;
    notchExpanded = false;
  });
}

// Hides the session done card. The choice stays waiting in the main window and the menu bar menu.
function dismissNotchCheckIn() {
  const checkIn = documentState && documentState.timer && documentState.timer.checkIn;
  if (checkIn) notchDismissedFor = checkIn.createdAt;
  clearTimeout(notchAutoHide);
  notchAutoHide = null;
  notchCheckInShown = null;
  notchMouseInside = false;
  if (notchWindow && !notchWindow.isDestroyed()) {
    notchWindow.setFocusable(false);
    notchWindow.setIgnoreMouseEvents(true, { forward: true });
  }
  updateNotch();
}

function createWidgetWindow() {
  let saved = windowState().widget;
  if (saved && !winLayout.isReachable({ width: 380, height: 400, ...saved }, prodiDisplays())) saved = null;
  const display = prodiPrimaryDisplay();
  widgetWindow = new BrowserWindow({
    width: 380,
    height: 400,
    x: saved?.x ?? display.workArea.x + 32,
    y: saved?.y ?? display.workArea.y + 32,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: webPreferences(true)
  });
  widgetWindow.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true });
  loadSurface(widgetWindow, 'widget');
  widgetWindow.once('ready-to-show', () => widgetWindow?.showInactive());
  widgetWindow.on('moved', () => widgetWindow && saveWindowState('widget', widgetWindow.getBounds()));
  widgetWindow.on('closed', () => {
    widgetWindow = null;
  });
}

// Panel windows (the notch and quick add) can switch a Mac app into menu bar only mode, which hides
// its Dock icon. Prodi always stays a regular app with a Dock icon.
// It only acts when the Dock icon is actually missing: app.dock.show() briefly switches to the Dock and back
// to restore the menu bar, and running it on every window focus made the windows flicker when switching apps.
function keepDockIcon() {
  if (!isMac || !app.dock) return;
  try {
    if (app.dock.isVisible()) return;
    app.setActivationPolicy('regular');
    app.dock.show();
  } catch (error) {
    console.error('Dock icon', error);
  }
}

function createQuickWindow() {
  quickWindow = new BrowserWindow({
    width: 700,
    height: 196,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    hasShadow: false,
    type: isMac ? 'panel' : undefined,
    hiddenInMissionControl: true,
    backgroundColor: '#00000000',
    webPreferences: webPreferences(true)
  });
  quickWindow.excludedFromShownWindowsMenu = true;
  quickWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  loadSurface(quickWindow, 'quick');
  attachTextMenu(quickWindow); // autocorrect
  keepDockIcon();
  quickWindow.on('blur', () => quickWindow?.hide());
  quickWindow.on('closed', () => {
    quickWindow = null;
  });
}

function toggleQuickAdd() {
  if (!quickWindow) createQuickWindow();
  if (quickWindow.isVisible()) {
    quickWindow.hide();
    return;
  }
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const bounds = quickWindow.getBounds();
  quickWindow.setPosition(Math.round(display.workArea.x + (display.workArea.width - bounds.width) / 2), Math.round(display.workArea.y + display.workArea.height * 0.22));
  quickWindow.show();
  quickWindow.focus();
}

// The document and what follows from it

function timerText(document) {
  const timer = document?.timer;
  if (!timer || timer.status === 'idle') return '';
  const remaining = timer.status === 'running' && timer.endsAt ? Math.max(0, timer.endsAt - Date.now()) : timer.remainingMilliseconds;
  const seconds = Math.ceil(remaining / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const clock = (hours ? hours + ':' + String(minutes % 60).padStart(2, '0') : String(minutes).padStart(2, '0')) + ':' + String(seconds % 60).padStart(2, '0');
  return clock;
}

function phaseText(document) {
  const timer = document.timer;
  if (timer.mode === 'short') return say('Short break');
  if (timer.mode === 'long') return say('Long break');
  const total = Math.max(1, document.settings.longBreakEvery);
  return say('Focus, session {number} of {total}', { number: (timer.cycle % total) + 1, total });
}

function updateTray() {
  if (!tray || !documentState) return;
  const timer = documentState.timer;
  const showCountdown = documentState.settings.menuBarCountdown;
  const text = timerText(documentState);
  tray.setTitle(showCountdown && text ? ' ' + text + (timer.status === 'paused' ? ' ' + say('paused') : '') : '', { fontType: 'monospacedDigit' });
  tray.setToolTip(text ? say('{phase}, {time} left', { phase: phaseText(documentState), time: text }) : 'Prodi');
  const task = documentState.tasks.find((item) => item.id === timer.taskId);
  const key = [menuLanguage(), timer.status, timer.mode, task?.title, Boolean(timer.checkIn)].join('|');
  if (key === trayMenuKey) return;
  trayMenuKey = key;
  const items = [];
  if (timer.status !== 'idle') {
    items.push({ own: true, label: phaseText(documentState), enabled: false });
    if (task && timer.mode === 'focus') items.push({ own: true, label: task.title || say('Untitled task'), enabled: false });
    items.push({ label: timer.status === 'running' ? 'Pause' : 'Resume', click: () => sendMenuAction('timer.toggle') });
    items.push({ label: timer.mode === 'focus' ? 'Skip to break' : 'Skip break', click: () => sendMenuAction('timer.skip') });
    items.push({ label: 'Add 5 minutes', click: () => sendMenuAction('timer.addFive') });
    items.push({ label: 'End session', click: () => sendMenuAction('timer.end') });
  } else {
    items.push({ label: timer.checkIn ? 'Session done. Open Prodi to choose what is next.' : 'No session running', enabled: false });
    items.push({ label: timer.mode === 'focus' ? 'Start focus' : timer.mode === 'short' ? 'Start short break' : 'Start long break', click: () => sendMenuAction('timer.toggle') });
  }
  items.push({ type: 'separator' });
  items.push({ label: 'New task', accelerator: quickShortcut, click: toggleQuickAdd });
  items.push({ label: 'Open Prodi', click: showMain });
  items.push({ label: 'Settings', click: () => { showMain(); sendMenuAction('app.settings'); } });
  items.push({ label: 'Hide this icon', click: () => { showMain(); sendMenuAction('app.hideMenuBarIcon'); } });
  items.push({ type: 'separator' });
  items.push({ label: 'Quit Prodi', click: () => app.quit() });
  tray.setContextMenu(Menu.buildFromTemplate(menuWords.menuItems(menuLanguage(), items)));
}

function trayImage() {
  // Windows and Linux do not tint a template image, so they get the coloured icon.
  if (!isMac) return nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  const file = path.join(__dirname, 'assets', 'trayTemplate.png');
  const image = nativeImage.createFromPath(file);
  if (!image.isEmpty()) image.setTemplateImage(true);
  return image;
}

function syncTrayVisible() {
  const wanted = Boolean(documentState && documentState.settings && documentState.settings.menuBarIcon === true);
  if (wanted && !tray) createTray();
  if (!wanted && tray) { try { tray.destroy(); } catch {} tray = null; trayMenuKey = ''; }
  if (testing) console.log('menu bar icon: ' + (tray ? 'shown' : 'hidden'));
}

function createTray() {
  if (tray || !(documentState && documentState.settings && documentState.settings.menuBarIcon === true)) return;
  try {
    tray = new Tray(trayImage());
    tray.on('double-click', showMain);
    updateTray();
  } catch (error) {
    console.error('Menu bar item unavailable', error);
  }
}

function updateNotch() {
  if (!documentState) return;
  const timer = documentState.timer;
  const checkIn = timer.checkIn;
  const checkInOpen = Boolean(checkIn) && checkIn.createdAt !== notchDismissedFor;
  if (!checkIn) notchDismissedFor = null;
  // 1.0: the band shows while a session runs, and while one that ran in this launch is paused. A paused timer
  // that was only restored from the last launch does not put the band on screen by itself.
  if (timer.status === 'running') notchSessionLive = true;
  else if (timer.status === 'idle') notchSessionLive = false;
  const wanted = notchPreview || (documentState.settings.notchBand && (timer.status === 'running' || (timer.status === 'paused' && notchSessionLive) || checkInOpen));
  // A new width beside the camera needs the band drawn again at the new size.
  if (notchWindow && !notchWindow.isDestroyed() && notchLoadedEar !== null && notchLoadedEar !== notchEarWidthNow()) {
    notchLoadedEar = notchEarWidthNow();
    loadSurface(notchWindow, 'notch', { bar: String(notchMenuBar()), camera: String(notchCamera === null ? 200 : notchCamera), ear: String(notchLoadedEar) });
    notchWindow.setBounds(notchBounds());
  }
  if (!wanted) {
    clearTimeout(notchAutoHide);
    notchAutoHide = null;
    notchCheckInShown = null;
    notchMouseInside = false;
    if (notchWindow && notchWindow.isVisible() && !notchHideTimer) {
      // Slide the island away, then hide the window.
      setNotchPresence('out');
      notchHideTimer = setTimeout(() => {
        notchHideTimer = null;
        if (!notchWindow || notchWindow.isDestroyed()) return;
        notchWindow.hide();
        notchExpanded = false;
        notchWindow.setBounds(notchBounds(false));
      }, 190);
    }
    return;
  }
  if (!notchWindow) createNotchWindow();
  if (notchHideTimer) {
    clearTimeout(notchHideTimer);
    notchHideTimer = null;
    setNotchPresence('in');
  }
  // Only the black island takes clicks. Everything around it, even inside the notch window, goes to the app below.
  notchWindow.setIgnoreMouseEvents(!notchMouseInside, { forward: true });
  setNotchExpanded(notchMouseInside || checkInOpen);
  const show = (afterShow) => {
    if (!notchWindow.isVisible()) {
      notchWindow.setBounds(notchBounds());
      const reveal = () => {
        if (!notchWindow || notchWindow.isDestroyed()) return;
        // Start from the hidden pose so the first frame is never an old one, then slide in.
        setNotchPresence('out').then(() => {
          if (!notchWindow || notchWindow.isDestroyed()) return;
          notchWindow.showInactive();
          keepDockIcon();
          setTimeout(() => setNotchPresence('in'), 16);
          afterShow?.();
        });
      };
      if (notchWindow.webContents.isLoading()) notchWindow.webContents.once('did-finish-load', reveal);
      else reveal();
    } else afterShow?.();
  };
  if (checkInOpen && notchCheckInShown !== checkIn.createdAt) {
    // A new session done card: the notch takes the keyboard focus as a non activating panel, without bringing
    // Prodi to the front, so a click anywhere else or Escape closes the card. It also closes on its own.
    notchCheckInShown = checkIn.createdAt;
    clearTimeout(notchAutoHide);
    notchAutoHide = setTimeout(dismissNotchCheckIn, notchAutoHideMilliseconds);
    show(() => {
      if (!notchWindow || notchWindow.isDestroyed()) return;
      notchWindow.setFocusable(true);
      notchWindow.focus();
      keepDockIcon();
    });
    return;
  }
  if (!checkInOpen && notchCheckInShown) {
    notchCheckInShown = null;
    clearTimeout(notchAutoHide);
    notchAutoHide = null;
    notchWindow.setFocusable(false);
  }
  show();
}

function updateWidget() {
  if (!documentState) return;
  if (documentState.settings.desktopWidget) {
    if (!widgetWindow) createWidgetWindow();
  } else if (widgetWindow) {
    widgetWindow.close();
  }
}

function runShortcut(name) {
  if (!isMac) return;
  execFile('/usr/bin/shortcuts', ['run', name], (error) => {
    if (error) console.error('Shortcut "' + name + '" did not run. Make it in the Shortcuts app.', error.message);
  });
}

function updateDoNotDisturb() {
  if (!documentState) return;
  const timer = documentState.timer;
  const active = documentState.settings.doNotDisturb && timer.mode === 'focus' && timer.status === 'running';
  if (active === focusShortcutActive) return;
  focusShortcutActive = active;
  runShortcut(active ? 'Prodi Focus On' : 'Prodi Focus Off');
}

let lastLoginSetting = null;
function updateLoginItem() {
  if (!documentState || process.platform === 'linux') return; // Electron has no login items on Linux
  const wanted = Boolean(documentState.settings.launchAtLogin);
  if (wanted === lastLoginSetting) return;
  lastLoginSetting = wanted;
  try {
    app.setLoginItemSettings({ openAtLogin: wanted });
  } catch (error) {
    console.error('Login item', error);
  }
}

function afterDocumentChange() {
  if (menuBarLanguage && menuBarLanguage !== menuLanguage()) buildMenu();
  syncWindowButtons();
  syncTrayVisible();
  updateTray();
  updateNotch();
  updateWidget();
  updateDoNotDisturb();
  updateLoginItem();
}

// Messages from the windows

ipcMain.handle('document:load', () => documentState);

ipcMain.on('document:save', (event, incoming) => {
  incoming = prodiAsDocument(incoming);
  if (!incoming) return;
  incoming = prodiKeepKeysOut(incoming, false);
  if (documentState && typeof incoming.updatedAt === 'number' && incoming.updatedAt < documentState.updatedAt) {
    event.sender.send('document:changed', documentState);
    return;
  }
  if (prodiSync) prodiSync.onSave(documentState, incoming);
  documentState = incoming;
  scheduleWrite();
  sendToWindows('document:changed', documentState, event.sender.id);
  afterDocumentChange();
});

ipcMain.on('command', (event, name, payload) => {
  switch (name) {
    case 'page:ready':
      // The page listens for actions from here on (hooks_zfix_main.py). It sends this a moment after it has loaded.
      if (!mainWindow || event.sender !== mainWindow.webContents) break;
      pageReady = true;
      while (pendingActions.length) mainWindow.webContents.send('menu:action', pendingActions.shift());
      break;
    case 'open:main':
      showMain();
      break;
    case 'badge':
      if (isMac && app.dock) app.dock.setBadge(Number.isInteger(payload) && payload > 0 ? String(Math.min(payload, 999)) : '');
      break;
    case 'quick:close':
      quickWindow?.hide();
      break;
    case 'notch:size':
      // Older interface builds asked the window to resize. The island now animates inside a fixed window.
      break;
    case 'notch:mouse':
      notchMouseInside = Boolean(payload);
      updateNotch();
      break;
    case 'notch:dismiss':
      dismissNotchCheckIn();
      break;
    case 'notch:preview':
      // Settings, Customize, Notch is open: keep the notch on screen so every change shows at once.
      notchPreview = Boolean(payload);
      updateNotch();
      break;
    case 'focus:test':
      runShortcut('Prodi Focus On');
      setTimeout(() => runShortcut('Prodi Focus Off'), 4000);
      break;
    case 'open:shortcuts':
      shell.openPath('/System/Applications/Shortcuts.app');
      break;
    case 'app:quit':
      app.quit();
      break;
    case 'open:data':
      flushDocument();
      shell.showItemInFolder(dataFile());
      break;
    default:
      break;
  }
});

ipcMain.handle('file:export', async (event, name, contents) => {
  const window = BrowserWindow.fromWebContents(event.sender) || undefined;
  const result = await dialog.showSaveDialog(window, { defaultPath: path.join(app.getPath('documents'), name) });
  if (result.canceled || !result.filePath) return false;
  fs.writeFileSync(result.filePath, contents);
  return true;
});

ipcMain.handle('file:import', async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender) || undefined;
  const result = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: say('Prodi data'), extensions: ['json'] }] });
  if (result.canceled || !result.filePaths[0]) return null;
  return fs.readFileSync(result.filePaths[0], 'utf8');
});

// Menus

let menuBarLanguage = '';

function buildMenu() {
  const action = (name) => () => {
    showMain();
    sendMenuAction(name);
  };
  const template = [
    {
      label: 'Prodi',
      submenu: [
        { label: 'About Prodi', click: action('app.about') },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'CommandOrControl+,', click: action('app.settings') },
        { type: 'separator' },
        { role: 'hide', label: 'Hide Prodi' },
        { role: 'hideOthers', label: 'Hide Others' },
        { role: 'unhide', label: 'Show All' },
        { type: 'separator' },
        { role: 'quit', label: 'Quit Prodi' }
      ]
    },
    {
      label: 'File',
      submenu: [
        { label: 'New Task', accelerator: 'CommandOrControl+N', click: action('task.new') },
        { label: 'Quick Add From Anywhere', accelerator: quickShortcut, click: toggleQuickAdd },
        { label: 'New List', click: action('list.new') },
        { type: 'separator' },
        { label: 'Wrap Up the Day', click: action('day.wrap') },
        { type: 'separator' },
        { label: 'Export Data…', click: action('data.export') },
        { label: 'Import Data…', click: action('data.import') },
        { label: 'Save Calendar File…', click: action('data.calendar') },
        { type: 'separator' },
        { role: 'close', label: 'Close Window' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        {
          label: 'Undo',
          accelerator: 'CommandOrControl+Z',
          click: (_item, window) => {
            if (window && window === mainWindow) mainWindow.webContents.send('menu:action', 'edit.undoSmart');
            else window?.webContents.undo();
          }
        },
        {
          label: 'Redo',
          accelerator: 'Shift+CommandOrControl+Z',
          click: (_item, window) => {
            if (window && window === mainWindow) mainWindow.webContents.send('menu:action', 'edit.redoSmart');
            else window?.webContents.redo();
          }
        },
        { type: 'separator' },
        { role: 'cut', label: 'Cut' },
        { role: 'copy', label: 'Copy' },
        { role: 'paste', label: 'Paste' },
        { role: 'pasteAndMatchStyle', label: 'Paste and Match Style' },
        { role: 'selectAll', label: 'Select All' },
        { type: 'separator' },
        { label: 'Find', accelerator: 'CommandOrControl+F', click: action('view.search') },
        { label: 'Find and Replace', accelerator: 'CommandOrControl+Alt+F', click: action('edit.replace') },
        { type: 'separator' },
        {
          label: 'Spelling and Grammar',
          submenu: [
            { role: 'showSubstitutions', label: 'Show Spelling and Grammar' },
            { role: 'toggleSmartQuotes', label: 'Smart Quotes' },
            { role: 'toggleSmartDashes', label: 'Smart Dashes' },
            { role: 'toggleTextReplacement', label: 'Text Replacement' }
          ]
        },
        { role: 'startSpeaking', label: 'Start Speaking' },
        { role: 'stopSpeaking', label: 'Stop Speaking' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Today', accelerator: 'CommandOrControl+1', click: action('view.today') },
        { label: 'Upcoming', accelerator: 'CommandOrControl+2', click: action('view.upcoming') },
        { label: 'Done', accelerator: 'CommandOrControl+3', click: action('view.logbook') },
        { label: 'Scratchbook', accelerator: 'CommandOrControl+4', click: action('view.scratchbook') },
        { label: 'Statistics', accelerator: 'CommandOrControl+5', click: action('view.statistics') },
        { type: 'separator' },
        { label: 'Command Palette', accelerator: 'CommandOrControl+K', click: action('app.palette') },
        { label: 'Assistant', accelerator: 'Shift+CommandOrControl+J', click: action('app.assistant') },
        { label: 'Show or Hide Sidebar', accelerator: 'CommandOrControl+Alt+S', click: action('window.sidebar') },
        { label: 'Show or Hide Timer Panel', accelerator: 'CommandOrControl+Alt+T', click: action('window.timer') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Enter Full Screen' },
        // The interface size (Settings, Preferences, Text) replaces the browser zoom: Automatic follows the window.
        { label: 'Automatic Interface Size', click: action('zoom.auto') },
        { label: 'Bigger', accelerator: 'CommandOrControl+Plus', click: action('zoom.in') },
        { label: 'Smaller', accelerator: 'CommandOrControl+-', click: action('zoom.out') },
        ...(testing || !app.isPackaged ? [{ role: 'toggleDevTools', label: 'Developer Tools' }] : [])
      ]
    },
    {
      label: 'Timer',
      submenu: [
        { label: 'Start or Pause', click: action('timer.toggle') },
        { label: 'Skip to the Next Session', click: action('timer.skip') },
        { label: 'Restart This Session', click: action('timer.restart') },
        { label: 'Add 5 Minutes', click: action('timer.addFive') },
        { label: 'End Session', click: action('timer.end') },
        { type: 'separator' },
        { label: 'Focus Mode', accelerator: 'CommandOrControl+Shift+F', click: action('timer.focusMode') }
      ]
    },
    {
      role: 'window',
      label: 'Window',
      submenu: [
        { role: 'minimize', label: 'Minimize' },
        { role: 'zoom', label: 'Zoom' },
        { label: 'Move to Next Display', accelerator: isMac ? 'Control+Command+M' : 'Control+Alt+M', enabled: prodiDisplays().length > 1, click: () => { if (mainWindow) prodiMoveToDisplay(mainWindow); } },
        { type: 'separator' },
        { label: 'Prodi', accelerator: 'CommandOrControl+0', click: showMain },
        { role: 'front', label: 'Bring All to Front' }
      ]
    },
    {
      role: 'help',
      label: 'Help',
      submenu: [{ label: 'Keyboard Shortcuts', accelerator: 'CommandOrControl+/', click: action('app.shortcuts') }]
    }
  ];
  menuBarLanguage = menuLanguage();
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuWords.menuItems(menuBarLanguage, template)));
}

// Links: prodi://add, prodi://focus/start and more, for Shortcuts, Raycast and Alfred. See interface/src/core/links.ts.

// Links and menu actions that came before the page could hear them.
const pendingActions = [];
let pageReady = false;

function deliverLink(url) {
  if (typeof url !== 'string' || !url.startsWith('prodi://') || url.length > 4000) return;
  if (mainWindow && pageReady) mainWindow.webContents.send('menu:action', 'link:' + url);
  else pendingActions.push('link:' + url);
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  deliverLink(url);
});

// Secrets: AI keys are encrypted with the macOS Keychain and never written to the data file.

function secretsFile() {
  return path.join(app.getPath('userData'), 'secrets.json');
}

// Secrets in secrets.json, sealed with the Mac's keychain (secret-store.js). The page can only reach AI keys and only ever
// sees a placeholder; the sync session token belongs to the main process (sync.token is not a page name).
const prodiSecrets = require('./secret-store').createSecretStore({ safeStorage, file: secretsFile });
const readSecret = prodiSecrets.read;
const writeSecret = prodiSecrets.write;
const prodiPageSecrets = require('./secret-store').pageApi(prodiSecrets);
ipcMain.handle('secret:get', (_event, name) => prodiPageSecrets.get(name));
ipcMain.handle('secret:set', (_event, name, value) => prodiPageSecrets.set(name, value));
// Audit log: signed entries kept here, so the page cannot rewrite its own history (see audit-log.js).
const prodiAuditLog = require('./audit-log').createAuditLog({ dir: path.join(app.getPath('userData'), 'Audit'), safeStorage });
ipcMain.handle('audit:append', (_event, entry) => { const e = prodiAuditLog.append(entry && typeof entry === 'object' ? entry : {}); return e ? e.n : 0; });
ipcMain.handle('audit:list', (_event, limit) => prodiAuditLog.list(Number(limit) || 600));
ipcMain.handle('audit:verify', (_event, pageEntries) => prodiAuditLog.verify(pageEntries));
ipcMain.handle('audit:import', (_event, list) => prodiAuditLog.importLegacy(list));

// Security: every window only shows Prodi's own page. No other site, no web views, no new windows,
// and only the permissions Prodi needs (notifications and writing to the clipboard).

const allowedPermissions = new Set(['notifications', 'clipboard-sanitized-write', 'local-fonts', 'media', 'audioCapture']);

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:|tel:)/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // 1.0: only Prodi's own page may load in a window. Any other file (an attachment, a download) would keep the bridge.
  const ownPage = (url) => { try { const u = new URL(url); return u.protocol === 'file:' && path.resolve(require('node:url').fileURLToPath(u)) === pagePath; } catch { return false; } };
  contents.on('will-navigate', (event, url) => {
    if (ownPage(url)) return;
    event.preventDefault();
    if (/^(https?:|mailto:|tel:)/i.test(url)) shell.openExternal(url);
  });
  contents.on('will-redirect', (event, url) => { if (!ownPage(url)) event.preventDefault(); });
  contents.on('will-frame-navigate', (event) => { if (event.isMainFrame && !ownPage(event.url)) event.preventDefault(); });
});

// Start up

// 1.2: when macOS (log out, restart) or another program asks Prodi to stop, quit the normal way: save, close the CRM
// database, then exit. Without this the process was torn down mid-run and macOS reported a crash.
let prodiCrmHandle = null;
let prodiSync = null;
let prodiStopping = false;
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  process.on(signal, () => {
    if (prodiStopping) return;
    prodiStopping = true;
    try { app.quit(); } catch { process.exit(0); }
    setTimeout(() => app.exit(0), 4000).unref();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    showMain();
    const link = argv.find((argument) => typeof argument === 'string' && argument.startsWith('prodi://'));
    if (link) deliverLink(link);
  });
  if (!testing) {
    try {
      app.setAsDefaultProtocolClient('prodi');
    } catch (error) {
      console.error('Link registration unavailable', error);
    }
  }

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => callback(allowedPermissions.has(permission) && (permission !== 'media' || (Array.isArray(details && details.mediaTypes) && details.mediaTypes.length > 0 && details.mediaTypes.every((type) => type === 'audio')))));
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowedPermissions.has(permission));
    // MCP connections for the assistant, and the font list for the notes editor.
    mcpHost = registerMcp({
      ipcMain,
      fetchFunction: (url, init) => require('electron').net.fetch(url, init),
      safeStorage,
      userData: app.getPath('userData'),
      openExternal: (url) => shell.openExternal(url),
      broadcast: (channel, data) => BrowserWindow.getAllWindows().forEach((window) => { if (!window.isDestroyed()) window.webContents.send(channel, data); })
    });
    // Linux test machines have no keychain. Only the test run on Linux may use the plain fallback; the Mac app never does.
    if (testing && process.platform === 'linux' && safeStorage.setUsePlainTextEncryption) safeStorage.setUsePlainTextEncryption(true);
    connector = registerConnector({ ipcMain, getWindow: () => mainWindow, safeStorage, userData: app.getPath('userData'), tools: require('./connector-tools') });
    // The CRM: contacts, companies and deals in crm.sqlite, reached by the page through crm:call and crm:tool.
    try { prodiCrmHandle = require('./crm/register.cjs').registerCrm({ ipcMain, getWindow: () => mainWindow, userData: app.getPath('userData') }); } catch (error) { console.error('CRM unavailable', error); }
    keepDockIcon();
    app.setAboutPanelOptions({ applicationName: 'Prodi', applicationVersion: app.getVersion(), copyright: 'Tasks, lists and a focus timer in one app.' });
    const stored = prodiLoadDocument();
    documentState = prodiKeepKeysOut(stored, true);
    // A restored copy, or a document that just lost its keys, goes to the disk now and not with the next edit.
    if (documentState && (prodiDamage || documentState !== stored)) flushDocument();
    // Multi-user sync (opt-in): only resumes when a session was saved at sign-in.
    try {
      prodiSync = require('./sync/register.cjs').registerSync({
        ipcMain,
        userData: app.getPath('userData'),
        readSecret,
        writeSecret,
        tokenInStore: prodiDebugCopy || (!app.isPackaged && Boolean(prodiDataOverride)), // a test copy (packed or run from source) has no keychain to use
        getDocument: () => documentState,
        replaceDocument: (doc) => { documentState = doc; scheduleWrite(); sendToWindows('document:changed', documentState); afterDocumentChange(); },
        broadcast: sendToWindows
      });
      prodiSync.boot();
    } catch (error) { console.error('Sync unavailable', error); }
    buildMenu();
    createMainWindow();
    createTray();
    createQuickWindow();
    if (!testing) {
      try {
        globalShortcut.register(quickShortcut, toggleQuickAdd);
      } catch (error) {
        console.error('Quick add shortcut unavailable', error);
      }
    }
    prodiVoiceShortcut();
    afterDocumentChange();
    prodiTellDamage();
    setInterval(() => {
      updateTray();
    }, 1000);
    // A different screen can have a different notch, or none: measure again and rebuild the band.
    const remeasure = () => measureNotch().then((camera) => {
      const changed = camera !== notchCamera;
      notchCamera = camera;
      if (changed && notchWindow && !notchWindow.isDestroyed()) {
        notchWindow.destroy();
        notchWindow = null;
        notchExpanded = false;
        updateNotch();
      } else notchWindow?.setBounds(notchBounds());
    });
    remeasure();
    screen.on('display-metrics-changed', remeasure);
    screen.on('display-added', remeasure);
    screen.on('display-removed', remeasure);
    for (const name of ['display-added', 'display-removed', 'display-metrics-changed']) {
      screen.on(name, () => {
        prodiKeepOnScreen(true);
        prodiPushWindowInfo(mainWindow, true);
        buildMenu();
      });
    }
  });

  // Command Tab or a Dock click always brings the main window, never a panel.
  app.on('activate', showMain);
  // A safety net: whenever any Prodi window gains focus, make sure the Dock icon and Command Tab entry are there.
  app.on('browser-window-focus', keepDockIcon);

  app.on('before-quit', (event) => {
    if (!flushDocument() && !prodiStopping && !prodiDebugCopy) {
      const answer = dialog.showMessageBoxSync({ type: 'warning', message: prodiText('unsaved'), detail: prodiText('lose'), buttons: [prodiText('cancel'), prodiText('quit')], defaultId: 0, cancelId: 0 });
      if (answer !== 1) { event.preventDefault(); return; }
    }
    quitting = true;
    // The icon on Prodi.app (for example the Christmas hat) must be on disk before the process ends.
    try { runKeepIcon(true); } catch {}
    if (focusShortcutActive) runShortcut('Prodi Focus Off');
  });

  app.on('will-quit', () => {
    // The windows are closed now: an edit a page saved on its way out arrived after before-quit.
    if (prodiUnsaved) flushDocument();
    clearTimeout(writeTimer);
    globalShortcut.unregisterAll();
    if (mcpHost) mcpHost.close();
    if (connector) connector.stop();
    // 1.2: close the CRM database before Node shuts down, so quitting never crashes on an open file.
    if (prodiCrmHandle && prodiCrmHandle.close) { try { prodiCrmHandle.close(); } catch {} prodiCrmHandle = null; }
    if (prodiSync) { try { prodiSync.close(); } catch {} prodiSync = null; }
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });
}

if (testing) {
  // Lets the Electron test drive the app.
  global.daybookTesting = {
    windows: () => ({ main: Boolean(mainWindow), notch: Boolean(notchWindow && notchWindow.isVisible()), widget: Boolean(widgetWindow), quick: Boolean(quickWindow) }),
    trayTitle: () => (tray ? tray.getTitle() : ''),
    dataFile,
    documentState: () => documentState,
    notchState: () => ({ dismissedFor: notchDismissedFor, shownFor: notchCheckInShown, focusable: Boolean(notchWindow && notchWindow.isFocusable()) }),
    dismissNotchCheckIn,
    toggleQuickAdd
  };
}


// ====================================================================================================
// Prodi 2.18.4, main process additions (appended to main.js by build.py).
// ====================================================================================================

// The window buttons (close, minimize, zoom) live inside the rail when the rail is on, centered in its width,
// so they never sit on the sidebar or the Prodi logo. With the rail off they go back to their usual corner.
let windowButtonsKey = '';
function syncWindowButtons() {
  try {
    if (!isMac || !mainWindow || mainWindow.isDestroyed() || typeof mainWindow.setWindowButtonPosition !== 'function') return;
    const settings = (documentState && documentState.settings) || {};
    const railOn = settings.railHidden !== true;
    const width = [64, 72, 84].includes(settings.railWidth) ? settings.railWidth : 72;
    // The three buttons take 52 points: 12 each, 8 apart.
    const position = { x: 16, y: 15 }; void railOn; void width;
    const key = position.x + ',' + position.y;
    if (key === windowButtonsKey) return;
    windowButtonsKey = key;
    mainWindow.setWindowButtonPosition(position);
  } catch {}
}

// The app icon you choose in Settings, Mac, App icon is written onto Prodi.app itself, so the Dock and Finder
// keep showing it after Prodi quits. macOS stores it as a custom icon on the bundle (the same thing Finder's
// Get Info does when you paste an icon). Choosing the classic icon removes the custom one again.
let keepIconTimer = null;
let keepIconLast = null;
function appBundlePath() {
  const bundle = path.resolve(process.execPath, '..', '..', '..');
  return bundle.endsWith('.app') ? bundle : null;
}
let keepIconPending = null;
// Writes the wanted icon onto Prodi.app (a custom icon, like Get Info, paste). Async normally; synchronous when Prodi is
// quitting, so the last icon (for example the Christmas hat) is on the app before the process ends.
function runKeepIcon(sync) {
  clearTimeout(keepIconTimer);
  keepIconTimer = null;
  if (keepIconPending === null) return;
  const wanted = keepIconPending;
  keepIconPending = null;
  try {
    const bundle = appBundlePath();
    if (!bundle) return;
    let script;
    if (wanted) {
      const file = path.join(app.getPath('userData'), 'app-icon.png');
      fs.writeFileSync(file, Buffer.from(wanted.split(',')[1], 'base64'));
      script = "ObjC.import('AppKit'); var img = $.NSImage.alloc.initWithContentsOfFile(" + JSON.stringify(file) + "); $.NSWorkspace.sharedWorkspace.setIconForFileOptions(img, " + JSON.stringify(bundle) + ", 0); $.NSWorkspace.sharedWorkspace.noteFileSystemChanged(" + JSON.stringify(bundle) + ");";
    } else {
      try { fs.unlinkSync(path.join(app.getPath('userData'), 'app-icon.png')); } catch {}
      script = "ObjC.import('AppKit'); $.NSWorkspace.sharedWorkspace.setIconForFileOptions(null, " + JSON.stringify(bundle) + ", 0); $.NSWorkspace.sharedWorkspace.noteFileSystemChanged(" + JSON.stringify(bundle) + ");";
    }
    const touch = () => { try { const now = new Date(); fs.utimesSync(bundle, now, now); } catch {} };
    if (sync) {
      try { require('node:child_process').execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], { timeout: 6000, stdio: 'ignore' }); } catch {}
      touch();
    } else {
      execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], { timeout: 8000 }, touch);
    }
  } catch {}
}
function keepAppIcon(dataUrl) {
  if (!isMac) return;
  const wanted = dataUrl || '';
  if (wanted === keepIconLast) return;
  keepIconLast = wanted;
  keepIconPending = wanted;
  clearTimeout(keepIconTimer);
  keepIconTimer = setTimeout(() => runKeepIcon(false), 1500);
}
app.whenReady().then(() => setTimeout(syncWindowButtons, 300));
function prodiEarlyDockIcon() {
  try {
    if (!isMac || !app.dock) return;
    const file = path.join(app.getPath('userData'), 'app-icon.png');
    if (!fs.existsSync(file)) return;
    const image = nativeImage.createFromPath(file);
    if (!image.isEmpty()) app.dock.setIcon(image);
  } catch {}
}
if (app.isReady()) prodiEarlyDockIcon(); else app.once('ready', prodiEarlyDockIcon);
