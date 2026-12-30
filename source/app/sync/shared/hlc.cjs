// Hybrid logical clock. A stamp is "MMMMMMMMMMMMMMM-CCCCC-node": wall milliseconds, a counter for stamps in the same millisecond,
// and the device id. Stamps compare as plain strings, so the newest write is the greatest string; equal times break on the node.
'use strict';

const STAMP = /^(\d{15})-(\d{5})-([A-Za-z0-9_-]{1,64})$/;

function parse(stamp) {
  const m = typeof stamp === 'string' && STAMP.exec(stamp);
  return m ? { ms: Number(m[1]), counter: Number(m[2]), node: m[3] } : null;
}

const make = (ms, counter, node) => `${String(ms).padStart(15, '0')}-${String(counter).padStart(5, '0')}-${node}`;

class Clock {
  constructor(node, last = null) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(node)) throw new Error('bad clock node');
    this.node = node;
    const p = parse(last);
    this.ms = p ? p.ms : 0;
    this.counter = p ? p.counter : 0;
  }
  now(wall = Date.now()) {
    if (wall > this.ms) { this.ms = wall; this.counter = 0; } else { this.counter += 1; }
    if (this.counter > 99999) { this.ms += 1; this.counter = 0; }
    return make(this.ms, this.counter, this.node);
  }
  // Moves the clock past a stamp or a server time seen elsewhere, so the next local stamp is newer than both.
  receive(stampOrMs) {
    const ms = typeof stampOrMs === 'number' ? stampOrMs : (parse(stampOrMs) || { ms: 0 }).ms;
    const counter = typeof stampOrMs === 'number' ? 0 : (parse(stampOrMs) || { counter: 0 }).counter;
    if (ms > this.ms) { this.ms = ms; this.counter = counter; } else if (ms === this.ms && counter > this.counter) this.counter = counter;
  }
  last() { return make(this.ms, this.counter, this.node); }
}

module.exports = { Clock, parse, make, isStamp: (s) => parse(s) !== null };
