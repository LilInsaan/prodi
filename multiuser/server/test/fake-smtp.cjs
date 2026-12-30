// A scripted SMTP server for tests. It records every command line and the message data of each session, speaks plain,
// STARTTLS or implicit TLS, checks AUTH PLAIN and LOGIN, and can be told to fail.
'use strict';
const net = require('node:net');
const tls = require('node:tls');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// A throwaway self-signed certificate for localhost and 127.0.0.1 made with openssl at test time. Null when openssl is absent.
function makeCert(names = 'DNS:localhost,IP:127.0.0.1') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prodi-cert-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'),
      '-days', '2', '-subj', '/CN=localhost', '-addext', `subjectAltName=${names}`], { stdio: 'ignore' });
    return { key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) };
  } catch {
    return null;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// options: { mode: 'plain' | 'starttls' | 'implicit', cert: {key, cert}, auth: { user, pass } | null, methods: ['PLAIN', 'LOGIN'],
//   failFirst: n (answer the first n MAIL commands with 451), rcpt: reply to RCPT, hang: never answer the greeting }
async function startFakeSmtp(options = {}) {
  const mode = options.mode || 'plain';
  const sessions = [];
  let mailCommands = 0;
  const methods = options.methods || ['PLAIN', 'LOGIN'];

  function handle(rawSocket) {
    const session = { commands: [], data: null, tls: mode === 'implicit', authed: null, sawPasswordInPlain: false };
    sessions.push(session);
    let socket = rawSocket;
    let buffer = '';
    let state = 'command';
    let authStep = null;
    let dataBuffer = '';
    const reply = (text) => socket.write(text.endsWith('\r\n') ? text : text + '\r\n');
    const ehlo = () => {
      const lines = ['250-fake.test greets you'];
      if (mode === 'starttls' && !session.tls) lines.push('250-STARTTLS');
      if (options.auth) lines.push(`250-AUTH ${methods.join(' ')}`);
      lines.push('250-8BITMIME', '250-SMTPUTF8', '250 SIZE 10485760');
      reply(lines.join('\r\n'));
    };
    const onData = (chunk) => {
      buffer += chunk.toString('latin1');
      for (;;) {
        if (state === 'data') {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) { if (buffer.length > 2 * 1024 * 1024) socket.destroy(); return; }
          dataBuffer = buffer.slice(0, end + 2);
          buffer = buffer.slice(end + 5);
          session.dataRaw = dataBuffer;
          // Receivers remove one leading dot from each line.
          session.data = Buffer.from(dataBuffer.replace(/^\./gm, ''), 'latin1').toString('utf8');
          state = 'command';
          reply(options.dataReply || '250 2.0.0 queued as FAKE123');
          continue;
        }
        const at = buffer.indexOf('\r\n');
        if (at < 0) return;
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        if (authStep) {
          session.commands.push(`[auth ${authStep} response]`);
          if (authStep === 'login-user') { session.loginUser = Buffer.from(line, 'base64').toString(); authStep = 'login-pass'; reply('334 UGFzc3dvcmQ6'); continue; }
          session.loginPass = Buffer.from(line, 'base64').toString();
          authStep = null;
          if (session.loginUser === options.auth.user && session.loginPass === options.auth.pass) { session.authed = session.loginUser; reply('235 2.7.0 ok'); } else reply('535 5.7.8 bad credentials');
          continue;
        }
        const upper = line.toUpperCase();
        if (upper.startsWith('AUTH ')) {
          session.commands.push(line.split(' ').slice(0, 2).join(' ') + (line.split(' ')[2] ? ' [credentials]' : ''));
          if (!session.tls) session.sawPasswordInPlain = true;
          const [, method, initial] = line.split(' ');
          if (method.toUpperCase() === 'PLAIN' && initial) {
            const [, user, pass] = Buffer.from(initial, 'base64').toString().split('\u0000');
            session.plain = { user, pass };
            if (options.auth && user === options.auth.user && pass === options.auth.pass) { session.authed = user; reply('235 2.7.0 ok'); } else reply('535 5.7.8 bad credentials');
          } else if (method.toUpperCase() === 'LOGIN') { authStep = 'login-user'; reply('334 VXNlcm5hbWU6'); } else reply('504 unsupported');
          continue;
        }
        session.commands.push(line);
        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) ehlo();
        else if (upper === 'STARTTLS' && mode === 'starttls') {
          reply('220 2.0.0 ready to start TLS');
          socket.removeListener('data', onData);
          const secure = new tls.TLSSocket(socket, { isServer: true, key: options.cert.key, cert: options.cert.cert });
          secure.on('data', onData);
          secure.on('error', () => {});
          socket = secure;
          session.tls = true;
          buffer = '';
          return;
        } else if (upper.startsWith('MAIL FROM')) {
          mailCommands += 1;
          if (options.failFirst && mailCommands <= options.failFirst) reply('451 4.3.0 try again later'); else reply('250 2.1.0 ok');
        } else if (upper.startsWith('RCPT TO')) reply(options.rcpt || '250 2.1.5 ok');
        else if (upper === 'DATA') { state = 'data'; reply('354 end data with <CR><LF>.<CR><LF>'); }
        else if (upper === 'QUIT') { reply('221 bye'); socket.end(); } else if (upper === 'RSET' || upper === 'NOOP') reply('250 ok');
        else reply('502 not implemented');
      }
    };
    rawSocket.on('data', onData);
    rawSocket.on('error', () => {});
    if (!options.hang) reply('220 fake.test ESMTP ready');
  }

  const sockets = new Set();
  const track = (socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); handle(socket); };
  const server = mode === 'implicit'
    ? tls.createServer({ key: options.cert.key, cert: options.cert.cert }, track)
    : net.createServer(track);
  server.on('tlsClientError', () => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    sessions,
    // The messages accepted so far.
    get messages() { return sessions.filter((s) => s.data !== null); },
    close: () => new Promise((resolve) => { for (const s of sockets) s.destroy(); server.close(() => resolve()); })
  };
}

module.exports = { startFakeSmtp, makeCert };
