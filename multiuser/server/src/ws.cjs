// A small RFC 6455 WebSocket server: text frames, fragmentation, ping and pong, close. Client frames must be masked.
// Used only for small JSON pokes, so messages are capped at 64 KB.
'use strict';
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 64 * 1024;
const MAX_FRAGMENTS = 1024;
const CLOSE_MS = 1000; // how long the other side has to close after us

class Socket extends EventEmitter {
  constructor(stream) {
    super();
    this.stream = stream;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.open = true;
    stream.on('data', (chunk) => this.receive(chunk));
    stream.on('close', () => this.finish());
    stream.on('error', () => this.finish());
  }

  finish() {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
  }

  receive(chunk) {
    if (!this.open) return; // closed: what still arrives is dropped, not collected
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.open) {
      const b = this.buffer;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0;
      const opcode = b[0] & 0x0f;
      const masked = (b[1] & 0x80) !== 0;
      let length = b[1] & 0x7f;
      let offset = 2;
      if (length === 126) { if (b.length < 4) return; length = b.readUInt16BE(2); offset = 4; }
      else if (length === 127) { if (b.length < 10) return; const big = b.readBigUInt64BE(2); if (big > BigInt(MAX_MESSAGE)) return this.close(1009); length = Number(big); offset = 10; }
      if (!masked) return this.close(1002);
      if (length > MAX_MESSAGE) return this.close(1009);
      if (b.length < offset + 4 + length) return;
      const mask = b.subarray(offset, offset + 4);
      const payload = Buffer.from(b.subarray(offset + 4, offset + 4 + length));
      for (let i = 0; i < payload.length; i += 1) payload[i] ^= mask[i % 4];
      this.buffer = b.subarray(offset + 4 + length);
      this.frame(fin, opcode, payload);
    }
  }

  frame(fin, opcode, payload) {
    if (opcode === 0x8) return this.close(1000);
    if (opcode === 0x9) return this.send(payload, 0xA);
    if (opcode === 0xA) { this.emit('pong'); return; }
    if (opcode === 0x1 || opcode === 0x0) {
      this.fragments.push(payload);
      const total = this.fragments.reduce((n, f) => n + f.length, 0);
      if (total > MAX_MESSAGE || this.fragments.length > MAX_FRAGMENTS) return this.close(1009);
      if (!fin) return;
      const text = Buffer.concat(this.fragments).toString('utf8');
      this.fragments = [];
      this.emit('message', text);
      return;
    }
    this.close(1003);
  }

  send(data, opcode = 0x1) {
    if (!this.open) return;
    const payload = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
    let header;
    if (payload.length < 126) header = Buffer.from([0x80 | opcode, payload.length]);
    else if (payload.length < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(payload.length, 2); }
    else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
    this.stream.write(Buffer.concat([header, payload]));
  }

  ping() { this.send(Buffer.alloc(0), 0x9); }

  close(code = 1000) {
    if (!this.open) return;
    const body = Buffer.alloc(2);
    body.writeUInt16BE(code, 0);
    this.send(body, 0x8);
    this.open = false;
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    hangUp(this.stream);
    this.emit('close');
  }
}

// Ends a connection, and drops it when the other side does not follow.
function hangUp(stream, text) {
  stream.end(text);
  const timer = setTimeout(() => stream.destroy(), CLOSE_MS);
  timer.unref();
  stream.once('close', () => clearTimeout(timer));
}

const refuse = (stream, status) => { stream.resume(); hangUp(stream, `HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); };

// Completes the upgrade handshake for a request on `path`. Returns a Socket or null (the connection is then refused).
function accept(req, stream) {
  const key = req.headers['sec-websocket-key'];
  if (req.headers.upgrade?.toLowerCase() !== 'websocket' || typeof key !== 'string' || key.length !== 24 || req.headers['sec-websocket-version'] !== '13') {
    refuse(stream, '400 Bad Request');
    return null;
  }
  const acceptKey = crypto.createHash('sha1').update(key + GUID).digest('base64');
  stream.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acceptKey}\r\n\r\n`);
  stream.setNoDelay(true);
  return new Socket(stream);
}

module.exports = { accept, refuse };
