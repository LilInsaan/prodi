// Permissions, as decided in ARCHITECTURE.md section 4. One Access object per request caches roles, Teams, grants and levels.
'use strict';
const { loadRow } = require('../../shared/rows.cjs');

const LEVELS = { none: 0, view: 1, comment: 2, edit: 3, full: 4 };
const LEVEL_NAMES = ['none', 'view', 'comment', 'edit', 'full'];

class Access {
  constructor(db, userId) {
    this.db = db;
    this.userId = userId;
    this.roles = new Map();
    this.teams = new Map();
    this.memo = new Map();
  }

  role(orgId, userId = this.userId) {
    const key = `${orgId}:${userId}`;
    if (!this.roles.has(key)) {
      const row = this.db.prepare('select role from members where org_id = ? and user_id = ? and removed_at is null').get(orgId, userId);
      this.roles.set(key, row ? row.role : null);
    }
    return this.roles.get(key);
  }

  teamsOf(orgId, userId = this.userId) {
    const key = `${orgId}:${userId}`;
    if (!this.teams.has(key)) {
      const rows = this.db.prepare('select t.id from team_members tm join teams t on t.id = tm.team_id where tm.user_id = ? and t.org_id = ? and t.deleted_at is null').all(userId, orgId);
      this.teams.set(key, rows.map((r) => r.id));
    }
    return this.teams.get(key);
  }

  // The chain of permission objects from the most specific up to the Space, for an anchor (space, folder, list, task, page).
  chain(type, id) {
    const out = [];
    const seen = new Set();
    let current = { type, row: loadRow(this.db, type, id) };
    while (current && current.row && !seen.has(current.row.id)) {
      seen.add(current.row.id);
      out.push(current);
      const r = current.row;
      if (current.type === 'task') current = r.parent_id ? { type: 'task', row: loadRow(this.db, 'task', r.parent_id) } : r.list_id ? { type: 'list', row: loadRow(this.db, 'list', r.list_id) } : { type: 'space', row: loadRow(this.db, 'space', r.space_id) };
      else if (current.type === 'page') current = r.list_id ? { type: 'list', row: loadRow(this.db, 'list', r.list_id) } : r.folder_id ? { type: 'folder', row: loadRow(this.db, 'folder', r.folder_id) } : { type: 'space', row: loadRow(this.db, 'space', r.space_id) };
      else if (current.type === 'list') current = r.folder_id ? { type: 'folder', row: loadRow(this.db, 'folder', r.folder_id) } : { type: 'space', row: loadRow(this.db, 'space', r.space_id) };
      else if (current.type === 'folder') current = { type: 'space', row: loadRow(this.db, 'space', r.space_id) };
      else current = null;
    }
    return out;
  }

  // Effective level of a user on an anchor.
  level(type, id, userId = this.userId) {
    const key = `${userId}:${type}:${id}`;
    if (this.memo.has(key)) return this.memo.get(key);
    const chain = this.chain(type, id);
    let result = 0;
    if (chain.length && chain[chain.length - 1].type === 'space') {
      const orgId = chain[0].row.org_id;
      const role = this.role(orgId, userId);
      if (role === 'owner' || role === 'admin') result = LEVELS.full;
      else if (role) result = this.walk(chain, orgId, role, userId);
    }
    this.memo.set(key, result);
    return result;
  }

  walk(chain, orgId, role, userId) {
    const teams = this.teamsOf(orgId, userId);
    for (const { type, row } of chain) {
      if (row.created_by === userId && role !== 'guest') return LEVELS.full;
      if (type === 'space' && role === 'guest') return LEVELS.none; // never a whole Space, also one given before they were a guest or to their Team
      const own = this.db.prepare("select level from grants where subject_type = 'user' and subject_id = ? and object_type = ? and object_id = ?").get(userId, type, row.id);
      if (own) return LEVELS[own.level] || 0;
      if (teams.length) {
        const rows = this.db.prepare(`select level from grants where subject_type = 'team' and object_type = ? and object_id = ? and subject_id in (${teams.map(() => '?').join(',')})`).all(type, row.id, ...teams);
        if (rows.length) return Math.max(...rows.map((r) => LEVELS[r.level] || 0));
      }
      if (row.private) return LEVELS.none;
    }
    return role === 'guest' ? LEVELS.none : LEVELS.full;
  }

  // Where an entity row's permissions come from: the anchor object.
  anchorOf(entity, row) {
    if (!row) return null;
    switch (entity) {
      case 'space': case 'folder': case 'list': case 'task': case 'page': return { type: entity, id: row.id };
      case 'checklist_item': case 'assignment': case 'watcher': return { type: 'task', id: row.task_id };
      case 'comment': return { type: row.target_type, id: row.target_id };
      case 'attachment': {
        if (row.target_type !== 'comment') return { type: row.target_type, id: row.target_id };
        const comment = loadRow(this.db, 'comment', row.target_id);
        return comment ? { type: comment.target_type, id: comment.target_id } : null;
      }
      default: return null;
    }
  }

  canRead(entity, row) {
    if (entity === 'pref') return row.created_by === this.userId;
    const anchor = this.anchorOf(entity, row);
    return Boolean(anchor) && this.level(anchor.type, anchor.id) >= LEVELS.view;
  }

  // Whether a user is in a Team (for assigned comments to a Team).
  inTeam(orgId, teamId, userId = this.userId) {
    return this.teamsOf(orgId, userId).includes(teamId);
  }
}

module.exports = { Access, LEVELS, LEVEL_NAMES };
