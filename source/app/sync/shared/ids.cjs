// Global ids: UUIDv7 for everything a device creates, and name-based ids (version 8, SHA-256) for rows that two devices must
// create identically (assignments, watchers, preferences, migrated legacy ids, migration op ids).
'use strict';
const crypto = require('node:crypto');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function format(bytes) {
  const h = Buffer.from(bytes).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

function uuidv7(now = Date.now()) {
  const b = crypto.randomBytes(16);
  let ms = BigInt(now);
  for (let i = 5; i >= 0; i -= 1) { b[i] = Number(ms & 0xffn); ms >>= 8n; }
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  return format(b);
}

function derivedId(...parts) {
  const b = crypto.createHash('sha256').update(parts.map(String).join('\u0000')).digest().subarray(0, 16);
  b[6] = (b[6] & 0x0f) | 0x80;
  b[8] = (b[8] & 0x3f) | 0x80;
  return format(b);
}

const isUuid = (value) => typeof value === 'string' && UUID.test(value);

module.exports = { uuidv7, derivedId, isUuid };
