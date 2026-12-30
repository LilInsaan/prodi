// Words typed right before Prodi quits are in the file afterwards. Types, ends the app at once the way the Mac does, then reads the data file
// of the profile. Run last on a throwaway copy: PORT as for the other checks. Ends ALL OK.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { ev, sleep } from './drive.mjs';
import { typeText } from './input.mjs';
import { openScratchbook, checker, PM } from './scratch.mjs';
import { settled } from './doc.mjs';
const { check, done } = checker();
const port = process.env.PORT || 9333;
const row = execSync('ps -axEww -o pid=,command=').toString().split('\n').find((l) => l.includes('MacOS/Prodi --remote-debugging-port=' + port + ' '));
const pid = Number(/^\s*(\d+)/.exec(row)[1]); const folder = / PRODI_USER_DATA=(.*?prodi-test\/[^ ]+)/.exec(row)[1];
await settled(); await openScratchbook();
const mark = 'typed right before quitting ' + Date.now();
await ev(`${PM}.editor.commands.focus('end');1`); await typeText(mark);
process.kill(pid, 'SIGTERM');
let ended = false; for (let i = 0; i < 60 && !ended; i++) { await sleep(250); try { process.kill(pid, 0); } catch { ended = true; } }
check('Prodi ends within 15 seconds', ended, null);
const files = fs.readdirSync(folder).filter((n) => /\.json$/.test(n));
check('the words are in the data file', files.some((n) => fs.readFileSync(path.join(folder, n), 'utf8').includes(mark)), files);
done(); process.exit(0);
