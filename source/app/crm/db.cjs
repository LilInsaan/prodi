// The CRM database: one SQLite file, crm.sqlite, in Prodi's data folder. Schema changes are numbered migrations, applied once.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const migrations = [
  `
  create table users (id text primary key, name text not null, email text, role text not null default 'member', created_at text not null);
  create table companies (
    id text primary key, name text not null, domain text, industry text, size text, phone text, city text, country text,
    description text, lifecycle_stage text, owner_id text, props text not null default '{}',
    created_at text not null, updated_at text not null, created_by text, last_activity_at text, archived_at text);
  create table contacts (
    id text primary key, first_name text, last_name text, email text, phone text, job_title text, company_id text,
    lifecycle_stage text, lead_status text, source text, city text, country text, linkedin text, owner_id text,
    props text not null default '{}', created_at text not null, updated_at text not null, created_by text,
    last_activity_at text, archived_at text);
  create table pipelines (id text primary key, name text not null, position integer not null default 0);
  create table stages (id text primary key, pipeline_id text not null, name text not null, position integer not null,
    probability integer not null default 0, kind text not null default 'open');
  create table deals (
    id text primary key, name text not null, amount real, currency text not null default 'USD', pipeline_id text,
    stage_id text, close_date text, company_id text, owner_id text, priority text, props text not null default '{}',
    created_at text not null, updated_at text not null, created_by text, stage_changed_at text, closed_at text,
    last_activity_at text, archived_at text);
  create table associations (id text primary key, a_type text not null, a_id text not null, b_type text not null,
    b_id text not null, label text, created_at text not null, unique (a_type, a_id, b_type, b_id));
  create table activities (
    id text primary key, type text not null, subject text, body text, occurred_at text, due_at text, done_at text,
    outcome text, direction text, duration_min integer, owner_id text, created_by text, source text not null default 'you',
    created_at text not null, updated_at text not null);
  create table activity_links (activity_id text not null, record_type text not null, record_id text not null,
    primary key (activity_id, record_type, record_id));
  create table changes (
    id integer primary key autoincrement, batch text not null, record_type text not null, record_id text not null,
    field text not null, before text, after text, actor text, source text not null, at text not null, undone integer not null default 0);
  create table links (
    id text primary key, record_type text not null, record_id text not null, system text not null, external_id text not null,
    title text, url text, status text, status_color text, due_at text, synced_at text, created_at text not null,
    unique (record_type, record_id, system, external_id));
  create table properties (
    id text primary key, object text not null, key text not null, label text not null, type text not null,
    options text not null default '[]', position integer not null default 0, created_at text not null, unique (object, key));
  create table views (id text primary key, object text not null, name text not null, filters text not null default '[]',
    sort text, position integer not null default 0);
  create table settings (key text primary key, value text);
  create index contacts_company on contacts(company_id);
  create index contacts_email on contacts(email);
  create index deals_stage on deals(stage_id);
  create index links_record on links(record_type, record_id);
  create index activity_links_record on activity_links(record_type, record_id);
  create index changes_record on changes(record_type, record_id);
  `,
  // 1.2: columns on saved views, pinned notes, a monthly quota per teammate.
  `
  alter table views add column columns text;
  alter table activities add column pinned integer not null default 0;
  alter table users add column quota real;
  create index deals_closed on deals(closed_at);
  create index activities_type on activities(type, occurred_at);
  `,
  // 1.3: who a person is (friend, mentor, investor...) and where exactly you met them.
  `
  alter table contacts add column relationship text;
  alter table contacts add column met_detail text;
  `,
  // 1.3: a photo for a person or a company, kept small (a square JPEG as a data address).
  `
  alter table contacts add column photo text;
  alter table companies add column photo text;
  `,
  // 1.2 round 4: a real company profile (type, email, address, LinkedIn, X, Instagram, Facebook, revenue, founded year, funding
  // stage). Employees is the existing size column with finer ranges: "1000+" becomes "1001-5000", in the records and in the
  // field history, so Undo still lands on a value the list knows. Nothing is dropped or rewritten otherwise.
  `
  alter table companies add column company_type text;
  alter table companies add column email text;
  alter table companies add column address text;
  alter table companies add column linkedin text;
  alter table companies add column x_url text;
  alter table companies add column instagram text;
  alter table companies add column facebook text;
  alter table companies add column revenue text;
  alter table companies add column founded integer;
  alter table companies add column funding_stage text;
  update companies set size = '1001-5000' where size = '1000+';
  update changes set before = '"1001-5000"' where record_type = 'company' and field = 'size' and before = '"1000+"';
  update changes set after = '"1001-5000"' where record_type = 'company' and field = 'size' and after = '"1000+"';
  create index companies_domain on companies(domain);
  `,
];

function id() {
  return crypto.randomUUID();
}
function now() {
  return new Date().toISOString();
}

function open(folder) {
  fs.mkdirSync(folder, { recursive: true });
  // The wait is for another program (a backup, a file viewer) that holds the file for a moment.
  const db = new DatabaseSync(path.join(folder, 'crm.sqlite'), { timeout: 5000 });
  try {
    return prepare(db, folder);
  } catch (error) {
    try { db.close(); } catch {}
    throw error;
  }
}

function prepare(db, folderOf) {
  db.exec('pragma journal_mode = wal; pragma foreign_keys = on;');
  db.exec('create table if not exists meta (key text primary key, value text)');
  const row = db.prepare("select value from meta where key = 'schema'").get();
  let version = row ? Number(row.value) : 0;
  // A copy of the data before an upgrade changes it, next to the daily backups. Skipped for a brand new file.
  if (version > 0 && version < migrations.length) {
    try {
      const folder = path.join(folderOf, 'Backups');
      fs.mkdirSync(folder, { recursive: true });
      const file = path.join(folder, 'Prodi CRM before upgrade ' + version + ' to ' + migrations.length + '.sqlite');
      if (!fs.existsSync(file)) db.exec("vacuum into '" + file.replace(/'/g, "''") + "'");
    } catch (error) {
      console.error('CRM backup before upgrade failed', error && error.message);
    }
  }
  while (version < migrations.length) {
    db.exec('begin immediate');
    try {
      db.exec(migrations[version]);
      version += 1;
      db.prepare("insert into meta (key, value) values ('schema', ?) on conflict(key) do update set value = excluded.value").run(String(version));
      db.exec('commit');
    } catch (error) {
      db.exec('rollback');
      throw error;
    }
  }
  // Looking a company or a deal up by name, whatever its case: without these an import of 5,000 rows takes a minute.
  db.exec('create index if not exists companies_name on companies(lower(name)); create index if not exists deals_name on deals(lower(name))');
  seed(db);
  return db;
}

// First run: the person, and one sales pipeline they can rename or rebuild in Settings.
function seed(db) {
  const pipelines = db.prepare('select count(*) as n from pipelines').get().n;
  if (!pipelines) {
    const pipelineId = id();
    db.prepare('insert into pipelines (id, name, position) values (?, ?, 0)').run(pipelineId, 'Sales');
    const stages = [
      ['Qualified', 10, 'open'],
      ['Demo booked', 25, 'open'],
      ['Proposal sent', 50, 'open'],
      ['Negotiation', 75, 'open'],
      ['Won', 100, 'won'],
      ['Lost', 0, 'lost'],
    ];
    const insert = db.prepare('insert into stages (id, pipeline_id, name, position, probability, kind) values (?, ?, ?, ?, ?, ?)');
    stages.forEach(([name, probability, kind], index) => insert.run(id(), pipelineId, name, index, probability, kind));
  }
}

module.exports = { open, id, now };
