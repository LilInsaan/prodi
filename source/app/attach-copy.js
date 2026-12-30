// Copies stored attachments out of Prodi's Attachments folder (Download and Download all).
// Plain functions with no Electron in them: main.js asks where to save, these check the source and copy.
const fs = require('node:fs');
const path = require('node:path');
const { copyFileAtomically } = require('./atomic-write');

// The real path of a stored file, only when it is a regular file inside the Attachments folder (no "..", no link out of it).
function attachSource(dir, target) {
  if (typeof target !== 'string' || !target) return null;
  try {
    const root = fs.realpathSync(dir);
    const full = fs.realpathSync(path.resolve(target));
    if (!full.startsWith(root + path.sep)) return null;
    return fs.statSync(full).isFile() ? full : null;
  } catch {
    return null;
  }
}

// A name that is safe as one file name: no folders, no control characters, not hidden. Falls back to the stored name
// without the id Prodi puts in front of it.
function attachFileName(name, stored) {
  let clean = String(name || '').replace(/[\u0000-\u001f\u007f/\\:]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+/, '').trim();
  if (!clean || clean === '.' || clean === '..') clean = path.basename(String(stored || '')).replace(/^[a-z0-9]{8,14}-/, '') || 'file';
  if (clean.length > 200) { const ext = path.extname(clean).slice(0, 20); clean = clean.slice(0, 200 - ext.length) + ext; }
  return clean;
}

// "Report.pdf", then "Report 2.pdf", "Report 3.pdf" while the name is taken in the folder or by this batch.
function attachFreeName(folder, name, taken) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  const used = (candidate) => (taken && taken.has(candidate.toLowerCase())) || fs.existsSync(path.join(folder, candidate));
  let candidate = name;
  for (let n = 2; used(candidate); n += 1) candidate = base + ' ' + n + ext;
  if (taken) taken.add(candidate.toLowerCase());
  return candidate;
}

// The same file can have several names: through a link, or in other letters on a disk that ignores case.
function sameFile(a, b) {
  try { const one = fs.statSync(a); const two = fs.statSync(b); return one.ino === two.ino && one.dev === two.dev; } catch { return false; }
}

// One file to the place the person chose in the Save dialog (the dialog has already asked about replacing).
function attachCopyTo(dir, target, dest) {
  const source = attachSource(dir, target);
  if (!source) return { error: 'denied' };
  if (typeof dest !== 'string' || !path.isAbsolute(dest)) return { error: 'denied' };
  const full = path.resolve(dest);
  if (sameFile(source, full)) return { error: 'denied' };
  try { copyFileAtomically(source, full); } catch { return { error: 'failed' }; }
  return { ok: true, path: full };
}

// Every file into one folder. Nothing is overwritten: a name already there gets " 2", " 3".
function attachCopyAll(dir, files, folder) {
  if (!Array.isArray(files) || typeof folder !== 'string' || !path.isAbsolute(folder)) return { error: 'denied' };
  const taken = new Set();
  const saved = [];
  let failed = 0;
  for (const file of files) {
    const source = attachSource(dir, file && file.path);
    if (!source) { failed += 1; continue; }
    const name = attachFreeName(folder, attachFileName(file.name, source), taken);
    const full = path.join(folder, name);
    try { fs.copyFileSync(source, full, fs.constants.COPYFILE_EXCL); saved.push(full); } catch (error) {
      failed += 1;
      // The name was free a moment ago, so whatever is there now is this copy's own half (unless the name was just taken).
      if (error.code !== 'EEXIST') { try { fs.unlinkSync(full); } catch {} }
    }
  }
  return { ok: saved.length > 0, folder: path.resolve(folder), paths: saved, count: saved.length, failed };
}

// Files Prodi must never open by itself: anything macOS would run, install, mount, unpack, or that a browser-like viewer would
// script (html, svg), and macros. These are shown in Finder instead, where Gatekeeper and the person decide.
const NEVER_OPEN = /\.(app|command|tool|sh|bash|zsh|csh|fish|py|pl|rb|js|mjs|cjs|jar|pkg|mpkg|dmg|scpt|scptd|applescript|workflow|action|terminal|exe|bat|cmd|msi|prefpane|kext|plugin|webloc|inetloc|fileloc|url|zip|xip|tar|gz|tgz|bz2|xz|7z|rar|iso|img|cdr|sparseimage|sparsebundle|mobileconfig|configprofile|shortcut|osax|bundle|framework|dylib|so|qlgenerator|saver|widget|wflow|html|htm|xhtml|shtml|svg|svgz|xsl|xslt|swf|hta|jnlp|ps1|psm1|vbs|vbe|wsf|lnk|scr|pif|com|docm|dotm|xlsm|xltm|xlsb|pptm|potm|ppam|ppsm|sldm|xlam|slk|iqy|webarchive|plist|download|pyc|pyw|php|dmgpart)$/i;
const attachNeedsReveal = (file) => NEVER_OPEN.test(String(file || ''));

module.exports = { attachNeedsReveal, attachSource, attachFileName, attachFreeName, attachCopyTo, attachCopyAll };
