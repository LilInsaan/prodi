// Gives the page a small, safe bridge to the Mac app. Nothing else from Node reaches the page.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
// autocorrect: begin
try { webFrame.setSpellCheckProvider('en-US', { spellCheck(words, callback) { ipcRenderer.invoke('spell:check', words).then((bad) => callback(Array.isArray(bad) ? bad : []), () => callback([])); } }); } catch {}
// autocorrect: end

// Multi-user sync: the channels the page may call. Anything else is refused here, before it reaches the app.
const syncChannels = new Set(['state', 'signIn', 'signOut', 'syncNow', 'directory', 'notifications', 'markRead', 'activity', 'createWorkspace', 'invite', 'invites', 'revokeInvite', 'acceptInvite', 'setRole', 'removeMember', 'grant', 'placeOf', 'blobs', 'blobRetry', 'blobFetch', 'blobCancel', 'usage']);

// One-time: saved page settings from the very first versions move to the Prodi key names.
try { const old = 'day' + 'book.'; for (const key of Object.keys(window.localStorage)) { if (key.startsWith(old)) { const next = 'prodi.' + key.slice(old.length); if (window.localStorage.getItem(next) === null) window.localStorage.setItem(next, window.localStorage.getItem(key)); window.localStorage.removeItem(key); } } } catch {}

contextBridge.exposeInMainWorld('prodiBridge', {
  syncCall: (channel, body) => (syncChannels.has(channel) ? ipcRenderer.invoke('sync:' + channel, body) : Promise.resolve({ error: 'unknown_channel' })),
  onSyncEvent: (listener) => { const handler = (_event, message) => listener(message); ipcRenderer.on('sync:event', handler); return () => ipcRenderer.off('sync:event', handler); },
  spellConfig: (config) => ipcRenderer.send('spell:config', config), // autocorrect
  spellFix: (word, options) => ipcRenderer.invoke('spell:fix', word, options), // autocorrect
  onSpellRefresh: (listener) => ipcRenderer.on('spell:refresh', () => listener()), // autocorrect
  version: (process.argv.find((argument) => argument.startsWith('--prodi-version=')) || '').replace('--prodi-version=', ''),
  load: () => ipcRenderer.invoke('document:load'),
  save: (document) => ipcRenderer.send('document:save', document),
  onDocument: (listener) => ipcRenderer.on('document:changed', (_event, document) => listener(document)),
  onMenu: (listener) => ipcRenderer.on('menu:action', (_event, action) => listener(action)),
  command: (name, payload) => ipcRenderer.send('command', name, payload),
  exportFile: (name, contents) => ipcRenderer.invoke('file:export', name, contents),
  importFile: () => ipcRenderer.invoke('file:import'),
  secretGet: (name) => ipcRenderer.invoke('secret:get', name),
  secretSet: (name, value) => ipcRenderer.invoke('secret:set', name, value),
  auditAppend: (entry) => ipcRenderer.invoke('audit:append', entry),
  auditList: (limit) => ipcRenderer.invoke('audit:list', limit),
  auditVerify: (pageEntries) => ipcRenderer.invoke('audit:verify', pageEntries),
  auditImport: (list) => ipcRenderer.invoke('audit:import', list),
  // AI requests go through the app, so any service answers, including ones that refuse browser requests.
  aiRequest: (id, request) => ipcRenderer.invoke('ai:request', id, request),
  aiAbort: (id) => ipcRenderer.send('ai:abort', id),
  onAiEvent: (listener) => ipcRenderer.on('ai:event', (_event, id, kind, data) => listener(id, kind, data)),
  // Fonts installed on this Mac.
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  // MCP connections for the assistant.
  mcpList: () => ipcRenderer.invoke('mcp:list'),
  mcpSave: (config) => ipcRenderer.invoke('mcp:save', config),
  mcpRemove: (id) => ipcRenderer.invoke('mcp:remove', id),
  mcpReconnect: (id) => ipcRenderer.invoke('mcp:reconnect', id),
  mcpSignOut: (id) => ipcRenderer.invoke('mcp:signout', id),
  mcpCall: (id, name, args) => ipcRenderer.invoke('mcp:call', id, name, args),
  onMcpChanged: (listener) => ipcRenderer.on('mcp:changed', (_event, servers) => listener(servers)),
  // Prodi as a connector for other apps (Claude Desktop, Claude Code, Cursor).
  connectorGet: () => ipcRenderer.invoke('connector:get'),
  connectorSet: (change) => ipcRenderer.invoke('connector:set', change),
  connectorToken: () => ipcRenderer.invoke('connector:token'),
  connectorRotate: () => ipcRenderer.invoke('connector:rotate'),
  onConnectorChanged: (listener) => ipcRenderer.on('connector:changed', (_event, state) => listener(state)),
  onConnectorCall: (listener) => ipcRenderer.on('connector:call', (_event, id, name, args, info) => listener(id, name, args, info)),
  connectorResult: (id, result) => ipcRenderer.send('connector:result', id, result),
  // The CRM.
  crmCall: (method, ...args) => ipcRenderer.invoke('crm:call', method, ...args),
  crmTool: (name, args, context) => ipcRenderer.invoke('crm:tool', name, args, context),
  onCrmChanged: (listener) => ipcRenderer.on('crm:changed', (_event, types) => listener(types)),
  // The Dock icon in the theme color.
  dockIcon: (dataUrl) => ipcRenderer.send('dock:icon', dataUrl),
  attachSave: (file) => ipcRenderer.invoke('attach:save', file),
  attachOpen: (target, name) => ipcRenderer.invoke('attach:open', target, name),
  attachThumb: (target) => ipcRenderer.invoke('attach:thumb', target),
  attachReveal: (target, name) => ipcRenderer.invoke('attach:reveal', target, name),
  attachRemove: (target) => ipcRenderer.invoke('attach:remove', target),
  attachDownload: (file) => ipcRenderer.invoke('attach:download', file),
  attachDownloadAll: (files) => ipcRenderer.invoke('attach:download-all', files),
  attachPack: () => ipcRenderer.invoke('attach:pack'),
  attachRestore: (file) => ipcRenderer.invoke('attach:restore', file),
  cliInstall: () => ipcRenderer.invoke('cli:install'),
  titlebar: (action) => ipcRenderer.send('window:titlebar', action),
  // 1.2: window and interface size. The page asks for a zoom, and learns about full screen and displays.
  windowInfo: () => ipcRenderer.invoke('window:info'),
  onWindowInfo: (listener) => ipcRenderer.on('window:info', (_event, info) => listener(info)),
  moveToNextDisplay: () => ipcRenderer.invoke('window:move-display'),
  moveToDisplay: (id) => ipcRenderer.invoke('window:move-display', Number(id)),
  displays: () => ipcRenderer.invoke('window:displays'),
  leaveFullScreen: () => ipcRenderer.send('window:leave-full-screen'),
  windowButtons: (zoom) => ipcRenderer.send('window:buttons', zoom),
  simDisplays: (list, command) => ipcRenderer.invoke('window:sim', list, command),
  setZoom: (factor) => { try { webFrame.setZoomFactor(factor); } catch {} },
  getZoom: () => { try { return webFrame.getZoomFactor(); } catch { return 1; } },
  aiUpload: (request) => ipcRenderer.invoke('ai:upload', request),
  voiceStart: (locale) => ipcRenderer.invoke('voice:start', locale),
  voiceStop: () => ipcRenderer.invoke('voice:stop'),
  voiceCancel: () => ipcRenderer.invoke('voice:cancel'),
  onVoiceEvent: (listener) => ipcRenderer.on('voice:event', (_event, payload) => listener(payload)),
  onVoiceShortcut: (listener) => ipcRenderer.on('voice:shortcut', () => listener())
});
