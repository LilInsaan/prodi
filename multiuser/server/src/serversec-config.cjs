// Settings for the hardening features (audit, caps, retention, sockets, CORS, password hashing), with safe defaults.
// `fromEnv(env)` reads the environment (used by index.cjs); `resolve(config)` fills defaults for anything not given (used by createApp).
// A value of 0 for a cap or a retention means "off" (no cap, keep forever), except where noted.
'use strict';

const DEFAULTS = {
  auditRetentionDays: 365,
  maxSocketsPerUser: 10,
  scryptConcurrency: 2,
  scryptQueue: 200,
  allowedOrigins: [],
  limits: {
    maxOrgsPerUser: 20,        // organisations one person created (their personal one does not count)
    maxMembersPerOrg: 500,     // active members of one organisation
    maxSpacesPerOrg: 200,
    maxRowsPerOrg: 500000,     // rows over all entity tables, deleted rows included
    opsPerMinute: 6000         // ops one person may push per minute (a push of 500 counts 500)
  },
  retention: {
    opsDays: 90,               // an offline device older than this does a full resync (never loses data)
    activityDays: 365,
    notificationDays: 90,
    intervalMs: 6 * 3600 * 1000
  }
};

const positive = (value, fallback) => (value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : fallback);

// Origins only: scheme, host and optional port. "*" and "null" are refused so the list can never become a wildcard.
function parseOrigins(text) {
  const out = [];
  for (const raw of String(text || '').split(',')) {
    const item = raw.trim();
    if (!item || item === '*' || item === 'null') continue;
    try {
      const u = new URL(item);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
      out.push(u.origin);
    } catch { /* not a URL: ignored */ }
  }
  return [...new Set(out)];
}

function fromEnv(env = process.env) {
  const d = DEFAULTS;
  return {
    auditRetentionDays: positive(env.AUDIT_RETENTION_DAYS, d.auditRetentionDays),
    maxSocketsPerUser: positive(env.MAX_SOCKETS_PER_USER, d.maxSocketsPerUser),
    scryptConcurrency: Math.max(1, positive(env.SCRYPT_CONCURRENCY, d.scryptConcurrency)),
    scryptQueue: positive(env.SCRYPT_QUEUE, d.scryptQueue),
    allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
    limits: {
      maxOrgsPerUser: positive(env.MAX_ORGS_PER_USER, d.limits.maxOrgsPerUser),
      maxMembersPerOrg: positive(env.MAX_MEMBERS_PER_ORG, d.limits.maxMembersPerOrg),
      maxSpacesPerOrg: positive(env.MAX_SPACES_PER_ORG, d.limits.maxSpacesPerOrg),
      maxRowsPerOrg: positive(env.MAX_ROWS_PER_ORG, d.limits.maxRowsPerOrg),
      opsPerMinute: positive(env.OPS_PER_MINUTE, d.limits.opsPerMinute)
    },
    retention: {
      opsDays: positive(env.OPLOG_RETENTION_DAYS, d.retention.opsDays),
      activityDays: positive(env.ACTIVITY_RETENTION_DAYS, d.retention.activityDays),
      notificationDays: positive(env.NOTIFICATION_RETENTION_DAYS, d.retention.notificationDays),
      intervalMs: d.retention.intervalMs
    }
  };
}

function resolve(config = {}) {
  const d = DEFAULTS;
  return {
    auditRetentionDays: config.auditRetentionDays ?? d.auditRetentionDays,
    maxSocketsPerUser: config.maxSocketsPerUser ?? d.maxSocketsPerUser,
    scryptConcurrency: config.scryptConcurrency ?? d.scryptConcurrency,
    scryptQueue: config.scryptQueue ?? d.scryptQueue,
    allowedOrigins: parseOrigins((config.allowedOrigins || []).join(',')),
    limits: { ...d.limits, ...(config.limits || {}) },
    retention: { ...d.retention, ...(config.retention || {}) }
  };
}

module.exports = { DEFAULTS, fromEnv, resolve, parseOrigins };
