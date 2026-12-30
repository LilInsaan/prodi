// The languages on screen: Arabic turns the page right to left with its own font, an open task's title sits on the right and is not cut,
// Turkish and Arabic searches find words whichever letter form was typed, the language changes without a restart, and opening Agents and
// Spark in Arabic keeps the window alive. Fresh profile. Ends ALL OK.
import { ev, send, close, sleep } from './drive.mjs';
import { typeText } from './input.mjs';
import { checker, until } from './scratch.mjs';
import { seedDoc, loadDoc } from './doc.mjs';
const { check, done } = checker();
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const today = new Date().toLocaleDateString('en-CA');
const seed = (language) => seedDoc((d) => {
  d.settings.language = language; d.settings.xmasMode32 = 'off';
  d.tasks = ['İstanbul gezisi', 'ılık su', 'قراءة الكتاب وتلخيصه', 'Plain English title'].map((title, i) => ({ id: 'aaaaaaaa-0000-4000-8000-00000000000' + i, title, order: i, notes: '', notesHtml: '', tags: [], priority: 'none', date: today, time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, listId: null, createdAt: new Date().toISOString() }));
});
const item = async (n) => { await ev(`document.querySelectorAll('nav.rail .rail-item')[${n}].click()`); await sleep(1200); };
const openTask = async (title) => { await ev(`(()=>{const e=[...document.querySelectorAll('main *')].filter(e=>e.textContent.trim()===${JSON.stringify(title)}).pop();e&&e.click()})()`); await until(`document.querySelector('#detailTitle')`); await sleep(700); };
const find = async (words) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 4, key: 'k', code: 'KeyK', windowsVirtualKeyCode: 75 }); await sleep(700);
  if (!(await ev(`document.activeElement.tagName==='INPUT'`))) await ev(`(()=>{const b=[...document.querySelectorAll('nav.rail .rail-item')].slice(-2)[0];b.click()})()`), await sleep(700);
  await typeText(words); await sleep(900);
  const text = await ev(`(document.activeElement.closest('[role=dialog]')||document.body).innerText`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(500);
  return text;
};

await seed('ar');
const ids = (await loadDoc()).tasks.map((t) => t.id).join();
check('Arabic turns the page right to left', await ev(`document.documentElement.dir==='rtl'||getComputedStyle(document.querySelector('main')).direction==='rtl'`), null);
for (const n of [4, 1, 5, 1]) await item(n);
check('Agents and CRM open and close in Arabic', await ev(`!!document.querySelector('nav.rail')&&!!document.querySelector('main')`), null);
await openTask('قراءة الكتاب وتلخيصه');
const title = JSON.parse(await ev(`(()=>{const e=document.querySelector('#detailTitle');const c=getComputedStyle(e);return JSON.stringify({side:c.textAlign,dir:c.direction,cut:e.scrollHeight-e.clientHeight,h:e.clientHeight})})()`));
check('an Arabic title starts on the right', title.dir === 'rtl' && /start|right/.test(title.side), title);
check('and is not cut at the bottom', title.cut <= 0, title);
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(600);
if (process.env.SHOT) await (await import('./drive.mjs')).shot(process.env.SHOT);
check('Arabic search finds a word without its hamza or vowel signs', /قراءة الكتاب/.test(await find('قراءه')), null);
await ev(`location.reload()`); await sleep(4500);
check('a reload keeps the tasks', (await loadDoc()).tasks.map((t) => t.id).join() === ids, null);

await seed('tr');
check('Turkish reads left to right again', await ev(`getComputedStyle(document.querySelector('main')).direction`) === 'ltr', null);
check('"istanbul" finds "İstanbul"', /İstanbul gezisi/.test(await find('istanbul')), null);
check('"ILIK" finds "ılık"', /ılık su/.test(await find('ILIK')), null);
done(); close(); process.exit(0);
