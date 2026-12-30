// Fails when the copy of the sync code inside the app differs from the source of truth in multiuser/.
//   multiuser/shared/*          == source/app/sync/shared/*   (every file, same set)
//   multiuser/client/*.cjs      == source/app/sync/client/*.cjs (package.json and test/ are not shipped in the app)
//   THIRD-PARTY-NOTICES.md      == source/app/THIRD-PARTY-NOTICES.md (the copy that travels inside the app)
// Run from anywhere: node tools/check-sync-copies.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pairs = [
  { from: 'multiuser/shared', to: 'source/app/sync/shared', pick: () => true },
  { from: 'multiuser/client', to: 'source/app/sync/client', pick: (name) => name.endsWith('.cjs') },
];

let problems = 0, checked = 0;
{
  const a = path.join(root, 'THIRD-PARTY-NOTICES.md'), b = path.join(root, 'source/app/THIRD-PARTY-NOTICES.md');
  checked++;
  if (!fs.existsSync(b) || !fs.readFileSync(a).equals(fs.readFileSync(b))) { problems++; console.log('DIFF  source/app/THIRD-PARTY-NOTICES.md differs from THIRD-PARTY-NOTICES.md'); }
}
const fail = (msg) => { problems++; console.log('DIFF  ' + msg); };

for (const { from, to, pick } of pairs) {
  const list = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true })
    .filter((e) => e.isFile() && pick(e.name)).map((e) => e.name).sort();
  const a = list(from), b = list(to);
  for (const name of a) {
    if (!b.includes(name)) { fail(`${to}/${name} is missing (exists in ${from})`); continue; }
    const x = fs.readFileSync(path.join(root, from, name)), y = fs.readFileSync(path.join(root, to, name));
    checked++;
    if (!x.equals(y)) fail(`${to}/${name} differs from ${from}/${name}`);
  }
  for (const name of b) if (!a.includes(name)) fail(`${to}/${name} has no counterpart in ${from}`);
}

if (problems) {
  console.log(`\n${problems} problem(s). Copy the file from multiuser/ into source/app/sync/ (multiuser/ is the source of truth).`);
  process.exit(1);
}
console.log(`sync copies identical (${checked} files checked)`);
