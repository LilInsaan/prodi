// Secrets of the main process: AI keys and the sync session token, sealed with the Mac's keychain (Electron safeStorage)
// in secrets.json. The page never receives a key: it gets a placeholder and the main process swaps the key in when a
// request leaves for the provider's own host (ai-proxy.js). No Electron import here, so tests can drive it with a fake safeStorage.
const fs = require('node:fs');
const path = require('node:path');
const { writeFileAtomically } = require('./atomic-write');

const KEY_NAME = /^prodi\.aiKey\.[a-z]{1,32}$/;
const MARK = 'prodi-key:';

/** The placeholder the page uses for the key of one provider ("anthropic", "openai", ...). */
const markFor = (provider) => MARK + provider;
const providerOfMark = (text) => { const m = /^prodi-key:([a-z]{1,32})$/.exec(String(text || '')); return m ? m[1] : null; };

function createSecretStore({ safeStorage, file }) {
  const readAll = () => { try { const data = JSON.parse(fs.readFileSync(file(), 'utf8')); return data && typeof data === 'object' ? data : {}; } catch { return {}; } };
  const validName = (name) => typeof name === 'string' && /^[a-z.]{1,64}$/i.test(name);
  const read = (name) => {
    if (!validName(name)) return '';
    const stored = readAll()[name];
    if (!stored) return '';
    try { return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(stored, 'base64')) : ''; } catch { return ''; }
  };
  const has = (name) => validName(name) && Boolean(readAll()[name]);
  const write = (name, value) => {
    if (!validName(name) || typeof value !== 'string' || value.length > 4000) return false;
    // A file that is there but can not be opened is not an empty one: writing now would drop every other secret.
    try { fs.closeSync(fs.openSync(file(), 'r')); } catch (error) { if (error.code !== 'ENOENT') return false; }
    const secrets = readAll();
    if (!value) {
      if (!(name in secrets)) return true;
      delete secrets[name];
    } else {
      if (!safeStorage.isEncryptionAvailable()) return false;
      secrets[name] = safeStorage.encryptString(value).toString('base64');
    }
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    writeFileAtomically(file(), JSON.stringify(secrets));
    return true;
  };
  return { read, write, has };
}

/** What the page may do with secrets: only AI keys, and it only ever sees the placeholder. */
function pageApi(store) {
  return {
    get: (name) => (typeof name === 'string' && KEY_NAME.test(name) && store.has(name) ? markFor(name.slice('prodi.aiKey.'.length)) : ''),
    set: (name, value) => {
      if (typeof name !== 'string' || !KEY_NAME.test(name) || typeof value !== 'string') return false;
      // Saving the placeholder back (an unchanged field) changes nothing.
      if (providerOfMark(value.trim())) return store.has(name);
      return store.write(name, value.trim());
    },
  };
}

// Keys that older builds or a hand edit left in the document. They move into the store once; the document and its copies lose them.
const KEY_SHAPES = [
  [/^sk-ant-[A-Za-z0-9_-]{16,}$/, 'anthropic'],
  [/^sk-or-[A-Za-z0-9_-]{16,}$/, 'openrouter'],
  [/^sk-[A-Za-z0-9_-]{20,}$/, 'openai'],
  [/^AIza[A-Za-z0-9_-]{30,}$/, 'gemini'],
  [/^gsk_[A-Za-z0-9]{20,}$/, 'groq'],
  [/^xai-[A-Za-z0-9]{20,}$/, 'xai'],
];
function providerOfKeyShape(text) { const value = String(text || '').trim(); for (const [pattern, provider] of KEY_SHAPES) if (pattern.test(value)) return provider; return null; }

/** Finds key-shaped strings in settings (three levels deep). Returns [{ path: [..], value, provider }]. */
function findKeys(settings) {
  const found = [];
  const walk = (node, trail, depth) => {
    if (!node || typeof node !== 'object' || depth > 3) return;
    for (const [name, value] of Object.entries(node)) {
      if (typeof value === 'string') { const provider = providerOfKeyShape(value); if (provider) found.push({ path: [...trail, name], value: value.trim(), provider }); }
      else if (value && typeof value === 'object') walk(value, [...trail, name], depth + 1);
    }
  };
  walk(settings, [], 0);
  return found;
}

/**
 * Moves keys out of a document into the store. Returns { document, moved, kept }: the document without the keys that
 * were stored and read back correctly (a key the store could not keep stays where it was, so nothing is lost).
 */
function moveKeysOut(document, store) {
  const found = findKeys(document && document.settings);
  if (!found.length) return { document, moved: [], kept: [] };
  const next = JSON.parse(JSON.stringify(document));
  const moved = [];
  const kept = [];
  for (const item of found) {
    const name = 'prodi.aiKey.' + item.provider;
    // A provider that already has a different key keeps it, and the copy in the document stays where it is.
    const ok = store.has(name) ? store.read(name) === item.value : store.write(name, item.value) && store.read(name) === item.value;
    if (!ok) { kept.push(item); continue; }
    let parent = next.settings;
    for (const step of item.path.slice(0, -1)) parent = parent[step];
    delete parent[item.path[item.path.length - 1]];
    moved.push(item);
  }
  return { document: next, moved, kept };
}

/** Removes the given key strings from text files (daily backups, the copy made before the move). */
function scrubFiles(files, keys) {
  let count = 0;
  for (const target of files) {
    try {
      let text = fs.readFileSync(target, 'utf8');
      let changed = false;
      for (const key of keys) if (key && text.includes(key)) { text = text.split(key).join('[moved to the keychain]'); changed = true; }
      if (changed) { writeFileAtomically(target, text); count += 1; }
    } catch {}
  }
  return count;
}

module.exports = { createSecretStore, pageApi, markFor, providerOfMark, providerOfKeyShape, findKeys, moveKeysOut, scrubFiles, KEY_NAME, MARK };
