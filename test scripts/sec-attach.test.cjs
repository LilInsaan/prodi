// Which attachments Prodi opens by itself and which it only shows in Finder. Ends ALL OK.
const assert = require('assert');
const { attachNeedsReveal } = require('../source/app/attach-copy.js');
for (const name of ['a.pdf', 'a.png', 'a.JPG', 'a.docx', 'a.xlsx', 'a.pptx', 'a.txt', 'a.csv', 'a.mp3', 'a.mov', 'a.key', 'a.numbers']) assert.strictEqual(attachNeedsReveal(name), false, name);
for (const name of ['a.app', 'a.sh', 'a.dmg', 'a.pkg', 'a.html', 'a.HTM', 'a.svg', 'a.docm', 'a.xlsm', 'a.pptm', 'a.webarchive', 'a.jnlp', 'a.hta', 'a.ps1', 'a.vbs', 'a.lnk', 'a.scr', 'a.webloc', 'a.url', 'a.zip', 'a.terminal', 'a.mobileconfig', '/x/y/evil.command', 'a.pdf.app']) assert.strictEqual(attachNeedsReveal(name), true, name);
console.log('ALL OK');
