// Arabic look check: seeds Arabic tasks and an Arabic Scratchbook page, then takes pictures (light and dark) of Home, a task panel, Scratchbook and
// Settings into the folder given as the first argument. Prints which font each screen really uses. Run on a fresh profile: PORT=<port> node s-font-ar.mjs <out folder>
import { ev, shot, close, sleep, send } from './drive.mjs';
import fs from 'node:fs';
const out = process.argv[2] || '.'; fs.mkdirSync(out, { recursive: true });
const uid = () => 'id' + Math.random().toString(36).slice(2, 12);
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
for (let last = 0, still = 0; still < 4; ) { const u = await ev(`(async () => { const d = await prodiBridge.load(); return (d.document || d).updatedAt; })()`); still = u === last ? still + 1 : 0; last = u; await sleep(500); }
const doc = await ev(`(async () => { const d = await prodiBridge.load(); return d.document || d; })()`);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const titles = ['مراجعة التقرير الفصلي', 'الاتصال بالمورّد وتأكيد الموعد', 'كتابة مسودة الاقتراح للعميل', 'حجز تذكرة السفر إلى دبي', 'تحديث الفاتورة رقم 1024', 'شراء الهدايا', 'تجهيز اجتماع الفريق', 'إرسال الأوراق الضريبية'];
const list = doc.lists[0];
const tasks = titles.map((t, i) => ({ id: uid(), title: t, notes: 'ملاحظات مهمة حول هذه المهمة، يرجى المراجعة قبل نهاية اليوم.', notesHtml: '<p>ملاحظات <strong>مهمة</strong> حول هذه المهمة، يرجى المراجعة قبل نهاية اليوم.</p><ul><li><p>البند الأول</p></li><li><p>البند الثاني</p></li></ul>', listId: list.id, tags: i % 3 === 0 ? ['عاجل'] : [], priority: ['none', 'low', 'medium', 'high'][i % 4], date: day(i < 5 ? 0 : i - 4), time: i % 2 ? '09:30' : null, deadline: null, deadlineTime: null, checklist: i % 2 ? [1, 2, 3].map((n) => ({ id: uid(), title: 'خطوة ' + n, done: n === 1 })) : [], repeat: null, done: false, doneAt: null, createdAt: new Date().toISOString(), order: i + 1 }));
const html = '<h2>أهداف الأسبوع</h2><p>هذه صفحة ملاحظات بالعربية لاختبار شكل الخط في محرر النص. يمكن تحويل الأسطر المحددة إلى مهام.</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>إنهاء العرض التقديمي</p></li><li data-type="taskItem" data-checked="true"><p>الرد على الرسائل</p></li></ul><blockquote><p>الاقتباس: العمل الصغير كل يوم أفضل من العمل الكبير مرة واحدة.</p></blockquote><p>Prodi 2026 ١٢٣ 456</p>';
const s = doc.settings;
await ev(`prodiBridge.save(${JSON.stringify({ ...doc, tasks: [...doc.tasks, ...tasks], scratchbookHtml: html, scratchbook: 'أهداف الأسبوع', settings: { ...s, language: 'ar', theme: 'light' }, updatedAt: Date.now() })}), 1`);
await sleep(800);
const rail = (i) => ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')][${i}];e&&e.click();return e&&e.getAttribute('aria-label')})()`);
for (const theme of ['light', 'dark']) {
  await ev(`(async()=>{const d=await prodiBridge.load();const doc=d.document||d;doc.settings.theme='${theme}';doc.updatedAt=Date.now();await prodiBridge.save(doc)})()`);
  await send('Page.reload'); await sleep(6000);
  console.log(theme, 'rail', await ev(`[...document.querySelectorAll('nav.rail button, nav.rail a')].map(b=>b.getAttribute('aria-label')).join('|')`));
  await shot(`${out}/${theme}-home.png`);
  console.log(theme, 'body font', await ev(`getComputedStyle(document.body).fontFamily.slice(0,70)+' | stroke '+getComputedStyle(document.body).webkitTextStrokeWidth+' | check '+document.fonts.check('16px "Prodi Arabic"','مرحبا')`));
  await ev(`(()=>{const e=[...document.querySelectorAll('[class*=row],[class*=task]')].find(e=>/مراجعة التقرير/.test(e.textContent)&&e.offsetParent);const t=[...document.querySelectorAll('*')].find(x=>x.children.length===0&&/مراجعة التقرير/.test(x.textContent));t&&t.click();return !!t})()`); await sleep(1200);
  await shot(`${out}/${theme}-task.png`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(500);
  await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(b=>/المسودات|دفتر/.test(b.getAttribute('aria-label')||''));e&&e.click();return !!e})()`); await sleep(1500);
  await shot(`${out}/${theme}-scratch.png`);
  await ev(`(()=>{const e=[...document.querySelectorAll('nav.rail button, nav.rail a')].find(b=>/الإعدادات/.test(b.getAttribute('aria-label')||''));e&&e.click();return !!e})()`); await sleep(1500);
  await shot(`${out}/${theme}-settings.png`);
}
close();
