// Security checks for AI keys in the main process (no Electron needed). Ends ALL OK.
// Run: node "test scripts/sec-keys.test.cjs"
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const root = path.join(__dirname, '..', 'source', 'app');
const { createSecretStore, pageApi, markFor, findKeys, moveKeysOut, scrubFiles } = require(path.join(root, 'secret-store.js'));
const { registerAiProxy, fillKeys, keyAllowedAt, providerHosts } = require(path.join(root, 'ai-proxy.js'));

let bad = 0;
const check = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (error) { bad += 1; console.log('FAIL ' + name + '  ' + (error && error.message)); } };
const fake = { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from('enc:' + t), decryptString: (b) => { const t = b.toString(); if (!t.startsWith('enc:')) throw new Error('bad'); return t.slice(4); } };
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-sec-'));
const file = () => path.join(folder, 'secrets.json');
const store = createSecretStore({ safeStorage: fake, file });
const page = pageApi(store);
const FAKE = 'sk-' + 'ant-FAKEFAKEFAKEFAKEFAKE0123456789';

(async () => {
  await check('the page can store a key and only gets a placeholder back', () => {
    assert.strictEqual(page.set('prodi.aiKey.anthropic', FAKE), true);
    assert.strictEqual(page.get('prodi.aiKey.anthropic'), markFor('anthropic'));
    assert.ok(!JSON.stringify(page.get('prodi.aiKey.anthropic')).includes('FAKE'));
    assert.ok(!fs.readFileSync(file(), 'utf8').includes('FAKEFAKE'), 'the file holds only the sealed value');
    assert.strictEqual(store.read('prodi.aiKey.anthropic'), FAKE);
  });
  await check('the page can not read or write other secrets (sync token, odd names)', () => {
    store.write('sync.token', 'sync-secret');
    assert.strictEqual(page.get('sync.token'), '');
    assert.strictEqual(page.set('sync.token', 'x'), false);
    assert.strictEqual(page.get('prodi.aiKey.'), '');
    assert.strictEqual(page.get('../x'), '');
    assert.strictEqual(store.read('sync.token'), 'sync-secret');
  });
  await check('saving the placeholder back changes nothing; an empty value removes the key', () => {
    assert.strictEqual(page.set('prodi.aiKey.anthropic', markFor('anthropic')), true);
    assert.strictEqual(store.read('prodi.aiKey.anthropic'), FAKE);
    assert.strictEqual(page.set('prodi.aiKey.anthropic', ''), true);
    assert.strictEqual(page.get('prodi.aiKey.anthropic'), '');
    page.set('prodi.aiKey.anthropic', FAKE);
  });
  await check('a locked keychain refuses to store and loses nothing', () => {
    const locked = createSecretStore({ safeStorage: { ...fake, isEncryptionAvailable: () => false }, file });
    assert.strictEqual(locked.write('prodi.aiKey.openai', 'x'), false);
    assert.strictEqual(store.read('prodi.aiKey.anthropic'), FAKE);
  });
  await check('placeholders are swapped only for the provider\'s own host', () => {
    const read = (provider) => store.read('prodi.aiKey.' + provider);
    const out = fillKeys({ 'x-api-key': markFor('anthropic'), 'anthropic-version': '1' }, 'https://api.anthropic.com/v1/messages', read);
    assert.strictEqual(out['x-api-key'], FAKE);
    assert.throws(() => fillKeys({ authorization: 'Bearer ' + markFor('anthropic') }, 'https://evil.example/v1', read), /only sent to its own service/);
    assert.throws(() => fillKeys({ authorization: 'Bearer ' + markFor('anthropic') }, 'https://api.anthropic.com.evil.example/v1', read));
    assert.strictEqual(fillKeys({ authorization: 'Bearer ' + markFor('openai') }, 'https://api.openai.com/v1/models', read).authorization, undefined, 'no key stored: the header is dropped, the placeholder never leaves');
    assert.ok(keyAllowedAt('custom', 'https://my.example/v1') && keyAllowedAt('ollama', 'http://localhost:11434/v1'));
    assert.ok(!keyAllowedAt('unknownprovider', 'https://api.openai.com'));
  });
  await check('the provider table matches the page', () => {
    const html = fs.readFileSync(path.join(root, 'app', 'index.html'), 'utf8');
    const start = html.indexOf('const prodiAiProviders = {');
    const block = html.slice(start, html.indexOf('};', start));
    const found = {};
    for (const m of block.matchAll(/^\s+([a-z]+): \{ name: "[^"]*", baseUrl: "([^"]*)"/gm)) found[m[1]] = m[2];
    assert.ok(Object.keys(found).length >= 14, 'providers found: ' + Object.keys(found).length);
    for (const [provider, base] of Object.entries(found)) {
      if (['ollama', 'lmstudio', 'custom'].includes(provider)) continue;
      assert.ok(providerHosts[provider], 'host table has ' + provider);
      assert.ok(keyAllowedAt(provider, base + '/models'), provider + ' at ' + base);
    }
  });
  await check('through the proxy: the fake server gets the real key, the page-side request carries only the placeholder', async () => {
    let seen = null;
    const server = http.createServer((request, response) => { seen = request.headers; response.writeHead(200, { 'content-type': 'application/json' }); response.end('{"ok":true}'); });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const handlers = {};
    const ipc = { handle: (name, fn) => { handlers[name] = fn; }, on: () => {} };
    store.write('prodi.aiKey.custom', 'sk-local-FAKE-0000');
    registerAiProxy(ipc, (url, init) => fetch(url, init), { readKey: (provider) => store.read('prodi.aiKey.' + provider) });
    const sent = [];
    const event = { sender: { isDestroyed: () => false, send: (...args) => sent.push(args) } };
    const head = await handlers['ai:request'](event, 'a1', { url: 'http://127.0.0.1:' + server.address().port + '/v1/models', method: 'GET', headers: { authorization: 'Bearer ' + markFor('custom') } });
    assert.strictEqual(head.status, 200);
    assert.strictEqual(seen.authorization, 'Bearer sk-local-FAKE-0000');
    await assert.rejects(() => handlers['ai:request'](event, 'a2', { url: 'https://evil.example/x', method: 'GET', headers: { authorization: 'Bearer ' + markFor('anthropic') } }), /own service/);
    server.close();
  });
  await check('keys left in a document move into the keychain, and backups lose them', () => {
    const s2 = createSecretStore({ safeStorage: fake, file: () => path.join(folder, 'other.json') });
    const doc = { tasks: [], settings: { theme: 'light', stray: { deep: { aiKey: FAKE } }, notes: 'not a key sk-short' } };
    assert.strictEqual(findKeys(doc.settings).length, 1);
    const result = moveKeysOut(doc, s2);
    assert.strictEqual(result.moved.length, 1);
    assert.ok(!JSON.stringify(result.document).includes('FAKEFAKE'));
    assert.strictEqual(s2.read('prodi.aiKey.anthropic'), FAKE);
    assert.ok(JSON.stringify(doc).includes('FAKEFAKE'), 'the input document is not changed');
    const backup = path.join(folder, 'old.json');
    fs.writeFileSync(backup, JSON.stringify(doc));
    assert.strictEqual(scrubFiles([backup, path.join(folder, 'missing.json')], [FAKE]), 1);
    assert.ok(!fs.readFileSync(backup, 'utf8').includes('FAKEFAKE'));
    // idempotent
    assert.strictEqual(moveKeysOut(result.document, s2).moved.length, 0);
  });
  await check('a key the keychain can not keep stays in the document', () => {
    const locked = createSecretStore({ safeStorage: { ...fake, isEncryptionAvailable: () => false }, file: () => path.join(folder, 'third.json') });
    const doc = { settings: { aiKey: FAKE } };
    const result = moveKeysOut(doc, locked);
    assert.strictEqual(result.moved.length, 0);
    assert.strictEqual(result.document.settings.aiKey, FAKE);
  });
  await check('a provider that already has a different key keeps it and the document copy stays', () => {
    const s4 = createSecretStore({ safeStorage: fake, file: () => path.join(folder, 'fourth.json') });
    s4.write('prodi.aiKey.anthropic', 'sk-' + 'ant-DIFFERENT00000000000000');
    const result = moveKeysOut({ settings: { aiKey: FAKE } }, s4);
    assert.strictEqual(result.moved.length, 0);
    assert.strictEqual(result.kept.length, 1);
  });
  fs.rmSync(folder, { recursive: true, force: true });
  console.log(bad ? 'FAILED ' + bad : 'ALL OK');
  process.exit(bad ? 1 : 0);
})();
