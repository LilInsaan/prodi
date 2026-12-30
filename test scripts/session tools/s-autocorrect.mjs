// Autocorrect fixes "teh", capitalises sentence starts and a lone "i", leaves "e.g." alone, and Backspace right after a fix puts the typed
// word back (needs the real app bridge and the Mac's spell checker). Ends ALL OK.
import { ev, close, sleep } from './drive.mjs';
import { press } from './input.mjs';
import { openScratchbook, typeKeys, until, checker, PM } from './scratch.mjs';
const { check, done } = checker();
await openScratchbook();
const text = () => ev(`${PM}.editor.getText()`);
const clear = async () => { await ev(`${PM}.editor.commands.setContent('<p></p>');${PM}.editor.commands.focus();1`); await sleep(200); };
check('the bridge and autocorrect are on', await ev(`!!(window.prodiBridge&&prodiBridge.spellFix&&window.__prodiAutocorrect)`));
check('spell checking is on in the editor', await ev(`${PM}.getAttribute('spellcheck')`) === 'true');
await clear();
await typeKeys("teh quick brown fox. i am here and i'm ok. e.g. this stays low ");
await until(`${PM}.editor.getText().startsWith('The ')`);
check('teh, sentence starts and a lone i', await text() === "The quick brown fox. I am here and I'm ok. e.g. this stays low ", await text());
await clear();
await typeKeys('we saw teh ');
check('teh in the middle of a sentence', await until(`${PM}.editor.getText()==='We saw the '`), await text());
await press('Backspace'); await sleep(200);
check('Backspace right after puts the typed word back', /^We saw teh ?$/.test(await text()), await text());
await clear();
done(); close();
