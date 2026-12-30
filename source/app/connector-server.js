// Lets other apps use Prodi through MCP (Model Context Protocol): Claude Desktop, Claude Code, Cursor and
// any client that speaks Streamable HTTP. Off until you turn it on in Settings, Connections.
//
// Security:
// - Listens on 127.0.0.1 only, so nothing on the network can reach it.
// - Every request needs the access token (compared in constant time). The token lives in the Mac keychain
//   through Electron's safeStorage and is shown only when you ask for it.
// - The Host header must be this computer and browser Origins are refused, which blocks DNS rebinding and
//   web pages that try to call it.
// - Read only by default. Changes need "Read and change". Deleting always asks you in Prodi.
// - Requests are size limited and rate limited, and the last calls are listed in Settings.
// - The actions never expose API keys, connection secrets or settings.

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { writeFileAtomically } = require('./atomic-write');

const protocolVersion = '2025-06-18';
const defaultPort = 47320;
const readOnlyTools = new Set([...require('./crm/tools.cjs').readOnlyNames, 'get_today', 'list_tasks', 'get_task', 'list_lists', 'get_stats', 'search_tasks', 'read_scratchbook', 'get_agenda', 'list_comments', 'list_scratch_pages', 'read_scratch_page', 'get_rewards', 'get_ai_usage']);

const goodPort = (port) => Number.isInteger(port) && port >= 1024 && port <= 65535;

function registerConnector({ ipcMain, getWindow, safeStorage, userData, tools }) {
  const configFile = path.join(userData, 'connector.json');
  const tokenFile = path.join(userData, 'connector-token');
  let config = { enabled: false, access: 'read', port: defaultPort };
  try {
    const saved = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    config = { enabled: saved.enabled === true, access: saved.access === 'full' ? 'full' : 'read', port: goodPort(saved.port) ? saved.port : defaultPort };
  } catch {}
  let server = null;
  let status = { running: false, error: '' };
  const log = [];
  const pending = new Map();
  let nextCall = 1;
  const hits = [];

  const saveConfig = () => {
    fs.mkdirSync(userData, { recursive: true });
    writeFileAtomically(configFile, JSON.stringify({ enabled: config.enabled, access: config.access, port: config.port }));
  };
  const readToken = () => {
    try {
      const raw = fs.readFileSync(tokenFile, 'utf8');
      return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(raw, 'base64')) : '';
    } catch {
      return '';
    }
  };
  const writeToken = (token) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('The keychain is not available, so Prodi can not store a token safely.');
    fs.mkdirSync(userData, { recursive: true });
    writeFileAtomically(tokenFile, safeStorage.encryptString(token).toString('base64'));
  };
  const token = () => {
    let value = readToken();
    if (!value) {
      value = 'prodi_' + crypto.randomBytes(32).toString('base64url');
      writeToken(value);
    }
    return value;
  };
  const sameToken = (given) => {
    // 1.0: read only; a locked keychain means no match instead of an error in the request.
    const stored = readToken();
    if (!stored) return false;
    const expected = Buffer.from(stored);
    const actual = Buffer.from(String(given || ''));
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  };
  const record = (entry) => {
    log.unshift({ at: Date.now(), ...entry });
    log.length = Math.min(log.length, 40);
    const window = getWindow();
    if (window && !window.isDestroyed()) window.webContents.send('connector:changed', snapshot());
  };
  const allowedTools = () => tools.filter((tool) => config.access === 'full' || readOnlyTools.has(tool.name));
  const callRenderer = (name, args, client) =>
    new Promise((resolve, reject) => {
      const window = getWindow();
      if (!window || window.isDestroyed()) return reject(new Error('Prodi is not open.'));
      const id = nextCall++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Prodi did not answer in time.'));
      }, 60000);
      pending.set(id, { resolve, reject, timer });
      window.webContents.send('connector:call', id, name, args, { access: config.access, client });
    });
  ipcMain.on('connector:result', (event, id, result) => {
    const window = getWindow();
    if (!window || event.sender !== window.webContents) return;
    const entry = pending.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.delete(id);
    entry.resolve(result && typeof result === 'object' ? result : { ok: false, text: 'No answer' });
  });

  const handleRpc = async (message, client) => {
    const id = message && message.id !== undefined ? message.id : null;
    const reply = (result) => ({ jsonrpc: '2.0', id, result });
    const fail = (code, text) => ({ jsonrpc: '2.0', id, error: { code, message: text } });
    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return fail(-32600, 'Invalid request');
    if (message.id === undefined) return null;
    if (message.method === 'initialize') return reply({ protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'prodi', title: 'Prodi', version: '2.18.0' }, instructions: 'Prodi is the person\'s tasks, focus timer and notes app. Use get_today first to see their day. Dates are YYYY-MM-DD in the person\'s time zone.' });
    if (message.method === 'ping') return reply({});
    if (message.method === 'tools/list')
      return reply({ tools: allowedTools().map((tool) => ({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.input, annotations: { readOnlyHint: readOnlyTools.has(tool.name), destructiveHint: tool.name === 'delete_task' } })) });
    if (message.method === 'tools/call') {
      const name = message.params && message.params.name;
      const args = (message.params && message.params.arguments) || {};
      if (!allowedTools().some((tool) => tool.name === name)) {
        record({ tool: String(name).slice(0, 40), ok: false, client });
        return reply({ content: [{ type: 'text', text: readOnlyTools.has(name) || !tools.some((tool) => tool.name === name) ? 'Unknown action.' : 'Prodi only allows reading. The person can allow changes in Prodi, Settings, Connections.' }], isError: true });
      }
      try {
        const result = await callRenderer(name, args, client);
        record({ tool: name, ok: !!result.ok, client });
        return reply({ content: [{ type: 'text', text: String(result.text || '').slice(0, 200000) }], isError: !result.ok });
      } catch (error) {
        record({ tool: name, ok: false, client });
        return reply({ content: [{ type: 'text', text: error.message }], isError: true });
      }
    }
    return fail(-32601, 'Method not found');
  };

  const handle = (request, response) => {
    const send = (code, body, headers = {}) => {
      response.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
      response.end(body === undefined ? '' : JSON.stringify(body));
    };
    const host = String(request.headers.host || '');
    if (!new RegExp('^(127\\.0\\.0\\.1|localhost|\\[::1\\]):' + config.port + '$').test(host)) return send(421, { error: 'Wrong host' });
    if (request.headers.origin) return send(403, { error: 'Browsers can not call Prodi' });
    const now = Date.now();
    while (hits.length && now - hits[0] > 10000) hits.shift();
    if (hits.length >= 60) return send(429, { error: 'Too many requests' }, { 'retry-after': '10' });
    // The path only. new URL() throws on an address such as "//", which any page or program could send.
    if (String(request.url).split('?')[0] !== '/mcp') return send(404, { error: 'Not found' });
    const auth = String(request.headers.authorization || '');
    if (!auth.startsWith('Bearer ') || !sameToken(auth.slice(7).trim())) {
      // 1.0: only failed sign ins count toward the limit, so a stranger can not lock out a real app.
      hits.push(now);
      record({ tool: 'sign in', ok: false, client: String(request.headers['user-agent'] || '').slice(0, 40) });
      return send(401, { error: 'Missing or wrong token' }, { 'www-authenticate': 'Bearer realm="prodi"' });
    }
    if (request.method === 'GET') return send(405, { error: 'Use POST' }, { allow: 'POST' });
    if (request.method === 'DELETE') return send(200, {});
    if (request.method !== 'POST') return send(405, { error: 'Use POST' }, { allow: 'POST' });
    const client = String(request.headers['user-agent'] || 'An app').replace(/[^\w ./()-]/g, '').slice(0, 60);
    const parts = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        send(413, { error: 'Too large' });
        request.destroy();
      } else parts.push(chunk);
    });
    request.on('end', async () => {
      if (response.writableEnded) return;
      let message;
      try {
        message = JSON.parse(Buffer.concat(parts).toString('utf8')); // joined first: a letter can be split between two parts
      } catch {
        return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      }
      const batch = Array.isArray(message) ? message.slice(0, 20) : [message];
      const replies = (await Promise.all(batch.map((item) => handleRpc(item, client)))).filter(Boolean);
      if (!replies.length) return send(202);
      send(200, Array.isArray(message) ? replies : replies[0], message && message.method === 'initialize' ? { 'mcp-session-id': crypto.randomUUID() } : {});
    });
  };

  const stop = () =>
    new Promise((resolve) => {
      if (!server) return resolve();
      const old = server;
      server = null;
      old.close(() => resolve());
      setTimeout(resolve, 500);
    });
  // One start at a time, each with the settings of that moment, so fast switching never leaves an older server listening.
  let starting = Promise.resolve();
  const start = () => { starting = starting.then(startNow, startNow); return starting; };
  const startNow = async () => {
    await stop();
    status = { running: false, error: '' };
    if (!config.enabled) return;
    try {
      token();
    } catch (error) {
      status.error = error.message;
      return;
    }
    await new Promise((resolve) => {
      const candidate = http.createServer(handle);
      candidate.on('error', (error) => {
        status = { running: false, error: error.code === 'EADDRINUSE' ? 'Port ' + config.port + ' is in use. Choose another port.' : error.message };
        resolve();
      });
      candidate.listen(config.port, '127.0.0.1', () => {
        server = candidate;
        status = { running: true, error: '' };
        resolve();
      });
    });
  };
  const snapshot = () => {
    const value = readToken();
    return { enabled: config.enabled, access: config.access, port: config.port, url: 'http://127.0.0.1:' + config.port + '/mcp', running: status.running, error: status.error, tokenPreview: value ? value.slice(0, 10) + '••••' + value.slice(-4) : '', log: log.slice(0, 20) };
  };

  ipcMain.handle('connector:get', () => snapshot());
  ipcMain.handle('connector:set', async (_event, change) => {
    if (change && typeof change === 'object') {
      const before = config.enabled + ':' + config.port;
      if (typeof change.enabled === 'boolean') config.enabled = change.enabled;
      if (change.access === 'read' || change.access === 'full') config.access = change.access;
      if (goodPort(change.port)) config.port = change.port;
      saveConfig();
      // Access applies to the next request, so only a new port or on and off restart the server.
      if (before !== config.enabled + ':' + config.port || (config.enabled && !status.running)) await start();
    }
    return snapshot();
  });
  ipcMain.handle('connector:token', () => token());
  ipcMain.handle('connector:rotate', async () => {
    writeToken('prodi_' + crypto.randomBytes(32).toString('base64url'));
    return snapshot();
  });
  start();
  return { stop, snapshot };
}

module.exports = { registerConnector, readOnlyTools, defaultPort };
