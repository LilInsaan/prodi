// The Mac app starts here: it sets up the relay that sends AI requests for the page, then runs main.js.
const { app, ipcMain, net, safeStorage } = require('electron');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

// 1.0: every message to the app must come from Prodi's own page, in a window's top frame. A page that is not
// Prodi's (it should never load, see will-navigate in main.js) gets nothing: no keys, no files, no connections.
const prodiPage = path.join(__dirname, 'app', 'index.html');
function prodiTrusted(event) {
  try {
    const frame = event.senderFrame;
    if (!frame || frame.parent) return false;
    const url = new URL(frame.url);
    return url.protocol === 'file:' && path.resolve(fileURLToPath(url)) === prodiPage;
  } catch {
    return false;
  }
}
const prodiHandle = ipcMain.handle.bind(ipcMain);
const prodiOn = ipcMain.on.bind(ipcMain);
ipcMain.handle = (channel, listener) => prodiHandle(channel, (event, ...args) => {
  if (!prodiTrusted(event)) throw new Error('Not allowed');
  return listener(event, ...args);
});
ipcMain.on = (channel, listener) => prodiOn(channel, (event, ...args) => {
  if (prodiTrusted(event)) return listener(event, ...args);
});
const { registerAiProxy, registerAiUpload } = require('./ai-proxy');
const { createSecretStore } = require('./secret-store');

// The keys live here, in the main process. The page sends a placeholder; the proxy swaps the real key in (ai-proxy.js).
const secretStore = createSecretStore({ safeStorage, file: () => path.join(app.getPath('userData'), 'secrets.json') });
const readKey = (provider) => secretStore.read('prodi.aiKey.' + provider);
// net.fetch uses the Mac's network settings, including any proxy, and is not limited by CORS.
registerAiProxy(ipcMain, (url, init) => net.fetch(url, init), { readKey });
// Speech goes out the same way, as one upload that answers with the words.
registerAiUpload(ipcMain, (url, init) => net.fetch(url, init), { readKey });

require('./main.js');
