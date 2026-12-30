// A small stand-in for the server's blob store, written from the contract (PUT, GET, HEAD /v1/orgs/:org/blobs/:sha256 and
// GET /v1/orgs/:org/usage), for the client tests and the real-app check. It can also sit in front of a real Prodi server and pass
// every other request (HTTP and WebSocket) through, so one address serves sync and files.
//   const s = await startFakeBlobs({ allow: (token, org) => true, forward: 'http://127.0.0.1:1234', quota: 1e9, maxSize: 5e7 });
//   s.url; s.blobs (Map "org:sha" -> Buffer); s.puts (count of PUT bodies read); s.failPut(n, status); s.offline(true); await s.close()
'use strict';
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');

const ROUTE = /^\/v1\/orgs\/([0-9a-f-]{36})\/(blobs\/([0-9a-f]{64})|usage)$/;

async function startFakeBlobs({ allow = () => true, forward = null, quota = 5e9, maxSize = 50 * 1024 * 1024, slowMs = 0 } = {}) {
  const blobs = new Map();
  const limits = { quota, maxSize };
  const state = { puts: 0, gets: 0, failPut: 0, failStatus: 503, offline: false, requests: [] };
  const sockets = new Set();
  const orgs = new Map(); // token -> Set(org) when forwarding

  const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const bearer = (req) => { const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); return m ? m[1] : null; };
  async function permitted(token, org) {
    if (!token) return 401;
    if (forward) {
      if (!orgs.has(token) || Date.now() - orgs.get(token).at > 2000) {
        const res = await fetch(forward + '/v1/me', { headers: { Authorization: 'Bearer ' + token } });
        if (res.status !== 200) return 401;
        orgs.set(token, { at: Date.now(), set: new Set((await res.json()).orgs.map((o) => o.id)) });
      }
      return orgs.get(token).set.has(org) ? 0 : 403;
    }
    const verdict = allow(token, org);
    return verdict === 401 || verdict === 'signed_out' ? 401 : verdict ? 0 : 403;
  }
  const used = (org) => { let n = 0; for (const [k, v] of blobs) if (k.startsWith(org + ':')) n += v.length; return n; };

  async function blobRoute(req, res, m) {
    const [, org, kind, sha] = m;
    state.requests.push(`${req.method} ${kind.split('/')[0]}`);
    const denied = await permitted(bearer(req), org);
    if (denied === 401) { req.resume(); return json(res, 401, { error: 'unauthorized' }); }
    if (denied === 403) { req.resume(); return json(res, 403, { error: 'forbidden' }); }
    if (kind === 'usage') return json(res, 200, { blobBytes: used(org), quotaBytes: limits.quota, blobCount: [...blobs.keys()].filter((k) => k.startsWith(org + ':')).length });
    const key = `${org}:${sha}`;
    if (req.method === 'PUT') {
      if (state.failPut > 0) { state.failPut -= 1; req.resume(); return json(res, state.failStatus, { error: 'unavailable' }); }
      const length = Number(req.headers['content-length']);
      if (!Number.isFinite(length)) { req.resume(); return json(res, 411, { error: 'length_required' }); }
      if (length > limits.maxSize) { json(res, 413, { error: 'too_large' }); return; }   // answers before reading the body, like a real server
      if (used(org) + length > limits.quota) { json(res, 413, { error: 'quota_exceeded' }); return; }
      const chunks = [];
      let got = 0;
      for await (const chunk of req) { chunks.push(chunk); got += chunk.length; if (slowMs) await new Promise((r) => setTimeout(r, slowMs)); }
      state.puts += 1;
      const body = Buffer.concat(chunks);
      if (got !== length || crypto.createHash('sha256').update(body).digest('hex') !== sha) return json(res, 422, { error: 'hash_mismatch' });
      if (blobs.has(key)) return json(res, 200, { sha256: sha, size: body.length, existing: true });
      blobs.set(key, body);
      return json(res, 201, { sha256: sha, size: body.length });
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const body = blobs.get(key);
      if (!body) return json(res, 404, { error: 'not_found' });
      state.gets += req.method === 'GET' ? 1 : 0;
      let start = 0; let end = body.length - 1; let status = 200;
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (range && (range[1] || range[2])) {
        if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); } else { start = Math.max(0, body.length - Number(range[2])); }
        status = 206;
      }
      const headers = { 'Content-Type': 'application/octet-stream', 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' };
      if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${body.length}`;
      res.writeHead(status, headers);
      if (req.method === 'HEAD') return res.end();
      if (!slowMs) return res.end(body.subarray(start, end + 1));
      for (let i = start; i <= end; i += 16384) { res.write(body.subarray(i, Math.min(end + 1, i + 16384))); await new Promise((r) => setTimeout(r, slowMs)); }
      return res.end();
    }
    return json(res, 405, { error: 'method' });
  }

  function pass(req, res) {
    const u = new URL(forward);
    const out = http.request({ host: u.hostname, port: u.port, method: req.method, path: req.url, headers: req.headers }, (back) => { res.writeHead(back.statusCode, back.headers); back.pipe(res); });
    out.on('error', () => { try { json(res, 502, { error: 'bad_gateway' }); } catch {} });
    req.pipe(out);
  }

  const server = http.createServer(async (req, res) => {
    if (state.offline) return req.socket.destroy();
    const m = ROUTE.exec(req.url.split('?')[0]);
    try {
      if (m) return await blobRoute(req, res, m);
      if (forward) return pass(req, res);
      json(res, 404, { error: 'not_found' });
    } catch (error) { try { json(res, 500, { error: 'internal' }); } catch {} }
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  if (forward) {
    server.on('upgrade', (req, client, head) => {
      const u = new URL(forward);
      const upstream = net.connect(Number(u.port), u.hostname, () => {
        upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n');
        if (head && head.length) upstream.write(head);
        upstream.pipe(client); client.pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('error', () => upstream.destroy());
    });
  }
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    blobs,
    state,
    limits,
    get puts() { return state.puts; },
    get gets() { return state.gets; },
    failPut(n, status = 503) { state.failPut = n; state.failStatus = status; },
    offline(on) { state.offline = on; if (on) for (const s of sockets) s.destroy(); },
    close: () => new Promise((resolve) => { server.close(() => resolve()); for (const s of sockets) s.destroy(); })
  };
}

module.exports = { startFakeBlobs };
