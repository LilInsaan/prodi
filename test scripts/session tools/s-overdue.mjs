// "Overdue" means one thing everywhere: the due date has passed, or (no due date) the planned day has. A task started before today whose due
// date is still ahead is under way, not overdue; one due today shows under Today, not Overdue. Checked on Today and on Home. Ends ALL OK.
import { ev, sleep, close } from './drive.mjs';
import { seedDoc } from './doc.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const mk = (title, date, deadline, i) => ({ id: 'od-' + i, title, notes: '', notesHtml: '', listId: null, tags: [], priority: 'none', date, time: null, deadline, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, createdAt: new Date().toISOString(), order: 900 + i });
const cases = [
  ['ODa started, due ahead', day(-3), day(7), false],
  ['ODb started, due today', day(-3), day(0), false],
  ['ODc due today only', null, day(0), false],
  ['ODd started, due yesterday', day(-3), day(-1), true],
  ['ODe planned yesterday no due', day(-1), null, true],
  ['ODf planned today', day(0), null, false],
  ['ODg due yesterday only', null, day(-1), true],
];
await seedDoc((doc) => { doc.tasks = doc.tasks.filter((t) => !String(t.id).startsWith('od-')).concat(cases.map((c, i) => mk(c[0], c[1], c[2], i))); });
const go = async (re) => { await ev(`(()=>{const re=${re};const b=[...document.querySelectorAll('nav.rail button, nav.rail a, .rail-item, .view-link')].find(e=>re.test(e.getAttribute('aria-label')||e.textContent||''));b&&b.click();return !!b})()`); await sleep(1300); };
const where = () => ev(`(()=>{const o={};for(const r of document.querySelectorAll('[data-task-id]')){const m=/OD[a-g]/.exec(r.textContent||'');if(!m)continue;const sec=r.closest('section');o[m[0]]=sec?(sec.className.includes('danger')||/^Overdue/.test((sec.querySelector('h2,h3,.hm-group-title,[class*=title]')||{}).textContent||'')?'overdue':'other'):'none'}return JSON.stringify(o)})()`);
for (const [view, re] of [['Today', '/^Today/'], ['Home', '/^Home/']]) {
  await go(re);
  const w = JSON.parse(await where());
  cases.forEach(([title, , , late], i) => {
    const key = 'OD' + 'abcdefg'[i];
    check(view + ': ' + title.slice(3) + ' is ' + (late ? '' : 'not ') + 'overdue', w[key] !== undefined && ((w[key] === 'overdue') === late), w);
  });
}
console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
