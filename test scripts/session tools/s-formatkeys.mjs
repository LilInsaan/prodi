// The standard formatting shortcuts work in the Scratchbook. Ends ALL OK.
import { ev, send, sleep, close } from './drive.mjs';
import { openScratchbook, PM } from './scratch.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
await openScratchbook();
const fresh = async () => { await ev(`${PM}.editor.commands.setContent('<p>hello</p>');${PM}.editor.commands.focus();${PM}.editor.commands.selectAll()`); await sleep(150); };
const chord = async (key, code, vk, shift) => { const m = 4 | (shift ? 8 : 0); await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers: m, commands: [] }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers: m }); await sleep(200); };
const html = () => ev(`${PM}.innerHTML`);
const cases = [['Bold', 'b', 'KeyB', 66, 0, /<strong>/], ['Italic', 'i', 'KeyI', 73, 0, /<em>/], ['Underline', 'u', 'KeyU', 85, 0, /<u>/], ['Strikethrough', 'x', 'KeyX', 88, 1, /<s>|<del>|<strike>/], ['Align center', 'e', 'KeyE', 69, 1, /text-align: ?center/], ['Align right', 'r', 'KeyR', 82, 1, /text-align: ?right/], ['Align left', 'l', 'KeyL', 76, 1, /^(?!.*text-align: ?(center|right))/], ['Bulleted list', '8', 'Digit8', 56, 1, /<ul/], ['Numbered list', '7', 'Digit7', 55, 1, /<ol/], ['Checklist', '9', 'Digit9', 57, 1, /data-type="taskList"|taskList/]];
for (const [name, key, code, vk, shift, re] of cases) { await fresh(); await chord(key, code, vk, !!shift); const h = await html(); check('Cmd' + (shift ? '+Shift' : '') + '+' + key.toUpperCase() + ' = ' + name, re.test(h), h.slice(0, 160)); }
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
