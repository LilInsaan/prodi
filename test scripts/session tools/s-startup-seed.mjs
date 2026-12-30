// Seeds a throwaway profile with realistic task data through the page's own bridge, then reloads: 6 lists, 80 tasks (past, today,
// upcoming, someday, done, repeating, with priorities, tags, notes, steps and real attachments), 16 Scratchbook pages with text and
// checklists, focus sessions. Run on a profile started a few seconds before (its startup saves settle first). Ends ALL OK.
import { ev, send, sleep, close } from './drive.mjs';
const load = async () => JSON.parse(await ev(`(async () => { const d = await prodiBridge.load(); return JSON.stringify(d.document || d); })()`));
for (let last = 0, still = 0; still < 4; ) { const u = (await load()).updatedAt; still = u === last ? still + 1 : 0; last = u; await sleep(500); }
const doc = await load();
const uid = () => crypto.randomUUID();
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const names = [['Personal', '#3D9BE0'], ['Work', '#0E8798'], ['Home renovation', '#D9822B'], ['Reading', '#7B61FF'], ['Clients', '#C0392B'], ['Health', '#2E9E5B']];
const lists = names.map(([name, color], i) => { const old = doc.lists.find((l) => l.name === name); return old || { id: uid(), name, color, order: i + 1 }; });
// two real files, saved by the app like a dropped file
const files = [];
for (const [name, type, text] of [['brief.txt', 'text/plain', 'Project brief\nScope and dates.'], ['notes.md', 'text/markdown', '# Notes\n- one\n- two']]) {
  const saved = await ev(`prodiBridge.attachSave({ name: ${JSON.stringify(name)}, data: new TextEncoder().encode(${JSON.stringify(text)}) })`);
  if (saved && saved.path) files.push({ id: uid(), name, type, size: text.length, path: saved.path, url: saved.url });
}
const verbs = ['Call', 'Email', 'Review', 'Draft', 'Plan', 'Book', 'Fix', 'Send', 'Prepare', 'Update', 'Order', 'Check'];
const things = ['the quarterly report', 'plumber quote', 'dentist visit', 'chapter 4', 'invoice for March', 'the kitchen tiles', 'team agenda', 'tax papers', 'running shoes', 'client proposal', 'website copy', 'flight to Dubai'];
const tasks = [];
for (let i = 0; i < 80; i++) {
  const when = pick([-9, -3, -1, 0, 0, 0, 1, 2, 5, 12, 30, null, null]);
  const done = rnd() < 0.25;
  const t = {
    id: uid(), title: pick(verbs) + ' ' + pick(things) + (i % 7 === 0 ? ' with a longer title that needs to wrap on narrow screens' : ''),
    notes: '', notesHtml: '', listId: rnd() < 0.8 ? pick(lists).id : null, tags: rnd() < 0.3 ? [pick(['urgent', 'errand', 'deep work', 'waiting'])] : [],
    priority: pick(['none', 'none', 'low', 'medium', 'high']), date: when === null ? null : day(when), time: rnd() < 0.2 ? pick(['09:00', '13:30', '17:15']) : null,
    deadline: rnd() < 0.1 ? day(7) : null, deadlineTime: null, checklist: [], repeat: i % 15 === 0 ? { unit: 'week', every: 1, weekdays: [1] } : null,
    done, doneAt: done ? new Date(Date.now() - Math.floor(rnd() * 20) * 864e5).toISOString() : null,
    createdAt: new Date(Date.now() - 40 * 864e5 + i * 36e5).toISOString(), order: i + 1,
  };
  if (i % 3 === 0) { t.notes = 'Remember the details.\nSecond line of the note.'; t.notesHtml = '<p>Remember the <strong>details</strong>.</p><ul><li><p>Second line of the note.</p></li></ul>'; }
  if (i % 4 === 0) t.checklist = [1, 2, 3].map((n) => ({ id: uid(), title: 'Step ' + n, done: n === 1 }));
  if (i % 10 === 0 && files.length) t.attachments = files.map((f) => ({ ...f, id: uid() }));
  tasks.push(t);
}
const s = doc.settings;
const tabs = [{ id: 'main', name: '' }]; const pages = {};
for (let i = 1; i <= 15; i++) {
  const id = uid(); tabs.push({ id, name: i === 3 ? 'Weekly goals' : i === 9 ? 'A page with a much longer name than the others so the strip has to scroll' : 'Notes ' + i });
  const html = i % 2 ? `<h2>Page ${i}</h2><p>Some text on page ${i}.</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Open item</p></li><li data-type="taskItem" data-checked="true"><p>Done item</p></li></ul>`
    : `<p>${'Line of loose notes. '.repeat(30)}</p><blockquote><p>A quote</p></blockquote><pre><code>code block</code></pre>`;
  pages[id] = { html, text: html.replace(/<[^>]+>/g, ' ') };
}
const out = { ...doc, lists, tasks: [...doc.tasks, ...tasks], scratchbookHtml: '<p>The first page.</p>', scratchbook: 'The first page.',
  settings: { ...s, scratchTabs: tabs, scratchPages: pages, scratchActive: tabs[4].id }, updatedAt: Date.now() };
out.sessions = [...(doc.sessions || []), ...Array.from({ length: 12 }, (_, i) => ({ id: uid(), taskId: tasks[i].id, listId: null, tag: null, kind: 'focus', start: new Date(Date.now() - i * 864e5 - 36e5).toISOString(), end: new Date(Date.now() - i * 864e5 - 36e5 + 25 * 6e4).toISOString(), minutes: 25, intention: '', complete: true, manual: false }))];
await ev(`prodiBridge.save(${JSON.stringify(out)}), 1`);
await sleep(800);
await send('Page.reload'); await sleep(5000);
const n = (await load()).tasks.length;
console.log('seeded', n, 'tasks,', lists.length, 'lists,', tabs.length, 'pages,', files.length, 'files');
console.log(n >= 80 ? 'ALL OK' : 'FAILED 1');
close();
