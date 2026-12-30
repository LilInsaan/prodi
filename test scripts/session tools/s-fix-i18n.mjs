// The four languages, checked on the built page's source (no app needed): every text that goes through the translator x("...") or the
// plural helper s3(n, "one", "many") has Spanish, Turkish and Arabic words, the {placeholders} agree, an Arabic plural has its six forms,
// and two rows for one text do not disagree inside the newer modules. Usage: node s-fix-i18n.mjs [path to index.html] [--all]
//   --all also lists what belongs to the games (left alone on purpose) and older rows that lose to a later one.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// The parser is the one inside node: start again with the flag that allows it.
if (!process.execArgv.includes('--expose-internals')) {
  const r = spawnSync(process.execPath, ['--no-warnings', '--expose-internals', fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
const acorn = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn');
const ALL = process.argv.includes('--all');
const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../source/app/app/index.html');
const html = fs.readFileSync(file, 'utf8');
const open = html.indexOf('<script type="module">') + '<script type="module">'.length;
const code = html.slice(open, html.indexOf('</script>', open));
const tree = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
const nameOf = (n) => (n ? n.name ?? n.value : undefined);

// ---- the words, built by running only the statements that build them -------------------------------------------------------------------
const box = vm.createContext({ console });
const touches = (n) => /\bC0\b|\bprodiLangDict\b/.test(code.slice(n.start, n.end));
const words = tree.body.filter((n) => (n.type === 'VariableDeclaration' && n.declarations.some((d) => ['C0', 'prodiLangDict'].includes(d.id.name)))
  || (n.type === 'BlockStatement' && /prodiArabic\d*/.test(code.slice(n.start, n.start + 60)))
  || (n.type === 'IfStatement' && touches(n))
  || (n.type === 'ExpressionStatement' && n.expression.type === 'CallExpression' && touches(n)));
for (const n of words) {
  let src = n.type === 'VariableDeclaration'
    ? n.declarations.filter((d) => ['C0', 'prodiLangDict'].includes(d.id.name)).map((d) => 'var ' + code.slice(d.start, d.end)).join(';')
    : code.slice(n.start, n.end);
  try { vm.runInContext(src, box); } catch (e) { console.log('note: statement at', open + n.start, 'skipped:', e.message); }
}
const ar = vm.runInContext('C0', box), dict = vm.runInContext('prodiLangDict', box);
const tables = { es: dict.es, tr: dict.tr, ar };
const inWords = (pos) => words.some((n) => pos >= n.start && pos < n.end);

// ---- code nothing reaches any more: older screens kept in the built file, whose words are never shown ----------------------------------
const decls = new Map(), queue = [], live = new Set();
for (const n of tree.body) {
  if (/^(Function|Class)Declaration$/.test(n.type)) decls.set(n.id.name, n);
  else if (n.type === 'VariableDeclaration') for (const d of n.declarations) { if (d.id.type === 'Identifier' && (!d.init || /Function|Literal|Object|Array/.test(d.init.type))) decls.set(d.id.name, d); else queue.push(d); }
  else queue.push(n);
}
const dead = [];
{
  const refs = (n) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'Identifier' && decls.has(n.name) && !live.has(n.name)) { live.add(n.name); queue.push(decls.get(n.name)); }
    for (const k in n) { if ((k === 'key' && !n.computed && !n.shorthand) || (k === 'property' && !n.computed)) continue; const v = n[k]; if (Array.isArray(v)) v.forEach(refs); else if (v && typeof v === 'object') refs(v); }
  };
  while (queue.length) { const n = queue.pop(); for (const k in n) { if (k === 'id') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(refs); else if (v && typeof v === 'object') refs(v); } }
  for (const [name, n] of decls) if (!live.has(name)) dead.push(n);
}
const isDead = new Set(dead);

// ---- the texts the page asks for ------------------------------------------------------------------------------------------------------
const used = new Map(), plural = new Set(), props = new Set(), dynamic = [];
const GAME = /game|wheel|scratch(Card|Win)|slot|dice|plinko|mines|crash|keno|blackjack|baccarat|hilo|limbo|roulette|pack|casino|original|spin|bet|poker|tower|chicken|album|sticker/i;
let trail = [];
const add = (key, pos) => { if (!used.has(key)) used.set(key, []); used.get(key).push({ pos: open + pos, fn: trail.filter(Boolean).join('>') }); };
// Every string an argument can be: a literal, either side of ? : || ??, or a template without parts.
const strings = (n) => !n ? [] : n.type === 'Literal' && typeof n.value === 'string' ? [n]
  : n.type === 'ConditionalExpression' ? [...strings(n.consequent), ...strings(n.alternate)]
  : n.type === 'LogicalExpression' ? [...strings(n.left), ...strings(n.right)]
  : n.type === 'TemplateLiteral' && !n.expressions.length ? [{ value: n.quasis[0].value.cooked, start: n.start }] : [];
const walk = (n) => {
  if (!n || typeof n.type !== 'string' || isDead.has(n)) return;
  const isFn = /Function/.test(n.type);
  const label = isFn ? nameOf(n.id) : n.type === 'VariableDeclarator' ? n.id.name : undefined;
  if (label) trail.push(label);
  if (n.type === 'CallExpression' && n.callee.type === 'Identifier') {
    const f = n.callee.name, a = n.arguments;
    if (f === 'x' && a.length) {
      const got = strings(a[0]);
      got.forEach((s) => { add(s.value, s.start); if (a[1]?.type === 'ObjectExpression' && a[1].properties.some((p) => nameOf(p.key) === 'count')) plural.add(s.value); });
      if (a[0].type === 'MemberExpression' && !a[0].computed) props.add(a[0].property.name);
      if (!got.length) dynamic.push(code.slice(n.start, Math.min(n.end, n.start + 80)));
    } else if (f === 's3') { a.slice(1, 3).forEach((e, i) => strings(e).forEach((s) => { if (i === 0) add('\u0001' + s.value, s.start); else { add(s.value, s.start); plural.add(s.value); } })); }
  }
  for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object' && k !== 'loc') walk(v); }
  if (label) trail.pop();
};
walk(tree);

// Lines written as data and translated later, x(item.label): any string under such a property name that reads like interface text.
const soft = new Map(), DATA = new Set([...props].filter((p) => /label|title|name|hint|text|desc|note|line|sub|body|help|group|say|why|empty/i.test(p)));
trail = [];
const walkData = (n) => {
  if (!n || typeof n.type !== 'string' || isDead.has(n)) return;
  if (inWords(n.start) && n.type === 'BlockStatement') return;
  const label = /Function/.test(n.type) ? nameOf(n.id) : n.type === 'VariableDeclarator' ? n.id.name : undefined;
  if (label) trail.push(label);
  if (n.type === 'Property' && DATA.has(nameOf(n.key))) strings(n.value).forEach((s) => { if (/^[A-Z][a-z]+.*[a-z.?]$/.test(s.value) && !used.has(s.value)) soft.set(s.value, { pos: open + s.start, fn: trail.join('>') }); });
  for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(walkData); else if (v && typeof v === 'object') walkData(v); }
  if (label) trail.pop();
};
walkData(tree);

// ---- the report -----------------------------------------------------------------------------------------------------------------------
let bad = 0;
const ok = (name, list, show = (l) => l) => { console.log((list.length ? 'FAIL ' : 'ok   ') + name + (list.length ? ': ' + list.length : '')); list.slice(0, ALL ? 1e9 : 400).forEach((l) => console.log('     ' + show(l))); bad += list.length; };
const say = (key) => { const i = key.indexOf('@@'); return i >= 0 ? key.slice(i + 2) : key; };
const look = (lang, key) => tables[lang][key] ?? tables[lang][say(key)];
const wordy = (k) => /[A-Za-z]{2}/.test(k.replace(/\{\w+\}/g, ''));
const isGame = (list) => list.every((u) => GAME.test(u.fn));
const missing = [], games = [];
for (const [raw, where] of used) {
  const one = raw[0] === '\u0001', key = one ? raw.slice(1) : raw;
  if (!wordy(key)) continue;
  const gone = (one ? ['es', 'tr'] : ['es', 'tr', 'ar']).filter((l) => look(l, key) == null);
  if (gone.length) (isGame(where) ? games : missing).push(JSON.stringify(key) + '  no ' + gone.join(' ') + '  in ' + where[0].fn.slice(-60) + ' @' + where[0].pos);
}
ok('every text the page asks for has Spanish, Turkish and Arabic', missing);
const softMissing = [...soft].filter(([k]) => ['es', 'tr', 'ar'].some((l) => look(l, k) == null)).map(([k, w]) => JSON.stringify(k) + '  no ' + ['es', 'tr', 'ar'].filter((l) => look(l, k) == null).join(' ') + '  in ' + w.fn.slice(-60) + ' @' + w.pos);
if (ALL) { console.log('note games, left alone: ' + games.length); games.forEach((g) => console.log('     ' + g)); console.log('note texts kept as data, may be user text or a brand: ' + softMissing.length); softMissing.forEach((g) => console.log('     ' + g)); }

// Rows can be edited only in the module files; the older ones are part of the built page and are listed as a note.
const modules = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../source/crm-page');
const sources = fs.existsSync(modules) ? fs.readdirSync(modules).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(modules, f), 'utf8')).join('\n') : '';
const holes = (s) => [...new Set((s.match(/\{\w+\}/g) || []))].sort().join('');
const keys = new Set([...used.keys()].map((k) => k.replace('\u0001', '')));
const holeBad = [], formBad = [], leak = [];
for (const key of keys) {
  const want = holes(say(key));
  for (const l of ['es', 'tr', 'ar']) {
    const t = look(l, key); if (t == null) continue;
    const forms = l === 'ar' ? t.split('|') : [t];
    if (l === 'ar' && forms.length > 1 && !say(key).includes('|') && forms.length !== 6) formBad.push(JSON.stringify(key) + ' ' + forms.length + ' forms: ' + t);
    if (l !== 'ar' && t.includes('|') && !say(key).includes('|')) leak.push(l + ' ' + JSON.stringify(key) + ' -> ' + t);
    // A form for zero, one or two may say the number in words, and zero may be a plain "none"; every other hole must be there, and the general form needs all of them.
    forms.forEach((f, i) => { const got = holes(f); const w = forms.length === 6 && i < 3 && !got.includes('{count}') ? want.replace('{count}', '') : want; if (got !== w && !(forms.length === 6 && i === 0 && !got)) holeBad.push(l + ' ' + JSON.stringify(key) + ' -> ' + f); });
  }
}
ok('placeholders agree in every language', holeBad);
ok('Arabic plurals have six forms', formBad);
ok('plural bars stay out of Spanish and Turkish', leak);
const flat = [...plural].filter((k) => /\{count\}\s+[a-z]/i.test(say(k)) && ar[k] != null && !ar[k].includes('|'));
if (ALL) { console.log('note Arabic counts with one form: ' + flat.length); flat.forEach((k) => console.log('     ' + JSON.stringify(k) + ' -> ' + ar[k])); }

// Rows written twice with different words. The first one read wins, so the second is dead and someone's fix is not shown.
const seen = new Map(), clash = [], oldClash = [];
const rowsOf = (n) => {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'ArrayExpression' && n.elements.length === 4 && n.elements.every((e) => e?.type === 'Literal' && typeof e.value === 'string')) {
    const [en, ...rest] = n.elements.map((e) => e.value), old = seen.get(en);
    if (!/\p{Script=Arabic}/u.test(rest[2]) && rest[2] !== en) return;
    if (old && old.words.join('|') !== rest.join('|')) (sources.includes(code.slice(n.start, n.end)) ? clash : oldClash).push(JSON.stringify(en) + ' @' + (open + n.start) + ' ' + JSON.stringify(rest) + ' loses to @' + old.pos + ' ' + JSON.stringify(old.words));
    if (!old) seen.set(en, { words: rest, pos: open + n.start });
    return;
  }
  for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(rowsOf); else if (v && typeof v === 'object') rowsOf(v); }
};
words.filter((n) => n.type === 'ExpressionStatement').forEach(rowsOf);
ok('no row is written twice with different words', clash);
if (ALL) { console.log('note older rows in the built page that disagree: ' + oldClash.length); oldClash.forEach((b) => console.log('     ' + b)); }
const beaten = [...seen].filter(([en, r]) => [['es', 0], ['tr', 1], ['ar', 2]].some(([l, i]) => tables[l][en] != null && tables[l][en] !== r.words[i]))
  .map(([en, r]) => JSON.stringify(en) + ' ' + [['es', 0], ['tr', 1], ['ar', 2]].filter(([l, i]) => tables[l][en] !== r.words[i]).map(([l, i]) => l + ': ' + r.words[i] + ' (shown: ' + tables[l][en] + ')').join('; '));
if (ALL) { console.log('note rows that an older table wins over: ' + beaten.length); beaten.forEach((b) => console.log('     ' + b)); console.log('note texts chosen while running: ' + dynamic.length); [...new Set(dynamic)].forEach((d) => console.log('     ' + d)); }
console.log(used.size + ' texts, ' + Object.keys(ar).length + ' Arabic, ' + Object.keys(dict.es).length + ' Spanish, ' + Object.keys(dict.tr).length + ' Turkish');
console.log(bad ? bad + ' FAILED' : 'ALL OK');
process.exit(bad ? 1 : 0);
