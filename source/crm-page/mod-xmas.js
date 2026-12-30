// ====================================================================================================
// Christmas mode v3 (a new build, nothing kept from v2 except the snow flakes the owner approved).
//
// Layers while the mode is on (all outside the routed UI, so no screen change touches them):
//   * snow: the soft round flakes in four depths that fall and sway at different speeds, four tiled layers moved by CSS animations
//     on the compositor. It is created once and lives until Christmas mode is turned off. Focus mode, which removes the title bar,
//     does not stop it.
//   * frost: a static canvas (drawn on resize and theme change) with a light frost on the window edges, a few ice ferns in the
//     bottom corner and a soft drift of snow along the bottom edge, where the visitors stand.
//   * warm light: two soft washes at the top corners that breathe (opacity only), warmer in the dark theme.
//   * a few glass ornaments hanging from the top edge on thin threads, swaying (compositor animation, transform only).
//   * Santa, and the visitors (mod-xmas-visitors.js) and gifts (mod-xmas-gift.js): drawn as layered SVG rigs and animated by
//     one requestAnimationFrame loop that exists only while at least one of them is on the screen.
//
// prodiXmasHost32 is mounted by prodiSnow32 (the title bar). It only attaches the page decorations; the snow and the
// schedules are owned by the engine and released when the season is over.
// ====================================================================================================

// The photoreal Christmas pictures (mod-xmas-art.js) as blob URLs, made once each, so every use shares one decoded image.
const prodiXmasArtUrls = {};
function prodiXmasArtUrl(name) {
  if (prodiXmasArtUrls[name]) return prodiXmasArtUrls[name];
  const art = typeof prodiXmasArt === "object" && prodiXmasArt[name];
  if (!art) return "";
  try {
    const bin = atob(art.src.split(",")[1]), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    prodiXmasArtUrls[name] = URL.createObjectURL(new Blob([bytes], { type: "image/webp" }));
  } catch { prodiXmasArtUrls[name] = art.src; }
  return prodiXmasArtUrls[name];
}
const prodiXmasEngine32 = (() => {
  // the time of Santa's last scheduled flight in this launch (0: none yet); kept outside mount, so turning the mode off and on keeps it
  let santaLast = 0;
  const cfg = { every: 45 * 60 * 1000, firstMin: 25000, firstSpan: 65000, fps: 20 };
  const SNOW_SCALE = 0.5;
  const f1 = (n) => Math.round(n * 10) / 10;
  const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const isDark = () => document.body.classList.contains("theme-dark");
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hidden = () => document.hidden;
  const seasonOn = () => { try { return typeof prodiSeasonNow32 === "function" ? prodiSeasonNow32() === "xmas" : true; } catch { return true; } };
  // The Christmas settings (Settings, Preferences, Christmas; mod-xmas-settings.js): how much snow, the lights, the tree and how often
  // Santa comes. Read live; the engine rebuilds what changed when they change.
  const xset = () => { try { return It().settings || {}; } catch { return {}; } };
  const snowLevel = () => { const v = xset().xmasSnow32; return v === "off" || v === "light" ? v : "full"; };
  // how often Santa flies by, in milliseconds: a preset ("10" to "120" minutes), "custom" (xmasSantaCustom32 minutes, 2 to 600), or never
  const santaEvery = () => {
    const st = xset(), v = st.xmasSantaEvery32;
    if (v === "never") return 0;
    const minutes = v === "custom" ? Math.max(2, Math.min(600, Math.round(Number(st.xmasSantaCustom32) || 45))) : Number(v) > 0 ? Number(v) : 45;
    return minutes * 60 * 1000;
  };
  const SVGNS = "http://www.w3.org/2000/svg";

  // ------------------------------------------------------------------------------------------ snow tiles
  // The same soft round flakes Prodi has always had (a pale blue-grey dot with a soft white glow on a light page, a white
  // dot with a faint blue glow on a dark one). Four seamless tiles are drawn once per theme, each with flakes of one size
  // range; a frame only stamps the tiles, shifted, so it is a few dozen drawImage calls however large the window is.
  const TILES = [
    { T: 512, n: 26, r: [1, 1.8], v: 15, amp: 12, om: 0.62, wind: 2, a: 0.9 },
    { T: 720, n: 34, r: [1.5, 2.6], v: 21, amp: 16, om: 0.5, wind: 3, a: 0.95 },
    { T: 960, n: 36, r: [2.2, 3.4], v: 28, amp: 20, om: 0.42, wind: 4, a: 1 },
  ];
  function tiles(dark) {
    return TILES.map((L, i) => {
      const c = document.createElement("canvas"), g = c.getContext("2d"), rnd = rng(1000 + i * 77), T = L.T;
      c.width = c.height = T;
      g.shadowColor = dark ? "rgba(180, 205, 255, 0.5)" : "rgba(255, 255, 255, 0.95)";
      g.shadowBlur = dark ? 3 : 2;
      g.fillStyle = dark ? "rgb(255, 255, 255)" : "rgb(168, 192, 224)";
      for (let k = 0; k < L.n; k++) {
        const x = rnd() * T, y = rnd() * T, r = L.r[0] + rnd() * (L.r[1] - L.r[0]);
        for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) {
          if (x + dx < -12 || x + dx > T + 12 || y + dy < -12 || y + dy > T + 12) continue;
          if (i >= 2) {
            // near the eye: a soft, out-of-focus flake, bright in the middle and melting into the page
            const R = r * (1.6), gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, R);
            gr.addColorStop(0, dark ? "rgba(255,255,255,0.95)" : "rgba(172,196,228,0.85)"); gr.addColorStop(0.5, dark ? "rgba(236,244,255,0.5)" : "rgba(186,208,236,0.45)"); gr.addColorStop(1, dark ? "rgba(236,244,255,0)" : "rgba(196,216,242,0)");
            g.save(); g.shadowBlur = 0; g.fillStyle = gr; g.beginPath(); g.arc(x + dx, y + dy, R, 0, Math.PI * 2); g.fill(); g.restore();
          } else { g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill(); }
        }
      }
      return { ...L, c, ph: i * 1.9 };
    });
  }

  // ------------------------------------------------------------------------------------------ the stage (one SVG for every actor)
  // Actors are { g: <g>, update(t, dt), done } objects. One requestAnimationFrame loop runs while the set is not empty and the
  // window is visible; the stage is removed with the last actor.
  const actors = new Set();
  let stage = null, stageDefs = null, raf = 0, lastNow = 0;
  const el = (name, attrs, parent) => { const e = document.createElementNS(SVGNS, name); if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  function ensureStage() {
    if (stage) return stage;
    stage = el("svg", { class: "xm-stage", width: window.innerWidth, height: window.innerHeight, "aria-hidden": "true" });
    document.body.appendChild(stage);
    stageDefs = el("defs", null, stage);
    return stage;
  }
  function loop(now) {
    raf = 0;
    if (!actors.size) return;
    const dt = Math.min(0.05, lastNow ? (now - lastNow) / 1000 : 0.016); lastNow = now;
    for (const a of [...actors]) { a.t += dt; try { a.update(a.t, dt); } catch (e) { a.done = true; try { (window.__prodiXmasErrors = window.__prodiXmasErrors || []).push(String((e && e.stack) || e)); } catch {} } if (a.done) endActor(a); }
    if (actors.size && !hidden()) raf = requestAnimationFrame(loop);
    else lastNow = 0;
  }
  function wake() { if (!raf && actors.size && !hidden()) { lastNow = 0; raf = requestAnimationFrame(loop); } }
  function addActor(a) { a.t = 0; ensureStage(); actors.add(a); wake(); return a; }
  function endActor(a) {
    if (!actors.delete(a)) return;
    try { if (a.g) a.g.remove(); if (a.onEnd) a.onEnd(); } catch {}
    if (!actors.size) { if (raf) cancelAnimationFrame(raf); raf = 0; lastNow = 0; if (stage) { stage.remove(); stage = null; stageDefs = null; } }
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
  window.addEventListener("resize", () => { if (stage) { stage.setAttribute("width", window.innerWidth); stage.setAttribute("height", window.innerHeight); } });

  // ------------------------------------------------------------------------------------------ rig helpers
  const T = (x, y, r, sx, sy) => "translate(" + f1(x) + " " + f1(y) + ")" + (r ? " rotate(" + f1(r) + ")" : "") + (sx != null ? " scale(" + f1(sx * 1000) / 1000 + " " + f1((sy == null ? sx : sy) * 1000) / 1000 + ")" : "");
  const setT = (node, x, y, r, sx, sy) => node.setAttribute("transform", T(x, y, r, sx, sy));
  const rad = (d) => d * Math.PI / 180;
  const sinp = (t, f, ph) => Math.sin(2 * Math.PI * f * t + (ph || 0));

  // A gradient factory: ids are unique per stage use.
  function grads(defs, list) {
    list.forEach(([id, stops, dir]) => {
      const g = el("linearGradient", { id, x1: dir ? dir[0] : 0, y1: dir ? dir[1] : 0, x2: dir ? dir[2] : 0, y2: dir ? dir[3] : 1 }, defs);
      stops.forEach(([o, c, a]) => el("stop", { offset: o, "stop-color": c, "stop-opacity": a == null ? 1 : a }, g));
    });
  }
  function radial(defs, id, stops) {
    const g = el("radialGradient", { id, cx: 0.5, cy: 0.5, r: 0.5 }, defs);
    stops.forEach(([o, c, a]) => el("stop", { offset: o, "stop-color": c, "stop-opacity": a }, g));
  }
  // Build SVG from a string inside a group. Returns the group.
  function frag(parent, svg) { const t = document.createElementNS(SVGNS, "g"); t.innerHTML = svg; parent.appendChild(t); return t; }
  const q = (root, k) => root.querySelector('[data-r="' + k + '"]');

  // ------------------------------------------------------------------------------------------ Santa, the sleigh and the team
  // The art is in mod-xmas-toon.js (prodiToon32). This builds the four reindeer and the sleigh into one group and returns its
  // pose(t, amp, o). The pose options o (all 0..1 unless noted) are what the flight gags drive:
  //   mouth  Santa's mouth open (shouting)      map   the map he reads is up      flip  the map turned upside down
  //   dizzy  stars circle his head, hat knocked  look  the team look back at him   shrug Santa shrugs (arms and head)
  //   lean   body lean in degrees (a crash tips the sleigh)    wave  Santa waves
  // The team is drawn from photoreal pictures (mod-xmas-art.js): Santa in his sleigh (a second picture of him waving) and four reindeer,
  // Rudolph in the lead. Each part is an <image> in its own group; the animation moves only those groups. Every part also hangs on a
  // damped spring (angle and height), so a touch gives it a push and it swings, overshoots and settles the way a real thing does.
  // Rig units: the sleigh's top left corner is the origin; anchors (head, hands, sack, back) are where those are in the pictures.
  const xmArt = (name) => prodiXmasArtUrl(name);
  const SLEIGH_W = 300, SLEIGH_H = 250, DEER_W = 176, DEER_H = 154;
  // each reindeer: where its picture's top left sits, its size, its art, the chest (harness) point inside the picture
  const TEAM = [
    { x: 300, y: -4, s: 1, art: "deer", chest: [0.70, 0.50] },
    { x: 440, y: -26, s: 0.88, art: "deer", chest: [0.70, 0.50], far: !0 },
    { x: 590, y: -4, s: 1, art: "deer", chest: [0.70, 0.50] },
    { x: 730, y: -26, s: 0.9, art: "rudolph", chest: [0.76, 0.57], far: !0 },
  ];
  function spring(k, c) { return { a: 0, va: 0, y: 0, vy: 0, k, c }; }
  function springStep(sp, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < n; i++) {
      sp.va += (-sp.k * sp.a - sp.c * sp.va) * h; sp.a += sp.va * h;
      sp.vy += (-sp.k * sp.y - sp.c * sp.vy) * h; sp.y += sp.vy * h;
    }
  }
  function buildSanta(parent) {
    const root = el("g", null, parent);
    const reins = el("path", { fill: "none", stroke: "#3a2418", "stroke-width": 2.2, "stroke-linecap": "round", "stroke-opacity": 0.85 }, root);
    const traces = el("path", { fill: "none", stroke: "#3a2418", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-opacity": 0.75 }, root);
    const deer = TEAM.map((d, i) => {
      const g = el("g", { "data-r": "d" + i + ".root" }, root);
      const w = DEER_W * d.s, h = DEER_H * d.s;
      el("image", { href: xmArt(d.art), x: 0, y: 0, width: w, height: h, preserveAspectRatio: "xMidYMid meet", opacity: d.far ? 0.94 : 1 }, g);
      return { g, w, h, d, sp: spring(150, 6.5), ph: i * 0.85 };
    });
    // the far pair is behind the near pair
    root.insertBefore(deer[1].g, deer[0].g); root.insertBefore(deer[3].g, deer[0].g);
    const glow = el("circle", { r: 16, fill: "url(#xt-nose)", opacity: 0.8 }, root);
    const sleigh = el("g", { "data-r": "santa" }, root);
    const pic = el("image", { href: xmArt("santa"), x: 0, y: -110, width: SLEIGH_W, height: SLEIGH_H, preserveAspectRatio: "xMidYMid meet" }, sleigh);
    const wave = el("image", { href: xmArt("santawave"), x: 0, y: -114, width: SLEIGH_W, height: SLEIGH_W * 544 / 640, preserveAspectRatio: "xMidYMid meet", opacity: 0 }, sleigh);
    const stars = el("g", { opacity: 0 }, root);
    const starEls = [0, 1, 2].map(() => el("path", { d: "M0 -6L1.8 -1.8L6 0L1.8 1.8L0 6L-1.8 1.8L-6 0L-1.8 -1.8Z", fill: "#f6cf63", stroke: "#8a5d0c", "stroke-width": 0.6 }, stars));
    const sleighSp = spring(120, 6);
    let lastT = null, waving = 0;
    function poke(part, strength) {
      const f = strength || 1;
      if (part === "sleigh" || part === "santa") { sleighSp.va += (Math.random() < 0.5 ? -1 : 1) * 70 * f; sleighSp.vy -= 160 * f; return; }
      const d = deer[part];
      if (d) { d.sp.va += (Math.random() < 0.5 ? -1 : 1) * 120 * f; d.sp.vy -= 260 * f; }
    }
    function pose(t, amp, o) {
      const A = amp == null ? 1 : amp, O = o || {};
      const dt = lastT == null ? 0.016 : Math.min(0.05, Math.max(0, t - lastT)); lastT = t;
      const pts = [];
      deer.forEach((r, i) => {
        springStep(r.sp, dt);
        // the gallop: the body rises and dips twice a stride and pitches with it; a reindeer that was touched also hops
        const w = 2 * Math.PI * (1.55 * t) + r.ph;
        const hop = O.hop ? O.hop[i] || 0 : 0;
        const by = -5 * A * Math.sin(2 * w) - 2 * A * Math.sin(w) - 16 * hop + r.sp.y;
        const pitch = 2.6 * A * Math.sin(w + 0.7) - 6 * hop + r.sp.a;
        const stretch = 1 + 0.025 * A * Math.sin(2 * w + 0.4);
        const cx = r.w * 0.5, cy = r.h * 0.6;
        r.g.setAttribute("transform", "translate(" + f1(r.d.x + cx) + " " + f1(r.d.y + by + cy) + ") rotate(" + f1(pitch) + ") scale(" + f1(1 / Math.sqrt(stretch) * 1000) / 1000 + " " + f1(stretch * 1000) / 1000 + ") translate(" + f1(-cx) + " " + f1(-cy) + ")");
        const rad0 = pitch * Math.PI / 180, px = r.w * r.d.chest[0] - cx, py = r.h * r.d.chest[1] - cy;
        pts.push([r.d.x + cx + px * Math.cos(rad0) - py * Math.sin(rad0), r.d.y + by + cy + px * Math.sin(rad0) + py * Math.cos(rad0)]);
        if (r.d.art === "rudolph") { glow.setAttribute("cx", f1(r.d.x + cx + (r.w * 0.97 - cx) * Math.cos(rad0) - (r.h * 0.36 - cy) * Math.sin(rad0))); glow.setAttribute("cy", f1(r.d.y + by + cy + (r.w * 0.97 - cx) * Math.sin(rad0) + (r.h * 0.36 - cy) * Math.cos(rad0))); glow.setAttribute("opacity", f1(0.55 + 0.3 * Math.sin(t * 4.2))); }
      });
      // the sleigh sways against the team and bobs; a crash tips it (lean); its spring takes a touch
      springStep(sleighSp, dt);
      const sw = 1.4 * A * Math.sin(2 * Math.PI * 1.55 * t - 0.7) + (O.lean || 0) + sleighSp.a, sb = -2.2 * A * Math.sin(2 * Math.PI * 3.1 * t + 1) + sleighSp.y;
      sleigh.setAttribute("transform", "translate(" + f1(SLEIGH_W / 2) + " " + f1(sb + 60) + ") rotate(" + f1(sw) + ") translate(" + f1(-SLEIGH_W / 2) + " -60)");
      // he waves while he talks or after a touch, and turns back to the reins after
      const target = Math.max(O.wave || 0, O.mouth || 0) > 0.3 ? 1 : 0;
      waving += (target - waving) * Math.min(1, dt * 9);
      pic.setAttribute("opacity", f1(1 - waving)); wave.setAttribute("opacity", f1(waving));
      // dizzy: stars circle his head
      const dz = O.dizzy || 0;
      stars.setAttribute("opacity", f1(dz));
      if (dz) starEls.forEach((s0, k) => { const a = t * 6 + k * 2.094; s0.setAttribute("transform", "translate(" + f1(150 + Math.cos(a) * 26) + " " + f1(-96 + sb + Math.sin(a) * 7) + ") rotate(" + f1(t * 120) + ")"); });
      // reins from his hands to the first reindeer, traces along the team
      const hx = 219, hy = -12 + sb;
      const p0 = pts[0];
      reins.setAttribute("d", "M" + f1(hx) + " " + f1(hy) + "Q" + f1((hx + p0[0]) / 2) + " " + f1(Math.max(hy, p0[1]) + 16 + 3 * Math.sin(t * 5)) + " " + f1(p0[0]) + " " + f1(p0[1]));
      let d = "M" + f1(p0[0]) + " " + f1(p0[1]);
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; d += "Q" + f1((a[0] + b[0]) / 2) + " " + f1(Math.max(a[1], b[1]) + 9 + 2 * Math.sin(t * 5 + i)) + " " + f1(b[0]) + " " + f1(b[1]); }
      traces.setAttribute("d", d);
      return { pts };
    }
    return { root, pose, poke, W: 900, H: 280, center: [450, 20], head: [150, -100], toss: [54, -47], rear: [16, 112], top: 110 };
  }

  // ------------------------------------------------------------------------------------------ Santa's flight
  // A flight is a plan (what happens when) played by one actor. Every flight is one of a few gags:
  //   cruise  flies across, shouts HO HO HO and waves to the viewer
  //   map     stops mid-air, reads a map (turns it upside down), the team look back at him, then he turns round and flies back
  //   crash   flies into the title bar, sees stars, drops, shakes it off and carries on
  //   drop    throws a present out the back (it bounces on the bottom edge), shrugs
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const flightLog = [];
  let flight = null;
  const GAGS = ["cruise", "cruise", "map", "crash", "drop"];
  function rollFlight() {
    const W = window.innerWidth, H = window.innerHeight, r = Math.random;
    const dir = r() < 0.5 ? 1 : -1;
    const band = r() < 0.4 ? "high" : r() < 0.75 ? "mid" : "low";
    const yr = { high: [0.1, 0.22], mid: [0.24, 0.42], low: [0.46, 0.6] }[band];
    const y0 = lerp(yr[0], yr[1], r());
    const arc = pick(["swoop", "dive", "wave", "climb", "gentle"]);
    const k0 = lerp(0.42, 1.0, r()), approach = lerp(-0.3, 0.3, r());
    return { dir, edge: dir > 0 ? "left" : "right", band, y0: +y0.toFixed(3), arc, speed: +lerp(7.5, 15, r()).toFixed(1), scale: +k0.toFixed(2), approach: +approach.toFixed(2), phase: +(r() * 6.28).toFixed(2), second: r() < 0.28, gag: pick(GAGS), W, H };
  }
  function flightPath(p) {
    const H = p.H;
    return (u) => {
      switch (p.arc) {
        case "swoop": return (p.y0 + (-0.04) * u) * H + Math.sin(Math.PI * u) * 0.2 * H;
        case "dive": return (p.y0 * 0.7 + 0.28 * Math.pow(u, 1.5)) * H;
        case "climb": return (p.y0 + 0.2 - 0.3 * Math.pow(u, 1.3)) * H;
        case "wave": return p.y0 * H + Math.sin(2 * Math.PI * 1.5 * u + p.phase) * 0.06 * H;
        default: return p.y0 * H + Math.sin(Math.PI * u + p.phase * 0.2) * 0.04 * H;
      }
    };
  }
  const bump = (t, c, w) => clamp(1 - Math.abs(t - c) / w, 0, 1);
  const ease3 = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  // The plan of a gag: total length, and at(t) -> { s (0..1 along the path), vs (+1 forward, -1 back), face (+1 as it entered, -1 turned),
  // dy (extra height in px at scale 1), rot (extra tilt in degrees), A (stride amplitude), o (pose options), say (a speech bubble), hit (impact at this moment), toss }
  function planFor(p, topY) {
    const dur = p.speed;
    if (p.gag === "map") {
      const t1 = dur * 0.4, hold = 4.4, back = dur * 0.45;
      return { total: t1 + hold + back + 0.6, at: (t) => {
        if (t < t1) return { s: t / dur, vs: 1, face: 1, A: 1, o: {} };
        const h = t - t1;
        if (h < hold) {
          const up = ease3(h / 0.7), flip = ease3((h - 1.6) / 0.5), shr = bump(h, 3.3, 0.7), lookB = ease3((h - 2.0) / 0.5) * (h < 3.8 ? 1 : ease3(1 - (h - 3.8) / 0.5));
          return { s: t1 / dur, vs: 1, face: 1, dy: Math.sin(h * 3) * 4, A: 0.55, o: { map: h < 3.6 ? up : up * (1 - ease3((h - 3.6) / 0.5)), flip, shrug: shr, look: lookB }, say: h > 2.4 && h < 3.9 ? "Left at the cloud?" : null };
        }
        const b = t - t1 - hold;
        return { s: Math.max(0, t1 / dur * (1 - ease3(b / back))), vs: -1, face: -1, A: 1.15, o: {} };
      } };
    }
    if (p.gag === "crash") {
      const t1 = dur * 0.5, tHit = 0.55, fall = 1.1, shake = 1.0, rec = 1.4;
      return { total: t1 + tHit + fall + shake + rec + dur * 0.35, at: (t) => {
        const s1 = t1 / dur;
        if (t < t1) return { s: t / dur, vs: 1, face: 1, A: 1, o: { mouth: ease3((t - (t1 - 0.7)) / 0.5) }, hitY: ease3((t - (t1 - 1.5)) / 1.5), say: null };
        const c = t - t1;
        if (c < tHit) return { s: s1, vs: 1, face: 1, A: 1.3, hitY: 1, o: { mouth: 1 }, impact: true, say: "BONK!" };
        const f = c - tHit;
        if (f < fall) return { s: s1, vs: 1, face: 1, A: 0.4, hitY: 1, drop: ease3(f / fall), rot: -16 * ease3(f / 0.5), o: { dizzy: 1 }, impact: true, say: f < 0.5 ? "BONK!" : null };
        const q = f - fall;
        if (q < shake) return { s: s1, vs: 1, face: 1, A: 0.5, hitY: 1, drop: 1, rot: -16 * (1 - ease3(q / shake)), o: { dizzy: 1 - ease3((q - 0.4) / 0.6), shrug: bump(q, 0.7, 0.4) }, impact: true };
        const r = q - shake;
        return { s: Math.min(1, s1 + r / dur), vs: 1, face: 1, A: 1.1, hitY: 1 - ease3(r / rec), drop: 1 - ease3(r / rec), rot: 0, o: {}, impact: true };
      } };
    }
    if (p.gag === "drop") {
      const tt = dur * 0.45;
      return { total: dur + 1.8, at: (t) => ({ s: t / dur, vs: 1, face: 1, A: 1, o: { shrug: bump(t, tt + 1.4, 0.8), look: bump(t, tt + 0.9, 0.8) * 0.7, mouth: bump(t, tt + 1.6, 0.4) }, toss: t >= tt, say: t > tt + 1.1 && t < tt + 2.4 ? "Whoops!" : null }) };
    }
    return { total: dur + 1.6, at: (t) => {
      const mouth = Math.max(bump(t, dur * 0.28, 0.6), bump(t, dur * 0.6, 0.6));
      return { s: t / dur, vs: 1, face: 1, A: 1, o: { mouth, wave: bump(t, dur * 0.45, 1.3) }, say: mouth > 0.35 ? "HO HO HO!" : null };
    } };
  }
  function startFlight(p, opts) {
    const o = opts || {};
    ensureStage();
    const gag = p.gag || "cruise";
    // a shadow on the page below the team and a warm pool of light around it (radial gradients, no filters)
    if (!stageDefs.querySelector("#xs-shadow")) {
      radial(stageDefs, "xs-shadow", [[0, "#0b1522", 0.26], [0.6, "#0b1522", 0.08], [1, "#0b1522", 0]]);
      radial(stageDefs, "xs-warm", [[0, "#ffd78a", 0.22], [0.5, "#ffc66a", 0.08], [1, "#ffb84d", 0]]);
    }
    const warm = el("ellipse", { fill: "url(#xs-warm)", rx: 1, ry: 1 }, stage);
    const groundShadow = el("ellipse", { fill: "url(#xs-shadow)", rx: 1, ry: 1 }, stage);
    const g = el("g", { class: "xm-santa" }, stage);
    const rig = buildSanta(g);
    prodiToon32.defs(stageDefs, el);
    const Tn = prodiToon32;
    // sparkle pool behind the sleigh
    const trail = el("g", null, stage); stage.insertBefore(trail, g);
    const sparks = [];
    for (let i = 0; i < 44; i++) { const s = el("path", { d: "M0 -5Q0 0 5 0Q0 0 0 5Q0 0 -5 0Q0 0 0 -5Z", fill: i % 3 ? "#f6cf63" : "#ffffff", opacity: 0 }, trail); sparks.push({ s, life: 0, x: 0, y: 0, vx: 0, vy: 0, r: 0, sz: 1, max: 1 }); }
    // a speech bubble, a ring of impact lines and the present that gets thrown, all in screen space above the rig
    const top = el("g", null, stage);
    const bub = el("g", { opacity: 0 }, top), bubPath = el("path", { fill: "#fff", stroke: Tn.OL, "stroke-width": 2.8, "stroke-linejoin": "round" }, bub);
    const bubText = el("text", { "text-anchor": "middle", "font-family": "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Prodi Arabic', sans-serif", "font-weight": 800, "font-size": 17, fill: Tn.OL }, bub);
    let bubWord = "";
    const pow = el("g", { opacity: 0 }, top);
    for (let i = 0; i < 10; i++) el("path", { d: "M0 -16L0 -30", stroke: Tn.OL, "stroke-width": 4, "stroke-linecap": "round", transform: "rotate(" + i * 36 + ")" }, pow);
    const gift = el("g", { opacity: 0 }, top);
    // the picture, and round it a larger invisible circle: the hit area while it flies (only the present takes clicks, never the stage)
    gift.innerHTML = '<circle class="xm-catch-hit" cx="0" cy="-21" r="40" fill="transparent"/><image href="' + prodiXmasArtUrl("gift") + '" x="-22" y="-42" width="44" height="43"/>';
    const giftS = { on: false, x: 0, y: 0, vx: 0, vy: 0, r: 0, rest: 0, bounces: 0 };
    // Catch it in the air: a click pays at once what the landed present would have paid (prodiXmasGiftApi32.catchAt), and it never lands.
    gift.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !giftS.on || giftS.handed) return;
      event.preventDefault(); event.stopPropagation();
      giftS.on = false; giftS.handed = true;
      gift.setAttribute("opacity", 0); gift.classList.remove("xm-catchable");
      const r = gift.querySelector("image").getBoundingClientRect();
      try { if (window.prodiXmasGiftApi32) window.prodiXmasGiftApi32.catchAt(r.left + r.width / 2, r.top + r.height / 2, { santa: true }); } catch {}
      pokes.line = "Nice catch!"; pokes.lineAt = a.t;
    });

    // Touch: Santa, the sleigh and each reindeer feel a click on them. The part touched gets a push on its spring (rig.poke) and swings,
    // overshoots and settles; Santa turns and waves and says something, the sleigh throws sparkles, a reindeer hops. The first touch of a flight makes Santa toss a present that lands as a real one
    // (opened, it pays through Rewards, once per flight). After a few pokes in a row he asks you to stop and the team ignores more.
    const pokes = { santa: -9, sleigh: -9, deer: [-9, -9, -9, -9], count: 0, line: null, lineAt: -9, wantToss: false };
    const LINES = ["Ho ho ho!", "Oh! Hello there!", "That tickles!", "Merry Christmas!", "Back to work, you!", "Nice list, I promise!"];
    g.classList.add("xm-touch");
    g.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault(); event.stopPropagation();
      const now = a.t;
      pokes.count += 1;
      if (pokes.count > 7) { if (pokes.count === 8 || now - pokes.lineAt > 2) { pokes.line = "That's enough!"; pokes.lineAt = now; } return; }
      const part = event.target.closest && event.target.closest("[data-r]");
      const key = part ? part.getAttribute("data-r") : "";
      const deer = /^d(\d)\./.exec(key) || (() => { for (let n = event.target; n && n !== g; n = n.parentNode) { const m = n.getAttribute && /^d(\d)\./.exec(n.getAttribute("data-r") || ""); if (m) return m; } return null; })();
      let inSanta = false;
      for (let n = event.target; n && n !== g; n = n.parentNode) if (n.getAttribute && n.getAttribute("data-r") === "santa") inSanta = true;
      if (deer) { pokes.deer[+deer[1]] = now; rig.poke(+deer[1]); try { prodiXmasSound.play("bell", { volume: 0.55 }); } catch {} }
      else if (inSanta) { pokes.santa = now; rig.poke("santa", 0.8); pokes.line = LINES[Math.floor(Math.random() * LINES.length)]; pokes.lineAt = now; }
      else { pokes.sleigh = now; rig.poke("sleigh", 1.3); try { prodiXmasSound.play("creak", { volume: 0.5 }); } catch {} pokes.line = "Whoa, steady!"; pokes.lineAt = now; burst = 14; }
      if (pokes.count === 1 && !tossed) { pokes.wantToss = true; pokes.line = "Catch!"; pokes.lineAt = now + 0.35; }
    });
    let burst = 0;
    const poked = (t, at, len) => (t - at >= 0 && t - at < len ? Math.sin(Math.PI * (t - at) / len) : 0);

    const base = Math.min(window.innerWidth / 800 * 0.62, 0.9);
    const path = flightPath(p), dur = p.speed, W = p.W, dir0 = p.dir;
    const aw = rig.W * base * p.scale * (1 + Math.abs(p.approach) * 0.3);
    const x0 = dir0 > 0 ? -aw * 0.56 : W + aw * 0.56, x1 = dir0 > 0 ? W + aw * 0.56 : -aw * 0.56;
    const topY = (document.querySelector(".layout") ? document.querySelector(".layout").getBoundingClientRect().top : 46) + 4;
    const plan = planFor(p, topY);
    let emitAt = 0, si = 0, last = null, impactAt = -9, wasHit = false, tossed = false, bubShown = 0;
    const frame = (t) => {
      const st = plan.at(t);
      // the reactions to a touch, laid over whatever the gag is doing
      const ps = poked(t, pokes.santa, 1.1), pw = poked(t, pokes.sleigh, 1.2);
      const hop = pokes.deer.map((at) => poked(t, at, 0.7));
      if (ps || pw || hop.some(Boolean)) st.o = { ...(st.o || {}), mouth: Math.max((st.o && st.o.mouth) || 0, ps), wave: Math.max((st.o && st.o.wave) || 0, ps), hop, look: Math.max((st.o && st.o.look) || 0, pw * 0.8) };
      if (pokes.line && t - pokes.lineAt >= 0 && t - pokes.lineAt < 1.6) st.say = pokes.line;
      if (pokes.wantToss && t - pokes.lineAt >= 0.2) { pokes.wantToss = false; st.toss = true; }
      const u = clamp(st.s, 0, 1), e = u + 0.04 * Math.sin(2 * Math.PI * u), face = dir0 * st.face;
      const k = base * p.scale * (1 + p.approach * (u - 0.5)), px = lerp(x0, x1, e);
      let y = path(clamp(e, 0, 1));
      // a crash: the sleigh is pulled up into the title bar, then falls a third of the window and climbs back
      if (st.hitY != null) { const hy = topY + rig.top * k + 6; y = lerp(y, hy, st.hitY); if (st.drop) y += st.drop * p.H * 0.32; }
      y += (st.dy || 0) * k;
      const sg = st.vs || 1, e2 = Math.min(1, Math.max(0, e + 0.01 * sg)), px2 = lerp(x0, x1, e2), y2 = path(e2);
      const slope = Math.atan2((y2 - path(clamp(e, 0, 1))) * sg * face, Math.abs(px2 - px) * 1 + 0.0001) * 180 / Math.PI;
      const ang = clamp(slope * 0.6, -15, 15) + (st.rot || 0) * face;
      const cx = rig.center[0], cy = rig.center[1];
      const shakeX = impactAt > -9 && t - impactAt < 0.5 ? Math.sin(t * 90) * 4 * Math.max(0, 1 - (t - impactAt) / 0.5) : 0;
      g.setAttribute("transform", "translate(" + f1(px + shakeX) + " " + f1(y) + ") rotate(" + f1(ang) + ") scale(" + f1(k * face * 1000) / 1000 + " " + f1(k * 1000) / 1000 + ") translate(" + (-cx) + " " + (-cy) + ")");
      g.setAttribute("opacity", f1(clamp(0.88 + p.scale * 0.12, 0.88, 1)));
      rig.pose(t, st.A, st.o);
      // the shadow falls on the page near the bottom of the window; the higher he flies, the softer and wider it is
      const floorY = p.H - 34, height = Math.max(0, floorY - y), soft = clamp(height / p.H, 0, 1);
      groundShadow.setAttribute("cx", f1(px)); groundShadow.setAttribute("cy", f1(floorY));
      groundShadow.setAttribute("rx", f1(rig.W * k * (0.42 + soft * 0.3))); groundShadow.setAttribute("ry", f1(18 * k + soft * 14));
      groundShadow.setAttribute("opacity", f1(clamp(1 - soft * 1.1, 0.15, 1)));
      warm.setAttribute("cx", f1(px + face * rig.W * k * 0.28)); warm.setAttribute("cy", f1(y + 40 * k));
      warm.setAttribute("rx", f1(rig.W * k * 0.6)); warm.setAttribute("ry", f1(160 * k));
      const ca = Math.cos(rad(ang)), sa = Math.sin(rad(ang));
      const w2s = (qx, qy) => { const lx = (qx - cx) * k * face, ly = (qy - cy) * k; return [px + shakeX + lx * ca - ly * sa, y + lx * sa + ly * ca]; };
      // sparkles at the back of the sleigh while it moves
      if (burst > 0 || (t >= emitAt && (st.vs === 1 ? u < 0.97 : u > 0.03) && !(st.drop > 0.2))) {
        if (burst > 0) burst -= 1; else emitAt = t + 0.045;
        const sp = sparks[si++ % sparks.length], pt = w2s(rig.rear[0] - 4 + Math.random() * 10, rig.rear[1] + Math.random() * 20);
        sp.x = pt[0]; sp.y = pt[1]; sp.vx = -face * (6 + Math.random() * 16); sp.vy = 4 + Math.random() * 14; sp.life = sp.max = 1.1 + Math.random() * 0.9; sp.sz = (0.45 + Math.random() * 0.8) * Math.max(0.55, k); sp.r = Math.random() * 90;
      }
      const dt = last == null ? 0.016 : t - last; last = t;
      for (const sp of sparks) {
        if (sp.life <= 0) continue;
        sp.life -= dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vy += 14 * dt;
        const a = clamp(sp.life / sp.max, 0, 1);
        sp.s.setAttribute("transform", "translate(" + f1(sp.x) + " " + f1(sp.y) + ") rotate(" + f1(sp.r + (1 - a) * 80) + ") scale(" + f1(sp.sz * (0.5 + a * 0.9)) + ")");
        sp.s.setAttribute("opacity", f1(a * 0.95));
      }
      // speech bubble above Santa's head
      const word = st.say ? x(st.say) : "";
      if (word) {
        if (word !== bubWord) {
          bubWord = word; bubText.textContent = word;
          try { prodiXmasSound.say(st.say, px); } catch {}
          let bw = word.length * 10;
          try { bw = bubText.getBBox().width; } catch {}
          const hw = bw / 2 + 12;
          bubPath.setAttribute("d", "M" + -hw + " -30Q" + -hw + " -40 " + (-hw + 10) + " -40H" + (hw - 10) + "Q" + hw + " -40 " + hw + " -30V-12Q" + hw + " -2 " + (hw - 10) + " -2H10L2 12L-2 -2H" + (-hw + 10) + "Q" + -hw + " -2 " + -hw + " -12Z");
          bubText.setAttribute("y", -14);
        }
        const hp = w2s(rig.head[0], rig.head[1] - 6);
        bub.setAttribute("transform", "translate(" + f1(hp[0]) + " " + f1(hp[1] - 6) + ") scale(" + f1(Math.max(0.9, k * 1.5)) + ")");
        bub.setAttribute("opacity", f1(clamp(bubShown = Math.min(1, bubShown + dt * 7), 0, 1)));
      } else { bubShown = Math.max(0, bubShown - dt * 7); bub.setAttribute("opacity", f1(bubShown)); if (!bubShown) bubWord = ""; }
      // impact: a ring of lines and BONK
      if (st.impact && !wasHit) { wasHit = true; impactAt = t; try { prodiXmasSound.play("bonk", { volume: 0.55, ambient: !0 }); } catch {} }
      if (impactAt > -9 && t - impactAt < 0.6) {
        const hp = w2s(rig.head[0], rig.head[1] - 10), q = (t - impactAt) / 0.6;
        pow.setAttribute("transform", "translate(" + f1(hp[0]) + " " + f1(hp[1]) + ") scale(" + f1((0.7 + q * 1.6) * Math.max(0.8, k * 1.4)) + ")");
        pow.setAttribute("opacity", f1(1 - q * q));
            } else pow.setAttribute("opacity", 0);
      // the thrown present: out of the back, falls to the bottom edge, bounces twice, then pops
      if (st.toss && !tossed) { tossed = true; const rp = w2s(rig.toss[0], rig.toss[1]); Object.assign(giftS, { on: true, x: rp[0], y: rp[1], vx: face * (W / dur) * 0.55, vy: -170, r: 0, rest: 0, bounces: 0, handed: false }); gift.classList.add("xm-catchable"); }
      if (giftS.on) {
        const floor = p.H - 18;
        giftS.vy += 900 * dt; giftS.x += giftS.vx * dt; giftS.y += giftS.vy * dt; giftS.r += giftS.vx * dt * 1.4;
        if (giftS.y >= floor) { giftS.y = floor; if (giftS.bounces < 2) { giftS.vy = -Math.abs(giftS.vy) * 0.42; giftS.vx *= 0.7; giftS.bounces++; } else { giftS.vy = 0; giftS.vx = 0; giftS.rest += dt; } }
        const sc = base * 1.5, fade = giftS.rest > 2.2 ? clamp(1 - (giftS.rest - 2.2) / 0.5, 0, 1) : 1;
        gift.setAttribute("transform", "translate(" + f1(giftS.x) + " " + f1(giftS.y) + ") rotate(" + f1(giftS.vy === 0 ? 0 : giftS.r) + ") scale(" + f1(sc * (giftS.rest > 2.2 ? 1 + (giftS.rest - 2.2) * 0.8 : 1)) + ")");
        gift.setAttribute("opacity", f1(fade));
        // once it lies still it becomes a real present that can be opened (paid through Rewards); without one it pops as before
        if (giftS.rest > 0.25 && !giftS.handed) { giftS.handed = true; gift.classList.remove("xm-catchable"); try { if (window.prodiXmasGiftApi32 && window.prodiXmasGiftApi32.santa(giftS.x, p.H - 12)) { giftS.on = false; gift.setAttribute("opacity", 0); } } catch {} }
        if (giftS.rest > 2.7) { giftS.on = false; gift.setAttribute("opacity", 0); }
      }
      if (t >= plan.total) { a.done = true; }
    };
    // the sleigh bells as the team comes past, fading out before it leaves
    if (o.hold == null) { try { prodiXmasSound.play("bells", { volume: 0.32, ambient: !0, fadeAfter: Math.min(8, Math.max(3, dur * 0.6)) }); } catch {} }
    const a = addActor({ g, update: frame, onEnd: () => { trail.remove(); top.remove(); warm.remove(); groundShadow.remove(); flight = null; if (o.onEnd) o.onEnd(); } });
    if (o.hold != null) { actors.delete(a); a.t = o.hold; frame(o.hold); }
    flightLog.push({ ...p, at: Date.now() });
    if (flightLog.length > 40) flightLog.shift();
    flight = a;
    return a;
  }
  function flyOnce(preview, hold, gag) {
    if (flight) return false;
    const p = rollFlight();
    if (gag) p.gag = gag;
    if (preview) p.second = false;
    if (calm()) {
      // Reduced motion: one still frame, no animation.
      const a = startFlight({ ...p, second: false, scale: 0.8, y0: 0.25, gag: "cruise" }, { hold: 4.2 });
      window.setTimeout(() => { if (a.g) a.g.remove(); if (stage && !actors.size) { stage.remove(); stage = null; } flight = null; }, 4500);
      return true;
    }
    const go = (q) => startFlight(q, { hold, onEnd: () => { if (q.second) { const q2 = rollFlight(); q2.second = false; window.setTimeout(() => { if (seasonOn() || preview) go(q2); }, 1400 + Math.random() * 2200); } } });
    go(p);
    return true;
  }

  // ------------------------------------------------------------------------------------------ the engine (snow, frost, light, ornaments, schedules)
  let current = null;

  function mount() {
    if (current) return current;
    const cleanups = [];
    const timers = new Set();
    const on = (target, type, fn, o) => { target.addEventListener(type, fn, o); cleanups.push(() => target.removeEventListener(type, fn, o)); };
    const later = (fn, ms) => { const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };
    const unlater = (id) => { if (id) { window.clearTimeout(id); timers.delete(id); } };

    const root = document.createElement("div"); root.className = "xm-root"; root.setAttribute("aria-hidden", "true");
    // the snowbank along the bottom of the window: one seamless length modelled in Blender, repeated
    const frostC = document.createElement("div"); frostC.className = "xm-frost"; frostC.style.backgroundImage = "url(" + xmArt("drift") + ")";
        const orn = document.createElement("div"); orn.className = "xm-orn";
    const snow = document.createElement("div"); snow.className = "xm-snow";
    const deco = document.createElement("div"); deco.className = "xm-deco";
    root.append(frostC, deco, snow);
    document.body.append(root, orn);
    cleanups.push(() => { root.remove(); orn.remove(); });

    // ---- geometry of the real page, for the frost and the ornaments
    const geo = () => {
      const W = window.innerWidth, H = window.innerHeight;
      const layout = document.querySelector(".layout"), rail = document.querySelector("nav.rail"), main = document.querySelector(".layout > main");
      const lr = layout ? layout.getBoundingClientRect() : null, rr = rail ? rail.getBoundingClientRect() : null, mr = main ? main.getBoundingClientRect() : null;
      const rightRail = !!rr && rr.left > W / 2;
      const left = lr ? (rightRail ? Math.round(lr.left + 8) : rr ? Math.round(rr.right) : 52) : 0;
      const right = lr ? (rightRail ? Math.round(rr.left) : mr && mr.right > 400 ? Math.round(mr.right) : W - 8) : 0;
      return { W, H, top: lr ? Math.round(lr.top) : 0, left, right };
    };
    // ---- decorations that depend on the page (attached only while the title bar is on the screen)
    let attached = false, ro = null, railWatch = null, resizeId = 0, ornAnims = [], wraps = [], swingTimer = 0;
    const drawFrost = () => { const g = geo(); if (!attached) g.top = 0, g.left = 0, g.right = 0; snow.style.clipPath = attached ? "inset(" + Math.round(g.top) + "px " + Math.max(0, Math.round(g.W - g.right)) + "px 0 " + Math.round(g.left) + "px)" : "none"; };
    const drawOrn = () => {
      ornAnims.forEach((a) => { try { a.cancel(); } catch {} }); ornAnims = []; wraps = []; unlater(swingTimer); swingTimer = 0; orn.innerHTML = "";
      if (!attached) return;
      const W = window.innerWidth;
      // the free stretch of the title bar: between the tabs and the timer
      const rects = [...document.querySelectorAll(".prodi-tb-tabs, .tb-tabs, header .tab, .tb-right, .tb-timer, button.tb-timer")].map((n) => n.getBoundingClientRect());
      const tbar = document.querySelector("[class*='titlebar'], [class*='tb-bar'], .tb");
      let a = W * 0.38, b = W - 150;
      const timer = [...document.querySelectorAll("button")].find((n) => n.getBoundingClientRect().top < 40 && /\d\d:\d\d/.test(n.textContent || ""));
      if (timer) b = Math.min(b, timer.getBoundingClientRect().left - 70);
      const tab = [...document.querySelectorAll(".s31-tab, .s31-tab-new")].map((n) => n.getBoundingClientRect().right);
      if (tab.length) a = Math.max(Math.max(...tab) + 70, W * 0.3);
      if (b - a < 160) return;
      const rnd = rng(77), n = clamp(Math.round((b - a) / 150), 3, 6);
      const kinds = ["bauble0", "bauble1", "bauble2", "bauble3", "bauble4", "bauble5"];
      const colourOrder = rng(Math.floor(a) % 97 + 3);
      for (let i = 0; i < n; i++) {
        const x = a + (i + 0.3 + rnd() * 0.4) * (b - a) / n, len = 5 + rnd() * 12, k = kinds[(i * 3 + Math.floor(colourOrder() * 3)) % kinds.length];
        const wrap = document.createElement("div"); wrap.className = "xm-o"; wrap.style.left = f1(x) + "px";
        // the wrapper sways forever on the compositor (its own period and reach, as if in a soft draught); a touch swings the inner part
        const amp = 2 + rnd() * 2.6;
        wrap.classList.add(["xm-p1", "xm-p2", "xm-p3"][i % 3]); wrap.style.animationDuration = f1(2.6 + rnd() * 1.6) + "s"; wrap.style.animationDelay = f1(-rnd() * 4) + "s";
        wrap.innerHTML = '<div class="xm-oi"><i style="height:' + f1(len) + 'px"></i><span style="top:' + f1(len) + 'px"><img alt="" draggable="false" src="' + xmArt(k) + '">' +
          '<b class="xm-glint" style="left:-4px;top:12px;animation-delay:' + f1(-rnd() * 7) + 's"></b></span></div>';
        orn.appendChild(wrap);
        const inner = wrap.firstChild;
        inner._amp = amp; wraps.push(inner);
        inner.querySelector("span").addEventListener("pointerdown", (event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          const dir = Math.random() < 0.5 ? 1 : -1, kf = [];
          for (let q = 0; q <= 20; q++) { const u = q / 20; kf.push({ transform: "rotate(" + f1(dir * 26 * Math.exp(-3 * u) * Math.cos(u * 14)) + "deg)", offset: u }); }
          inner.animate(kf, { duration: 2600, easing: "linear" });
          try { prodiXmasSound.play("bell", { volume: 0.35, pan: (x / W) * 2 - 1 }); } catch {}
        });
      }
    };
    // Now and then one ornament swings for a few seconds and settles (a damped swing, played once); nothing animates in between.
    const swing = () => {
      swingTimer = 0;
      if (attached && wraps.length && !hidden() && !window.__prodiXmasHidden && !calm()) {
        const wr = wraps[Math.floor(Math.random() * wraps.length)], A = wr._amp * 1.6, dir = Math.random() < 0.5 ? 1 : -1;
        const kf = []; for (let i = 0; i <= 14; i++) { const u = i / 14; kf.push({ transform: "rotate(" + f1(dir * A * Math.exp(-3.2 * u) * Math.cos(u * 11)) + "deg)", offset: u }); }
        const an = wr.animate(kf, { duration: 4200, easing: "linear" }); ornAnims.push(an); an.onfinish = () => { ornAnims = ornAnims.filter((x) => x !== an); };
      }
      swingTimer = later(swing, 9000 + Math.random() * 16000);
    };
    // The page decorations that follow the page frame: a string of lights along its top edge and a
    // decorated tree with gifts in its bottom right corner. Redrawn with the frost, on resize and on a screen change.
    const drawDeco = () => {
      deco.innerHTML = "";
      if (!attached) return;
      const g = geo(), Tn = prodiToon32, W = g.right - g.left, k = clamp(g.H / 900, 0.85, 1.1);
      if (W < 360) return;
      const set = xset();
      let html = set.xmasLights32 === !1 ? "" : '<div class="xm-lights" style="left:' + g.left + "px;top:" + (g.top + 1) + 'px">' + Tn.lights(W) + "</div>";
      if (W > 760 && set.xmasTree32 !== !1) {
        // the tree: the photoreal picture, about 190 pixels tall, standing on the page frame's bottom edge
        const art = typeof prodiXmasArt === "object" && prodiXmasArt.tree;
        if (art) {
          const th = Math.round(190 * k), tw = Math.round(th * art.w / art.h);
          const tl = Math.round(g.right - 14 - tw), tt = Math.round(g.H - th - 4);
          // its lights glow on the page around it, it stands in the drift with a soft contact shadow, and only its own shape takes a touch
          html += '<i class="xm-tree-warm" style="left:' + (tl - Math.round(tw * 0.35)) + "px;top:" + (tt - Math.round(th * 0.1)) + "px;width:" + Math.round(tw * 1.7) + "px;height:" + Math.round(th * 1.1) + 'px"></i>' +
            '<i class="xm-tree-shadow" style="left:' + (tl + Math.round(tw * 0.02)) + "px;top:" + (tt + th - 16) + "px;width:" + Math.round(tw * 0.96) + 'px;height:22px"></i>' +
            '<img class="xm-tree" alt="" src="' + xmArt("tree") + '" style="left:' + tl + "px;top:" + tt + "px;width:" + tw + "px;height:" + th + 'px">' +
            '<i class="xm-tree-hit" style="left:' + tl + "px;top:" + tt + "px;width:" + tw + "px;height:" + th + 'px"></i>';
        }
      }
      deco.innerHTML = html;
      twinkleSet();
      // touch the tree: it sways on its base like a real one and settles, and its ornaments jingle
      const hit = deco.querySelector(".xm-tree-hit"), treeImg = deco.querySelector(".xm-tree");
      if (hit && treeImg && treeImg.animate) hit.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        const dir = Math.random() < 0.5 ? 1 : -1, frames = [];
        for (let i = 0; i <= 24; i++) { const u = i / 24; frames.push({ transform: "rotate(" + f1(dir * 4.2 * Math.exp(-3.4 * u) * Math.sin(u * 13)) + "deg)", offset: u }); }
        treeImg.animate(frames, { duration: 1500, easing: "linear" });
        try { prodiXmasSound.play("bell", { volume: 0.45 }); window.setTimeout(() => prodiXmasSound.play("sparkle", { volume: 0.35 }), 180); } catch {}
      });
    };
    // The lights breathe: the halos sit in groups (every third bulb together) and each group's opacity follows its own slow wave with a
    // brief brighter twinkle near the top, so the string glows in turn. CSS animations of opacity on three group layers, run by the
    // compositor (no script, no paint); they pause with the snow while the window is hidden or minimized (mod-xmas.css, .xm-still).
    function twinkleSet() {
      [...deco.querySelectorAll(".xm-hg")].forEach((el, i) => { el.style.animationDuration = (4.3 + (i % 3) * 0.7).toFixed(1) + "s"; el.style.animationDelay = (-(i % 3) * 1.6 - i * 0.37).toFixed(2) + "s"; });
    }
    const redraw = () => { drawFrost(); drawDeco(); drawOrn(); unlater(swingTimer); swingTimer = attached ? later(swing, 4000) : 0; };
    const attach = () => {
      if (attached) return;
      attached = true;
      document.getElementById("root") && document.getElementById("root").classList.add("xm-on");
      redraw();
      const layout = document.querySelector(".layout"), rail = document.querySelector("nav.rail");
      if (layout && window.ResizeObserver) { ro = new ResizeObserver(() => onResize()); ro.observe(layout); if (rail) ro.observe(rail); }
      setTimeout(() => attached && redraw(), 600);
    };
    const detach = () => {
      if (!attached) return;
      attached = false;
      if (ro) { ro.disconnect(); ro = null; }
      const app = document.getElementById("root"); if (app) app.classList.remove("xm-on", "xm-dark");
      redraw();
    };
    cleanups.push(() => { detach(); });
    const onResize = () => { unlater(resizeId); resizeId = later(() => { redraw(); }, 160); };
    on(window, "resize", onResize);

    // ---- snow: three layers of the seamless flake tiles, each falling and swaying on its own CSS animations (a fall on the layer, a sway on
    // its wrapper), so the compositor moves them at the display's own rate: smooth, with no script and no paint per frame. Measured in
    // headless Chrome this costs less than the old script ticker did at 24 frames a second (14.8 against 19.4 percent of a core) and it
    // no longer stutters. Everything pauses while the window is minimized or hidden (.xm-still); when macOS asks for less motion the
    // layers stand still at a fixed offset.
    let tl = null, running = false, t0 = performance.now(), winHidden = false;
    const buildTiles = () => { tl = tiles(isDark()); };
    const keepFalling = () => {
      running = !calm() && !winHidden;
      root.classList.toggle("xm-still", !running); orn.classList.toggle("xm-still", !running);
      // the ornaments' swing is a script-made animation, so it is paused here with everything else
      ornAnims.forEach((a) => { try { if (running) a.play(); else a.pause(); } catch {} });
    };
    const layers = () => {
      snow.innerHTML = "";
      const level = snowLevel();
      tl.forEach((L, i) => {
        if (level === "off" || (level === "light" && i > 1)) return;
        const w = document.createElement("div"), d = document.createElement("div");
        w.className = "xm-sw"; d.className = "xm-sl";
        const TT = L.T, amp = L.amp, sway = Math.PI / L.om;
        w.style.cssText = "left:" + -(amp + 4) + "px;width:calc(100% + " + (amp * 2 + 8) + "px);--amp:" + amp + "px;animation-duration:" + sway.toFixed(2) + "s;animation-delay:" + (-(L.ph / L.om) - sway / 2).toFixed(2) + "s";
        d.style.cssText = "top:" + -TT + "px;height:calc(100% + " + TT + "px);opacity:" + L.a * (isDark() ? 1 : 0.6) + ";--fall:" + TT + "px;animation-duration:" + (TT / L.v).toFixed(2) + "s;background:url(" + L.c.toDataURL("image/png") + ") 0 0 / " + TT + "px " + TT + "px repeat" + (calm() ? ";transform:translate3d(0," + TT * 0.4 + "px,0)" : "");
        w.appendChild(d);
        snow.appendChild(w);
      });
      // near the eye: a few real snow crystals, modelled in Blender. Each is a strip of 24 frames of half a turn, stepped along behind a
      // small window, while it falls and drifts: three transforms, all on the compositor.
      if (level === "full" && !calm()) {
        const rnd = rng(4242), n = 11;
        for (let i = 0; i < n; i++) {
          const size = 15 + rnd() * rnd() * 20, fall = 30 - size * 0.55 + rnd() * 6, c = document.createElement("div");
          c.className = "xm-cr";
          c.style.cssText = "left:" + f1((i + rnd()) / n * 100) + "%;opacity:" + f1(0.7 + rnd() * 0.3) + ";animation-duration:" + f1(fall) + "s;animation-delay:" + f1(-rnd() * fall) + "s";
          c.innerHTML = '<div class="xm-cd" style="animation-duration:' + f1(3.5 + rnd() * 3) + "s;animation-delay:" + f1(-rnd() * 6) + 's"><div class="xm-cw" style="width:' + f1(size) + "px;height:" + f1(size) + 'px"><img alt="" src="' + xmArt("crystal" + i % 3) + '" style="animation-duration:' + f1(2.6 + rnd() * 3.4) + "s;animation-direction:" + (rnd() < 0.5 ? "normal" : "reverse") + '"></div></div>';
          snow.appendChild(c);
        }
      }
      keepFalling();
    };
    let act = "active", level = 1;
    // minimized or hidden (from the main process): no reason to move snow nobody can see
    try { if (window.prodiBridge && window.prodiBridge.onWindowInfo && !window.__prodiXmasWinInfo) { window.__prodiXmasWinInfo = true; window.prodiBridge.onWindowInfo((info) => { window.__prodiXmasHidden = !!(info && info.hidden); if (prodiXmasEngine32.current) prodiXmasEngine32.current.windowHidden(window.__prodiXmasHidden); }); } } catch {}
    const setHidden = (h) => { winHidden = !!h; keepFalling(); };
    winHidden = !!window.__prodiXmasHidden;
    try { window.prodiBridge.windowInfo().then((info) => { window.__prodiXmasHidden = !!(info && info.hidden); setHidden(window.__prodiXmasHidden); }, () => {}); } catch {}

    // ---- Santa's schedule: counted from this launch of Prodi. The first flight comes shortly after it opens, then one every N minutes
    // (santaLast lives for this launch only; nothing stored in the document or on the device moves it).
    let santaTimer = 0, santaWaiting = false;
    const armSanta = (ms) => {
      unlater(santaTimer); santaTimer = 0; santaWaiting = false;
      const now = Date.now(), lastFlight = santaLast;
      if (!santaEvery()) return;
      const every = santaEvery();
      const wait = ms != null ? ms : (lastFlight && lastFlight + every > now ? lastFlight + every - now : cfg.firstMin + Math.random() * cfg.firstSpan);
      santaTimer = later(santaTick, Math.min(wait, 2147000000));
    };
    const santaTick = () => {
      santaTimer = 0;
      const now = Date.now(), lastFlight = santaLast;
      if (!santaEvery()) return;
      if (lastFlight && lastFlight + santaEvery() > now + 1000) { armSanta(); return; }
      if (calm()) { armSanta(santaEvery()); return; }
      if (hidden()) { santaWaiting = true; return; }
      if (flight) { armSanta(60000); return; }
      santaLast = now;
      flyOnce(false);
      armSanta(santaEvery());
    };

    // ---- window state, theme
    const sync = () => {
      if (!seasonOn()) { api.destroy(); return; }
      if (!hidden()) { if (santaWaiting) { santaWaiting = false; armSanta(8000 + Math.random() * 12000); } }
    };
    on(document, "visibilitychange", sync);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => { layers(); redraw(); };
    if (mq.addEventListener) { mq.addEventListener("change", onMotion); cleanups.push(() => mq.removeEventListener("change", onMotion)); }
    let wasDark = isDark();
    // Decorations give way to what you work in: while the Spark panel is docked at the side, the tree in that corner steps aside.
    const dockSync = () => root.classList.toggle("xm-docked", document.body.classList.contains("sp-docked"));
    dockSync();
    const bodyWatch = new MutationObserver(() => { dockSync(); const d = isDark(); if (d !== wasDark) { wasDark = d; buildTiles(); layers(); redraw(); const app = document.getElementById("root"); if (app) app.classList.toggle("xm-dark", d); } });
    // the Christmas settings changed: rebuild only what they touch
    let xkey = "";
    const xwatch = () => {
      const st = xset(), key = [snowLevel(), st.xmasLights32 !== !1, st.xmasTree32 !== !1, santaEvery()].join("|");
      if (key === xkey) return;
      const prev = xkey.split("|"), first = !xkey;
      xkey = key;
      if (first) return;
      const now = key.split("|");
      if (prev[0] !== now[0]) layers();
      if (prev[1] !== now[1] || prev[2] !== now[2]) redraw();
      if (prev[3] !== now[3]) armSanta();
    };
    try { const off = zt.subscribe(xwatch); if (typeof off === "function") cleanups.push(off); } catch {}
    xwatch();
    bodyWatch.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    cleanups.push(() => bodyWatch.disconnect());

    buildTiles(); layers(); redraw();
    root.classList.toggle("xm-dark", wasDark);
    armSanta();

    const api = {
      attach, detach, armSanta, later, unlater, on,
      windowHidden: setHidden,
      destroy() { cleanups.splice(0).reverse().forEach((fn) => { try { fn(); } catch {} }); timers.forEach((id) => window.clearTimeout(id)); timers.clear(); if (current === api) current = null; },
      state: () => ({ act, level, running, attached, t: running ? (performance.now() - t0) / 1000 : 0, flakes: tl ? tl.reduce((n, L) => n + L.n, 0) : 0, timers: timers.size, santa: !!flight, santaDue: santaLast + santaEvery() - Date.now() }),
    };
    current = api;
    if (window.prodiXmasVisitorsArm32) window.prodiXmasVisitorsArm32(api);
    if (window.prodiXmasGiftArm32) window.prodiXmasGiftArm32(api);
    return api;
  }

  // The title bar host asks for the decorations; the engine itself lives on until the season is over.
  let releaseTimer = 0;
  function acquire() { window.clearTimeout(releaseTimer); const e = mount(); e.attach(); return e; }
  function release() {
    window.clearTimeout(releaseTimer);
    releaseTimer = window.setTimeout(() => { if (!current) return; current.detach(); if (!seasonOn()) current.destroy(); }, 350);
  }

  // Take everyone off the stage at once (a visitor or Santa leaves where they stand).
  function clearStage() { [...actors].forEach((a) => endActor(a)); if (stage) { stage.remove(); stage = null; stageDefs = null; } flight = null; }

  // A flight on demand (Settings, Show Santa). It works at once on every press: whoever is on the stage leaves, and the next gag in turn
  // plays (map, crash, present, shout), so pressing again always shows something new. Works with or without the engine mounted.
  const SHOW = ["map", "crash", "drop", "cruise"];
  let showAt = Math.floor(Math.random() * SHOW.length);
  function preview(gag) { clearStage(); if (window.prodiXmasVisApi32) window.prodiXmasVisApi32.reset(); return flyOnce(true, undefined, gag || SHOW[showAt++ % SHOW.length]); }

  return {
    mount, acquire, release, clearStage, preview, cfg, flightLog, flyOnce, startFlight, rollFlight, addActor, endActor, ensureStage, el, T, setT, rad, sinp, clamp, lerp, grads, radial, f1, rng, pick, isDark, seasonOn, calm, hidden,
    clearStage,
    get stage() { return stage; }, get defs() { return stageDefs; }, get actors() { return actors; }, get flight() { return flight; }, get current() { return current; },
    art: { treeSvg: () => "" },
  };
})();

if (typeof window !== "undefined") { window.prodiXmasEngine32 = prodiXmasEngine32; window.prodiXmasSanta32 = () => prodiXmasEngine32.preview(); }

// Mounted by prodiSnow32 in place of the old canvas and string lights.
function prodiXmasHost32() {
  L.useEffect(() => { prodiXmasEngine32.acquire(); return () => prodiXmasEngine32.release(); }, []);
  return null;
}

// Nothing beside the greeting any more (v3 has no clip-art tree).
function prodiXmasGreetArt32() { return null; }
