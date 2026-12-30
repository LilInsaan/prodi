// A stand-in for Electron, so the real main process (source/app/start.js and main.js) runs in plain Node on a throwaway folder.
// Used by "session tools/s-fix-main.mjs". No window, no keychain, no network. Never point it at real data.
'use strict';
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const appDir = path.join(__dirname, '..', 'source', 'app');
const data = process.env.PRODI_USER_DATA;
if (!data) throw new Error('main-stub needs PRODI_USER_DATA');

const log = { dialogs: [], opened: [], sent: [], errors: [] };
const control = { keychain: true, sealBroken: false, dialogAnswer: 1, exited: null };

class Contents extends EventEmitter {
  constructor(win) { super(); this.win = win; this.id = Contents.next = (Contents.next || 0) + 1; this.reloads = 0; }
  send(channel, ...args) { log.sent.push({ id: this.id, channel, args }); }
  isLoading() { return false; }
  isDestroyed() { return this.win.isDestroyed(); }
  reload() { this.reloads += 1; }
  setWindowOpenHandler() {}
  executeJavaScript() { return Promise.resolve(0); }
}
class BrowserWindow extends EventEmitter {
  constructor(options) {
    super();
    this.options = options; this.shown = false; this.gone = false; this.minimized = false;
    this.bounds = { x: options.x === undefined ? 100 : options.x, y: options.y === undefined ? 100 : options.y, width: options.width, height: options.height };
    this.webContents = new Contents(this);
    BrowserWindow.all.push(this);
    app.emit('web-contents-created', {}, this.webContents);
  }
  static getAllWindows() { return BrowserWindow.all.filter((w) => !w.gone); }
  static getFocusedWindow() { return null; }
  static fromWebContents(contents) { return contents.win || null; }
  loadFile(file, options) { this.url = pathToFileURL(file).href; this.query = options && options.query; }
  isDestroyed() { return this.gone; }
  destroy() { if (this.gone) return; this.gone = true; this.emit('closed'); }
  close() { let stop = false; this.emit('close', { preventDefault() { stop = true; } }); if (!stop) this.destroy(); }
  show() { this.shown = true; this.emit('show'); }
  showInactive() { this.shown = true; }
  hide() { this.shown = false; this.emit('hide'); }
  isVisible() { return this.shown; }
  isMinimized() { return this.minimized; }
  isFullScreen() { return false; }
  isMaximized() { return false; }
  isFocusable() { return false; }
  getBounds() { return { ...this.bounds }; }
  setBounds(bounds) { this.bounds = { ...this.bounds, ...bounds }; }
  setPosition(x, y) { this.bounds.x = x; this.bounds.y = y; }
  getPosition() { return [this.bounds.x, this.bounds.y]; }
}
BrowserWindow.all = [];
for (const name of ['focus', 'minimize', 'restore', 'setAlwaysOnTop', 'setVisibleOnAllWorkspaces', 'setIgnoreMouseEvents', 'setFocusable', 'setWindowButtonPosition', 'setFullScreen', 'maximize', 'unmaximize']) BrowserWindow.prototype[name] = () => {};

const app = Object.assign(new EventEmitter(), {
  isPackaged: false,
  dock: { isVisible: () => true, setIcon() {}, setBadge() {}, show() {} },
  commandLine: { appendSwitch() {}, hasSwitch: () => false },
  getPath: (name) => (name === 'userData' ? data : path.join(data, 'paths', name)),
  setPath() {}, getVersion: () => '0.0.0', isReady: () => false, focus() {}, setActivationPolicy() {}, setAboutPanelOptions() {}, setLoginItemSettings() {}, setAsDefaultProtocolClient() {},
  requestSingleInstanceLock: () => true,
  exit(code) { control.exited = code; },
  // The order Electron uses: before-quit, the windows close, will-quit, quit.
  quit() {
    let stop = false; const event = { preventDefault() { stop = true; } };
    app.emit('before-quit', event);
    if (stop) return false;
    if (control.whileClosing) control.whileClosing();
    for (const win of BrowserWindow.getAllWindows()) win.close();
    app.emit('will-quit', event);
    if (stop) return false;
    app.emit('quit', event);
    return true;
  },
  whenReady: () => ready,
});
let setReady; const ready = new Promise((resolve) => { setReady = resolve; });

const handlers = new Map(); const listeners = new Map();
const ipcMain = Object.assign(new EventEmitter(), {
  handle(channel, listener) { handlers.set(channel, listener); },
  on(channel, listener) { listeners.set(channel, listener); },
});
const primary = { id: 1, bounds: { x: 0, y: 0, width: 1440, height: 900 }, workArea: { x: 0, y: 30, width: 1440, height: 870 }, scaleFactor: 2, label: 'One' };
const screen = Object.assign(new EventEmitter(), { displays: [primary], getPrimaryDisplay: () => screen.displays[0], getAllDisplays: () => screen.displays, getDisplayNearestPoint: () => screen.displays[0], getCursorScreenPoint: () => ({ x: 10, y: 10 }) });
class Tray extends EventEmitter { setTitle() {} getTitle() { return ''; } setToolTip() {} setContextMenu() {} destroy() {} }
const image = { isEmpty: () => true, setTemplateImage() {}, getSize: () => ({ width: 1 }), toDataURL: () => '' };
// The fake keychain only turns the text around, so a test can tell sealed from plain.
const safeStorage = {
  isEncryptionAvailable: () => control.keychain,
  encryptString: (text) => Buffer.from('sealed|' + [...text].reverse().join('')),
  decryptString: (buffer) => { const text = buffer.toString(); if (control.sealBroken || !control.keychain || !text.startsWith('sealed|')) throw new Error('keychain'); return [...text.slice(7)].reverse().join(''); },
};
const dialog = {
  showErrorBox: (...args) => { log.dialogs.push(args); },
  showMessageBox: (...args) => { log.dialogs.push(args[args.length - 1]); return Promise.resolve({ response: 0 }); },
  showMessageBoxSync: (...args) => { log.dialogs.push(args[args.length - 1]); return control.dialogAnswer; },
  showSaveDialog: async () => ({ canceled: true }), showOpenDialog: async () => ({ canceled: true }),
};
const electron = {
  app, BrowserWindow, ipcMain, screen, dialog, safeStorage, Tray, nativeImage: { createFromPath: () => image, createFromDataURL: () => image },
  Menu: { buildFromTemplate: (items) => ({ items, popup() {} }), setApplicationMenu() {} },
  globalShortcut: { register: () => true, unregisterAll() {} },
  shell: { openExternal: (url) => { log.opened.push(url); }, openPath: async () => '', showItemInFolder() {} },
  nativeTheme: { shouldUseDarkColors: false }, session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
  net: { fetch: () => Promise.reject(new Error('no network in tests')) }, clipboard: { writeText() {} }, systemPreferences: { getUserDefault: () => '' },
  powerMonitor: new EventEmitter(),
};
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'electron' ? electron : load.call(this, request, ...rest); };

process.on('uncaughtException', (error) => { log.errors.push(String(error && error.stack || error)); });
process.on('unhandledRejection', (error) => { log.errors.push('rejection ' + String(error && error.stack || error)); });

const page = pathToFileURL(path.join(appDir, 'app', 'index.html')).href;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const main = () => BrowserWindow.all.find((w) => w.query && !w.query.surface);
const surface = (name) => BrowserWindow.all.find((w) => !w.gone && w.query && w.query.surface === name);
const eventFor = (url = page) => ({ senderFrame: { url, parent: null }, sender: main() ? main().webContents : new Contents({ isDestroyed: () => false }) });
module.exports = {
  electron, log, control, wait, main, surface, screen,
  async start() { require(path.join(appDir, 'start.js')); app.emit('ready'); setReady(); await wait(30); },
  async invoke(channel, ...args) { return handlers.get(channel)(eventFor(), ...args); },
  async invokeFrom(url, channel, ...args) { return handlers.get(channel)(eventFor(url), ...args); },
  send(channel, ...args) { listeners.get(channel)(eventFor(), ...args); },
};
