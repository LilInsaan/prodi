// Sends AI requests for the page. The page can not reach most AI services directly because browsers
// apply CORS rules and the page's content security policy; the app has neither limit.
// Only https addresses, and plain http on this computer (Ollama, LM Studio), are allowed.

const maximumBody = 4 * 1024 * 1024;

// The page never holds an AI key. It writes the placeholder "prodi-key:<provider>" where the key belongs and this file swaps
// the real key in, but only when the request goes to that provider's own host. The "other service", Ollama and LM Studio
// providers have an address the owner typed, so any address that passes allowedAddress is theirs.
const providerHosts = {
  anthropic: ['api.anthropic.com'],
  openai: ['api.openai.com'],
  moonshot: ['api.moonshot.ai'],
  deepseek: ['api.deepseek.com'],
  gemini: ['generativelanguage.googleapis.com'],
  mistral: ['api.mistral.ai'],
  xai: ['api.x.ai'],
  qwen: ['dashscope-intl.aliyuncs.com'],
  groq: ['api.groq.com'],
  together: ['api.together.xyz'],
  openrouter: ['openrouter.ai'],
};
const ownAddress = ['ollama', 'lmstudio', 'custom'];
const placeholder = /prodi-key:([a-z]{1,32})/g;

function keyAllowedAt(provider, address) {
  if (ownAddress.includes(provider)) return true;
  try { return (providerHosts[provider] || []).includes(new URL(address).hostname); } catch { return false; }
}

/** Replaces placeholders in header values. A key for another host is refused; a provider without a key loses the header. */
function fillKeys(headers, address, readKey) {
  const out = {};
  for (const [name, value] of Object.entries(headers)) {
    let drop = false;
    const filled = value.replace(placeholder, (_all, provider) => {
      if (!keyAllowedAt(provider, address)) throw new Error('This key is only sent to its own service.');
      const key = readKey ? readKey(provider) : '';
      if (!key) drop = true;
      return key;
    });
    if (!drop) out[name] = filled;
  }
  return out;
}

function allowedAddress(address) {
  try {
    const url = new URL(address);
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

function cleanHeaders(headers) {
  const result = {};
  if (!headers || typeof headers !== 'object') return result;
  for (const [name, value] of Object.entries(headers)) {
    if (typeof name !== 'string' || typeof value !== 'string') continue;
    if (!/^[a-z0-9-]{1,64}$/i.test(name) || value.length > 8000 || /[\r\n]/.test(value)) continue;
    if (['host', 'cookie', 'origin', 'referer', 'content-length'].includes(name.toLowerCase())) continue;
    result[name] = value;
  }
  return result;
}

/** Registers the ai:request and ai:abort messages. fetchFunction is Electron's net.fetch in the app, or fetch in tests. */
function registerAiProxy(ipcMain, fetchFunction, { readKey } = {}) {
  const running = new Map();

  ipcMain.handle('ai:request', async (event, id, request) => {
    if (typeof id !== 'string' || !/^[a-z0-9]{1,64}$/i.test(id)) throw new Error('Bad request');
    if (!request || typeof request !== 'object' || !allowedAddress(request.url)) throw new Error('This address is not allowed. Use https://, or http://localhost for a service on this computer.');
    const method = request.method === 'GET' ? 'GET' : 'POST';
    let body = method === 'POST' && typeof request.body === 'string' ? request.body : undefined;
    // 2.18.0: a voice recording goes out as bytes, so it arrives here as base64 and is decoded once.
    if (method === 'POST' && !body && typeof request.bodyBase64 === 'string') {
      if (request.bodyBase64.length > maximumBody * 2) throw new Error('The recording is too large.');
      body = Buffer.from(request.bodyBase64, 'base64');
    }
    if (body && body.length > maximumBody * 2) throw new Error('The request is too large.');
    const headers = fillKeys(cleanHeaders(request.headers), request.url, readKey);
    const controller = new AbortController();
    running.set(id, controller);
    const sender = event.sender;
    const emit = (kind, data) => {
      if (!sender.isDestroyed()) sender.send('ai:event', id, kind, data);
    };
    let response;
    try {
      response = await fetchFunction(request.url, { method, headers, body, signal: controller.signal, redirect: 'manual' });
    } catch (error) {
      running.delete(id);
      throw new Error(controller.signal.aborted ? 'Stopped.' : 'Could not reach the service: ' + (error && error.message ? error.message : 'network error'));
    }
    // The body streams after this handler answers; the page buffers anything that arrives first.
    (async () => {
      try {
        if (!response.body) {
          const text = await response.arrayBuffer();
          if (text.byteLength) emit('chunk', new Uint8Array(text));
        } else {
          const reader = response.body.getReader();
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value && value.byteLength) emit('chunk', value instanceof Uint8Array ? value : new Uint8Array(value));
          }
        }
        emit('end', null);
      } catch (error) {
        emit('fail', controller.signal.aborted ? 'Stopped.' : 'The answer stopped early: ' + (error && error.message ? error.message : 'network error'));
      } finally {
        running.delete(id);
      }
    })();
    return { status: response.status, statusText: response.statusText || '', contentType: response.headers.get('content-type') || '', limits: Object.fromEntries([...response.headers].filter(([name]) => /ratelimit/i.test(name))) };
  });

  ipcMain.on('ai:abort', (_event, id) => {
    const controller = running.get(id);
    if (controller) {
      controller.abort();
      running.delete(id);
    }
  });

  return { running };
}

module.exports = { registerAiProxy, registerAiUpload, allowedAddress, fillKeys, keyAllowedAt, providerHosts };

/** One shot upload used for speech. It sends bytes and answers with the whole reply as text. */
function registerAiUpload(ipcMain, fetchFunction, { readKey } = {}) {
  ipcMain.handle('ai:upload', async (event, request) => {
    if (!request || typeof request !== 'object' || !allowedAddress(request.url)) throw new Error('This address is not allowed.');
    if (typeof request.bodyBase64 !== 'string' || request.bodyBase64.length > 32 * 1024 * 1024) throw new Error('The recording is too large.');
    const body = Buffer.from(request.bodyBase64, 'base64');
    const response = await fetchFunction(request.url, { method: 'POST', headers: fillKeys(cleanHeaders(request.headers), request.url, readKey), body, redirect: 'manual' });
    const text = await response.text();
    if (!response.ok) throw new Error(text.slice(0, 400) || ('The service answered ' + response.status + '.'));
    return text;
  });
}
