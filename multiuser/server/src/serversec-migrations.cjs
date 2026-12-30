// Schema changes added by the server hardening work. db.cjs appends these after its own list, so their numbers follow whatever
// migrations db.cjs holds (db.cjs holds 1 to 3, so these are 4 and 5).
'use strict';

module.exports = [
  // 4: the audit log of security events. Rows hold ids, an address and short non-secret details; never tokens or passwords.
  () => `
  create table audit_log (id integer primary key autoincrement, at text not null, actor_id text, ip text, event text not null,
    org_id text, target_type text, target_id text, outcome text not null default 'ok', detail text not null default '{}');
  create index audit_at on audit_log(at);
  create index audit_org on audit_log(org_id, id);
  create index audit_actor on audit_log(actor_id, id);
  create index audit_event on audit_log(event, id);
  `,
  // 5: retention. `ops_floor` is the highest op seq deleted by compaction (a pull cursor below it needs a fresh snapshot);
  // the indexes let the retention job find old rows without scanning.
  () => `
  alter table orgs add column ops_floor integer not null default 0;
  create index ops_received on ops(received_at);
  create index activity_at on activity(at);
  create index notifications_created on notifications(created_at);
  `
];
