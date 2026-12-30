#!/usr/bin/env node
// Secrets and personal-data scanner for the Prodi repository. No dependencies, Node 18 or newer.
//
//   node tools/scan-secrets.mjs                    scan every file git tracks (plus untracked files that are not ignored)
//   node tools/scan-secrets.mjs DIR [DIR...]       also scan extracted directories, for example an unpacked app.asar
//   node tools/scan-secrets.mjs --history          also scan every line ever added in git history (all refs)
//   node tools/scan-secrets.mjs --show             print the full matched text (default: first 4 characters only)
//   node tools/scan-secrets.mjs --hash "word"      print the SHA-256 to put in tools/scan-allow.json "denyWordHashes"
//   node tools/scan-secrets.mjs --deny-file FILE   extra plain-text deny words, one per line (keep that file out of git)
//   node tools/scan-secrets.mjs --root DIR         scan another checkout (default: the folder above tools/)
//
// Exit code 1 when anything is found that the allowlist (tools/scan-allow.json) does not cover, 0 otherwise.
// Findings print the path, line, rule and the first 4 characters of the match. Never the whole secret.
// See docs/SECRETS-SCAN.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const option = (name) => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hashWord = option('--hash');
if (hashWord !== null) { console.log(sha256(hashWord.toLowerCase())); process.exit(0); }
const showFull = flag('--show');
const withHistory = flag('--history');
const denyFile = option('--deny-file');
const rootArg = option('--root');
const root = path.resolve(rootArg || path.join(here, '..'));
const extraDirs = args.filter((a) => !a.startsWith('--')).map((a) => path.resolve(a));

// ---------- allowlist ----------
const allowPath = path.join(here, 'scan-allow.json');
const allow = fs.existsSync(allowPath) ? JSON.parse(fs.readFileSync(allowPath, 'utf8')) : {};
const globToRe = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0001').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0001/g, '(?:.*/)?').replace(/\u0000/g, '.*') + '$');
const ignorePaths = (allow.ignorePaths || []).map(globToRe);
const entries = (allow.entries || []).map((e) => {
  if (!e.rule || !e.path || !e.reason) throw new Error('scan-allow.json: every entry needs rule, path and reason: ' + JSON.stringify(e));
  return { rule: e.rule, re: globToRe(e.path), contains: e.contains || null };
});
const allowedEmailDomains = new Set((allow.emailDomains || []).map((d) => d.toLowerCase()));
const allowedEmails = new Set((allow.emails || []).map((d) => d.toLowerCase()));
const denyHashes = new Set((allow.denyWordHashes || []).map((e) => (typeof e === 'string' ? e : e.sha256).toLowerCase()));
for (const w of denyFile && fs.existsSync(denyFile) ? fs.readFileSync(denyFile, 'utf8').split('\n') : []) if (w.trim()) denyHashes.add(sha256(w.trim().toLowerCase()));
const denyWordLengths = new Set();
const denyWordPlain = new Map();
if (denyFile && fs.existsSync(denyFile)) for (const w of fs.readFileSync(denyFile, 'utf8').split('\n')) if (w.trim()) denyWordLengths.add(w.trim().length);

// ---------- rules ----------
// line: the rule runs per line and skips lines longer than maxLine (so base64 data blobs and minified code do not cause noise or
// slow regexes). Without line the regex runs over the whole text and must start with a literal or a lookbehind so it stays fast.
// bin: also applied to the printable strings inside binary files.
const R = (id, re, o = {}) => ({ id, re, ...o });
const PLACEHOLDER = /(?:YOUR|EXAMPLE|PLACEHOLDER|CHANGEME|CHANGE_ME|REPLACE|XXXX|xxxx|\*\*\*\*|\.\.\.|<[a-z_ -]+>|\$\{|\{\{|process\.env|your[-_ ]?(?:key|token|secret|password))/i;
const rules = [
  R('anthropic-key', /sk-ant-[A-Za-z0-9_-]{20,}/g, { bin: true }),
  R('openai-key', /(?<![A-Za-z0-9_-])sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, { bin: true }),
  R('elevenlabs-key', /(?<![A-Za-z0-9_])sk_[a-f0-9]{32,}/g, { bin: true }),
  R('xi-api-key-value', /xi-api-key['"]?\s*[:=]\s*['"`][A-Za-z0-9_-]{8,}['"`]/gi, { line: 2000, bin: true }),
  R('github-token', /(?<![A-Za-z0-9_])(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{22,})/g, { bin: true }),
  R('aws-access-key', /(?<![A-Z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Z0-9])/g, { bin: true }),
  R('google-api-key', /AIza[0-9A-Za-z_-]{35}/g, { bin: true }),
  R('slack-token', /xox[abprs]-[A-Za-z0-9-]{10,}/g, { bin: true }),
  R('webhook-url', /(?:hooks\.slack\.com\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+|discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+|hooks\.zapier\.com\/hooks\/catch\/\d+\/[A-Za-z0-9]+|outlook\.office\.com\/webhook\/[A-Za-z0-9@-]+)/g, { bin: true }),
  R('stripe-key', /(?<![A-Za-z0-9_])[sr]k_(?:live|test)_[0-9A-Za-z]{16,}/g, { bin: true }),
  R('clickup-token', /(?<![A-Za-z0-9])pk_\d{5,}_[A-Z0-9]{20,}/g, { bin: true }),
  R('jwt', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, { bin: true }),
  R('private-key-block', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g, { bin: true }),
  R('bearer-literal', /Bearer\s+[A-Za-z0-9._~+/=-]{24,}/g, { line: 2000, skip: (m) => PLACEHOLDER.test(m[0]) || /^Bearer\s+[a-z]+$/.test(m[0]) }),
  R('credentials-in-url', /[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`<>]+:[^\s/@'"`<>]{3,}@[A-Za-z0-9.[-]+/g, { line: 2000, skip: (m) => PLACEHOLDER.test(m[0]) || /\/\/(?:user|username|name|login|USER):(?:pass|password|secret|PASS|PASSWORD)@/.test(m[0]) }),
  R('secret-assignment', /(?:password|passwd|pwd|secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key)["']?\s*[:=]\s*["'`]([^"'`\s$<{]{12,})["'`]/gi, {
    line: 1000,
    skip: (m) => PLACEHOLDER.test(m[1]) || !looksRandom(m[1]),
  }),
  R('high-entropy-string', /["'`]([A-Za-z0-9_+/=-]{32,})["'`]/g, {
    line: 600,
    skip: (m, line) => /integrity|"resolved"|sha\d{3}-|data:|base64|\.(?:woff|ttf|png)/i.test(line) || PLACEHOLDER.test(m[1]) || !looksRandom(m[1], 4.3),
  }),
  R('clickup-ids', /(?:app\.clickup\.com\/|team_?id["']?\s*[:=]\s*["']?|workspace_?id["']?\s*[:=]\s*["']?)\d{5,}/gi, { line: 2000 }),
  R('signing-identity', /(?<![0-9A-Fa-f])[0-9A-F]{40}(?![0-9A-Fa-f])|(?:Developer ID (?:Application|Installer)|Apple Development|Apple Distribution|iPhone Developer): [^"\n(]{3,60}\([A-Z0-9]{10}\)/g, { line: 600, bin: true }),
  R('home-path', /(?:\/Users\/(?!Shared\b|you\b|user\b|username\b|name\b|me\b|someone\b|<)[A-Za-z0-9_.-]{2,}|-Users-(?!Shared-)[A-Za-z0-9_.]{2,}-|C:\\{1,2}Users\\{1,2}(?!Public\b|you\b|user\b|username\b)[A-Za-z0-9_.-]{2,}|\/home\/(?!user\b|runner\b|node\b|app\b|you\b|username\b|name\b)[a-z][a-z0-9_-]{1,})/g, { line: 4000, bin: true }),
  R('machine-name', /\b[A-Za-z0-9]+(?:-[A-Za-z0-9]+)+\.local\b|\b[A-Za-z]+s?-(?:MacBook|iMac|Mac-mini|Mac-Studio|Mac-Pro)[A-Za-z0-9-]*/g, { line: 2000, bin: true }),
  R('ip-address', /(?<![\w.-])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\w.-])/g, {
    line: 400,
    skip: (m) => /^(?:127\.|0\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|255\.|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(m[0]) || /^\d{1,2}\.\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(m[0]),
  }),
  R('phone-number', /(?<![\w.+])\+\d{1,3}[ .-]?\(?\d{1,4}\)?(?:[ .-]?\d{2,4}){2,4}(?![\w])/g, {
    line: 1000,
    skip: (m) => { const d = m[0].replace(/\D/g, ''); return d.length < 9 || d.length > 15; },
  }),
  R('linkedin-profile', /linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_%-]+/gi, { line: 2000 }),
  R('debug-log-secret', /console\.(?:log|info|debug|warn)\([^)\n]{0,160}(?:token|secret|password|passwd|api[_-]?key|apikey|authorization|bearer)[^)\n]{0,160}\)/gi, { line: 1000 }),
  R('localhost-credentials', /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s/:@'"`]*:[^\s/@'"`]+@(?:localhost|127\.0\.0\.1)/g, { line: 1000 }),
];

function entropy(s) { const f = {}; for (const c of s) f[c] = (f[c] || 0) + 1; let h = 0; for (const k in f) { const p = f[k] / s.length; h -= p * Math.log2(p); } return h; }
// Random enough to be a credential: mixed character classes (or very high entropy) and not a plain word or number.
function looksRandom(s, minEntropy = 3.2) {
  const classes = (/[a-z]/.test(s) ? 1 : 0) + (/[A-Z]/.test(s) ? 1 : 0) + (/\d/.test(s) ? 1 : 0) + (/[^A-Za-z0-9]/.test(s) ? 1 : 0);
  if (classes < 2) return false;
  if (/^[A-Za-z]+(?:[_-][A-Za-z]+)*$/.test(s)) return false; // words, snake_case, kebab-case, camelCase identifiers
  if (/^[a-z]+(?:[A-Z][a-z]+)+$/.test(s)) return false;
  if (/^[A-Za-z]+(?:\.[A-Za-z]+)+$/.test(s)) return false;
  return entropy(s) >= minEntropy;
}

// ---------- email (manual scan of '@' so long data lines cannot trigger slow regex backtracking) ----------
const localChar = /[A-Za-z0-9._%+-]/, domainChar = /[A-Za-z0-9.-]/;
function* emails(text) {
  let at = text.indexOf('@');
  while (at >= 0) {
    let s = at; while (s > 0 && at - s < 64 && localChar.test(text[s - 1])) s--;
    let e = at + 1; while (e < text.length && e - at < 255 && domainChar.test(text[e])) e++;
    const local = text.slice(s, at); const domain = text.slice(at + 1, e).replace(/[.-]+$/, '');
    if (local && /^[A-Za-z0-9]/.test(local) && /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(domain)) yield { index: s, text: local + '@' + domain, domain: domain.toLowerCase() };
    at = text.indexOf('@', at + 1);
  }
}
const emailAllowed = (m) => allowedEmails.has(m.text.toLowerCase()) || [...allowedEmailDomains].some((d) => m.domain === d || m.domain.endsWith('.' + d))
  || /\.(?:test|invalid|example|localhost)$/.test(m.domain) || /^(?:example\.(?:com|org|net)|localhost)$/.test(m.domain)
  // npm package versions such as name@1.2.3 and file names such as icon@2x.png are not email addresses
  || /\.(?:png|jpe?g|webp|gif|svg|ico|icns|css|js|mjs|cjs|json|wav|mp3|ttf|woff2?)$/.test(m.domain);

// ---------- media metadata ----------
const printableRun = (buf) => /[\x20-\x7e]{4,}/.test(buf.toString('latin1'));
function checkPng(b, at = 0) {
  const out = [];
  let p = at + 8;
  while (p + 12 <= b.length) {
    const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8);
    if (n > b.length) break;
    if (t === 'tEXt' || t === 'zTXt' || t === 'iTXt') out.push('PNG ' + t + ' chunk');
    else if (t === 'eXIf' && printableRun(b.subarray(p + 8, p + 8 + n))) out.push('PNG EXIF with text');
    if (t === 'IEND') break;
    p += 12 + n;
  }
  return out;
}
function checkJpeg(b) {
  const out = []; let p = 2;
  while (p + 4 < b.length && b[p] === 0xff) {
    const m = b[p + 1]; if (m === 0xda || m === 0xd9) break;
    const n = b.readUInt16BE(p + 2), seg = b.subarray(p + 4, p + 2 + n);
    if (m === 0xe1 && seg.toString('latin1', 0, 4) === 'Exif' && printableRun(seg.subarray(6))) out.push('JPEG EXIF with text');
    if (m === 0xe1 && /xmp/i.test(seg.toString('latin1', 0, 40))) out.push('JPEG XMP');
    if (m === 0xed) out.push('JPEG IPTC/Photoshop block');
    if (m === 0xfe) out.push('JPEG comment');
    p += 2 + n;
  }
  return out;
}
function checkWebp(b) {
  const out = []; let p = 12;
  while (p + 8 <= b.length) {
    const t = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4);
    if (t === 'EXIF') out.push('WebP EXIF'); if (t === 'XMP ') out.push('WebP XMP');
    p += 8 + n + (n & 1);
  }
  return out;
}
function checkMp3(b) {
  const out = [];
  if (b.toString('latin1', 0, 3) === 'ID3') {
    const v = b[3], size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    let p = 10; const end = 10 + size;
    while (v >= 3 && p + 10 <= end) {
      const id = b.toString('latin1', p, p + 4); if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const n = v === 4 ? ((b[p + 4] & 0x7f) << 21) | ((b[p + 5] & 0x7f) << 14) | ((b[p + 6] & 0x7f) << 7) | (b[p + 7] & 0x7f) : b.readUInt32BE(p + 4);
      if (id !== 'TSSE') out.push('ID3 frame ' + id);
      p += 10 + n;
    }
    if (v < 3) out.push('ID3v2.' + v + ' tag');
  }
  if (b.length > 128 && b.toString('latin1', b.length - 128, b.length - 125) === 'TAG' && /[\x21-\x7e]/.test(b.toString('latin1', b.length - 125, b.length - 65))) out.push('ID3v1 tag');
  return out;
}
function checkRiffWav(b) {
  const out = []; let p = 12;
  while (p + 8 <= b.length) {
    const t = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4);
    if (t === 'LIST' && b.toString('latin1', p + 8, p + 12) === 'INFO') out.push('WAV LIST INFO');
    if (t === 'id3 ' || t === 'ID3 ') out.push('WAV ID3');
    p += 8 + n + (n & 1);
  }
  return out;
}
function mediaProblems(b) {
  const out = []; const sig = b.toString('latin1', 0, 12);
  if (sig.startsWith('\x89PNG\r\n\x1a\n')) out.push(...checkPng(b));
  else if (b[0] === 0xff && b[1] === 0xd8) out.push(...checkJpeg(b));
  else if (sig.startsWith('RIFF') && sig.slice(8, 12) === 'WEBP') out.push(...checkWebp(b));
  else if (sig.startsWith('RIFF') && sig.slice(8, 12) === 'WAVE') out.push(...checkRiffWav(b));
  else if (sig.startsWith('ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) out.push(...checkMp3(b));
  else if (sig.startsWith('icns')) {
    // PNG pictures stored inside an icns file
    let at = b.indexOf('\x89PNG\r\n\x1a\n', 0, 'latin1');
    while (at >= 0) { out.push(...checkPng(b, at)); at = b.indexOf('\x89PNG\r\n\x1a\n', at + 8, 'latin1'); }
  }
  return [...new Set(out)];
}

// ---------- scanning ----------
const findings = [];
const counts = {};
const isIgnored = (rel) => ignorePaths.some((re) => re.test(rel));
function allowed(rule, rel, text) {
  // an entry written for "source/app/app/index.html" also covers "history:abc1234:source/app/app/index.html" and "asar:app/index.html"
  const paths = [rel, rel.replace(/^history:[0-9a-f]+:/, ''), rel.replace(/^[^:/]+:/, '')];
  return entries.some((e) => e.rule === rule && paths.some((p) => e.re.test(p)) && (!e.contains || text.includes(e.contains)));
}
function report(rel, line, rule, text) {
  if (allowed(rule, rel, text)) return;
  const shown = showFull ? text : text.slice(0, 4) + '…';
  findings.push({ rel, line, rule, shown });
  counts[rule] = (counts[rule] || 0) + 1;
}

function lineIndex(text) {
  const starts = [0]; let i = -1;
  while ((i = text.indexOf('\n', i + 1)) >= 0) starts.push(i + 1);
  return starts;
}
function lineOf(starts, offset) { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= offset) lo = mid; else hi = mid - 1; } return lo + 1; }

function scanText(rel, text, { binary = false } = {}) {
  const starts = lineIndex(text);
  const lineEnd = (n) => (n < starts.length ? starts[n] - 1 : text.length);
  for (const r of rules) {
    if (binary && !r.bin) continue;
    if (r.line) {
      for (let n = 0; n < starts.length; n++) {
        const s = starts[n], e = lineEnd(n + 1);
        if (e - s > r.line || e - s < 6) continue;
        const line = text.slice(s, e);
        r.re.lastIndex = 0; let m;
        while ((m = r.re.exec(line))) {
          if (m[0] === '') { r.re.lastIndex++; continue; }
          if (!(r.skip && r.skip(m, line))) report(rel, n + 1, r.id, m[0]);
        }
      }
    } else {
      r.re.lastIndex = 0; let m;
      while ((m = r.re.exec(text))) {
        if (m[0] === '') { r.re.lastIndex++; continue; }
        if (!(r.skip && r.skip(m, ''))) report(rel, lineOf(starts, m.index), r.id, m[0]);
      }
    }
  }
  // email addresses: scanned on lines up to 20000 chars
  for (let n = 0; n < starts.length; n++) {
    const s = starts[n], e = lineEnd(n + 1);
    if (e - s > 20000 || e - s < 6) continue;
    const line = text.slice(s, e);
    if (line.indexOf('@') < 0) continue;
    for (const m of emails(line)) if (!emailAllowed(m)) report(rel, n + 1, 'email-address', m.text);
  }
  // deny words (SHA-256 of the lower-case word, so the words themselves are not in the repository)
  if (denyHashes.size) {
    const seen = new Set();
    const lens = new Set(denyWordLengths);
    for (const h of denyHashes) lens.add(0); // lengths are not stored for hashes: hash every token between 3 and 40 characters
    const re = /[\p{L}\p{N}]{3,40}/gu; let m;
    while ((m = re.exec(text))) {
      const w = m[0].toLowerCase();
      if (seen.has(w)) continue; seen.add(w);
      if (denyHashes.has(sha256(w))) report(rel, lineOf(starts, m.index), 'deny-word', m[0]);
    }
    // report every line for a deny word, not only the first (cheap second pass over the words already known to be bad)
    const bad = [...seen].filter((w) => denyHashes.has(sha256(w)));
    for (const w of bad) {
      let at = text.toLowerCase().indexOf(w), last = -1;
      while (at >= 0) { const ln = lineOf(starts, at); if (ln !== last) { const before = text[at - 1] || ' ', after = text[at + w.length] || ' '; if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) { findings.some((f) => f.rel === rel && f.line === ln && f.rule === 'deny-word') || report(rel, ln, 'deny-word', text.slice(at, at + w.length)); } last = ln; } at = text.toLowerCase().indexOf(w, at + 1); }
    }
  }
  // entropy-heavy JSON user exports
  if (/\.json$/i.test(rel) && /"(?:tasks|lists)"\s*:\s*\[\s*\{[^}]{0,400}"(?:title|name|text)"/.test(text.slice(0, 200000)) && !/package(?:-lock)?\.json$/.test(rel)) report(rel, 1, 'user-data-export', 'JSON with tasks or lists');
}

const forbiddenName = [
  /(?:^|\/)\.env(?:\..*)?$/i, /(?:^|\/)Prodi data[^/]*\.json$/i, /(?:^|\/)prodi\.json$/i, /(?:^|\/)secrets\.json$/i, /(?:^|\/)mcp-auth\.json$/i,
  /\.(?:sqlite3?|db|pem|p12|pfx|key|keychain|mobileprovision|cer)$/i, /(?:^|\/)id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$/, /(?:^|\/)(?:Backups|Attachments)\//,
  /(?:^|\/)connector-token$/, /(?:^|\/)\.npmrc$/, /(?:^|\/)\.netrc$/,
];

function isBinary(buf) { const n = Math.min(buf.length, 8000); for (let i = 0; i < n; i++) if (buf[i] === 0) return true; return false; }
function printableStrings(buf) {
  const out = []; const s = buf.toString('latin1'); const re = /[\x20-\x7e]{8,}/g; let m;
  while ((m = re.exec(s))) out.push(m[0]);
  return out.join('\n');
}

// Base64 payloads inside text files (fonts, pictures, sounds): decode, check metadata, scan the strings inside.
function scanEmbedded(rel, text) {
  const re = /[A-Za-z0-9+/]{3000,}={0,2}/g; let m; let seenTypes = new Set();
  while ((m = re.exec(text))) {
    let b; try { b = Buffer.from(m[0], 'base64'); } catch { continue; }
    const line = lineOf(lineIndex(text.slice(0, m.index + 1)), m.index);
    for (const p of mediaProblems(b)) { const k = p; if (!seenTypes.has(k + line)) { seenTypes.add(k + line); report(rel, line, 'media-metadata', p + ' (embedded)'); } }
    scanText(rel + '#embedded@' + line, printableStrings(b), { binary: true });
  }
}

function scanFile(rel, abs) {
  if (isIgnored(rel) || rel === 'tools/scan-allow.json') return; // the allowlist quotes what it allows; its deny words are hashes
  for (const re of forbiddenName) if (re.test(rel.replace(/^[^:/]+:/, ''))) report(rel, 0, 'forbidden-file', path.basename(rel));
  let buf; try { buf = fs.readFileSync(abs); } catch { return; }
  if (isBinary(buf)) {
    for (const p of mediaProblems(buf)) report(rel, 0, 'media-metadata', p);
    scanText(rel, printableStrings(buf), { binary: true });
    return;
  }
  const text = buf.toString('utf8');
  scanText(rel, text);
  if (text.length > 6000) scanEmbedded(rel, text);
}

function walk(dir, base, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, base, out); else if (e.isFile()) out.push([path.relative(base, abs).split(path.sep).join('/'), abs]);
  }
}

// ---------- sources ----------
const sources = [];
let gitOk = false;
try {
  const list = execFileSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { maxBuffer: 1 << 28 }).toString('utf8').split('\0').filter(Boolean);
  for (const rel of new Set(list)) { const abs = path.join(root, rel); if (fs.existsSync(abs) && fs.statSync(abs).isFile()) sources.push([rel, abs]); }
  gitOk = true;
} catch { /* not a git checkout: walk the folder instead */ }
if (!gitOk) { const out = []; walk(root, root, out); for (const [rel, abs] of out) if (!/(?:^|\/)node_modules\//.test(rel)) sources.push([rel, abs]); }
for (const dir of extraDirs) { const out = []; walk(dir, dir, out); const label = path.basename(dir); for (const [rel, abs] of out) sources.push([label + ':' + rel, abs]); }

let scanned = 0;
for (const [rel, abs] of sources) { scanFile(rel, abs); scanned++; }

// ---------- history ----------
let historyCommits = 0;
if (withHistory && gitOk) {
  const log = execFileSync('git', ['-C', root, 'log', '--all', '--no-color', '--no-ext-diff', '-p', '-U0', '--format=@@@COMMIT %H%n@@@AUTHOR %an <%ae>|%cn <%ce>'], { maxBuffer: 1 << 30 }).toString('utf8');
  let sha = '', file = '', added = [];
  const flush = () => { if (file && added.length) { const rel = `history:${sha.slice(0, 7)}:${file}`; if (!isIgnored(file) && file !== 'tools/scan-allow.json') { scanText(rel, added.join('\n')); if (added.join('').length > 6000) scanEmbedded(rel, added.join('\n')); } } added = []; };
  for (const line of log.split('\n')) {
    if (line.startsWith('@@@COMMIT ')) { flush(); sha = line.slice(10); file = ''; historyCommits++; }
    else if (line.startsWith('@@@AUTHOR ')) { scanText(`history:${sha.slice(0, 7)}:author`, line.slice(10)); }
    else if (line.startsWith('+++ ')) { flush(); file = line.startsWith('+++ b/') ? line.slice(6).replace(/\t$/, '') : ''; if (file) for (const re of forbiddenName) if (re.test(file)) report(`history:${sha.slice(0, 7)}:${file}`, 0, 'forbidden-file', path.basename(file)); }
    else if (line.startsWith('+') && file) added.push(line.slice(1));
  }
  flush();
}

// ---------- result ----------
findings.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : a.line - b.line));
for (const f of findings) console.log(`${f.rel}:${f.line}  ${f.rule}  ${f.shown}`);
const where = `${scanned} files${extraDirs.length ? ' (including ' + extraDirs.length + ' extracted folder' + (extraDirs.length > 1 ? 's' : '') + ')' : ''}${withHistory ? ', ' + historyCommits + ' commits of history' : ''}`;
if (findings.length) {
  const summary = Object.entries(counts).sort().map(([k, v]) => `${k}: ${v}`).join(', ');
  console.log(`\nFAIL: ${findings.length} finding(s) in ${where}\n  ${summary}\nRemove the value, or if it is a harmless example add an entry to tools/scan-allow.json (see docs/SECRETS-SCAN.md).`);
  process.exit(1);
}
console.log(`OK: no secrets or personal data found in ${where}`);
