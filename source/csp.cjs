// The page may run only its own scripts. pack.sh calls this before packing: it hashes every inline <script> in
// app/app/index.html and writes the hashes into the Content-Security-Policy, in place of 'unsafe-inline'.
const fs = require('fs'), crypto = require('crypto');
const file = process.argv[2];
let html = fs.readFileSync(file, 'utf8');
const hashes = [];
for (const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) hashes.push("'sha256-" + crypto.createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");
if (!hashes.length) throw new Error('no scripts found');
const meta = /(<meta http-equiv="Content-Security-Policy" content="[^"]*?script-src )[^;"]*/;
if (!meta.test(html)) throw new Error('no CSP meta found');
html = html.replace(meta, (_, head) => head + hashes.join(' '));
fs.writeFileSync(file, html);
console.log('csp: ' + hashes.length + ' script hashes');
