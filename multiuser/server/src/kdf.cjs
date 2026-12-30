// scrypt without blocking the event loop. crypto.scrypt runs on the libuv thread pool; this adds a small queue in front of it so a burst of
// sign-ins cannot take every pool thread (file reads and writes share the pool) or pile up without end. At most `concurrency` hashes run
// at once, up to `maxQueue` wait, and anything beyond that is refused at once with `busy` (the route answers 503 with Retry-After).
// The scrypt parameters are not touched here: callers pass them.
'use strict';
const crypto = require('node:crypto');

class BusyError extends Error {
  constructor() { super('the server is busy hashing passwords, try again in a moment'); this.busy = true; this.code = 'busy'; }
}

function createKdf({ concurrency = 2, maxQueue = 200, scrypt = (...args) => crypto.scrypt(...args) } = {}) {
  const state = { concurrency, maxQueue, active: 0, peak: 0, queue: [] };

  function pump() {
    while (state.active < state.concurrency && state.queue.length) {
      const job = state.queue.shift();
      state.active += 1;
      state.peak = Math.max(state.peak, state.active);
      scrypt(job.password, job.salt, job.keylen, job.params, (error, key) => {
        state.active -= 1;
        if (error) job.reject(error); else job.resolve(key);
        pump();
      });
    }
  }

  function derive(password, salt, keylen, params) {
    return new Promise((resolve, reject) => {
      if (state.queue.length >= state.maxQueue) { reject(new BusyError()); return; }
      state.queue.push({ password, salt, keylen, params, resolve, reject });
      pump();
    });
  }

  return {
    derive,
    configure(next = {}) {
      if (next.concurrency > 0) state.concurrency = next.concurrency;
      if (next.maxQueue >= 0) state.maxQueue = next.maxQueue;
    },
    stats: () => ({ active: state.active, queued: state.queue.length, peak: state.peak, concurrency: state.concurrency, maxQueue: state.maxQueue })
  };
}

module.exports = { createKdf, BusyError };
