// ====================================================================================================
// Christmas mode v5: the art. One painted look for everything: every shape is filled with a soft light-to-shade gradient of its own
// colour and edged with a thin darker tone of that colour (no black outlines), eyes have a glint, glass has a highlight and lights
// glow. Drawn as SVG strings; the animation lives in mod-xmas.js (Santa's flight) and mod-xmas-visitors.js (the visitors), which
// call the builders here. The gradients live in one hidden <svg> in the page, made the first time a colour is used.
//
// Nothing here touches the page or real data: these are only shapes. The part names (data-r="...") are the handles the animation
// code moves; they are listed next to each builder.
// ====================================================================================================

const prodiToon32 = (() => {
  const OL = "#2a2026";                       // pupils, brows and fine lines
  const f1 = (n) => Math.round(n * 10) / 10;
  // colour helpers: a 6 digit hex, a mix towards white ("w") or a deep warm shade ("k")
  const hex = (c) => { let h = String(c || "").trim().toLowerCase(); if (/^#[0-9a-f]{3}$/.test(h)) h = "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; return /^#[0-9a-f]{6}$/.test(h) ? h : null; };
  const mix = (c, to, t) => { const h = hex(c); if (!h) return c; const b = to === "w" ? [255, 255, 255] : [24, 16, 26]; return "#" + [1, 3, 5].map((i, k) => { const v = parseInt(h.slice(i, i + 2), 16); return Math.round(v + (b[k] - v) * t).toString(16).padStart(2, "0"); }).join(""); };
  const light = (c) => { const h = hex(c); if (!h) return 0; return (0.3 * parseInt(h.slice(1, 3), 16) + 0.59 * parseInt(h.slice(3, 5), 16) + 0.11 * parseInt(h.slice(5, 7), 16)) / 255; };
  const edge = (fill) => (hex(fill) ? mix(fill, "k", light(fill) > 0.85 ? 0.24 : 0.45) : OL);
  // the soft volume gradient of a colour (lit from the top left), registered once in a hidden defs block
  const vols = { defs: null, ids: new Set() };
  function vol(fill) {
    const h = hex(fill);
    if (!h || typeof document === "undefined" || !document.body) return fill;
    if (!vols.defs || !vols.defs.isConnected) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("aria-hidden", "true"); svg.setAttribute("width", "0"); svg.setAttribute("height", "0");
      svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none";
      vols.defs = document.createElementNS("http://www.w3.org/2000/svg", "defs"); svg.appendChild(vols.defs); document.body.appendChild(svg); vols.ids.clear();
    }
    const id = "xv" + h.slice(1);
    if (!vols.ids.has(id)) {
      vols.ids.add(id);
      vols.defs.insertAdjacentHTML("beforeend", '<linearGradient id="' + id + '" x1="0.2" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="' + mix(h, "w", 0.3) + '"/><stop offset="0.45" stop-color="' + h + '"/><stop offset="1" stop-color="' + mix(h, "k", 0.24) + '"/></linearGradient>');
    }
    return "url(#" + id + ")";
  }
  // a glass or metal ball: radial light from the top left
  function glass(fill) {
    const h = hex(fill);
    if (!h || typeof document === "undefined" || !document.body) return fill;
    vol(h);
    const id = "xg" + h.slice(1);
    if (!vols.ids.has(id)) {
      vols.ids.add(id);
      vols.defs.insertAdjacentHTML("beforeend", '<radialGradient id="' + id + '" cx="0.36" cy="0.32" r="0.72"><stop offset="0" stop-color="' + mix(h, "w", 0.7) + '"/><stop offset="0.28" stop-color="' + mix(h, "w", 0.18) + '"/><stop offset="0.7" stop-color="' + h + '"/><stop offset="1" stop-color="' + mix(h, "k", 0.38) + '"/></radialGradient>');
    }
    return "url(#" + id + ")";
  }
  const st = (w, fill) => ' stroke="' + edge(fill) + '" stroke-width="' + f1(w * 0.5) + '" stroke-linejoin="round" stroke-linecap="round"';
  // a shape with its volume gradient and a thin edge in a darker tone of its colour
  const sh = (d, fill, w) => '<path d="' + d + '" fill="' + vol(fill) + '"' + st(w == null ? 2.6 : w, fill) + "/>";
  // a shape with a fill and no outline (a flat shadow or highlight sitting inside an outlined shape)
  const fl = (d, fill, extra) => '<path d="' + d + '" fill="' + fill + '"' + (extra || "") + "/>";
  const ci = (x, y, r, fill, w) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + (w === 0 ? fill : vol(fill)) + '"' + st(w == null ? 2.2 : w, fill) + "/>";
  const el = (x, y, rx, ry, fill, w, rot) => '<ellipse cx="' + x + '" cy="' + y + '" rx="' + rx + '" ry="' + ry + '" fill="' + (w === 0 ? fill : vol(fill)) + '"' + (w === 0 ? "" : st(w == null ? 2.2 : w, fill)) + (rot ? ' transform="rotate(' + rot + " " + x + " " + y + ')"' : "") + "/>";
  // a line (no fill): colour, width
  const ln = (d, col, w, extra) => '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"' + (extra || "") + "/>";

  const C = {
    red: "#dc2f2a", redD: "#a91f24", white: "#ffffff", cream: "#f3ece0", creamD: "#d9cfbf", skin: "#f9c9a2", skinD: "#e8a07c", cheek: "#f08a80",
    gold: "#f4b934", goldD: "#c78a17", brown: "#bb7b3d", brownD: "#8f5a2b", tan: "#ecd5a0", green: "#2fa062", greenD: "#1c6e43", blue: "#4a8be0", blueD: "#2c5fae",
    grin: "#8fcb4a", grinD: "#5f9a2c", grinDD: "#3c6a1e", ink: OL,
  };

  // ------------------------------------------------------------------------------------------------ reindeer
  // data-r (all prefixed "d<i>."): root, tail, headg (rotated about the neck), ant, bell, glow (the lead's nose), and per leg
  // lf / lh / rf / rh: <leg>.h (hip), <leg>.k (knee), <leg>.f (hoof).
  // Fairy lights along the top of the page: warm white glass bulbs on a dark twisted wire that hangs in a natural catenary between hooks
  // (spans of uneven length, each sagging under its own weight). Each bulb is translucent glass with a bright filament core, hanging
  // straight down from its socket; its glow is an HTML halo (breathing in three groups) that falls on the page behind it.
  const BULBS = ["#ffd9a0", "#ffe6b8", "#ffcf8a", "#ffe0a8"];
  function lights(W) {
    let x = 0, k = 0, seed = 7;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    let wire = "", bulbs = "";
    const halos = ["", "", ""];
    while (x < W) {
      const span = Math.min(W - x, 150 + rnd() * 60), sag = span * (0.09 + rnd() * 0.03);
      // a catenary through (x, 2) and (x + span, 2), lowest point sag below
      const a = span * span / (8 * sag), y = (u) => 2 + sag - a * (Math.cosh((u - span / 2) / a) - 1);
      let d = "M" + f1(x) + " 2";
      for (let s = 1; s <= 12; s++) { const u = span * s / 12; d += "L" + f1(x + u) + " " + f1(y(u)); }
      wire += d;
      const per = Math.max(3, Math.round(span / 38));
      for (let i = 1; i <= per; i++) {
        const u = span * i / (per + 1), bx = x + u, by = y(u), col = BULBS[(k * 5 + (k >> 1)) % BULBS.length];
        bulbs += '<g class="xm-b" transform="translate(' + f1(bx) + " " + f1(by) + ')">' +
          '<path d="M0 0V3" stroke="#1a2a1f" stroke-width="1.1"/><rect x="-1.9" y="2.6" width="3.8" height="4.2" rx="0.8" fill="#1f3326"/>' +
          '<path d="M0 6.4C-2.9 6.8 -3.7 10 -3.2 12.6C-2.7 15.2 -1.2 16.8 0 17.6C1.2 16.8 2.7 15.2 3.2 12.6C3.7 10 2.9 6.8 0 6.4Z" fill="' + col + '" fill-opacity="0.55" stroke="' + mix(col, "k", 0.15) + '" stroke-opacity="0.45" stroke-width="0.4"/>' +
          '<g class="xm-core xm-c' + (k % 3) + '"><ellipse cx="0" cy="12.2" rx="2.6" ry="3.8" fill="' + col + '" fill-opacity="0.75"/><ellipse cx="0" cy="12.2" rx="1.5" ry="2.4" fill="#fffaf0"/></g>' +
          '<path d="M-1.9 8.6C-2.3 10 -2.2 11.6 -1.6 12.8" fill="none" stroke="#fff" stroke-width="0.6" stroke-linecap="round" stroke-opacity="0.85"/></g>';
        halos[k % 3] += '<i class="xm-halo" style="left:' + f1(bx) + "px;top:" + f1(by + 12) + "px;--c:" + col + ';--s:26px"></i>';
        k++;
      }
      x += span;
    }
    return halos.map((h) => '<div class="xm-hg">' + h + "</div>").join("") + '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="40" viewBox="0 0 ' + W + ' 40" style="overflow:visible;position:relative">' +
      '<path d="' + wire + '" fill="none" stroke="#14221a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + wire + '" fill="none" stroke="#3b5244" stroke-width="0.5" stroke-dasharray="1.2 1.6" stroke-linecap="round" stroke-opacity="0.8"/>' + bulbs + "</svg>";
  }
  function defs(defsEl, el2) {
    const radial = (id, stops) => { const g = el2("radialGradient", { id, cx: 0.5, cy: 0.5, r: 0.5 }, defsEl); stops.forEach(([o, c, a]) => el2("stop", { offset: o, "stop-color": c, "stop-opacity": a }, g)); };
    radial("xt-lamp", [[0, "#ffd277", 0.55], [0.5, "#ffc060", 0.18], [1, "#ffb050", 0]]);
    radial("xt-nose", [[0, "#ff4a40", 0.7], [1, "#ff4a40", 0]]);
  }

  return { OL, C, f1, st, sh, fl, ci, el, ln, vol, glass, mix, defs, lights };
})();
