// Extra test helpers for the hardening tests: a WebSocket client that waits for ready and reports how it closed.
'use strict';

function connect(url, token) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url.replace('http', 'ws') + '/v1/ws');
    const messages = [];
    let closed = null;
    const waiters = [];
    const out = {
      socket, messages,
      get closed() { return closed; },
      // Resolves with the close code once the server closed the socket (or rejects after ms).
      whenClosed: (ms = 3000) => (closed ? Promise.resolve(closed.code) : new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error('socket did not close')), ms);
        waiters.push((c) => { clearTimeout(timer); res(c.code); });
      })),
      next: (type, ms = 3000) => new Promise((res, rej) => {
        const found = messages.find((m) => m.type === type && !m.seen);
        if (found) { found.seen = true; res(found); return; }
        const timer = setTimeout(() => rej(new Error(`no ${type} message`)), ms);
        const on = (event) => { const m = JSON.parse(event.data); if (m.type === type) { clearTimeout(timer); socket.removeEventListener('message', on); res(m); } };
        socket.addEventListener('message', on);
      }),
      close: () => { try { socket.close(); } catch {} }
    };
    socket.addEventListener('message', (event) => {
      const m = JSON.parse(event.data);
      messages.push(m);
      if (m.type === 'ready') resolve(out);
    });
    socket.addEventListener('close', (event) => { closed = { code: event.code }; for (const w of waiters) w(closed); if (!messages.some((m) => m.type === 'ready')) reject(new Error('closed before ready ' + event.code)); });
    socket.addEventListener('error', () => {});
    socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'auth', token })));
  });
}

module.exports = { connect };
