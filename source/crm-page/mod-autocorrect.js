// Autocorrect: when a word is finished (space or punctuation, Enter) and the Mac's spell checker has one clearly best fix,
// the word is replaced, in inputs, textareas and rich editors alike. Spell checking itself (red underlines, right click
// menu) comes from the main process through the preload's spell check provider; this file adds the replacing, tells the
// main process the settings, and refreshes underlines after "Add to dictionary" or "Ignore".
// Undo: Backspace right after a correction, or Undo, puts the typed word back and it is not corrected again.
(() => {
  if (typeof document === "undefined" || window.__prodiAutocorrect) return;
  const bridge = window.prodiBridge;
  if (!bridge || !bridge.spellFix) return;
  window.__prodiAutocorrect = true;

  const settings = () => { try { return It().settings || {}; } catch { return {}; } };
  const spellOn = () => settings().spellcheck !== false;
  const autoOn = () => spellOn() && settings().autocorrect !== false;

  // ---- tell the main process the settings (debounced; also when the language changes)
  let pushed = "";
  function pushConfig() {
    try {
      const s = settings();
      const lang = String(typeof prodiNorm === "function" ? prodiNorm(s.language) : s.language || "en").slice(0, 2).toLowerCase();
      const langs = [...new Set([lang, "en"])];
      const labels = { add: x("Add to dictionary"), ignore: x("Ignore"), none: x("No suggestions") };
      const next = { enabled: s.spellcheck !== false, autocorrect: s.autocorrect !== false, langs, labels };
      const key = JSON.stringify(next);
      if (key === pushed) return;
      pushed = key;
      cache.clear();
      bridge.spellConfig(next);
    } catch {}
  }
  let pushTimer = 0;
  const schedulePush = () => { window.clearTimeout(pushTimer); pushTimer = window.setTimeout(pushConfig, 250); };
  const cache = new Map();
  window.setTimeout(() => { try { zt.subscribe(schedulePush); } catch {} pushConfig(); }, 900);

  // ---- redraw underlines after the dictionary changed: flip the spellcheck attribute on editable fields
  function recheck() {
    cache.clear();
    const fields = document.querySelectorAll("input[type=text],input:not([type]),input[type=search],textarea,[contenteditable=true],[contenteditable='']");
    fields.forEach((el) => {
      const had = el.getAttribute("spellcheck");
      if (had === "false") return;
      el.setAttribute("spellcheck", "false");
      el.setAttribute("spellcheck", had === null ? "true" : had);
    });
  }
  if (bridge.onSpellRefresh) bridge.onSpellRefresh(() => window.setTimeout(recheck, 30));

  // ---- field rules
  const SECRET = /(api.?key|token|secret|passw|passcode|^url$|e-?mail|username|license|iban)/i;
  const SEARCHY = /(search|find|filter|buscar|filtrar)/i;
  const BAD_TYPES = new Set(["password", "email", "url", "number", "tel", "hidden", "date", "time", "datetime-local", "month", "week", "color", "range", "file"]);
  function fieldKind(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el instanceof HTMLTextAreaElement) return "text";
    if (el instanceof HTMLInputElement) {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      return t === "text" || t === "search" ? "text" : null;
    }
    return el.isContentEditable ? "ce" : null;
  }
  function eligible(el) {
    const kind = fieldKind(el);
    if (!kind) return false;
    if (el.closest("[data-no-autocorrect]")) return false;
    if (el.closest("[spellcheck=false]") || el.getAttribute("autocorrect") === "off") return false;
    if (kind === "ce" && el.closest("pre,code,kbd,samp")) return false;
    if (kind === "text") {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (BAD_TYPES.has(t) || t === "search") return false;
      const ac = (el.getAttribute("autocomplete") || "").toLowerCase();
      if (/password|one-time|email|url|username/.test(ac)) return false;
      if (SECRET.test((el.name || "") + " " + (el.id || "") + " " + (el.getAttribute("aria-label") || "")) || /api key|token|secret|password|https?:|@/i.test(el.placeholder || "")) return false;
      const role = (el.getAttribute("role") || "").toLowerCase();
      if (role === "searchbox" || role === "combobox") return false;
      if (el.closest(".prodi-search,.command-field,.command-panel,[role=search],[class*=search i],[class*=filter i]")) return false;
      if (SEARCHY.test((el.placeholder || "") + " " + (el.getAttribute("aria-label") || ""))) return false;
      if (el.closest("pre,code,.mcp-code")) return false;
    }
    return true;
  }

  // ---- text context around the caret
  const WORD = /[\p{L}\p{M}\p{N}_]+(?:['’][\p{L}\p{M}\p{N}_]+)*$/u;
  const TRAIL = /[.,;:!?)\]}"'’”»…،؛؟]+$/u;
  const isWs = (c) => c === " " || c === " ";
  function context(el) {
    if (fieldKind(el) === "text") {
      if (el.selectionStart !== el.selectionEnd || el.selectionStart == null) return null;
      return { el, kind: "text", text: el.value, caret: el.selectionStart };
    }
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
    let node = sel.anchorNode, caret = sel.anchorOffset;
    if (node && node.nodeType === 1) { const c = node.childNodes[caret - 1]; if (c && c.nodeType === 3) { node = c; caret = c.data.length; } else return null; }
    if (!node || node.nodeType !== 3 || !el.contains(node)) return null;
    const par = node.parentElement;
    if (par && par.closest("a,code,pre,kbd,samp")) return null;
    return { el, kind: "ce", node, text: node.data, caret };
  }
  // Finds the word that was just finished. `trigLen` is how many trigger characters sit between the word and the caret.
  function findWord(ctx, trigLen) {
    const before = ctx.text.slice(0, ctx.caret - trigLen);
    let end = before.length;
    if (trigLen && isWs(ctx.text[ctx.caret - 1] || "")) { const m = before.match(TRAIL); if (m) end -= m[0].length; }
    const head = before.slice(0, end);
    const m = head.match(WORD);
    if (!m) return null;
    const word = m[0], start = end - word.length;
    if (/[\d_]/.test(word) || word.length < 3 || word.length > 32) return null;
    // the token around it: prefix glued to the word decides URLs, tags, paths, code
    const ws = Math.max(head.lastIndexOf(" "), head.lastIndexOf(" "), head.lastIndexOf("\n"));
    const prefix = head.slice(ws + 1, start);
    if (prefix && !/^[("'“‘\[¿¡]+$/.test(prefix)) return null;
    if (word === word.toUpperCase() || /\p{Ll}\p{Lu}/u.test(word)) return null;
    const rest = ctx.text.slice(ctx.caret - trigLen + trigLen);
    let lead = ctx.text.slice(0, start);
    if (ctx.kind === "ce") {
      const block = ctx.node.parentElement && ctx.node.parentElement.closest("p,li,h1,h2,h3,h4,h5,h6,blockquote,div");
      if (block) { try { const r = document.createRange(); r.setStart(block, 0); r.setEnd(ctx.node, start); lead = r.toString(); } catch {} }
    }
    const first = word[0];
    const capital = first !== first.toLowerCase() && first === first.toUpperCase();
    const sentenceStart = (() => { const t = lead.replace(/[\s "'“‘(\[¿¡*_~>-]+$/u, ""); return !t || /[.!?؟…:]$/.test(t) || /\n\s*$/.test(lead); })();
    return { word, start, end, proper: capital && !sentenceStart, rest };
  }

  // ---- capital letters: the first word of a sentence, a line or a title, and a lone "i" in English
  const ABBREV = /(?:^|[\s(])(?:e\.g|i\.e|vs|etc|dr|mr|mrs|ms|prof|approx|no|inc|ltd|st|fig)\.$/i;
  function capitalize(ctx, trigLen) {
    const before = ctx.text.slice(0, ctx.caret - trigLen);
    let end = before.length;
    const trail = before.match(TRAIL);
    if (trail) end -= trail[0].length;
    const head = before.slice(0, end);
    const m = head.match(WORD);
    if (!m) return null;
    const word = m[0], start = end - word.length;
    if (/[\d_]/.test(word) || word !== word.toLowerCase() || word[0] === word[0].toUpperCase()) return null;
    const ws = Math.max(head.lastIndexOf(" "), head.lastIndexOf(" "), head.lastIndexOf("\n"));
    const prefix = head.slice(ws + 1, start);
    if (prefix && !/^[("'“‘\[¿¡]+$/.test(prefix)) return null;
    const lang = (document.documentElement.lang || "en").slice(0, 2).toLowerCase();
    let lead = ctx.text.slice(0, start);
    if (ctx.kind === "ce") {
      const block = ctx.node.parentElement && ctx.node.parentElement.closest("p,li,h1,h2,h3,h4,h5,h6,blockquote,div");
      if (block) { try { const r = document.createRange(); r.setStart(block, 0); r.setEnd(ctx.node, start); lead = r.toString(); } catch {} }
    }
    const t = lead.replace(/[\s "'“‘(\[¿¡*_~>-]+$/u, "");
    const sentenceStart = !t || /[.!?؟…]$/.test(t) && !ABBREV.test(t) || /\n\s*$/.test(lead);
    const loneI = lang === "en" && /^i(?:['’](?:m|ll|ve|d))?$/.test(word);
    if (!sentenceStart && !loneI) return null;
    const text = word[0].toLocaleUpperCase(lang) + word.slice(1);
    return text === word ? null : { start, end: start + word.length, text };
  }

  // ---- replacing text
  let selfEdit = false;
  function replace(ctx, start, end, text) {
    const el = ctx.el;
    const tail = ctx.caret - end; // characters between the word and the caret
    selfEdit = true;
    try {
      if (ctx.kind === "text") {
        el.setSelectionRange(start, end);
        let ok = false;
        try { ok = document.execCommand("insertText", false, text); } catch {}
        if (!ok) {
          const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
          setter.call(el, el.value.slice(0, start) + text + el.value.slice(end));
          el.dispatchEvent(new Event("input", { bubbles: true }));
        }
        const c = start + text.length + tail;
        el.setSelectionRange(c, c);
      } else {
        const r = document.createRange();
        r.setStart(ctx.node, start); r.setEnd(ctx.node, end);
        const sel = window.getSelection();
        sel.removeAllRanges(); sel.addRange(r);
        document.execCommand("insertText", false, text);
        for (let i = 0; i < tail; i++) sel.modify("move", "forward", "character");
      }
    } finally { selfEdit = false; }
  }

  const noFix = new Set();
  let last = null; // the last correction: { el, orig, fixed, tail }
  function matchCase(typed, best) {
    const first = typed[0];
    if (first !== first.toLowerCase() && best[0] === best[0].toLowerCase()) return best[0].toUpperCase() + best.slice(1);
    return best;
  }
  function applyFix(el, found, ctxNow, fresh) {
    const key = (found.proper ? "P" : "p") + found.word;
    const go = (res) => {
      if (!res || !res.best || document.activeElement !== el && !(el.contains && el.contains(document.activeElement))) return;
      const ctx = fresh ? context(el) : ctxNow;
      if (!ctx || ctx.text.slice(found.start, found.end) !== found.word || ctx.caret < found.end) return;
      if (noFix.has(found.word.toLowerCase())) return;
      const fixed = matchCase(found.word, res.best);
      if (fixed === found.word) return;
      const tail = ctx.caret - found.end;
      replace(ctx, found.start, found.end, fixed);
      last = { el, orig: found.word, fixed, tail };
    };
    if (cache.has(key)) { const v = cache.get(key); if (v && v.then) v.then(go); else go(v); return !!(v && !v.then && v.best); }
    const pr = bridge.spellFix(found.word, { proper: found.proper }).then((res) => { cache.set(key, res); if (cache.size > 400) cache.delete(cache.keys().next().value); return res; }, () => null);
    cache.set(key, pr);
    pr.then((res) => { if (cache.get(key) === pr) cache.set(key, res); go(res); });
    return false;
  }

  // ---- events
  let composing = false;
  document.addEventListener("compositionstart", () => { composing = true; }, true);
  document.addEventListener("compositionend", () => { composing = false; }, true);
  const IMMEDIATE = new Set([",", ";", ":", "!", "?", ")", "]", "}", "\"", "’", "”", "»", "،", "؛", "؟"]);
  let prefetchTimer = 0;

  document.addEventListener("input", (e) => {
    if (selfEdit || composing || e.isComposing) return;
    last = null;
    const el = e.target;
    if (!autoOn() || !eligible(el)) return;
    const trig = e.inputType === "insertText" && typeof e.data === "string" && e.data.length === 1 ? e.data : "";
    if (trig && (isWs(trig) || IMMEDIATE.has(trig))) {
      const ctx = context(el);
      if (!ctx || ctx.caret < 2) return;
      let found = findWord(ctx, 1);
      const upper = capitalize(ctx, 1);
      if (upper) {
        // the capital goes in first; the spell check then looks at the capitalised word, so "teh" at a sentence start becomes "The"
        const caret = ctx.caret;
        replace(ctx, upper.start, upper.end, upper.text);
        const now = context(el);
        if (found && now && found.start === upper.start && found.end === upper.end) found = { ...found, word: upper.text, proper: !1 };
        else if (!found || !now) return;
        if (now) { ctx.text = now.text; ctx.caret = now.caret; ctx.node = now.node; }
        else ctx.caret = caret;
      }
      if (found && !noFix.has(found.word.toLowerCase())) applyFix(el, found, ctx, true);
      return;
    }
    if (trig === ".") return;
    window.clearTimeout(prefetchTimer);
    prefetchTimer = window.setTimeout(() => {
      if (document.activeElement !== el && !el.contains(document.activeElement)) return;
      const ctx = context(el);
      if (!ctx) return;
      const found = findWord(ctx, 0);
      if (!found || found.end !== ctx.caret) return;
      const key = (found.proper ? "P" : "p") + found.word;
      if (cache.has(key)) return;
      const pr = bridge.spellFix(found.word, { proper: found.proper }).then((r) => { cache.set(key, r); return r; }, () => null);
      cache.set(key, pr);
    }, 180);
  }, true);

  function revert() {
    if (!last) return false;
    const el = last.el;
    const ctx = context(el);
    if (!ctx || !el.isConnected) return false;
    const endWord = ctx.caret - last.tail;
    const startWord = endWord - last.fixed.length;
    if (startWord < 0 || ctx.text.slice(startWord, endWord) !== last.fixed) return false;
    noFix.add(last.orig.toLowerCase());
    const orig = last.orig;
    last = null;
    replace(ctx, startWord, endWord, orig);
    return true;
  }

  document.addEventListener("keydown", (e) => {
    if (composing || e.isComposing || e.keyCode === 229) return;
    const el = e.target;
    if (e.key === "Backspace" && last && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && last.el === el) {
      if (revert()) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z" && last && last.el === el) {
      if (fieldKind(el) === "ce") { if (revert()) { e.preventDefault(); e.stopPropagation(); } }
      else { noFix.add(last.orig.toLowerCase()); last = null; }
      return;
    }
    if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey && autoOn() && eligible(el)) {
      const ctx = context(el);
      if (!ctx) return;
      const found = findWord(ctx, 0);
      if (!found || found.end !== ctx.caret || noFix.has(found.word.toLowerCase())) return;
      const key = (found.proper ? "P" : "p") + found.word;
      const v = cache.get(key);
      if (v && !v.then && v.best) applyFix(el, found, ctx, false);
    }
  }, true);
})();
