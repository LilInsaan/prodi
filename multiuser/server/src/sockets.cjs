// The registry of open WebSockets: who is connected, with which session. It sends pokes, enforces a per-user cap, and closes
// sockets when their right to be open ends (session revoked or expired, user disabled or deleted, removed from an organisation).
//
// Close codes (4000 range is application defined): 4001 not authorised, 4002 ping timeout, 4003 session or account ended,
// 4004 membership changed (the client reconnects and learns from /v1/me), 4008 too many sockets for this user.
'use strict';

function createSockets(db, { maxPerUser = 10, sweepMs = 30000 } = {}) {
  const byUser = new Map(); // userId -> Set of { socket, sessionId, userId }
  const valid = db.prepare(`select 1 from sessions s join users u on u.id = s.user_id
    where s.id = ? and s.revoked_at is null and s.expires_at > ? and u.disabled_at is null`);

  function add(userId, sessionId, socket) {
    if (!byUser.has(userId)) byUser.set(userId, new Set());
    const set = byUser.get(userId);
    const entry = { socket, sessionId, userId };
    // Over the cap: the oldest connections go (they are most likely dead ones a client forgot), the new one wins.
    while (maxPerUser > 0 && set.size >= maxPerUser) {
      const oldest = set.values().next().value;
      set.delete(oldest);
      oldest.socket.close(4008);
    }
    set.add(entry);
    socket.on('close', () => {
      const current = byUser.get(userId);
      if (!current) return;
      current.delete(entry);
      if (!current.size) byUser.delete(userId);
    });
    return entry;
  }

  const sendTo = (userId, message) => {
    const text = JSON.stringify(message);
    for (const e of byUser.get(userId) || []) e.socket.send(text);
  };

  const closeWhere = (userId, test, code) => {
    let n = 0;
    for (const e of [...(byUser.get(userId) || [])]) if (test(e)) { e.socket.close(code); n += 1; }
    return n;
  };
  const closeUser = (userId, code = 4003) => closeWhere(userId, () => true, code);
  const closeSession = (userId, sessionId, code = 4003) => closeWhere(userId, (e) => e.sessionId === sessionId, code);
  const closeUserExcept = (userId, keepSessionId, code = 4003) => closeWhere(userId, (e) => e.sessionId !== keepSessionId, code);
  const count = (userId) => (userId ? (byUser.get(userId) || new Set()).size : [...byUser.values()].reduce((n, s) => n + s.size, 0));

  // Closes every socket whose session is no longer valid. Also runs on a timer, a backstop for any path that revokes a session
  // or disables a user without telling this registry.
  function sweep(nowIso = new Date().toISOString()) {
    let closed = 0;
    for (const set of [...byUser.values()]) for (const e of [...set]) if (!valid.get(e.sessionId, nowIso)) { e.socket.close(4003); closed += 1; }
    return closed;
  }
  const timer = setInterval(() => { try { sweep(); } catch (error) { console.error('socket sweep failed', error.message); } }, sweepMs);
  timer.unref();

  function closeAll(code = 1001) {
    clearInterval(timer);
    for (const set of byUser.values()) for (const e of [...set]) e.socket.close(code);
  }

  return { add, sendTo, closeUser, closeSession, closeUserExcept, closeAll, sweep, count };
}

module.exports = { createSockets };
