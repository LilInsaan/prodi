// A React hook called after an early return, or inside a condition, takes the whole window down ("Something went wrong", errors 300 and 310) the
// moment the condition changes. This reads the built page and lists every such call. No app needed. Usage: node s-fix-hooks.mjs [path to index.html]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
if (!process.execArgv.includes('--expose-internals')) {
  const r = spawnSync(process.execPath, ['--no-warnings', '--expose-internals', fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
const acorn = createRequire(import.meta.url)('internal/deps/acorn/acorn/dist/acorn');
const file = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../source/app/app/index.html');
const html = fs.readFileSync(file, 'utf8');
const open = html.indexOf('<script type="module">') + '<script type="module">'.length;
const code = html.slice(open, html.indexOf('</script>', open));
const tree = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
const kids = (n) => Object.keys(n).flatMap((k) => (Array.isArray(n[k]) ? n[k] : [n[k]])).filter((v) => v && typeof v.type === 'string');
const isFn = (n) => /Function/.test(n.type);
// Every function by name, then the ones that are hooks: React's own (L.useX) and any function that calls a hook without drawing anything.
const fns = new Map();
tree.body.forEach((n) => { if (n.type === 'FunctionDeclaration') fns.set(n.id.name, n); else if (n.type === 'VariableDeclaration') n.declarations.forEach((d) => { if (d.init && isFn(d.init) && d.id.name) fns.set(d.id.name, d.init); }); });
const hooks = new Set();
const isHook = (c) => c.type === 'CallExpression' && ((c.callee.type === 'MemberExpression' && !c.callee.computed && c.callee.object.name === 'L' && /^use[A-Z]/.test(c.callee.property.name)) || (c.callee.type === 'Identifier' && hooks.has(c.callee.name)));
const own = (fn, found = []) => { const go = (n) => { if (isHook(n)) found.push(n); if (!isFn(n)) kids(n).forEach(go); }; kids(fn.body.type ? { b: fn.body } : fn).forEach(go); return found; };
for (let grew = true; grew; ) { grew = false; for (const [name, fn] of fns) if (!hooks.has(name) && own(fn).length) { hooks.add(name); grew = true; } }
const bad = [];
for (const [name, fn] of fns) {
  if (fn.body.type !== 'BlockStatement') continue;
  let left = false;
  const returns = (n) => n.type === 'ReturnStatement' || (!isFn(n) && kids(n).some(returns));
  for (const s of fn.body.body) {
    const calls = []; const go = (n, cond) => { if (isFn(n)) return; if (isHook(n)) calls.push([n, cond]);
      if (n.type === 'IfStatement') { go(n.test, cond); go(n.consequent, true); if (n.alternate) go(n.alternate, true); }
      else if (n.type === 'ConditionalExpression') { const fixed = code.slice(n.test.start, n.test.end).split(' && ').every((part) => /^typeof \w+ [!=]==? "\w+"$|^Ce(\.\w+)?$/.test(part)); go(n.test, cond); go(n.consequent, cond || !fixed); go(n.alternate, cond || !fixed); } // whether a function or the Mac bridge (Ce) exists never changes
      else if (n.type === 'LogicalExpression') { go(n.left, cond); go(n.right, true); }
      else kids(n).forEach((k) => go(k, cond)); };
    go(s, false);
    for (const [c, cond] of calls) if (left || cond) bad.push(name + ': ' + code.slice(c.start, c.start + 50).replace(/\s+/g, ' ') + (left ? ' after an early return' : ' inside a condition') + ' @' + (open + c.start));
    if (s.type === 'IfStatement' && returns(s)) left = true;
  }
}
console.log(bad.length ? 'FAIL hooks that do not always run: ' + bad.length + '\n     ' + bad.join('\n     ') : 'ok   every hook runs on every draw (' + hooks.size + ' components and hooks read)');
console.log(bad.length ? bad.length + ' FAILED' : 'ALL OK');
process.exit(bad.length ? 1 : 0);
