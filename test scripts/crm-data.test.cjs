'use strict';
// The CRM's data layer without Electron: records, links, undo, merge, CSV, numbers, dates, search, upgrades, broken and locked files.
// Every total is compared with a number worked out by hand. Run: node "test scripts/crm-data.test.cjs" (add a word to run matching tests).
process.env.TZ = 'Asia/Dubai';
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { spawn } = require('node:child_process');
const root = process.env.CRM_ROOT || path.join(__dirname, '../source/app/crm');
const { open } = require(path.join(root, 'db.cjs'));
const { createCrm } = require(path.join(root, 'crm.cjs'));
const { createTools } = require(path.join(root, 'tools.cjs'));

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-crm-'));
const fresh = () => { const db = open(temp()); const crm = createCrm(db); crm.ensureOwner('Me'); const tools = createTools(crm); return { db, crm, tools, tool: (name, args) => tools.call(name, args, { source: 'spark' }) }; };
const tests = [];
const test = (name, run) => tests.push([name, run]);
const eq = assert.strictEqual;
const same = assert.deepStrictEqual;
const stage = (crm, name, at = 0) => crm.pipelines()[at].stages.find((item) => item.name === name).id;
const names = (result) => result.rows.map((row) => row.name || [row.first_name, row.last_name].filter(Boolean).join(' ')).sort();
const lastBatch = (crm, type, id) => crm.history(type, id)[0].batch;
const localDay = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// Runs with the clock moved, for the hours when the day here and the day in UTC differ.
const at = (iso, run) => { const Real = Date; const now = Real.parse(iso); class Fake extends Real { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } } global.Date = Fake; try { return run(); } finally { global.Date = Real; } };

// ---------------------------------------------------------------- numbers and dates
test('money is read the way people write it, Gulf currencies included', () => {
  const { crm } = fresh();
  const id = crm.create('deals', { name: 'D' }).id;
  const cases = [
    [1234.5, 1234.5], ['1234.5', 1234.5], ['1,234.50', 1234.5], ['$1,234', 1234], ['1,234,567', 1234567], ['1.234,56', 1234.56], ['1.234.567', 1234567], ['12,5', 12.5], ['1 234,56 €', 1234.56],
    ['AED 5,000', 5000], ['5,000 AED', 5000], ['د.إ 500', 500], ['د.ك 500', 500], ['500 د.ك', 500], ['ر.س 1,250.75', 1250.75], ['Rs. 500', 500], ['KD 12.345', 12.345], ['BHD 0.125', 0.125],
    ['١٬٢٣٤', 1234], ['١٢٣٤٫٥', 1234.5], ['۱۲۳', 123], ['-50', -50], ['(500)', -500], ['0', 0], ['1,00,000', 100000], ["1'250.50", 1250.5],
  ];
  const wrong = [];
  for (const [text, want] of cases) { let got; try { crm.update('deals', id, { amount: null }); crm.update('deals', id, { amount: text }); got = crm.get('deals', id, { light: true }).amount; } catch (error) { got = error.message; } if (got !== want) wrong.push([text, want, got]); }
  same(wrong, []);
});
test('text that is no number is refused, never saved as 0 or a smaller number', () => {
  const { crm } = fresh();
  const id = crm.create('deals', { name: 'D', amount: 7 }).id;
  const kept = [];
  for (const text of ['abc', 'soon', '-', '50k', '2M', '3 million', '10-20', '1.2.3,4,5', 'AED']) { try { crm.update('deals', id, { amount: text }); kept.push([text, crm.get('deals', id, { light: true }).amount]); } catch (error) { assert.match(error.message, /needs a number/); } }
  same(kept, []);
  eq(crm.get('deals', id, { light: true }).amount, 7);
});
test('a date that does not exist is refused', () => {
  const { crm } = fresh();
  for (const bad of ['2026-02-31', '2026-13-01', '2026-00-10', '2026-04-31']) assert.throws(() => crm.create('deals', { name: 'D', close_date: bad }), /needs a date/, bad);
  eq(crm.create('deals', { name: 'D', close_date: '2028-02-29' }).close_date, '2028-02-29');
  eq(crm.create('deals', { name: 'E', close_date: '2026-12-01T10:00:00Z' }).close_date, '2026-12-01');
});
test('an activity keeps a real time; junk is refused', () => {
  const { crm } = fresh();
  const id = crm.create('contacts', { first_name: 'A' }).id;
  const log = (occurred_at) => crm.addActivity({ type: 'call', record_type: 'contact', record_id: id, subject: 's', occurred_at });
  eq(log('2026-01-05T10:00:00.000+04:00').occurred_at, '2026-01-05T06:00:00.000Z');
  eq(log('2026-01-05').occurred_at, '2026-01-05T08:00:00.000Z');
  assert.throws(() => log('yesterday'), /date/);
  assert.throws(() => log('2026-02-31'), /date/);
  eq(crm.get('contacts', id).last_activity_at, '2026-01-05T08:00:00.000Z');
});

// ---------------------------------------------------------------- create, edit, delete, undo
test('create, edit, archive, restore, delete for good', () => {
  const { crm, db } = fresh();
  for (const [object, input, patch] of [['contacts', { first_name: 'Ann', email: 'Ann@X.test' }, { last_name: 'Lee' }], ['companies', { name: 'Acme', domain: 'https://www.acme.com/about' }, { city: 'Dubai' }], ['deals', { name: 'Big', amount: 10 }, { amount: 20 }]]) {
    const made = crm.create(object, input);
    crm.update(object, made.id, patch);
    const key = Object.keys(patch)[0];
    eq(crm.get(object, made.id)[key], patch[key]);
    crm.undo(lastBatch(crm, object, made.id));
    eq(crm.get(object, made.id)[key], object === 'deals' ? 10 : null);
    const gone = crm.archive(object, made.id);
    eq(crm.list(object).total, 0); eq(crm.list(object, { archived: true }).total, 1);
    crm.undo(gone.batch);
    eq(crm.list(object).total, 1);
    crm.archive(object, made.id); crm.archive(object, made.id, {}, true);
    eq(crm.list(object).total, 1);
    crm.purge(object, made.id);
    eq(crm.list(object).total + crm.list(object, { archived: true }).total, 0);
  }
  eq(db.prepare('select count(*) as n from associations').get().n + db.prepare('select count(*) as n from activity_links').get().n + db.prepare('select count(*) as n from changes').get().n, 0);
});
test('deleting a company, contact or deal for good leaves no broken links', () => {
  const { crm, db } = fresh();
  const co = crm.create('companies', { name: 'Acme' }).id;
  const p = crm.create('contacts', { first_name: 'Ann', company_id: co }).id;
  const d = crm.create('deals', { name: 'Big', company_id: co }).id;
  crm.associate(d, p, 'Buyer');
  crm.addActivity({ type: 'note', record_type: 'deal', record_id: d, body: 'hello' });
  crm.purge('companies', co);
  eq(crm.get('contacts', p).company_id, null); eq(crm.get('deals', d).company_id, null); eq(crm.get('deals', d).activities.length, 1);
  crm.purge('contacts', p);
  eq(crm.get('deals', d).contacts.length, 0);
  crm.purge('deals', d);
  eq(db.prepare('select count(*) as n from activities').get().n, 0);
});
test('an archived contact is not named on its deal', () => {
  const { crm } = fresh();
  const p = crm.create('contacts', { first_name: 'Ann' }).id; const q = crm.create('contacts', { first_name: 'Bob' }).id;
  const d = crm.create('deals', { name: 'Big' }).id; crm.associate(d, p); crm.associate(d, q);
  crm.archive('contacts', p);
  eq(crm.list('deals').rows[0].contact_names, 'Bob');
});
test('taking a contact off a deal can be undone, with the role', () => {
  const { crm } = fresh();
  const p = crm.create('contacts', { first_name: 'Ann' }).id; const d = crm.create('deals', { name: 'Big' }).id;
  crm.associate(d, p, 'Buyer');
  crm.dissociate(d, p);
  eq(crm.get('deals', d).contacts.length, 0);
  crm.undo(lastBatch(crm, 'deal', d));
  same(crm.get('deals', d).contacts.map((c) => c.label), ['Buyer']);
});
test('undoing a changed role keeps the contact on the deal', () => {
  const { crm } = fresh();
  const p = crm.create('contacts', { first_name: 'Ann' }).id; const d = crm.create('deals', { name: 'Big' }).id;
  crm.associate(d, p, 'Buyer');
  crm.undo(crm.associate(d, p, 'Lawyer').batch);
  same(crm.get('deals', d).contacts.map((c) => c.label), ['Buyer']);
});
test('removing or undoing a note puts "last activity" back', () => {
  const { crm } = fresh();
  const co = crm.create('companies', { name: 'Acme' }).id; const p = crm.create('contacts', { first_name: 'Ann', company_id: co }).id;
  const add = (day) => crm.addActivity({ type: 'note', record_type: 'contact', record_id: p, body: 'n', occurred_at: day + 'T08:00:00.000Z' });
  add('2026-01-05'); const second = add('2026-03-05'); add('2026-05-05');
  crm.undo(lastBatch(crm, 'contact', p));
  eq(crm.get('contacts', p).last_activity_at, '2026-03-05T08:00:00.000Z');
  crm.deleteActivity(second.id);
  eq(crm.get('contacts', p).last_activity_at, '2026-01-05T08:00:00.000Z'); eq(crm.get('companies', co).last_activity_at, '2026-01-05T08:00:00.000Z');
});

test('a removed note comes back whole: every record it was on, its time and its pin', () => {
  const { crm } = fresh();
  const co = crm.create('companies', { name: 'Acme' }).id; const p = crm.create('contacts', { first_name: 'Ann' }).id; const d = crm.create('deals', { name: 'Big', company_id: co }).id; crm.associate(d, p);
  const note = crm.addActivity({ type: 'note', record_type: 'deal', record_id: d, body: 'n', occurred_at: '2026-01-05T08:00:00.000Z' }, { source: 'spark' }); crm.updateActivity(note.id, { pinned: true });
  crm.restoreActivity(crm.deleteActivity(note.id).removed);
  for (const [object, id] of [['companies', co], ['contacts', p], ['deals', d]]) { const row = crm.get(object, id); same([row.activities.length, row.activities[0].pinned, row.activities[0].source, row.last_activity_at], [1, 1, 'spark', '2026-01-05T08:00:00.000Z']); }
});

// ---------------------------------------------------------------- merge
test('merging fills gaps, moves everything, and undo puts every piece back', () => {
  const { crm } = fresh();
  const a = crm.create('contacts', { first_name: 'Ann', email: 'a@x.test' }).id; const b = crm.create('contacts', { first_name: 'Ann', phone: '+971 50 111 2222', job_title: 'CEO' }).id;
  const d = crm.create('deals', { name: 'Big' }).id; crm.associate(d, b, 'Buyer');
  crm.addActivity({ type: 'note', record_type: 'contact', record_id: a, body: 'old', occurred_at: '2026-01-01T08:00:00.000Z' });
  crm.addActivity({ type: 'note', record_type: 'contact', record_id: b, body: 'new', occurred_at: '2026-06-01T08:00:00.000Z' });
  const merged = crm.merge('contacts', a, b);
  let keep = crm.get('contacts', a);
  same([keep.phone, keep.job_title, keep.activities.length, keep.deals.length, keep.last_activity_at], ['+971 50 111 2222', 'CEO', 2, 1, '2026-06-01T08:00:00.000Z']);
  eq(crm.list('contacts').total, 1);
  crm.undo(merged.batch);
  keep = crm.get('contacts', a); const other = crm.get('contacts', b);
  same([keep.phone, keep.job_title, keep.activities.length, keep.deals.length, keep.last_activity_at], [null, null, 1, 0, '2026-01-01T08:00:00.000Z']);
  same([other.archived_at, other.activities.length, other.deals.length, other.last_activity_at], [null, 1, 1, '2026-06-01T08:00:00.000Z']);
});
test('merging companies moves people and deals, and back', () => {
  const { crm } = fresh();
  const a = crm.create('companies', { name: 'Acme' }).id; const b = crm.create('companies', { name: 'Acme LLC', city: 'Dubai' }).id;
  const p = crm.create('contacts', { first_name: 'Ann', company_id: b }).id; const d = crm.create('deals', { name: 'Big', company_id: b }).id;
  eq(crm.duplicates('companies').length, 1);
  const m = crm.merge('companies', a, b);
  same([crm.get('contacts', p).company_id, crm.get('deals', d).company_id, crm.get('companies', a).city], [a, a, 'Dubai']);
  crm.undo(m.batch);
  same([crm.get('contacts', p).company_id, crm.get('deals', d).company_id, crm.get('companies', a).city], [b, b, null]);
});

// ---------------------------------------------------------------- stages, pipelines, totals
test('stage names stay inside the deal\'s own pipeline', () => {
  const { crm, tool } = fresh();
  crm.savePipeline({ name: 'Partners', stages: [{ name: 'Talk', kind: 'open', probability: 20 }, { name: 'Won', kind: 'won', probability: 100 }, { name: 'Lost', kind: 'lost' }] });
  const d = crm.create('deals', { name: 'P', stage_id: stage(crm, 'Talk', 1) });
  eq(tool('crm_update_deal', { id: d.id, stage: 'won' }).ok, true);
  eq(crm.get('deals', d.id).pipeline_name, 'Partners');
  eq(JSON.parse(tool('crm_list_deals', { stage: 'Won' }).text).total, 1);
});
test('undoing a move out of Won keeps the day it was won', () => {
  const { crm, db } = fresh();
  const d = crm.create('deals', { name: 'D', amount: 100 }).id;
  crm.update('deals', d, { stage_id: stage(crm, 'Won') });
  const past = '2026-02-10T09:00:00.000Z';
  db.prepare('update deals set closed_at = ?, stage_changed_at = ?').run(past, past);
  db.prepare("update changes set at = ? where field = 'stage_id'").run(past);
  crm.update('deals', d, { stage_id: stage(crm, 'Negotiation') });
  eq(crm.get('deals', d).closed_at, null);
  crm.undo(lastBatch(crm, 'deal', d));
  const row = crm.get('deals', d);
  same([row.stage_name, row.closed_at, row.stage_changed_at], ['Won', past, past]);
  eq(crm.dashboard().won_month.count, 0);
});
test('a removed pipeline or stage never strands a deleted deal', () => {
  const { crm } = fresh();
  const made = crm.savePipeline({ name: 'Two', stages: [{ name: 'A', kind: 'open' }, { name: 'B', kind: 'open' }, { name: 'W', kind: 'won' }, { name: 'L', kind: 'lost' }] });
  const pipe = () => crm.pipelines().find((item) => item.id === made);
  const d = crm.create('deals', { name: 'Old', stage_id: pipe().stages[1].id }).id;
  crm.archive('deals', d);
  crm.savePipeline({ id: made, name: 'Two', stages: pipe().stages.filter((s) => s.name !== 'B') });
  crm.removePipeline(made);
  crm.archive('deals', d, {}, true);
  const row = crm.get('deals', d);
  same([row.stage_kind, row.pipeline_name, crm.list('deals', { open_only: true }).total], ['open', 'Sales', 1]);
});
test('a stage turned into Won counts its deals as won', () => {
  const { crm } = fresh();
  const p = crm.pipelines()[0];
  const d = crm.create('deals', { name: 'D', amount: 50, stage_id: stage(crm, 'Negotiation') }).id;
  crm.savePipeline({ id: p.id, name: p.name, stages: p.stages.map((s) => (s.name === 'Negotiation' ? { ...s, kind: 'won', probability: 100 } : s)) });
  assert.ok(crm.get('deals', d).closed_at); same(crm.dashboard().won_month, { count: 1, amount: 50 });
  crm.savePipeline({ id: p.id, name: p.name, stages: p.stages });
  eq(crm.get('deals', d).closed_at, null);
});
test('pipeline, overview and forecast match sums worked out by hand', () => {
  const { crm } = fresh();
  const other = crm.addUser({ name: 'Sam', quota: 1000 }); crm.updateUser(crm.me(), { quota: 500 });
  const month = localDay().slice(0, 7);
  const add = (name, amount, s, extra = {}) => crm.create('deals', { name, amount, stage_id: stage(crm, s), ...extra });
  add('a', 1000, 'Qualified', { close_date: month + '-28' }); add('b', 500.5, 'Demo booked'); add('c', 2000, 'Proposal sent', { close_date: '2020-01-15' }); add('d', 400, 'Negotiation', { owner_id: other });
  add('w1', 300, 'Won'); add('w2', 200, 'Won', { owner_id: other }); add('l', 999, 'Lost'); crm.archive('deals', add('gone', 9999, 'Qualified').id);
  // Open: 1000 + 500.5 + 2000 + 400 = 3900.5. Weighted: 100 + 125.125 + 1000 + 300 = 1525.125.
  const board = crm.dashboard();
  same(board.open, { count: 4, amount: 3900.5, weighted: 1525.125 });
  same(board.won_month, { count: 2, amount: 500 }); eq(board.quota, 1500);
  same([board.closing.total, board.closing.amount, board.no_close_date], [2, 3000, 2]);
  same(board.win_rate, { won: 2, lost: 1, rate: 2 / 3 });
  const mine = crm.dashboard({ owner_id: 'me' });
  same(mine.open, { count: 3, amount: 3500.5, weighted: 1225.125 }); same(mine.won_month, { count: 1, amount: 300 });
  const f = crm.forecast();
  same(f.total, { count: 4, amount: 3900.5, weighted: 1525.125 }); same(f.months.map((m) => [m.key, m.amount]), [['overdue', 2000], [month, 1000], ['none', 900.5]]);
  const o = crm.overview(); same([o.open_deals, o.open_amount, o.closing_this_month], [4, 3900.5, 1]);
  same(board.trend.slice(-1), [{ month, won: 2, amount: 500, contacts: 0 }]);
});
test('"Mine" counts only my new contacts', () => {
  const { crm } = fresh(); const sam = crm.addUser({ name: 'Sam' });
  crm.create('contacts', { first_name: 'A' }); crm.create('contacts', { first_name: 'B', owner_id: sam });
  same([crm.dashboard().new_contacts, crm.dashboard({ owner_id: 'me' }).new_contacts], [2, 1]);
});
test('days and months follow the clock on this Mac, not UTC', () => {
  // 1 March 01:30 in Dubai is still 28 February in UTC.
  at('2026-02-28T21:30:00.000Z', () => {
    const { crm, tool } = fresh();
    crm.create('deals', { name: 'W', amount: 70, stage_id: stage(crm, 'Won') });
    const board = crm.dashboard();
    same(board.won_month, { count: 1, amount: 70 }); same(board.trend.slice(-1)[0].month + ':' + board.trend.slice(-1)[0].amount, '2026-03:70');
    const d = JSON.parse(tool('crm_create_deal', { name: 'T', close_date: 'today' }).text).deal; eq(d.close_date, '2026-03-01');
    eq(crm.overview().closing_this_month, 1); eq(crm.list('deals', { filters: [{ field: 'close_date', op: 'in_next_days', value: [0] }] }).total, 1);
    eq(crm.list('deals', { filters: [{ field: 'created_at', op: 'after', value: ['2026-02-28'] }] }).total, 2);
  });
});

// ---------------------------------------------------------------- search and filters
test('search treats % and _ as plain characters', () => {
  const { crm } = fresh();
  crm.create('contacts', { first_name: 'J', email: 'john_doe@x.test' }); crm.create('contacts', { first_name: 'K', email: 'johnxdoe@x.test' });
  crm.create('companies', { name: '100% Natural' }); crm.create('companies', { name: '100 Natural' }); crm.create('companies', { name: 'back\\slash' });
  same(names(crm.list('contacts', { query: 'john_doe' })), ['J']); same(names(crm.list('companies', { query: '100%' })), ['100% Natural']); same(names(crm.list('companies', { query: '%' })), ['100% Natural']); same(names(crm.list('companies', { query: '\\' })), ['back\\slash']);
  same(names(crm.list('contacts', { filters: [{ field: 'email', op: 'contains', value: ['n_d'] }] })), ['J']); same(names(crm.list('contacts', { filters: [{ field: 'email', op: 'not_contains', value: ['n_d'] }] })), ['K']);
});
test('search ignores upper and lower case outside English too', () => {
  const { crm } = fresh();
  crm.create('contacts', { first_name: 'Álvaro', last_name: 'Ömer' }); crm.create('companies', { name: 'ÉCOLE' }); crm.create('contacts', { first_name: 'محمد' });
  eq(crm.list('contacts', { query: 'álv' }).total, 1); eq(crm.list('contacts', { query: 'ömer' }).total, 1); eq(crm.list('companies', { query: 'école' }).total, 1); eq(crm.list('contacts', { query: 'محم' }).total, 1);
  eq(crm.findCompany('école').name, 'ÉCOLE');
});
test('SQL in names, filters, sorts and keys is only text', () => {
  const { crm, tool } = fresh();
  const evil = "x'); drop table contacts; --"; crm.create('contacts', { first_name: evil }); crm.create('companies', { name: '" or 1=1 --' });
  eq(crm.list('contacts', { query: evil }).total, 1); eq(crm.list('contacts', { query: "' or '1'='1" }).total, 0);
  crm.list('contacts', { sort: { key: "id; drop table contacts", direction: "asc; drop" }, filters: [{ field: "email') or 1=1 --", op: 'is', value: ['x'] }], limit: "1; drop table contacts", owner_id: "' or 1=1" });
  tool('crm_search', { query: "%' or 1=1 --" }); crm.saveProperty({ object: 'contacts', label: "a') --", type: 'text' });
  crm.list('contacts', { filters: [{ field: crm.fieldsOf('contacts').pop().key, op: 'contains', value: ["'"] }] });
  eq(crm.list('contacts').total, 1);
});
test('custom fields: every type saves, filters and survives undo', () => {
  const { crm } = fresh();
  for (const [label, type, options] of [['Score', 'number'], ['Budget', 'money'], ['VIP', 'checkbox'], ['Tier', 'select', ['Gold', 'Silver']], ['Renewal', 'date'], ['ملاحظة', 'text']]) crm.saveProperty({ object: 'contacts', label, type, options });
  const key = (label) => crm.fieldsOf('contacts').find((f) => f.label === label).key;
  const p = crm.create('contacts', { first_name: 'A', [key('Score')]: '5', [key('Budget')]: 'KWD 1,250.125', [key('VIP')]: 'Yes', [key('Tier')]: 'gold', [key('Renewal')]: '2026-05-01', [key('ملاحظة')]: 'مرحبا' });
  same([p[key('Score')], p[key('Budget')], p[key('VIP')], p[key('Tier')], p[key('Renewal')], p[key('ملاحظة')]], [5, 1250.125, 1, 'Gold', '2026-05-01', 'مرحبا']);
  const n = (field, op, value) => crm.list('contacts', { filters: [{ field: key(field), op, value: [value] }] }).total;
  same([n('Score', 'is', '5'), n('Score', 'gt', '4'), n('VIP', 'is', true), n('Tier', 'is', 'Gold')], [1, 1, 1, 1]);
  crm.update('contacts', p.id, { [key('Score')]: 9 }); crm.undo(lastBatch(crm, 'contact', p.id)); eq(crm.get('contacts', p.id)[key('Score')], 5);
  crm.update('contacts', p.id, { [key('VIP')]: 'no' }); eq(crm.get('contacts', p.id)[key('VIP')], 0);
});

// ---------------------------------------------------------------- CSV
const load = (crm, object, text, options) => { const preview = crm.importPreview(object, text); return { ...crm.importRun(object, text, preview.mapping, options), preview }; };
test('CSV: a raw LinkedIn Connections file imports, and a second import doubles nobody', () => {
  const { crm } = fresh();
  const file = 'Notes:\n"Some addresses are missing, on purpose."\n\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nAnn,Lee,https://www.linkedin.com/in/ann-lee,,Acme,CEO,01 Jan 2026\nBo,Ray,https://www.linkedin.com/in/bo-ray,bo@x.test,Acme,CTO,02 Jan 2026\n';
  const first = load(crm, 'contacts', file);
  same([first.created, first.failed_count, first.companies_added], [2, 0, 1]);
  same(first.preview.mapping, ['first_name', 'last_name', 'linkedin', 'email', 'company_name', 'job_title', null]);
  const again = load(crm, 'contacts', file.replace('in/ann-lee', 'in/Ann-Lee/'));
  same([again.created, again.skipped + again.updated], [0, 2]);
  const twice = load(crm, 'contacts', 'First Name,URL\nCy,linkedin.com/in/cy\nCy,https://www.linkedin.com/in/cy/\n');
  eq(twice.created, 1);
  same(crm.list('contacts').rows.map((row) => row.lifecycle_stage), ['none', 'none', 'none']);
});
test('people with the same first name follow their last name, and a space in front changes nothing', () => {
  const { crm } = fresh();
  for (const [first_name, last_name] of [['Omar', 'Zed'], ['omar', 'Adel'], ['Ziad', 'Ali'], ['Ava', 'Noon']]) crm.create('contacts', { first_name, last_name });
  const order = (key, direction) => crm.list('contacts', { sort: { key, direction } }).rows.map((row) => row.first_name.trim() + ' ' + row.last_name);
  same(order('first_name', 'asc'), ['Ava Noon', 'omar Adel', 'Omar Zed', 'Ziad Ali']);
  same(order('last_name', 'asc'), ['omar Adel', 'Ziad Ali', 'Ava Noon', 'Omar Zed']);
});
test('CSV: BOM, quotes, commas, line breaks, semicolons, tabs, Arabic', () => {
  const { crm } = fresh();
  const r = load(crm, 'contacts', '\uFEFFFirst Name,Last Name,Email,Company,City\r\n"Ann ""AJ""","Lee, Jr",ann@x.test,"Acme, Inc","Line 1\nLine 2"\r\nمحمد,العلي,m@x.test,شركة النور,دبي\r\n\r\n');
  same([r.created, r.failed_count, r.companies_added], [2, 0, 2]);
  const ann = crm.list('contacts', { query: 'ann@x.test' }).rows[0]; same([ann.first_name, ann.last_name, ann.company_name, ann.city], ['Ann "AJ"', 'Lee, Jr', 'Acme, Inc', 'Line 1\nLine 2']);
  eq(crm.list('contacts', { query: 'محمد' }).rows[0].company_name, 'شركة النور');
  eq(load(crm, 'deals', 'Deal name;Amount;Close date\nBig one;1.234,56;2026-12-01\n').created, 1); eq(crm.list('deals').rows[0].amount, 1234.56);
  eq(load(crm, 'companies', 'Name\tWebsite\nTabby\ttabby.ai\n').created, 1);
});
test('CSV: two columns with the same heading fill one field once', () => {
  const { crm } = fresh();
  const r = load(crm, 'contacts', 'Email,Email,First name\na@x.test,b@x.test,Ann\n');
  same(r.preview.mapping, ['email', null, 'first_name']); eq(crm.list('contacts').rows[0].email, 'a@x.test');
});
test('CSV: what is exported comes back the same', () => {
  const { crm } = fresh();
  crm.saveProperty({ object: 'contacts', label: 'VIP', type: 'checkbox' }); const vip = crm.fieldsOf('contacts').pop().key;
  crm.create('contacts', { first_name: '=SUM(A1)', last_name: '-dash', phone: '+971 50 123 4567', email: 'a@x.test', job_title: '@home', city: "'quoted", [vip]: true });
  const file = crm.exportCsv('contacts').text; assert.ok(!/(^|,)[=+@]/m.test(file), 'formula guard');
  const two = fresh().crm; two.saveProperty({ object: 'contacts', label: 'VIP', type: 'checkbox' });
  eq(load(two, 'contacts', file).created, 1);
  const row = two.list('contacts').rows[0]; same([row.first_name, row.last_name, row.phone, row.job_title, row.city, row[two.fieldsOf('contacts').pop().key]], ['=SUM(A1)', '-dash', '+971 50 123 4567', '@home', "'quoted", 1]);
});
test('CSV: every failed row is counted, and leaves nothing behind', () => {
  const { crm } = fresh();
  const rows = Array.from({ length: 60 }, (_, i) => 'P' + i + ',not-an-email,Ghost ' + i).join('\n');
  const r = load(crm, 'contacts', 'First name,Email,Company\n' + rows + '\nGood,g@x.test,Real\n');
  same([r.created, r.skipped, r.failed_count, r.failed.length, r.companies_added], [1, 0, 60, 50, 1]);
  same(names(crm.list('companies')), ['Real']);
  crm.undo(r.batch); eq(crm.list('contacts').total + crm.list('companies').total, 0);
});
test('CSV: 5,000 rows import, search, count and undo in seconds; 20,001 are refused', () => {
  const { crm } = fresh();
  const line = (i) => `First${i},Last${i},p${i}@x.test,Company ${i % 500},+97150${String(1000000 + i)}`;
  const text = 'First name,Last name,Email,Company,Phone\n' + Array.from({ length: 5000 }, (_, i) => line(i)).join('\n');
  const cpu = process.cpuUsage(); const r = load(crm, 'contacts', text); const took = Math.round(process.cpuUsage(cpu).user / 1000);
  same([r.created, r.companies_added, r.failed_count], [5000, 500, 0]);
  const q = Date.now(); eq(crm.list('contacts', { query: 'last4999' }).total, 1); eq(crm.duplicates('contacts').length, 0); console.log('     import ' + took + ' ms of work, search and duplicates ' + (Date.now() - q) + ' ms');
  assert.ok(took < 12000, 'took ' + took);
  crm.undo(r.batch); eq(crm.list('contacts').total, 0);
  assert.throws(() => crm.importPreview('contacts', text + '\n' + Array.from({ length: 15001 }, (_, i) => line(5000 + i)).join('\n')), /20,000 rows/);
});
test('duplicates are found among more than 2,000 people', () => {
  const { crm, db } = fresh();
  const put = db.prepare("insert into contacts (id, first_name, last_name, created_at, updated_at) values (?, ?, ?, ?, ?)"); db.exec('begin');
  for (let i = 0; i < 2500; i += 1) put.run('c' + i, i < 2 ? 'Twin' : 'P' + i, 'X', '2026-01-01', '2026-01-01T00:00:' + String(i).padStart(5, '0')); db.exec('commit');
  same(crm.duplicates('contacts').map((g) => g.records.length), [2]);
});

// ---------------------------------------------------------------- Spark's tools
test('a tool call that fails changes nothing', () => {
  const { crm, tool } = fresh();
  eq(tool('crm_create_deal', { name: 'D', company: 'NewCo', contacts: ['nobody@x.test'] }).ok, false); eq(tool('crm_create_contact', { first_name: 'A', email: 'bad', company: 'OtherCo' }).ok, false);
  same([crm.list('deals').total, crm.list('companies').total], [0, 0]);
});
test('one tool call is one undo', () => {
  const { crm, tool } = fresh();
  const made = JSON.parse(tool('crm_create_contact', { first_name: 'A', company: 'NewCo', note: 'Met at the fair' }).text).contact;
  eq(new Set(crm.history('contact', made.id).map((c) => c.batch)).size, 1);
  crm.undo(lastBatch(crm, 'contact', made.id)); same([crm.list('contacts').total, crm.list('companies').total], [0, 0]);
});
test('a read-only app can not change anything', () => {
  const { crm, tools } = fresh();
  for (const tool of tools.definitions.filter((t) => !t.readOnly)) eq(tools.call(tool.name, { name: 'X', first_name: 'X' }, { access: 'read' }).ok, false, tool.name);
  eq(crm.list('contacts').total + crm.list('companies').total + crm.list('deals').total, 0);
});

// ---------------------------------------------------------------- the file itself
const version4 = (folder) => {
  // Built from the real migrations: the first four, as 1.2 round 3 left the file.
  const source = fs.readFileSync(path.join(root, 'db.cjs'), 'utf8'); const list = Function('return ' + source.slice(source.indexOf('['), source.indexOf('\n];') + 2))();
  const db = new DatabaseSync(path.join(folder, 'crm.sqlite')); db.exec('pragma journal_mode = wal; create table meta (key text primary key, value text)');
  for (const sql of list.slice(0, 4)) db.exec(sql);
  db.exec("insert into meta values ('schema', '4'); insert into companies (id, name, size, created_at, updated_at) values ('co', 'Acme', '1000+', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'); insert into contacts (id, first_name, company_id, created_at, updated_at) values ('p', 'Ann', 'co', '2026-01-01', '2026-01-01')");
  db.exec(`insert into changes (batch, record_type, record_id, field, before, after, source, at) values ('b1', 'company', 'co', 'size', '"51-200"', '"1000+"', 'you', '2026-01-02'); insert into views (id, object, name, filters) values ('v', 'companies', 'Big', '{"list":[{"field":"size","op":"is","value":["1000+"]}],"match":"all"}')`);
  db.close();
};
test('upgrade from version 4 to 5 keeps the data, the history, saved views, and a copy from before', () => {
  const folder = temp(); version4(folder);
  const db = open(folder); const crm = createCrm(db);
  eq(db.prepare("select value from meta where key = 'schema'").get().value, '5'); eq(crm.get('companies', 'co').size, '1001-5000'); eq(crm.get('contacts', 'p').company_name, 'Acme');
  eq(crm.list('companies', crm.views('companies')[0]).total, 1, 'saved view'); crm.undo('b1'); eq(crm.get('companies', 'co').size, '51-200');
  crm.update('companies', 'co', { linkedin: 'acme', founded: 1999 }); eq(crm.get('companies', 'co').linkedin, 'https://www.linkedin.com/company/acme');
  const copy = new DatabaseSync(path.join(folder, 'Backups', 'Prodi CRM before upgrade 4 to 5.sqlite'), { readOnly: true }); eq(copy.prepare('select size from companies').get().size, '1000+'); copy.close();
  db.close(); const again = open(folder); eq(createCrm(again).list('companies').total, 1); eq(again.prepare('select count(*) as n from pipelines').get().n, 1); again.close();
});
test('closing leaves one clean file', () => {
  const folder = temp(); const db = open(folder); const crm = createCrm(db); crm.create('companies', { name: 'A' }); db.close();
  same(fs.readdirSync(folder), ['crm.sqlite']);
});
test('a file that is not a database is refused and left as it was', () => {
  const folder = temp(); const file = path.join(folder, 'crm.sqlite'); fs.writeFileSync(file, 'this is not a database, but it could be someone\'s data'.repeat(200)); const before = fs.readFileSync(file);
  assert.throws(() => open(folder)); assert.ok(before.equals(fs.readFileSync(file)));
});
test('a page asking a CRM that could not open gets a plain sentence', async () => {
  const folder = temp(); fs.writeFileSync(path.join(folder, 'crm.sqlite'), 'broken'.repeat(500));
  const handlers = {}; let thrown = null;
  try { require(path.join(root, 'register.cjs')).registerCrm({ ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, getWindow: () => null, userData: folder }); } catch (error) { thrown = error; }
  assert.ok(thrown, 'main still hears about it'); assert.ok(handlers['crm:call'], 'a handler is there');
  const a = await handlers['crm:call']({}, 'state'); eq(a.ok, false); assert.match(a.error, /could not be opened/); const b = await handlers['crm:tool']({}, 'crm_search', { query: 'a' }); eq(b.ok, false); assert.match(b.text, /could not be opened/);
});
test('a file another program is writing to is waited for', async () => {
  const folder = temp(); open(folder).close();
  const child = spawn(process.execPath, ['-e', `const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(${JSON.stringify(path.join(folder, 'crm.sqlite'))});d.exec('begin immediate');console.log('locked');setTimeout(()=>{d.exec('commit');d.close()},1200)`], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  const db = open(folder); const crm = createCrm(db); crm.create('companies', { name: 'Waited' }); eq(crm.list('companies').total, 1); db.close();
});

(async () => {
  let bad = 0; const only = process.argv[2];
  for (const [name, run] of tests) { if (only && !name.includes(only)) continue; try { await run(); console.log('ok   ' + name); } catch (error) { bad += 1; console.log('FAIL ' + name + '\n     ' + String(process.env.STACK ? error.stack : error.message).split('\n').slice(0, 14).join('\n     ')); } }
  console.log(bad ? 'FAILED ' + bad + ' of ' + tests.length : 'ALL OK'); process.exitCode = bad ? 1 : 0;
})();
