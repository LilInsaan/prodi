// Security headers and CORS for every response.
//
// Defaults suit a JSON API: nothing may be loaded or framed (CSP default-src 'none', frame-ancestors 'none'), no sniffing, no referrer,
// no caching. HSTS is added when the server does TLS itself, or sits behind a trusted proxy and the public address is https.
// A route (a landing page, a download) overrides any of it: give the route `{ headers: { 'Content-Security-Policy': '...' } }`,
// or pass the header to res.writeHead in a handler that writes its own response. A route's `headers` are final: they also beat
// headers the handler or respond() passes to writeHead.
//
// CORS is off unless ALLOWED_ORIGINS lists exact origins. The answer names the one origin that asked, never `*`, and never
// allows credentials (sessions are bearer tokens sent in a header, not cookies).
'use strict';

const BASE = {
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()'
};
const EXPOSED = 'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, ETag, Content-Range, Accept-Ranges, Content-Length';
const METHODS = 'GET, HEAD, POST, PUT, PATCH, DELETE';
const DEFAULT_REQUEST_HEADERS = 'Authorization, Content-Type, Content-Length, Range, If-None-Match';

const lower = (headers) => Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), v]));

function createSecurity({ tls = false, trustProxy = false, publicUrl = '', allowedOrigins = [] } = {}) {
  const allowed = new Set(allowedOrigins);
  const publicHttps = /^https:/i.test(publicUrl);

  function isHttps(req) {
    if (tls) return true;
    if (!trustProxy) return false;
    const proto = typeof req.headers['x-forwarded-proto'] === 'string' ? req.headers['x-forwarded-proto'].split(',').pop().trim().toLowerCase() : '';
    return proto === 'https' || (!proto && publicHttps);
  }

  function corsHeaders(req) {
    if (!allowed.size) return {};
    const out = { vary: 'Origin' };
    const origin = req.headers.origin;
    if (typeof origin === 'string' && allowed.has(origin)) {
      out['access-control-allow-origin'] = origin;
      out['access-control-expose-headers'] = EXPOSED;
    }
    return out;
  }

  // Wraps res.writeHead so every response, including ones a handler writes itself, carries the headers.
  // Order, later wins: defaults, HSTS, CORS, the headers given to writeHead (so a handler can change a default), the route's own headers.
  function install(req, res, routeHeaders) {
    const original = res.writeHead;
    const fixed = { ...BASE, ...(isHttps(req) ? { 'strict-transport-security': 'max-age=31536000' } : {}), ...corsHeaders(req) };
    const route = lower(routeHeaders);
    res.writeHead = function writeHead(status, a, b) {
      const message = typeof a === 'string' ? a : undefined;
      const given = typeof a === 'string' ? b : a;
      if (Array.isArray(given)) return original.call(this, status, ...(message ? [message] : []), given);
      const merged = { ...fixed, ...lower(given), ...route };
      return message ? original.call(this, status, message, merged) : original.call(this, status, merged);
    };
  }

  // Answers a CORS preflight (OPTIONS). Allowed origins get 204 with what they may do; everyone else gets 403 and no CORS headers.
  function preflight(req, res) {
    const origin = req.headers.origin;
    if (typeof origin !== 'string' || !allowed.has(origin)) {
      res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' });
      res.end('{"error":"origin_not_allowed"}');
      return;
    }
    const asked = typeof req.headers['access-control-request-headers'] === 'string' ? req.headers['access-control-request-headers'].replace(/[^A-Za-z0-9,\- ]/g, '').slice(0, 300) : '';
    res.writeHead(204, { 'access-control-allow-methods': METHODS, 'access-control-allow-headers': asked || DEFAULT_REQUEST_HEADERS, 'access-control-max-age': '600', 'content-length': '0' });
    res.end();
  }

  return { install, preflight, isHttps, allowed: [...allowed] };
}

module.exports = { createSecurity, BASE };
