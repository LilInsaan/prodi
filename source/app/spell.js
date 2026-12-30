// Spelling for every text field. The page asks, this file answers: which words are misspelled (red underline), and what
// the best fix is (autocorrect and the right click menu). The words are checked by the Mac's own spell checker
// (NSSpellChecker), kept in one small helper process that starts on the first request and stops after 5 idle minutes.
// It works offline. macOS fetches a language's dictionary itself the first time it is used (Turkish, for example);
// that one download needs a network, after that it is local.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { writeFileAtomically } = require('./atomic-write');

const BRIDGE = `
ObjC.import('AppKit'); ObjC.import('Foundation'); ObjC.import('stdlib');
const sc = $.NSSpellChecker.sharedSpellChecker;
const loaded = {};
function ready(l) { if (!loaded[l]) { sc.setLanguage($(l)); loaded[l] = true; } }
function bad(w, l) { ready(l); return sc.checkSpellingOfStringStartingAtLanguageWrapInSpellDocumentWithTagWordCount($(w), 0, $(l), false, 0, null).length > 0; }
function guess(w, l) { ready(l); const r = ObjC.deepUnwrap(sc.guessesForWordRangeInStringLanguageInSpellDocumentWithTag($.NSMakeRange(0, w.length), $(w), $(l), 0)); return Array.isArray(r) ? r.slice(0, 8) : []; }
const avail = ObjC.deepUnwrap(sc.availableLanguages);
function handle(q) {
  if (q.op === 'check') {
    const out = [];
    for (const w of q.words) { let isBad = true; for (const l of q.langs) { if (!bad(w, l)) { isBad = false; break; } } if (isBad) out.push(w); }
    return { id: q.id, bad: out };
  }
  if (q.op === 'suggest') { const res = {}; for (const l of q.langs) res[l] = guess(q.word, l); return { id: q.id, sugg: res }; }
  return { id: q.id, error: 'op' };
}
const inp = $.NSFileHandle.fileHandleWithStandardInput;
const out = $.NSFileHandle.fileHandleWithStandardOutput;
function send(o) { out.writeData($(JSON.stringify(o) + '\\n').dataUsingEncoding($.NSUTF8StringEncoding)); }
send({ ready: true, langs: avail });
let buf = '';
for (;;) {
  const d = inp.availableData;
  if (!d || Number(d.length) === 0) break;
  buf += ObjC.unwrap($.NSString.alloc.initWithDataEncoding(d, $.NSUTF8StringEncoding));
  let i;
  while ((i = buf.indexOf('\\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    try { send(handle(JSON.parse(line))); } catch (e) { send({ error: String(e) }); }
  }
}
$.exit(0);
`;

// Typos that are certain. Only used when the checker also flags the word.
const TYPOS = {
  en: { teh: 'the', adn: 'and', taht: 'that', thier: 'their', recieve: 'receive', seperate: 'separate', definately: 'definitely', occured: 'occurred', untill: 'until', wich: 'which', becuase: 'because', alot: 'a lot', tommorow: 'tomorrow', tomorow: 'tomorrow', accomodate: 'accommodate', beleive: 'believe', freind: 'friend', wierd: 'weird', goverment: 'government', enviroment: 'environment', adress: 'address', begining: 'beginning', calender: 'calendar', collegue: 'colleague', comming: 'coming', diffrent: 'different', existance: 'existence', foriegn: 'foreign', happend: 'happened', immediatly: 'immediately', knowlege: 'knowledge', neccessary: 'necessary', noticable: 'noticeable', realy: 'really', refered: 'referred', sucessful: 'successful', suprise: 'surprise', truely: 'truly', usualy: 'usually', youre: "you're", dont: "don't", doesnt: "doesn't", didnt: "didn't", isnt: "isn't", wasnt: "wasn't", couldnt: "couldn't", shouldnt: "shouldn't", wouldnt: "wouldn't", cant: "can't", havent: "haven't", hasnt: "hasn't", arent: "aren't", thats: "that's", whats: "what's" },
  es: { tambien: 'también', aqui: 'aquí', asi: 'así', ademas: 'además', despues: 'después', telefono: 'teléfono', informacion: 'información', reunion: 'reunión', direccion: 'dirección', manana: 'mañana', pagina: 'página', facil: 'fácil', dificil: 'difícil' },
  tr: { toplanti: 'toplantı', bugun: 'bugün', icin: 'için', degil: 'değil', gorev: 'görev', tesekkurler: 'teşekkürler', lutfen: 'lütfen', musteri: 'müşteri', siparis: 'sipariş', yarin: 'yarın', calisma: 'çalışma' }
};
const KEEP = new Set(['thx', 'pls', 'plz', 'tmrw', 'tho', 'imo', 'fyi', 'brb', 'idk', 'lol', 'omg', 'btw', 'wanna', 'gonna', 'gotta', 'kinda', 'bday', 'info', 'app', 'apps', 'docs', 'doc', 'etc', 'vs', 'tbh', 'asap', 'yeah', 'yep', 'nope', 'ok', 'okay', 'wifi', 'email', 'emails', 'online', 'login', 'signup', 'todo', 'todos', 'dev', 'devs', 'repo', 'config']);

function registerSpell({ app, ipcMain, BrowserWindow }) {
  const config = { enabled: true, autocorrect: true, langs: ['en'], labels: {} };
  const dictFile = () => path.join(app.getPath('userData'), 'spelling-dictionary.json');
  const userWords = new Set();
  const ignored = new Set();
  try { for (const w of JSON.parse(fs.readFileSync(dictFile(), 'utf8'))) if (typeof w === 'string') userWords.add(w.toLowerCase()); } catch {}
  const saveWords = () => { try { writeFileAtomically(dictFile(), JSON.stringify([...userWords])); } catch {} };

  // ---- the helper process
  let proc = null, buf = '', ready = null, nextId = 0, idle = null, available = null;
  const pending = new Map();
  const stop = () => { if (proc) { try { proc.kill(); } catch {} } proc = null; ready = null; for (const [, p] of pending) p(null); pending.clear(); };
  function start() {
    if (proc) return ready;
    if (process.platform !== 'darwin') return Promise.resolve(false);
    buf = '';
    proc = spawn('/usr/bin/osascript', ['-l', 'JavaScript', '-e', BRIDGE], { stdio: ['pipe', 'pipe', 'ignore'] });
    const me = proc;
    me.stdout.setEncoding('utf8'); // a letter can be split between two parts
    me.stdin.on('error', () => {}); // the helper stopped; its exit below cleans up
    ready = new Promise((resolve) => {
      me.stdout.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          let o; try { o = JSON.parse(line); } catch { continue; }
          if (o.ready) { available = new Set((o.langs || []).map((l) => l.split('_')[0])); resolve(true); }
          else if (pending.has(o.id)) { const p = pending.get(o.id); pending.delete(o.id); p(o); }
        }
      });
      me.on('exit', () => { if (proc === me) { proc = null; ready = null; for (const [, p] of pending) p(null); pending.clear(); } resolve(false); });
      me.on('error', () => resolve(false));
    });
    return ready;
  }
  async function ask(q) {
    if (!(await start())) return null;
    clearTimeout(idle);
    idle = setTimeout(stop, 5 * 60 * 1000);
    return new Promise((resolve) => {
      q.id = ++nextId;
      const t = setTimeout(() => { pending.delete(q.id); resolve(null); }, 4000);
      pending.set(q.id, (o) => { clearTimeout(t); resolve(o); });
      try { proc.stdin.write(JSON.stringify(q) + '\n'); } catch { resolve(null); }
    });
  }
  app.on('will-quit', stop);

  // ---- which languages to use for a word
  function langsFor(word) {
    if (/[؀-ۿ]/.test(word)) return ['ar'];
    const set = config.langs.filter((l) => l !== 'ar');
    if (!set.length) set.push('en');
    if (/[ğşıİ]/.test(word) && !set.includes('tr')) set.push('tr');
    if (/[ñ¿¡áéíóú]/i.test(word) && !set.includes('es')) set.push('es');
    return available ? set.filter((l) => available.has(l)) : set;
  }
  const skipFlag = (w) => w.length < 2 || /[\d_]/.test(w) || (w === w.toUpperCase() && /\p{L}/u.test(w)) || userWords.has(w.toLowerCase()) || ignored.has(w.toLowerCase());

  const badCache = new Map();
  async function check(words) {
    if (!config.enabled || !Array.isArray(words)) return [];
    const out = [], ask1 = [];
    for (const w of words.slice(0, 200)) {
      if (typeof w !== 'string' || skipFlag(w)) continue;
      const key = langsFor(w).join(',') + ':' + w;
      if (badCache.has(key)) { if (badCache.get(key)) out.push(w); } else ask1.push([w, key]);
    }
    for (const [w, key] of ask1) {
      const r = await ask({ op: 'check', words: [w], langs: langsFor(w) });
      if (!r || !r.bad) continue;
      const isBad = r.bad.includes(w);
      badCache.set(key, isBad);
      if (badCache.size > 5000) badCache.delete(badCache.keys().next().value);
      if (isBad) out.push(w);
    }
    return out;
  }

  // ---- distance with cheap accent differences
  const fold = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ç/g, 'c').replace(/ö/g, 'o').replace(/ü/g, 'u');
  function dist(a, b) {
    a = a.toLowerCase(); b = b.toLowerCase();
    const n = a.length, m = b.length, d = [];
    for (let i = 0; i <= n; i++) { d.push(new Array(m + 1).fill(0)); d[i][0] = i; }
    for (let j = 0; j <= m; j++) d[0][j] = j;
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const sub = a[i - 1] === b[j - 1] ? 0 : fold(a[i - 1]) === fold(b[j - 1]) ? 0.4 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + sub);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[n][m];
  }

  const fixCache = new Map();
  async function fix(word, options) {
    const res = { bad: false, best: null, list: [] };
    if (!config.enabled || typeof word !== 'string' || word.length > 40 || skipFlag(word)) return res;
    const proper = !!(options && options.proper);
    const key = (proper ? 'P' : 'p') + langsFor(word).join(',') + ':' + word;
    if (fixCache.has(key)) return fixCache.get(key);
    const langs = langsFor(word);
    const flagged = await check([word]);
    if (!flagged.length) { remember(key, res); return res; }
    res.bad = true;
    const r = await ask({ op: 'suggest', word, langs });
    const per = (r && r.sugg) || {};
    const seen = new Set();
    const rows = [];
    for (const l of langs) (per[l] || []).forEach((w, rank) => { if (!seen.has(w)) { seen.add(w); rows.push({ w, l, rank }); } });
    // right click list: best languages first, then by rank
    res.list = rows.sort((a, b) => a.rank - b.rank).map((x) => x.w).slice(0, 6);
    res.best = config.autocorrect ? decide(word, langs, rows, proper) : null;
    remember(key, res);
    return res;
  }
  function remember(key, v) { fixCache.set(key, v); if (fixCache.size > 800) fixCache.delete(fixCache.keys().next().value); }

  function decide(word, langs, rows, proper) {
    const lower = word.toLowerCase();
    if (KEEP.has(lower) || word.length < 3) return null;
    for (const l of langs) { const t = TYPOS[l]; if (t && Object.prototype.hasOwnProperty.call(t, lower)) return t[lower]; }
    const maxD = word.length >= 7 ? 2 : 1;
    const cands = rows.filter((c) => c.rank < 3 && !/[\s]/.test(c.w) && !/-/.test(c.w) && c.w.length >= 2).map((c) => ({ ...c, d: dist(word, c.w) }));
    if (!cands.length) return null;
    for (const c of cands) c.t = transposed(lower, c.w.toLowerCase()) ? 0 : 1;
    cands.sort((a, b) => a.d - b.d || a.t - b.t || a.rank - b.rank);
    const best = cands[0];
    if (best.d > maxD || (best.rank !== 0 && best.t !== 0)) return null;
    // another language with an equal claim: do nothing
    if (cands.some((c) => c !== best && c.w.toLowerCase() !== best.w.toLowerCase() && c.l !== best.l && c.rank === 0 && c.d <= best.d && best.rank === 0)) return null;
    const bf = fold(best.w), wf = fold(word);
    if (bf[0] !== wf[0] && !(bf.slice(0, 2) === wf.slice(0, 2).split('').reverse().join(''))) return null;
    if (proper) {
      const caseOnly = best.w.toLowerCase() === lower;
      const swap = dist(word.toLowerCase(), best.w.toLowerCase()) === 1 && best.w.length === word.length && fold(best.w) !== wf && [...word].some((ch, i) => ch.toLowerCase() !== best.w[i].toLowerCase()) && transposed(lower, best.w.toLowerCase());
      if (!caseOnly && !swap) return null;
    }
    return best.w;
  }
  function transposed(a, b) {
    if (a.length !== b.length) return false;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return i < a.length - 1 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }

  // ---- messages from the page
  ipcMain.on('spell:config', (_e, c) => {
    if (!c || typeof c !== 'object') return;
    const langs = Array.isArray(c.langs) ? c.langs.filter((l) => typeof l === 'string' && /^[a-z]{2,3}$/.test(l)).slice(0, 4) : ['en'];
    if (!langs.includes('en')) langs.push('en');
    const changed = config.enabled !== (c.enabled !== false) || config.autocorrect !== (c.autocorrect !== false) || config.langs.join() !== langs.join();
    config.enabled = c.enabled !== false;
    config.autocorrect = config.enabled && c.autocorrect !== false;
    config.langs = langs;
    if (c.labels && typeof c.labels === 'object') config.labels = c.labels;
    if (changed) { fixCache.clear(); badCache.clear(); refresh(); }
  });
  ipcMain.handle('spell:check', (_e, words) => check(words));
  ipcMain.handle('spell:fix', (_e, word, options) => fix(word, options));
  function refresh() { for (const w of BrowserWindow.getAllWindows()) { try { if (!w.isDestroyed()) w.webContents.send('spell:refresh'); } catch {} } }

  const label = (k, fallback) => (config.labels && typeof config.labels[k] === 'string' && config.labels[k]) || fallback;
  // Items for the right click menu on a misspelled word.
  async function menuItems(window, params) {
    const word = params.misspelledWord;
    const items = [];
    const r = await fix(word, { proper: false });
    let list = r.list;
    if (!list.length && params.dictionarySuggestions) list = params.dictionarySuggestions.slice(0, 6);
    for (const s of list) items.push({ label: s, click: () => window.webContents.replaceMisspelling(s) });
    if (!list.length) items.push({ label: label('none', 'No suggestions'), enabled: false });
    items.push({ type: 'separator' });
    items.push({ label: label('add', 'Add to dictionary'), click: () => { userWords.add(word.toLowerCase()); saveWords(); fixCache.clear(); badCache.clear(); refresh(); } });
    items.push({ label: label('ignore', 'Ignore'), click: () => { ignored.add(word.toLowerCase()); fixCache.clear(); badCache.clear(); refresh(); } });
    items.push({ type: 'separator' });
    return items;
  }
  return { menuItems, label, config };
}
module.exports = { registerSpell };
