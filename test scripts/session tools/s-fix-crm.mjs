// The CRM in the real app: money in Gulf currencies, Overview numbers against sums done by hand, a CSV through the file picker,
// duplicates with their follow-ups, undo from the Changes tab, saved views and the quiet view. Fresh profile. Ends ALL OK.
// The data layer has its own test: node "test scripts/crm-data.test.cjs". Spark's CRM changes: s-fix-crm-spark.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ev, send, close, sleep } from './drive.mjs';
let bad = 0; const check = (n, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '  got: ' + JSON.stringify(got))); if (!ok) bad++; };
const crm = async (method, ...args) => { const r = await ev(`prodiBridge.crmCall(${JSON.stringify(method)}, ...${JSON.stringify(args)})`); if (!r || !r.ok) throw new Error(method + ': ' + JSON.stringify(r)); return r.value; };
const click = async (label, wait = 700) => { const ok = await ev(`(() => { const all = [...document.querySelectorAll('button, [role=tab]')].filter((e) => e.offsetParent && (e.textContent.trim() === ${JSON.stringify(label)} || e.getAttribute('aria-label') === ${JSON.stringify(label)})); const b = all.pop(); if (b) b.click(); return !!b })()`); await sleep(wait); if (!ok) check('a button called ' + label, false, null); return ok; };
const page = () => ev(`(document.querySelector('.crm-page') || document.body).innerText`);
const until = async (work, tries = 20) => { for (let i = 0; i < tries; i += 1) { const v = await work(); if (v) return v; await sleep(250); } return null; };
const tasks = () => ev(`prodiBridge.load().then((d) => (d.document || d).tasks.filter((t) => t.crm).map((t) => ({ title: t.title, id: t.crm.id, name: t.crm.name })))`);
const rail = () => ev(`document.querySelectorAll('.rail-item').forEach((b) => /^CRM$/.test(b.getAttribute('aria-label') || '') && b.click())`);

await until(() => ev(`!!(window.prodiBridge && document.querySelector('.rail-item'))`), 40);
// Data with totals worked out by hand. Open: 12.345 + 1000 = 1012.345. Won this month: 250.5.
await crm('setCurrency', 'KWD'); await crm('setStaleDays', 30);
const state = await crm('state'); const stage = (name) => state.pipelines[0].stages.find((s) => s.name === name).id;
const acme = await crm('create', 'companies', { name: 'Acme' });
const ann = await crm('create', 'contacts', { first_name: 'Ann', last_name: 'Lee', email: 'ann@x.test', company_id: acme.id });
const twin = await crm('create', 'contacts', { first_name: 'Ann', last_name: 'Lee', phone: '+971 50 111 2222' });
const typed = async (input, number) => { let made = null; try { made = await crm('create', 'deals', input); } catch {} check('an amount typed as ' + input.amount + ' is kept as ' + number, !!made && made.amount === number, made && made.amount); if (!made) made = await crm('create', 'deals', { ...input, amount: number }); else if (made.amount !== number) await crm('update', 'deals', made.id, { amount: number }); return made; };
const deal = await typed({ name: 'Gulf deal', amount: 'د.ك 12.345', company_id: acme.id }, 12.345);
await crm('create', 'deals', { name: 'Plain deal', amount: '1,000', stage_id: stage('Negotiation') });
await typed({ name: 'Done deal', amount: '٢٥٠٫٥', stage_id: stage('Won') }, 250.5);
await crm('associate', deal.id, twin.id, 'Buyer');
await ev('location.reload()'); await sleep(4000);
await rail(); await sleep(1500);

// 1. Overview
let text = await page();
check('Overview: open pipeline', /KWD.1,012\.345/.test(text), text.slice(0, 500));
check('Overview: won this month', /KWD.250\.500/.test(text), text.slice(0, 500));
await click('Deals'); await click('Board');
text = await page();
check('board: three decimals for dinars, none when there are none', /KWD.12\.345/.test(text) && /KWD.1,000(?!\.)/.test(text), text.slice(0, 600));

// 2. A deal's Changes tab takes back "removed a contact"
await crm('dissociate', deal.id, twin.id);
await ev(`[...document.querySelectorAll('.crm-card')].find((c) => /Gulf deal/.test(c.textContent)).click()`); await sleep(1200);
await ev(`[...document.querySelectorAll('.crm-pf-tab')].find((b) => /^Timeline/.test(b.textContent)).click()`); await sleep(600); await click('Changes');
check('the change is listed', /Removed a contact/.test(await page()), null);
await ev(`[...document.querySelectorAll('.crm-changes .crm-event')].find((e) => /Removed a contact/.test(e.textContent)).querySelector('.crm-text-button').click()`); await sleep(900);
let row = await crm('get', 'deals', deal.id);
check('Undo puts the contact back with the role', row.contacts.length === 1 && row.contacts[0].label === 'Buyer', row.contacts);

// 3. A removed note comes back on every record
await crm('addActivity', { type: 'note', record_type: 'deal', record_id: deal.id, body: 'Call on Monday' }); await sleep(600);
await click('Activity');
await ev(`[...document.querySelectorAll('article.crm-event')].find((e) => /Call on Monday/.test(e.textContent)).querySelector('.crm-icon-button').click()`); await sleep(900);
check('the note is gone', (await crm('get', 'contacts', twin.id)).activities.length === 0, null);
await click('Undo');
check('Undo brings it back on the deal, the contact and the company', [(await crm('get', 'deals', deal.id)).activities.length, (await crm('get', 'contacts', twin.id)).activities.length, (await crm('get', 'companies', acme.id)).activities.length].join() === '1,1,1', null);

// 4. Duplicates: the follow-up of the merged record moves, and comes back
await rail(); await sleep(600);
if (await ev(`!!document.querySelector('.crm-page .crm-back')`)) { await ev(`document.querySelector('.crm-page .crm-back').click()`); await sleep(800); }
await click('Contacts'); await ev(`[...document.querySelectorAll('.crm-check')].find((b) => /Ann Lee/.test(b.getAttribute('aria-label') || '')) && 1`);
await ev(`(async () => { const d = await prodiBridge.load(); const doc = d.document || d; doc.tasks.push({ order: 1, notes: '', notesHtml: '', tags: [], priority: 'none', time: null, deadline: null, deadlineTime: null, checklist: [], repeat: null, done: false, doneAt: null, createdAt: new Date().toISOString(), id: 'dddddddd-0000-4000-8000-000000000004', title: 'Call Ann back', listId: null, date: '2027-01-05', crm: { type: 'contact', id: ${JSON.stringify(twin.id)}, name: 'Ann Lee' } }); doc.updatedAt = Date.now() + 9000; prodiBridge.save(doc); })()`);
await sleep(900); await ev('location.reload()'); await sleep(4000); await rail(); await sleep(1200);
await click('Contacts'); await click('More', 400); await click('Find duplicates', 900);
await ev(`[...document.querySelectorAll('.crm-row')].find((r) => /ann@x\\.test/.test(r.textContent)).querySelector('.tv-action').click()`); await sleep(1500);
let linked = await tasks();
check('the follow-up follows the record that is kept', linked.length === 1 && linked[0].id === ann.id, linked);
row = await crm('get', 'contacts', ann.id);
check('the kept contact has the phone, the deal and the note', row.phone === '+971 50 111 2222' && row.deals.length === 1 && row.activities.length === 1, [row.phone, row.deals.length, row.activities.length]);
await click('Undo', 1500);
linked = await tasks();
check('Undo gives the follow-up back', linked[0].id === twin.id, linked);
row = await crm('get', 'contacts', twin.id);
check('and the deal and the note', row.deals.length === 1 && row.activities.length === 1 && !row.archived_at, null);
await crm('merge', 'contacts', ann.id, twin.id); await sleep(500);
if (await ev(`!!document.querySelector('.crm-sheet, [class*=crm-sheet]')`)) await click('Close', 500);
await ev(`[...document.querySelectorAll('.crm-page tr, .crm-page .crm-cell-name')].find((r) => /Ann Lee/.test(r.textContent)).click()`); await sleep(1200);
await ev(`[...document.querySelectorAll('.crm-pf-tab')].find((b) => /^Timeline/.test(b.textContent)).click()`); await sleep(600); await click('Changes');
text = await page();
check('a merge reads as a sentence in Changes', /Merged Ann Lee into this record/.test(text) && !/\[object|_merged/.test(text), text.slice(-700));

// 5. A CSV through the file picker: semicolons, a mark at the start, Arabic, a comma in quotes, one bad row
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-csv-')), 'people.csv');
fs.writeFileSync(file, '\uFEFFFirst name;Last name;Email;Company;Phone\r\nمحمد;العلي;m@x.test;"شركة النور; دبي";\'+971 50 222 3333\r\n"Zed ""Z""";"Q, Jr";z@x.test;Zed Co;\r\nBad;Row;not-an-email;Ghost Co;\r\n');
await rail(); await sleep(500); await ev(`document.querySelector('.crm-page .crm-back') && document.querySelector('.crm-page .crm-back').click()`); await sleep(800);
await click('Contacts'); await click('More', 400); await click('Import from a file', 900);
const root = await send('DOM.getDocument', { depth: 0 }); const node = await send('DOM.querySelector', { nodeId: root.result.root.nodeId, selector: 'input[type=file][accept*=csv]' });
await send('DOM.setFileInputFiles', { files: [file], nodeId: node.result.nodeId }); await sleep(1200);
await click('Import 3 rows', 1800);
text = await ev('document.body.innerText');
check('import says what happened', /Added 2\./.test(text) && /2 new companies/.test(text) && /not-an-email/.test(text), text.slice(-500));
row = (await crm('list', 'contacts', { query: 'محمد' })).rows[0];
check('Arabic, quotes and the phone arrive whole', row && row.company_name === 'شركة النور; دبي' && row.phone === '+971 50 222 3333' && (await crm('list', 'contacts', { query: 'Zed "Z"' })).total === 1, row);
check('the bad row leaves no company behind', (await crm('list', 'companies', { query: 'Ghost' })).total === 0, null);
await click('Undo import', 1500);
check('Undo import takes everything back', (await crm('list', 'contacts', { query: 'x.test' })).total === 1 && (await crm('list', 'companies', {})).total === 1, null);

// 6. Saved views, and the quiet view that follows Settings
await crm('saveView', { object: 'contacts', name: 'Either', match: 'any', filters: [{ field: 'city', op: 'is', value: ['Dubai'] }, { field: 'email', op: 'not_empty' }] });
await sleep(600); await click('Either'); await click('Delete view', 1000);
check('the view is deleted', (await crm('views', 'contacts')).length === 0, null);
await click('Undo', 1000);
const views = await crm('views', 'contacts');
check('Undo of a deleted view keeps "any of these"', views.length === 1 && views[0].match === 'any', views);
await click('Deals'); await click('Table'); await click('Gone quiet'); await click('Filters 2', 500);
const days = await ev(`[...document.querySelectorAll('.crm-days')].map((i) => i.value)`);
check('"Gone quiet" uses the days from Settings', days.join() === '30', days);

console.log(bad ? 'FAILED ' + bad : 'ALL OK');
close();
