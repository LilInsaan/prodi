// Tags in the sidebar are opt in: off for every profile until turned on (Settings, Sidebar, Sections), never drawn empty, and the choice survives a restart.
import { ev, send, sleep, close } from './drive.mjs';
import { click } from './input.mjs';
let bad = 0; const check = (n, ok, g) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : ' got ' + JSON.stringify(g))); if (!ok) bad++; };
const load = async () => JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); return JSON.stringify(d.document || d); })()`));
const hasTags = () => ev(`!!([...document.querySelectorAll('nav.sidebar .section-toggle')].find(n => /Tags/.test(n.textContent)))`);
const reload = async () => { await send('Page.reload'); await sleep(4500); await click('nav.rail .rail-home'); await sleep(600); };
// a new profile saves itself several times in its first seconds; wait until that settles, or a save here is refused as older
for (let last = 0, still = 0; still < 4; ) { const u = (await load()).updatedAt; still = u === last ? still + 1 : 0; last = u; await sleep(500); }
let d = await load();
d.settings.showTags = true;                 // what every existing profile has from the old default
d.tasks.push({ id: 'tg1', title: 'Gym #health', notes: '', notesHtml: '', listId: null, tags: ['health'], priority: 'none', date: null, time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, createdAt: new Date().toISOString(), order: 5 });
d.updatedAt = d.updatedAt + 1;
await ev(`prodiBridge.save(${JSON.stringify(d)}); 1`); await sleep(800); await reload();
check('existing profile with tags: the section is not forced into the sidebar', !(await hasTags()), null);
d = await load(); d.settings.tagsOn52 = true; d.updatedAt = d.updatedAt + 1;
await ev(`prodiBridge.save(${JSON.stringify(d)}); 1`); await sleep(800); await reload();
check('turned on: the section and its chip show', (await hasTags()) && (await ev(`!!document.querySelector('nav.sidebar .tag-chip')`)), null);
check('the choice survives a restart (still on)', (await load()).settings.tagsOn52 === true, null);
d = await load(); d.tasks = d.tasks.filter((t) => t.id !== 'tg1'); d.updatedAt = d.updatedAt + 1;
await ev(`prodiBridge.save(${JSON.stringify(d)}); 1`); await sleep(800); await reload();
check('turned on but no tags: the section is not drawn empty', !(await hasTags()), null);
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); close();
