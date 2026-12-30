// The server database: one SQLite file in WAL mode. Schema changes are numbered migrations applied once, in order.
'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { entityTablesSql } = require('../../shared/registry.cjs');

const migrations = [
  () => `
  create table users (id text primary key, email text not null unique, name text not null, password_hash text,
    instance_admin integer not null default 0, created_at text not null, disabled_at text);
  create table sessions (id text primary key, user_id text not null, token_hash text not null unique, device text,
    created_at text not null, last_seen_at text not null, expires_at text not null, revoked_at text);
  create index sessions_user on sessions(user_id);
  create table magic_links (token_hash text primary key, email text not null, expires_at text not null, used_at text);
  create table orgs (id text primary key, name text not null, personal integer not null default 0, created_by text not null,
    created_at text not null, access_epoch integer not null default 0);
  create table members (org_id text not null, user_id text not null, role text not null, joined_at text not null, removed_at text,
    primary key (org_id, user_id));
  create index members_user on members(user_id);
  create table teams (id text primary key, org_id text not null, name text not null, created_at text not null, deleted_at text);
  create table team_members (team_id text not null, user_id text not null, primary key (team_id, user_id));
  create table invites (id text primary key, org_id text not null, email text not null, role text not null, token_hash text not null unique,
    invited_by text not null, created_at text not null, expires_at text not null, accepted_at text, revoked_at text);
  create table grants (org_id text not null, subject_type text not null, subject_id text not null, object_type text not null,
    object_id text not null, level text not null, granted_by text not null, created_at text not null,
    primary key (subject_type, subject_id, object_type, object_id));
  create index grants_object on grants(object_type, object_id);
  create table mentions (id text primary key, org_id text not null, source_type text not null, source_id text not null,
    target_type text not null, target_id text not null, created_at text not null, unique (source_type, source_id, target_type, target_id));
  create table notifications (id text primary key, user_id text not null, org_id text not null, kind text not null,
    entity_type text not null, entity_id text not null, actor_id text, data text not null default '{}', created_at text not null, read_at text);
  create index notifications_user on notifications(user_id, read_at, created_at);
  create table activity (id integer primary key autoincrement, seq integer, org_id text not null, space_id text, entity_type text not null,
    entity_id text not null, anchor_type text, anchor_id text, actor_id text, verb text not null, data text not null default '{}', at text not null);
  create index activity_anchor on activity(anchor_type, anchor_id, id);
  create table ops (seq integer primary key autoincrement, id text not null unique, org_id text not null, space_id text, entity text not null,
    entity_id text not null, anchor_type text, anchor_id text, actor_id text not null, client_id text, hlc text not null, kind text not null,
    data text not null, received_at text not null);
  create index ops_org on ops(org_id, seq);
  ${entityTablesSql()}
  `,
  // 2: the attachment file store. One row per unique file per organisation; the bytes live under DATA_DIR/blobs.
  () => `
  create table blobs (org_id text not null, sha256 text not null, size integer not null, created_at text not null,
    last_ref_at text not null, primary key (org_id, sha256));
  create index blobs_ref on blobs(last_ref_at);
  create index attachments_sha on attachments(org_id, sha256);
  `,
  // 3: mail queue and password reset tokens. The outbox keeps a message body only until it is sent or has failed for good.
  () => `
  create table outbox (id text primary key, org_id text, kind text not null, ref_id text, to_addr text not null, subject text not null,
    body_text text not null default '', body_html text not null default '', status text not null, attempts integer not null default 0,
    next_attempt_at text not null, last_error text, created_at text not null, sent_at text);
  create index outbox_due on outbox(status, next_attempt_at);
  create index outbox_org on outbox(org_id, created_at);
  create table password_resets (token_hash text primary key, user_id text not null, created_at text not null, expires_at text not null, used_at text);
  create index password_resets_user on password_resets(user_id);
  `
];
// The hardening work (audit log, retention) adds its migrations after the ones above, so the numbering stays one list.
migrations.push(...require('./serversec-migrations.cjs'));

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // Owner-only files: create the database empty with 0600 before SQLite opens it (SQLite gives its -wal and -shm files the same mode),
  // and tighten one an older version made with the process umask.
  if (file !== ':memory:') { fs.closeSync(fs.openSync(file, 'a', 0o600)); try { fs.chmodSync(file, 0o600); } catch { /* not ours to change */ } }
  const db = new DatabaseSync(file);
  db.exec('pragma journal_mode = wal; pragma busy_timeout = 5000;');
  db.exec('create table if not exists schema_version (version integer not null)');
  const row = db.prepare('select version from schema_version').get();
  let version = row ? row.version : 0;
  if (!row) db.prepare('insert into schema_version (version) values (0)').run();
  while (version < migrations.length) {
    db.exec('begin');
    try {
      db.exec(migrations[version]());
      version += 1;
      db.prepare('update schema_version set version = ?').run(version);
      db.exec('commit');
    } catch (error) {
      db.exec('rollback');
      throw error;
    }
  }
  return db;
}

module.exports = { open };
