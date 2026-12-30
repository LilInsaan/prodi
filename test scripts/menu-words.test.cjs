'use strict';
// The Mac menus speak the app's language: every fixed label in main.js has Spanish, Turkish and Arabic, and names people wrote are left alone.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROWS, menuText, menuItems } = require('../source/app/menu-words');
let n = 0;
const test = (name, fn) => { try { fn(); n += 1; console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n' + e.stack); process.exitCode = 1; } };
const main = fs.readFileSync(path.join(__dirname, '../source/app/main.js'), 'utf8');

test('every label in main.js has a row', () => {
  const labels = new Set();
  // Whole label expressions up to the next property, so both sides of a ? : count. Lines marked own carry someone's words.
  for (const line of main.split('\n')) for (const m of line.matchAll(/\blabel: (.*?)(?=, (?:click|enabled|accelerator|submenu)\b| \}|,?$)/g)) {
    if (line.includes('own: true') || line.includes('display.label')) continue;
    for (const s of m[1].replace(/=== '[^']*'/g, '').matchAll(/'([^']+)'/g)) labels.add(s[1]);
  }
  for (const m of main.matchAll(/\bsay\('([^']+)'/g)) labels.add(m[1]);
  assert.ok(labels.size > 80, 'found only ' + labels.size + ' labels');
  const known = new Set(ROWS.map((r) => r[0]));
  const missing = [...labels].filter((l) => l !== 'Prodi' && !known.has(l));
  assert.deepStrictEqual(missing, []);
});
test('rows are whole and their holes agree', () => {
  const holes = (t) => (t.match(/\{\w+\}/g) || []).sort().join();
  assert.strictEqual(new Set(ROWS.map((r) => r[0])).size, ROWS.length);
  for (const r of ROWS) { assert.strictEqual(r.length, 4, r[0]); for (const t of r) { assert.ok(t && t.trim(), r[0]); assert.strictEqual(holes(t), holes(r[0]), r[0]); } assert.ok(/\p{Script=Arabic}/u.test(r[3]), r[0]); }
});
test('submenus are translated, own words and handlers are kept', () => {
  const click = () => {};
  const [a, b, c] = menuItems('tr', [{ label: 'Edit', submenu: [{ role: 'undo', label: 'Undo' }] }, { own: true, label: 'Today', click }, { type: 'separator' }]);
  assert.strictEqual(a.label, 'Düzen'); assert.deepStrictEqual(a.submenu, [{ role: 'undo', label: 'Geri Al' }]);
  assert.deepStrictEqual(b, { label: 'Today', click }); assert.deepStrictEqual(c, { type: 'separator' });
});
test('English and unknown languages keep the English words', () => {
  assert.strictEqual(menuText('en', 'Undo'), 'Undo'); assert.strictEqual(menuText('xx', 'Undo'), 'Undo');
  assert.strictEqual(menuText('es', 'Focus, session {number} of {total}', { number: 2, total: 4 }), 'Enfoque, sesión 2 de 4');
});
console.log(process.exitCode ? 'FAILED' : 'ALL OK (' + n + ')');
