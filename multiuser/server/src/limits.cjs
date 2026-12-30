// Fixed-window rate limits kept in memory. Each key gets `limit` hits per window; the sweep timer does not keep the process alive.
'use strict';

class RateLimiter {
  constructor() {
    this.buckets = new Map();
    this.sweep = setInterval(() => {
      const now = Date.now();
      for (const [key, bucket] of this.buckets) if (bucket.reset <= now) this.buckets.delete(key);
    }, 60000);
    this.sweep.unref();
  }

  hit(key, limit, windowMs = 60000, cost = 1) {
    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.reset <= now) {
      bucket = { count: 0, reset: now + windowMs };
      this.buckets.set(key, bucket);
    }
    bucket.count += cost;
    return { ok: bucket.count <= limit, limit, remaining: Math.max(0, limit - bucket.count), reset: Math.ceil(bucket.reset / 1000) };
  }

  // Counts without adding a hit: is this key already at its limit?
  blocked(key, limit) {
    const bucket = this.buckets.get(key);
    return Boolean(bucket && bucket.reset > Date.now() && bucket.count >= limit);
  }

  forget(key) { this.buckets.delete(key); }

  close() { clearInterval(this.sweep); }
}

module.exports = { RateLimiter };
