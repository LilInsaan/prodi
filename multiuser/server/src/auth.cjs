// Passwords (scrypt), session tokens, magic links and invite tokens. Tokens are random and only their SHA-256 is stored.
'use strict';
const crypto = require('node:crypto');
const { uuidv7 } = require('../../shared/ids.cjs');
const { createKdf } = require('./kdf.cjs');

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SESSION_DAYS = 90;
// Routes use the async versions below (hashPasswordAsync, verifyPasswordAsync): they run scrypt off the event loop through a small queue.
const kdf = createKdf();

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(password), salt, 64, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

// A stand-in hash so an unknown email costs the same time as a wrong password.
const DUMMY = hashPassword(crypto.randomBytes(16).toString('hex'));

function verifyPassword(password, stored) {
  const parts = String(stored || DUMMY).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[5], 'base64');
  const actual = crypto.scryptSync(String(password), Buffer.from(parts[4], 'base64'), expected.length,
    { N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3]), maxmem: SCRYPT.maxmem });
  return crypto.timingSafeEqual(expected, actual) && Boolean(stored);
}

// The same hash format and parameters as hashPassword and verifyPassword, without blocking the event loop.
async function hashPasswordAsync(password) {
  const salt = crypto.randomBytes(16);
  const key = await kdf.derive(String(password), salt, 64, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPasswordAsync(password, stored) {
  const parts = String(stored || DUMMY).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[5], 'base64');
  const actual = await kdf.derive(String(password), Buffer.from(parts[4], 'base64'), expected.length,
    { N: Number(parts[1]), r: Number(parts[2]), p: Number(parts[3]), maxmem: SCRYPT.maxmem });
  return crypto.timingSafeEqual(expected, actual) && Boolean(stored);
}

const newToken = () => crypto.randomBytes(32).toString('base64url');
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

function createSession(db, userId, device) {
  const token = newToken();
  const now = new Date();
  db.prepare('insert into sessions (id, user_id, token_hash, device, created_at, last_seen_at, expires_at) values (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv7(), userId, hashToken(token), String(device || '').slice(0, 200) || null, now.toISOString(), now.toISOString(),
      new Date(now.getTime() + SESSION_DAYS * 864e5).toISOString());
  return token;
}

// Finds the user for a bearer token and slides the expiry forward (at most once an hour, to keep writes rare).
function authenticate(db, token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  const session = db.prepare('select * from sessions where token_hash = ? and revoked_at is null').get(hashToken(token));
  if (!session) return null;
  const now = Date.now();
  if (Date.parse(session.expires_at) < now) return null;
  const user = db.prepare('select id, email, name, instance_admin from users where id = ? and disabled_at is null').get(session.user_id);
  if (!user) return null;
  if (now - Date.parse(session.last_seen_at) > 36e5) {
    db.prepare('update sessions set last_seen_at = ?, expires_at = ? where id = ?')
      .run(new Date(now).toISOString(), new Date(now + SESSION_DAYS * 864e5).toISOString(), session.id);
  }
  return { ...user, sessionId: session.id };
}

const normalEmail = (email) => String(email || '').trim().toLowerCase();
const validEmail = (email) => typeof email === 'string' && email.length <= 254 && /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email);

module.exports = { hashPassword, verifyPassword, hashPasswordAsync, verifyPasswordAsync, kdf, newToken, hashToken, createSession, authenticate, normalEmail, validEmail };
