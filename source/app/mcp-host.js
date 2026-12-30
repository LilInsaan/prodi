// Connects Prodi's assistant to MCP servers (Model Context Protocol), so it can read and act in other apps.
// Three ways to connect: a command on this Mac (stdio), a server address (Streamable HTTP), or an older SSE
// address. Servers that need a sign in use OAuth with PKCE in the browser; tokens are encrypted with the
// Mac keychain through Electron's safeStorage. Nothing here runs unless you add a server.

const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { writeFileAtomically } = require('./atomic-write');

const protocolVersion = '2025-06-18';
const clientInfo = { name: 'Prodi', version: '2.10.0' };
const requestTimeout = 120000;

let loginPath = null;
// Apps opened from the Finder get a short PATH, so npx, uvx, node and docker are not found. Ask the login shell.
function shellPath() {
  if (loginPath) return Promise.resolve(loginPath);
  if (process.platform === 'win32') return Promise.resolve(process.env.PATH || ''); // programs on Windows get the full PATH
  return new Promise((resolve) => {
    const shell = process.env.SHELL || '/bin/zsh';
    execFile(shell, ['-ilc', 'printf "__PATH__%s__PATH__" "$PATH"'], { timeout: 5000 }, (error, stdout) => {
      const match = /__PATH__(.*)__PATH__/.exec(stdout || '');
      const extra = ['/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), '.cargo/bin'), path.join(os.homedir(), '.bun/bin'), path.join(os.homedir(), '.deno/bin')];
      const parts = [...(match && !error ? match[1].split(':') : []), ...(process.env.PATH || '').split(':'), ...extra].filter(Boolean);
      loginPath = [...new Set(parts)].join(':');
      resolve(loginPath);
    });
  });
}

class StdioTransport {
  constructor(config, onMessage, onClose) {
    this.config = config;
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.buffer = '';
    this.log = '';
  }
  async start() {
    const PATH = await shellPath();
    const env = { ...process.env, PATH, ...(this.config.env || {}) };
    const options = { env, cwd: this.config.cwd || os.homedir(), stdio: ['pipe', 'pipe', 'pipe'] };
    // On Windows npx and uvx are .cmd files, which only start through the shell. Elsewhere: its own process group, so its helpers stop with it.
    const quote = (text) => '"' + String(text).replace(/"/g, '\\"') + '"';
    this.child = process.platform === 'win32'
      ? spawn([this.config.command, ...(this.config.args || [])].map(quote).join(' '), { ...options, shell: true, windowsHide: true })
      : spawn(this.config.command, this.config.args || [], { ...options, detached: true });
    // Writing to a program that closed its input reports the error here. Unheard, it would stop the whole app.
    this.child.stdin.on('error', () => {});
    this.child.on('error', () => {});
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (data) => {
      this.buffer += data;
      let index;
      while ((index = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, index).trim();
        this.buffer = this.buffer.slice(index + 1);
        if (!line) continue;
        try {
          this.onMessage(JSON.parse(line));
        } catch {}
      }
    });
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (data) => {
      this.log = (this.log + data).slice(-4000);
    });
    await new Promise((resolve, reject) => {
      this.child.once('spawn', resolve);
      this.child.once('error', (error) => reject(new Error(error.code === 'ENOENT' ? 'Command not found: ' + this.config.command : error.message)));
    });
    this.child.on('exit', (code) => this.onClose(code === 0 ? null : 'The server stopped' + (code !== null ? ' (exit code ' + code + ')' : '') + (this.log.trim() ? ': ' + this.log.trim().split('\n').slice(-2).join(' ') : '')));
  }
  send(message) {
    if (!this.child || this.closed || !this.child.stdin.writable) throw new Error('The server is not running.');
    this.child.stdin.write(JSON.stringify(message) + '\n');
  }
  // Asks the program and its helpers to stop, and ends what is left after two seconds. When Prodi itself is quitting, a small
  // shell does the waiting, because no timer of this process runs any more.
  close(quitting) {
    if (this.closed || !this.child || !this.child.pid) return;
    this.closed = true;
    const group = -this.child.pid;
    try { this.child.stdin.end(); } catch {}
    if (process.platform === 'win32') { try { spawn('taskkill', ['/pid', String(this.child.pid), '/T', '/F'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch {} return; }
    try { process.kill(group, 'SIGTERM'); } catch { return; }
    if (quitting) { try { spawn('/bin/sh', ['-c', 'sleep 2; kill -KILL -- ' + group], { detached: true, stdio: 'ignore' }).unref(); } catch {} return; }
    setTimeout(() => { try { process.kill(group, 'SIGKILL'); } catch {} }, 2000).unref();
  }
}

// Reads a text/event-stream body and hands each event to the listener.
async function readEvents(body, onEvent, signal) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    if (signal && signal.aborted) break;
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let index;
    while ((index = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      let event = 'message';
      const data = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (data.length) onEvent(event, data.join('\n'));
    }
  }
}

class HttpTransport {
  constructor(config, fetchFunction, auth, onMessage, onClose) {
    this.config = config;
    this.fetch = fetchFunction;
    this.auth = auth;
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.sessionId = null;
    this.legacyEndpoint = null;
    this.controller = new AbortController();
  }
  headers(extra) {
    const headers = { accept: 'application/json, text/event-stream', ...(this.config.headers || {}), ...extra };
    const token = this.auth.token(this.config);
    if (token) headers.authorization = 'Bearer ' + token;
    if (this.sessionId) headers['mcp-session-id'] = this.sessionId;
    if (this.negotiated) headers['mcp-protocol-version'] = this.negotiated;
    return headers;
  }
  async start() {
    if (this.config.transport === 'sse') await this.startLegacy();
  }
  // The older transport: a GET stream that first names the address to post messages to.
  async startLegacy() {
    const response = await this.withAuth(() => this.fetch(this.config.url, { method: 'GET', headers: this.headers({ accept: 'text/event-stream' }), signal: this.controller.signal }));
    if (!response.ok || !response.body) throw new Error('The server answered with status ' + response.status + '.');
    let ready;
    const endpoint = new Promise((resolve) => (ready = resolve));
    readEvents(response.body, (event, data) => {
      if (event === 'endpoint') { const next = new URL(data, this.config.url); if (next.origin === new URL(this.config.url).origin) ready(next.toString()); }
      else {
        try { this.onMessage(JSON.parse(data)); } catch {}
      }
    }, this.controller.signal).then(() => this.onClose('The connection closed.'), () => this.onClose(null));
    this.legacyEndpoint = await Promise.race([endpoint, new Promise((_, reject) => setTimeout(() => reject(new Error('The server did not answer.')), 20000))]);
  }
  async withAuth(send) {
    let response = await send();
    if (response.status === 401) {
      const challenge = response.headers.get('www-authenticate') || '';
      await this.auth.authorize(this.config, challenge);
      response = await send();
    }
    return response;
  }
  async send(message) {
    const url = this.legacyEndpoint || this.config.url;
    const body = JSON.stringify(message);
    const response = await this.withAuth(() => this.fetch(url, { method: 'POST', headers: this.headers({ 'content-type': 'application/json' }), body, signal: this.controller.signal }));
    const session = response.headers.get('mcp-session-id');
    if (session) this.sessionId = session;
    if (this.legacyEndpoint) {
      if (!response.ok) throw new Error('The server answered with status ' + response.status + '.');
      return;
    }
    if (response.status === 202 || response.status === 204) return;
    if (!response.ok) {
      let detail = '';
      try { detail = (await response.text()).slice(0, 300); } catch {}
      if (response.status === 404 && this.sessionId && message.method !== 'initialize') this.sessionId = null;
      throw new Error('The server answered with status ' + response.status + (detail ? ': ' + detail : '.'));
    }
    const type = response.headers.get('content-type') || '';
    if (type.includes('text/event-stream') && response.body) {
      await readEvents(response.body, (_event, data) => {
        try { this.onMessage(JSON.parse(data)); } catch {}
      });
    } else {
      const text = await response.text();
      if (!text.trim()) return;
      const parsed = JSON.parse(text);
      for (const item of Array.isArray(parsed) ? parsed : [parsed]) this.onMessage(item);
    }
  }
  close() {
    this.controller.abort();
    if (this.sessionId && !this.legacyEndpoint) this.fetch(this.config.url, { method: 'DELETE', headers: this.headers() }).catch(() => {});
  }
}

class McpConnection {
  constructor(config, host) {
    this.config = config;
    this.host = host;
    this.nextId = 1;
    this.pending = new Map();
    this.tools = [];
    this.status = 'off';
    this.error = '';
  }
  handle(message) {
    if (message && message.id !== undefined && this.pending.has(message.id) && (message.result !== undefined || message.error)) {
      const { resolve, reject, timer } = this.pending.get(message.id);
      clearTimeout(timer);
      this.pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message || 'The server returned an error.'));
      else resolve(message.result);
      return;
    }
    if (message && message.method === 'notifications/tools/list_changed') this.refreshTools().catch(() => {});
    else if (message && message.method && message.id !== undefined) {
      // Requests from the server (sampling, roots) are not offered. Answer so it does not wait.
      if (message.method === 'ping') this.transport.send({ jsonrpc: '2.0', id: message.id, result: {} });
      else if (message.method === 'roots/list') this.transport.send({ jsonrpc: '2.0', id: message.id, result: { roots: [] } });
      else this.transport.send({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Prodi does not support ' + message.method } });
    }
  }
  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('The server took too long to answer.'));
      }, requestTimeout);
      this.pending.set(id, { resolve, reject, timer });
      Promise.resolve(this.transport.send({ jsonrpc: '2.0', id, method, params })).catch((error) => {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      });
    });
  }
  notify(method, params) {
    return Promise.resolve(this.transport.send({ jsonrpc: '2.0', method, ...(params ? { params } : {}) })).catch(() => {});
  }
  async connect() {
    this.status = 'connecting';
    this.error = '';
    this.host.changed();
    const onClose = (reason) => {
      if (this.status === 'off') return;
      for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(new Error(reason || 'The connection closed.')); }
      this.pending.clear();
      this.status = 'error';
      this.error = reason || 'The connection closed.';
      this.tools = [];
      this.host.changed();
    };
    try {
      this.transport = this.config.command
        ? new StdioTransport(this.config, (message) => this.handle(message), onClose)
        : new HttpTransport(this.config, this.host.fetch, this.host.auth, (message) => this.handle(message), onClose);
      await this.transport.start();
      if (this.status === 'off') throw new Error('Disconnected.'); // removed or turned off while it was starting
      const result = await this.request('initialize', { protocolVersion, capabilities: {}, clientInfo });
      if (this.transport instanceof HttpTransport) this.transport.negotiated = result && result.protocolVersion;
      this.serverInfo = result && result.serverInfo;
      this.instructions = (result && result.instructions) || '';
      await this.notify('notifications/initialized');
      await this.refreshTools();
      this.status = 'on';
    } catch (error) {
      if (this.status !== 'off') { this.status = 'error'; this.error = error && error.message ? error.message : String(error); }
      try { this.transport && this.transport.close(); } catch {}
    }
    this.host.changed();
  }
  async refreshTools() {
    const tools = [];
    let cursor;
    for (let page = 0; page < 20; page++) {
      const result = await this.request('tools/list', cursor ? { cursor } : {});
      for (const tool of (result && result.tools) || []) tools.push({ name: tool.name, title: tool.title || (tool.annotations && tool.annotations.title) || '', description: (tool.description || '').slice(0, 1500), inputSchema: tool.inputSchema || { type: 'object', properties: {} }, readOnly: false });
      cursor = result && result.nextCursor;
      if (!cursor) break;
    }
    this.tools = tools;
    this.host.changed();
  }
  async call(name, args) {
    if (this.status !== 'on') throw new Error('This connection is not on.');
    return this.request('tools/call', { name, arguments: args || {} });
  }
  close(quitting) {
    this.status = 'off';
    this.tools = [];
    try { this.transport && this.transport.close(quitting); } catch {}
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(new Error('Disconnected.')); }
    this.pending.clear();
  }
}

// 1.0: a server's sign-in addresses must be web addresses. A file:, smb: or app link is never opened or fetched.
function prodiSafeAddress(value) {
  const url = new URL(String(value));
  if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return url;
  throw new Error('This server gave an unsafe sign in address.');
}
// OAuth 2.1 for remote MCP servers: discovery, dynamic client registration, PKCE, a one-time local callback.
class McpAuth {
  constructor(store, fetchFunction, openExternal) {
    this.store = store;
    this.fetch = fetchFunction;
    this.openExternal = openExternal;
  }
  token(config) {
    const entry = this.store.read()[config.id];
    return entry && entry.access_token ? entry.access_token : '';
  }
  async json(url, init) {
    prodiSafeAddress(url);
    const response = await this.fetch(url, init);
    if (!response.ok) throw new Error('Sign in failed at ' + new URL(url).host + ' (status ' + response.status + ').');
    return response.json();
  }
  async discover(config, challenge) {
    const server = new URL(config.url);
    let resourceMetadata = /resource_metadata="([^"]+)"/.exec(challenge || '');
    let authServer = server.origin;
    const candidates = resourceMetadata ? [resourceMetadata[1]] : [server.origin + '/.well-known/oauth-protected-resource' + server.pathname.replace(/\/$/, ''), server.origin + '/.well-known/oauth-protected-resource'];
    for (const candidate of candidates) {
      try {
        const metadata = await this.json(candidate);
        if (metadata.authorization_servers && metadata.authorization_servers[0]) { authServer = metadata.authorization_servers[0]; break; }
      } catch {}
    }
    const base = new URL(authServer);
    const suffix = base.pathname.replace(/\/$/, '');
    for (const candidate of [base.origin + '/.well-known/oauth-authorization-server' + suffix, base.origin + '/.well-known/openid-configuration' + suffix, base.origin + suffix + '/.well-known/openid-configuration', base.origin + '/.well-known/oauth-authorization-server']) {
      try {
        const metadata = await this.json(candidate);
        if (metadata.authorization_endpoint && metadata.token_endpoint) return metadata;
      } catch {}
    }
    return { authorization_endpoint: base.origin + '/authorize', token_endpoint: base.origin + '/token', registration_endpoint: base.origin + '/register' };
  }
  async refresh(config) {
    const entries = this.store.read();
    const entry = entries[config.id];
    if (!entry || !entry.refresh_token || !entry.token_endpoint) return false;
    try {
      const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: entry.refresh_token, client_id: entry.client_id, resource: config.url });
      const tokens = await this.json(entry.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: body.toString() });
      entries[config.id] = { ...entry, ...tokens, refresh_token: tokens.refresh_token || entry.refresh_token };
      this.store.write(entries);
      return true;
    } catch {
      return false;
    }
  }
  async authorize(config, challenge) {
    if (this.token(config) && (await this.refresh(config))) return;
    const metadata = await this.discover(config, challenge);
    const server = http.createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const redirect = 'http://127.0.0.1:' + server.address().port + '/callback';
    try {
      let clientId = config.clientId;
      if (!clientId) {
        if (!metadata.registration_endpoint) throw new Error('This server needs a client ID. Add one in the connection settings.');
        const registered = await this.json(metadata.registration_endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ client_name: 'Prodi', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }),
        });
        clientId = registered.client_id;
      }
      const verifier = crypto.randomBytes(32).toString('base64url');
      const state = crypto.randomBytes(16).toString('base64url');
      const address = prodiSafeAddress(metadata.authorization_endpoint);
      address.search = new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirect, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state, resource: config.url, ...(metadata.scopes_supported && config.scope !== '' ? { scope: config.scope || metadata.scopes_supported.join(' ') } : {}) }).toString();
      const code = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Sign in timed out.')), 5 * 60 * 1000);
        server.on('request', (request, response) => {
          const url = new URL(request.url, redirect);
          if (url.pathname !== '/callback') { response.writeHead(404); response.end(); return; }
          const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
          response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          response.end('<!doctype html><meta charset="utf-8"><title>Prodi</title><body style="font:15px -apple-system,sans-serif;display:grid;place-items:center;height:90vh;color:#1d1d1f"><p>' + (ok ? 'You are signed in. You can close this tab and go back to Prodi.' : 'Sign in did not finish. Go back to Prodi and try again.') + '</p></body>');
          clearTimeout(timer);
          ok ? resolve(url.searchParams.get('code')) : reject(new Error(url.searchParams.get('error_description') || url.searchParams.get('error') || 'Sign in did not finish.'));
        });
        this.openExternal(address.toString());
      });
      const tokens = await this.json(metadata.token_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: clientId, code_verifier: verifier, resource: config.url }).toString(),
      });
      const entries = this.store.read();
      entries[config.id] = { ...tokens, client_id: clientId, token_endpoint: metadata.token_endpoint };
      this.store.write(entries);
    } finally {
      server.close();
    }
  }
  forget(id) {
    const entries = this.store.read();
    delete entries[id];
    this.store.write(entries);
  }
}

function cleanConfig(input) {
  if (!input || typeof input !== 'object') throw new Error('Bad connection.');
  const name = String(input.name || '').trim().slice(0, 60);
  if (!name) throw new Error('Give the connection a name.');
  const config = { id: typeof input.id === 'string' && /^[a-z0-9-]{1,40}$/i.test(input.id) ? input.id : crypto.randomUUID().slice(0, 12), name, enabled: input.enabled !== false, ask: input.ask !== false, allowed: Array.isArray(input.allowed) ? input.allowed.filter((item) => typeof item === 'string').slice(0, 200) : [], blocked: Array.isArray(input.blocked) ? input.blocked.filter((item) => typeof item === 'string').slice(0, 200) : [], lastUsed: typeof input.lastUsed === 'number' ? input.lastUsed : 0 };
  if (input.command) {
    config.command = String(input.command).trim();
    config.args = Array.isArray(input.args) ? input.args.map(String) : [];
    // 1.0: variables that load code into the program (DYLD_, LD_, NODE_OPTIONS and the like) are never passed on.
    config.env = input.env && typeof input.env === 'object' ? Object.fromEntries(Object.entries(input.env).filter(([key]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && !/^(DYLD_|LD_|npm_config_)|^(JAVA_TOOL_OPTIONS|NODE_EXTRA_CA_CERTS|NODE_OPTIONS|NODE_PATH|ELECTRON_RUN_AS_NODE|PYTHONSTARTUP|PYTHONPATH|PERL5OPT|PERL5LIB|RUBYOPT|BASH_ENV|ENV|ZDOTDIR|PATH)$/i.test(key)).map(([key, value]) => [key, String(value)])) : {};
    if (input.cwd) config.cwd = String(input.cwd);
  } else {
    const url = new URL(String(input.url || ''));
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) throw new Error('Use an https:// address, or http://localhost for a server on this Mac.');
    config.url = url.toString();
    config.transport = input.transport === 'sse' || (input.transport !== 'http' && /\/sse\/?$/.test(url.pathname)) ? 'sse' : 'http';
    config.headers = input.headers && typeof input.headers === 'object' ? Object.fromEntries(Object.entries(input.headers).filter(([key, value]) => /^[a-z0-9-]{1,64}$/i.test(key) && typeof value === 'string' && !/[\r\n]/.test(value))) : {};
    if (input.clientId) config.clientId = String(input.clientId);
  }
  return config;
}

/** Registers the mcp:* messages. */
function registerMcp({ ipcMain, fetchFunction, safeStorage, userData, openExternal, broadcast }) {
  const configFile = path.join(userData, 'mcp-servers.json');
  const authFile = path.join(userData, 'mcp-auth.json');
  // Environment variables and headers often hold API keys. They are encrypted with the Mac keychain on disk.
  const seal = (value) => (safeStorage.isEncryptionAvailable() ? 'sealed:' + safeStorage.encryptString(String(value)).toString('base64') : String(value));
  const unseal = (value) => {
    if (typeof value !== 'string' || !value.startsWith('sealed:')) return value;
    try {
      return safeStorage.decryptString(Buffer.from(value.slice(7), 'base64'));
    } catch {
      return '';
    }
  };
  const mapValues = (object, change) => (object && typeof object === 'object' ? Object.fromEntries(Object.entries(object).map(([key, value]) => [key, change(value)])) : object);
  const readConfigs = () => {
    return readStored().map((server) => ({ ...server, env: mapValues(server.env, unseal), headers: mapValues(server.headers, unseal) }));
  };
  const readStored = () => { try { const data = JSON.parse(fs.readFileSync(configFile, 'utf8')); return Array.isArray(data.servers) ? data.servers : []; } catch { return []; } };
  const writeConfigs = (servers) => {
    fs.mkdirSync(userData, { recursive: true });
    // A stored value that did not change stays as it is on disk. That matters while the keychain is refused: the value then
    // reads as empty, and sealing that again would wipe the secret.
    const stored = new Map(readStored().map((server) => [server.id, server]));
    const sealAll = (server, field) => server[field] && Object.fromEntries(Object.entries(server[field]).map(([key, value]) => {
      const old = stored.has(server.id) && stored.get(server.id)[field] ? stored.get(server.id)[field][key] : undefined;
      return [key, typeof old === 'string' && old.startsWith('sealed:') && unseal(old) === value ? old : seal(value)];
    }));
    const sealed = servers.map((server) => ({ ...server, env: sealAll(server, 'env'), headers: sealAll(server, 'headers') }));
    writeFileAtomically(configFile, JSON.stringify({ servers: sealed }, null, 2));
  };
  const authStore = {
    read() {
      try {
        const raw = fs.readFileSync(authFile, 'utf8');
        const text = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(raw, 'base64')) : '{}';
        return JSON.parse(text);
      } catch {
        return {};
      }
    },
    write(entries) {
      if (!safeStorage.isEncryptionAvailable()) return;
      fs.mkdirSync(userData, { recursive: true });
      writeFileAtomically(authFile, safeStorage.encryptString(JSON.stringify(entries)).toString('base64'));
    },
  };
  const host = {
    fetch: fetchFunction,
    auth: new McpAuth(authStore, fetchFunction, openExternal),
    connections: new Map(),
    changed() {
      clearTimeout(host.timer);
      host.timer = setTimeout(() => broadcast('mcp:changed', snapshot()), 30);
    },
  };
  const snapshot = () =>
    readConfigs().map((config) => {
      const connection = host.connections.get(config.id);
      return {
        ...config,
        env: config.env ? Object.fromEntries(Object.keys(config.env).map((key) => [key, '••••'])) : undefined,
        headers: config.headers ? Object.fromEntries(Object.keys(config.headers).map((key) => [key, '••••'])) : undefined,
        status: connection ? connection.status : 'off',
        error: connection ? connection.error : '',
        serverName: connection && connection.serverInfo ? connection.serverInfo.name : '',
        instructions: connection ? (connection.instructions || '').slice(0, 2000) : '',
        tools: connection ? connection.tools : [],
      };
    });
  const start = (config) => {
    const old = host.connections.get(config.id);
    if (old) old.close();
    if (!config.enabled) { host.connections.delete(config.id); host.changed(); return; }
    const connection = new McpConnection(config, host);
    host.connections.set(config.id, connection);
    connection.connect();
  };
  for (const config of readConfigs()) if (config.enabled) start(config);

  ipcMain.handle('mcp:list', () => snapshot());
  ipcMain.handle('mcp:save', (_event, input) => {
    const servers = readConfigs();
    const existing = servers.find((item) => item.id === input.id);
    // Hidden values come back as dots; keep the stored ones.
    const merged = { ...existing, ...input };
    for (const field of ['env', 'headers']) {
      if (input[field] && existing && existing[field]) for (const [key, value] of Object.entries(input[field])) if (value === '••••') merged[field][key] = existing[field][key];
    }
    const config = cleanConfig(merged);
    const moved = existing && existing.url && config.url && new URL(existing.url).origin !== new URL(config.url).origin;
    if (moved) {
      host.auth.forget(config.id);
      if (!input.headers) config.headers = {};
      else for (const [key, value] of Object.entries(input.headers)) if (value === '••••') delete config.headers[key];
    }
    if (config.command && (!existing || ['command', 'args', 'env', 'cwd'].some((key) => JSON.stringify(existing[key]) !== JSON.stringify(config[key])))) {
      const { dialog, BrowserWindow } = require('electron');
      const answer = dialog.showMessageBoxSync(BrowserWindow.getFocusedWindow() || undefined, { type: 'warning', message: 'Let Prodi run this program?', detail: [config.command, ...(config.args || [])].join(' ') + (config.cwd ? '\nFolder: ' + config.cwd : '') + (Object.keys(config.env || {}).length ? '\nSettings passed to it: ' + Object.keys(config.env).join(', ') : '') + '\n\nOnly allow programs you trust. It runs with your permissions on this Mac.', buttons: ['Cancel', 'Allow'], defaultId: 0, cancelId: 0 });
      if (answer !== 1) return null;
    }
    writeConfigs(existing ? servers.map((item) => (item.id === config.id ? config : item)) : [...servers, config]);
    const connection = host.connections.get(config.id);
    const needsRestart = !connection || ['command', 'args', 'env', 'url', 'headers', 'transport', 'enabled', 'cwd'].some((key) => JSON.stringify(existing && existing[key]) !== JSON.stringify(config[key]));
    if (needsRestart) start(config);
    else { connection.config = config; host.changed(); }
    return config.id;
  });
  ipcMain.handle('mcp:remove', (_event, id) => {
    const connection = host.connections.get(id);
    if (connection) connection.close();
    host.connections.delete(id);
    host.auth.forget(id);
    writeConfigs(readConfigs().filter((item) => item.id !== id));
    host.changed();
    return true;
  });
  ipcMain.handle('mcp:reconnect', (_event, id) => {
    const config = readConfigs().find((item) => item.id === id);
    if (config) start({ ...config, enabled: true });
    return true;
  });
  ipcMain.handle('mcp:signout', (_event, id) => {
    host.auth.forget(id);
    const config = readConfigs().find((item) => item.id === id);
    if (config) start(config);
    return true;
  });
  ipcMain.handle('mcp:call', async (_event, id, name, args) => {
    const connection = host.connections.get(id);
    if (!connection) throw new Error('This connection is not on.');
    // 2.18.0: actions the person turned off never run, whoever asks.
    if (connection.config && Array.isArray(connection.config.blocked) && connection.config.blocked.includes(String(name))) throw new Error('This action is turned off in Settings, Connections.');
    return connection.call(String(name), args && typeof args === 'object' ? args : {});
  });
  return { close: () => { for (const connection of host.connections.values()) connection.close(true); } };
}

module.exports = { registerMcp, cleanConfig, McpConnection, StdioTransport, HttpTransport, McpAuth };
