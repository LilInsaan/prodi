// The copy logic behind Download and Download all (source/app/attach-copy.js), in plain Node on a temporary folder.
// node s-attach-copy.mjs   -> ALL OK or FAILED n
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const copy = require(path.join(here, '..', '..', 'source', 'app', 'attach-copy.js'));

let bad = 0;
const ok = (cond, label) => { console.log((cond ? 'ok   ' : 'FAIL ') + label); if (!cond) bad += 1; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'attach-copy-'));
const dir = path.join(tmp, 'Attachments');
const out = path.join(tmp, 'Downloads');
const outside = path.join(tmp, 'secret.txt');
fs.mkdirSync(dir); fs.mkdirSync(out);
fs.writeFileSync(outside, 'secret');
const a = path.join(dir, 'mf3k2p9xab12-Report.pdf'); fs.writeFileSync(a, 'pdf bytes');
const b = path.join(dir, 'mf3k2p9xcd34-Report.pdf'); fs.writeFileSync(b, 'other pdf');
const c = path.join(dir, 'mf3k2p9xef56-notes'); fs.writeFileSync(c, 'notes');
fs.symlinkSync(outside, path.join(dir, 'link-out.txt'));
fs.mkdirSync(path.join(dir, 'sub'));

// What may be copied
ok(copy.attachSource(dir, a) === fs.realpathSync(a), 'a stored file is accepted');
ok(copy.attachSource(dir, path.join(dir, '..', 'secret.txt')) === null, 'a path with .. out of the folder is refused');
ok(copy.attachSource(dir, outside) === null, 'a file outside the folder is refused');
ok(copy.attachSource(dir, path.join(dir, 'link-out.txt')) === null, 'a link that points out of the folder is refused');
ok(copy.attachSource(dir, path.join(dir, 'sub')) === null, 'a folder is refused');
ok(copy.attachSource(dir, dir) === null, 'the folder itself is refused');
ok(copy.attachSource(dir, '') === null && copy.attachSource(dir, null) === null && copy.attachSource(dir, 42) === null, 'empty or odd input is refused');
ok(copy.attachSource(dir + '-evil', a) === null, 'a sibling folder with the same prefix is not the folder');

// Names
ok(copy.attachFileName('Report.pdf', a) === 'Report.pdf', 'the original name is kept');
ok(copy.attachFileName('../../etc/passwd', a) === 'etc passwd', 'folders in a name are flattened');
ok(copy.attachFileName('.hidden', a) === 'hidden', 'a name is never hidden');
ok(copy.attachFileName('', a) === 'Report.pdf', 'no name falls back to the stored name without its id');
ok(copy.attachFileName('a\u0000b\nc.txt', a) === 'a b c.txt', 'control characters are removed');
ok(copy.attachFileName('x'.repeat(300) + '.pdf', a).length === 200 && copy.attachFileName('x'.repeat(300) + '.pdf', a).endsWith('.pdf'), 'long names are cut, keeping the extension');

// Download one: copies to the chosen place
const one = copy.attachCopyTo(dir, a, path.join(out, 'Report.pdf'));
ok(one.ok && fs.readFileSync(path.join(out, 'Report.pdf'), 'utf8') === 'pdf bytes', 'Download copies the file to the chosen place');
ok(fs.existsSync(a), 'the stored file stays');
ok(copy.attachCopyTo(dir, outside, path.join(out, 'x.txt')).error === 'denied', 'Download refuses a source outside the folder');
ok(copy.attachCopyTo(dir, a, 'relative.pdf').error === 'denied', 'Download refuses a relative target');
ok(copy.attachCopyTo(dir, a, a).error === 'denied', 'Download never copies a file onto itself');

// Download all: name clashes get " 2", " 3", nothing is overwritten
const all = copy.attachCopyAll(dir, [
  { path: a, name: 'Report.pdf' },
  { path: b, name: 'Report.pdf' },
  { path: c, name: 'notes' },
  { path: c, name: 'notes' },
  { path: outside, name: 'secret.txt' },
], out);
const names = fs.readdirSync(out).sort();
ok(all.count === 4 && all.failed === 1, 'Download all copies the four stored files and skips the outside one (' + all.count + ', ' + all.failed + ')');
ok(JSON.stringify(names) === JSON.stringify(['Report 2.pdf', 'Report 3.pdf', 'Report.pdf', 'notes', 'notes 2']), 'names: ' + names.join(', '));
ok(fs.readFileSync(path.join(out, 'Report.pdf'), 'utf8') === 'pdf bytes', 'the file already there is not overwritten');
ok(fs.readFileSync(path.join(out, 'Report 3.pdf'), 'utf8') === 'other pdf', 'the second report kept its own bytes');
ok(!fs.existsSync(path.join(out, 'secret.txt')), 'nothing from outside the folder was copied');
ok(copy.attachCopyAll(dir, [{ path: a, name: 'x' }], 'relative').error === 'denied', 'Download all refuses a relative folder');

fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
