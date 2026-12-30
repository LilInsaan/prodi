// Electron fuses, set in the copied shell before signing. Index order is Electron's FuseV1:
// 0 RunAsNode, 1 CookieEncryption, 2 NODE_OPTIONS, 3 --inspect arguments, 4 asar integrity check,
// 5 load the app only from the asar, 6 browser V8 snapshot, 7 extra file:// privileges, 8 wasm trap handlers.
const fs = require('fs');
const file = process.argv[2];
// 7 stays on: without it the app can not read its own page from the asar.
const want = { 0: '0', 1: '1', 2: '0', 3: '0', 4: '1', 5: '1', 7: '1' };
const buf = fs.readFileSync(file);
const sentinel = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX');
const at = buf.indexOf(sentinel);
if (at < 0 || buf.indexOf(sentinel, at + 1) >= 0) throw new Error('fuse sentinel not found exactly once');
const base = at + sentinel.length;
if (buf[base] !== 1) throw new Error('unknown fuse version ' + buf[base]);
const count = buf[base + 1];
for (const [i, v] of Object.entries(want)) {
  if (Number(i) >= count) continue;
  const cur = String.fromCharCode(buf[base + 2 + Number(i)]);
  if (cur !== '0' && cur !== '1' && cur !== 'r') throw new Error('odd fuse byte at ' + i);
  buf[base + 2 + Number(i)] = v.charCodeAt(0);
}
fs.writeFileSync(file, buf);
console.log('fuses: ' + buf.slice(base + 2, base + 2 + count).toString());
