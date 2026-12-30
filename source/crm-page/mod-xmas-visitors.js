// ====================================================================================================
// Christmas mode: the visitors, drawn from photoreal pictures (mod-xmas-art.js) and played on the engine's shared stage by its single
// requestAnimationFrame loop, which only exists while someone is on the screen. They stand on the app itself: the bottom edge of the
// window (where the snow drift lies) or the top edge of a real card on the page, each with a soft contact shadow on the surface under
// it. A whole picture cannot bend, so they move the way something with weight does: a walk is a bob and a sway, a landing squashes and
// settles, and a touch pushes a damped spring that swings, overshoots and comes to rest. They never touch real data.
//
//   elf:wave       an elf walks in along the bottom edge, stops, waves and walks off
//   elf:juniper    the gift elf carries the day's present in, sets it down by the corner and waves (the gift flow, mod-xmas-gift.js);
//                  click her while she carries it and you catch it from her hands
//   snowman:peek   rises out of the snow at the bottom edge, sways and looks about, sinks back
//   penguin:slide  belly-slides along the bottom edge throwing up snow, skids, wiggles and shoots off
//   raccoon:sneak  sneaks along the bottom edge with a stolen present; click him and he drops it (it falls, and can be caught in the air)
//   santa:perch    Santa lands on the top edge of a card on the page, legs dangling, waves and talks, and hops off
//
// Hook for testing: window.__prodiXmasForce("elf:wave" | "snowman" | "penguin" | "raccoon" | "santa:perch" | "gift" | "christmas-day").
// ====================================================================================================

const prodiXmasVisitors32 = (() => {
  let busy = null;
  const E = () => prodiXmasEngine32;
  const f1 = (n) => Math.round(n * 10) / 10;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, u) => a + (b - a) * u;
  const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const sound = (name, o) => { try { prodiXmasSound.play(name, o); } catch {} };
  const say = (line, x) => { try { prodiXmasSound.say(line, x); } catch {} };

  // ---------------------------------------------------------------------------------------------- one visitor: picture, shadow, spring
  function shadowDefs(eng) {
    if (eng.stage.querySelector("#xv-shadow")) return;
    const defs = eng.stage.querySelector("defs") || eng.el("defs", null, eng.stage);
    const g = eng.el("radialGradient", { id: "xv-shadow", cx: 0.5, cy: 0.5, r: 0.5 }, defs);
    eng.el("stop", { offset: 0, "stop-color": "#0b1522", "stop-opacity": 0.34 }, g);
    eng.el("stop", { offset: 0.55, "stop-color": "#0b1522", "stop-opacity": 0.12 }, g);
    eng.el("stop", { offset: 1, "stop-color": "#0b1522", "stop-opacity": 0 }, g);
  }
  // A picture standing on a point (x, ground) with its feet at fy (0..1 of its height) and a contact shadow of width sw (0..1 of width).
  function figure(name, height, opts) {
    const eng = E(), o = opts || {};
    eng.ensureStage(); shadowDefs(eng);
    const art = prodiXmasArt[name];
    const h = height, w = h * art.w / art.h, fy = o.feet == null ? 1 : o.feet;
    const g = eng.el("g", { class: "xm-touch" }, eng.stage);
    const shadow = eng.el("ellipse", { rx: f1(w * (o.shadow || 0.36)), ry: f1(Math.max(4, h * 0.035)), fill: "url(#xv-shadow)" }, g);
    const body = eng.el("g", null, g);
    const img = eng.el("image", { href: prodiXmasArtUrl(name), x: f1(-w / 2), y: f1(-h * fy), width: f1(w), height: f1(h) }, body);
    const sp = { a: 0, va: 0, y: 0, vy: 0, s: 0, vs: 0 };
    const step = (dt) => {
      const n = Math.max(1, Math.ceil(dt / 0.008)), k = dt / n;
      for (let i = 0; i < n; i++) {
        sp.va += (-150 * sp.a - 7 * sp.va) * k; sp.a += sp.va * k;
        sp.vy += (-170 * sp.y - 9 * sp.vy) * k; sp.y += sp.vy * k;
        sp.vs += (-220 * sp.s - 10 * sp.vs) * k; sp.s += sp.vs * k;
      }
    };
    // place(x, ground, { dir, lift (px above the ground), rot (deg), squash (0 = none, + = flatter), alpha })
    const place = (x, ground, p, dt) => {
      const q = p || {};
      step(dt || 0.016);
      const dir = q.dir || 1, lift = (q.lift || 0) - sp.y, rot = (q.rot || 0) + sp.a, sq = (q.squash || 0) + sp.s;
      const sx = (1 + sq * 0.6) * dir, sy = 1 - sq;
      body.setAttribute("transform", "translate(" + f1(x) + " " + f1(ground - lift) + ") rotate(" + f1(rot) + ") scale(" + f1(sx * 1000) / 1000 + " " + f1(sy * 1000) / 1000 + ")");
      // the shadow stays on the surface and grows faint and wide as the figure rises off it
      const away = clamp(lift / (h * 0.8), 0, 1);
      shadow.setAttribute("transform", "translate(" + f1(x) + " " + f1(ground + 2) + ") scale(" + f1(1 + away * 0.5) + " " + f1(1 + away * 0.3) + ")");
      shadow.setAttribute("opacity", f1((q.alpha == null ? 1 : q.alpha) * (1 - away * 0.75)));
      g.setAttribute("opacity", f1(q.alpha == null ? 1 : q.alpha));
    };
    const poke = (f) => { const s = f || 1; sp.va += (Math.random() < 0.5 ? -1 : 1) * 110 * s; sp.vy -= 170 * s; sp.vs -= 2.2 * s; };
    g.addEventListener("pointerdown", (event) => { if (event.button !== 0) return; event.preventDefault(); event.stopPropagation(); if (o.onTouch) o.onTouch(); else poke(1); });
    return { g, body, img, w, h, place, poke, swap: (other) => img.setAttribute("href", prodiXmasArtUrl(other)) };
  }
  function sequence(segs) {
    let i = 0, acc = 0;
    return (t) => {
      while (i < segs.length && t >= acc + segs[i][0]) { if (segs[i][2]) segs[i][2](); acc += segs[i][0]; i++; }
      if (i >= segs.length) return true;
      segs[i][1]((t - acc) / segs[i][0], t - acc);
      return false;
    };
  }
  const scale = () => clamp(window.innerHeight / 900, 0.8, 1.15);
  const ground = () => window.innerHeight - 8;
  function finish() { busy = null; }
  function play(fig, segs, frame, onEnd) {
    const run = sequence(segs);
    let last = 0;
    const actor = E().addActor({ g: fig.g, update: (t) => { const dt = Math.min(0.05, t - last || 0.016); last = t; const done = run(t); frame(t, dt); if (done) actor.done = true; }, onEnd: () => { finish(); if (onEnd) onEnd(); } });
    return actor;
  }
  // a walk: the body bobs twice a stride and sways side to side
  const walk = (t, speed) => ({ lift: Math.abs(Math.sin(t * speed)) * 6, rot: Math.sin(t * speed) * 2.6 });

  // ---------------------------------------------------------------------------------------------- the elf who waves
  function elfWave() {
    const W = window.innerWidth, G = ground(), h = 150 * scale(), dir = Math.random() < 0.5 ? 1 : -1;
    const from = dir > 0 ? -60 : W + 60, stop = W * (0.3 + Math.random() * 0.4);
    const fig = figure("elf", h, { feet: 0.99, shadow: 0.34, onTouch: () => { fig.poke(1); sound("bell", { volume: 0.5 }); } });
    let x = from, p = {};
    return play(fig, [
      [3.4, (u, t) => { x = lerp(from, stop, ease(u)); p = { dir, ...walk(t, 9) }; }],
      [2.6, (u, t) => { p = { dir, rot: Math.sin(t * 9) * 3 * (1 - u * 0.3), lift: Math.abs(Math.sin(t * 4.5)) * 3 }; }, () => sound("bell", { volume: 0.4, ambient: !0 })],
      [3.2, (u, t) => { x = lerp(stop, dir > 0 ? W + 70 : -70, u * u); p = { dir, ...walk(t, 10) }; }],
    ], (t, dt) => fig.place(x, G, p, dt));
  }

  // ---------------------------------------------------------------------------------------------- the gift elf (mod-xmas-gift.js)
  function elfGift(giftApi) {
    const W = window.innerWidth, G = ground(), h = 160 * scale(), bx = W - 150;
    let x = W + 70, p = {}, put = !1;
    // a click while she still carries the present catches it from her hands: paid at once, exactly as opening it would pay
    const fig = figure("elfgift", h, { feet: 0.99, shadow: 0.36, onTouch: () => {
      fig.poke(0.8);
      if (put || !giftApi.catchAt) return;
      put = !0; fig.swap("elf");
      giftApi.catchAt(x - 22, G - h * 0.42);
    } });
    busy = "gift";
    return play(fig, [
      [4.0, (u, t) => { x = lerp(W + 70, bx + 50, ease(u)); p = { dir: -1, ...walk(t, 8.5) }; }],
      [0.9, (u) => { p = { dir: -1, squash: Math.sin(u * Math.PI) * 0.06, rot: -6 * Math.sin(u * Math.PI) }; if (u > 0.5 && !put) { put = !0; fig.swap("elf"); giftApi.place(bx, G); sound("sparkle", { volume: 0.4 }); } }],
      [1.8, (u, t) => { p = { dir: -1, rot: Math.sin(t * 9) * 3, lift: Math.abs(Math.sin(t * 4.5)) * 3 }; }],
      [3.0, (u, t) => { x = lerp(bx + 50, W + 70, u * u); p = { dir: 1, ...walk(t, 10) }; }],
    ], (t, dt) => fig.place(x, G, p, dt));
  }

  // ---------------------------------------------------------------------------------------------- the snowman
  function snowmanPeek() {
    const W = window.innerWidth, G = ground() + 6, h = 150 * scale(), x = W * (0.2 + Math.random() * 0.6), dir = Math.random() < 0.5 ? 1 : -1;
    const fig = figure("snowman", h, { feet: 0.97, shadow: 0.42, onTouch: () => { fig.poke(0.8); sound("sparkle", { volume: 0.5 }); } });
    let up = 0, p = {};
    return play(fig, [
      [1.4, (u) => { up = ease(u); p = { dir, squash: -0.05 * Math.sin(u * Math.PI) }; }, () => sound("sparkle", { volume: 0.3, ambient: !0 })],
      [5.2, (u, t) => { up = 1; p = { dir, rot: Math.sin(t * 1.6) * 4, squash: Math.sin(t * 2.4) * 0.012 }; }],
      [1.2, (u) => { up = 1 - ease(u); p = { dir, squash: 0.04 * Math.sin(u * Math.PI) }; }],
    ], (t, dt) => fig.place(x, G + (1 - up) * (h + 20), p, dt));
  }

  // ---------------------------------------------------------------------------------------------- the penguin
  function penguinSlide() {
    const eng = E(), W = window.innerWidth, G = ground(), h = 84 * scale(), dir = Math.random() < 0.5 ? 1 : -1;
    const fig = figure("penguin", h, { feet: 0.92, shadow: 0.42, onTouch: () => { fig.poke(1.2); sound("bell", { volume: 0.45 }); } });
    const puffs = eng.el("g", null, eng.stage), list = [];
    const puff = (px, py) => { const c = eng.el("circle", { cx: px, cy: py, r: 2 + Math.random() * 3.5, fill: "#ffffff", opacity: 0.95 }, puffs); list.push({ c, life: 0.8, x: px, y: py, vx: -dir * (20 + Math.random() * 50), vy: -30 - Math.random() * 50 }); };
    const stop = W * (0.3 + Math.random() * 0.4), from = dir > 0 ? -120 : W + 120;
    let x = from, p = {}, speed = 0;
    return play(fig, [
      [2.4, (u) => { const e = 1 - Math.pow(1 - u, 2.2); x = lerp(from, stop, e); speed = 1 - u; p = { dir, rot: Math.sin(u * 40) * 1.2 * (1 - u) }; }],
      [2.0, (u, t) => { speed = 0; p = { dir, rot: Math.sin(t * 12) * 5 * (1 - u), lift: Math.abs(Math.sin(t * 6)) * 4 * (1 - u) }; }],
      [2.0, (u) => { x = lerp(stop, dir > 0 ? W + 130 : -130, u * u); speed = 0.4 + u; p = { dir }; }],
    ], (t, dt) => {
      fig.place(x, G, p, dt);
      if (speed > 0.3 && Math.random() < dt * 40 * speed) puff(x - dir * fig.w * 0.4, G - 2);
      for (let i = list.length - 1; i >= 0; i--) { const q = list[i]; q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 120 * dt; q.c.setAttribute("cx", f1(q.x)); q.c.setAttribute("cy", f1(q.y)); q.c.setAttribute("opacity", f1(clamp(q.life / 0.8, 0, 1) * 0.95)); if (q.life <= 0) { q.c.remove(); list.splice(i, 1); } }
    }, () => puffs.remove());
  }

  // ---------------------------------------------------------------------------------------------- the raccoon
  function raccoonSneak() {
    const W = window.innerWidth, G = ground(), h = 110 * scale(), dir = Math.random() < 0.5 ? 1 : -1;
    const from = dir > 0 ? -80 : W + 80, look = W * (0.35 + Math.random() * 0.3);
    let x = from, p = {}, dropped = !1, dash = !1;
    const fig = figure("raccoon", h, { feet: 0.98, shadow: 0.38, onTouch: () => {
      fig.poke(1.2);
      if (dropped) return;
      dropped = !0; dash = !0;
      // he lets go of the present: it drops with a sparkle and he bolts
      sound("sparkle", { volume: 0.55 });
      try { if (window.prodiXmasGiftApi32 && window.prodiXmasGiftApi32.santa(x, G, h * 0.5)) return; } catch {}
    } });
    return play(fig, [
      [3.6, (u, t) => { x = lerp(from, look, ease(u)); p = { dir, lift: Math.abs(Math.sin(t * 7)) * 3, rot: Math.sin(t * 7) * 1.5 }; }],
      [1.8, (u, t) => { p = { dir: Math.sin(t * 3) > 0 ? dir : -dir, rot: Math.sin(t * 5) * 2 }; }],
      [2.6, (u, t) => { x = lerp(look, dir > 0 ? W + 90 : -90, dash ? Math.min(1, u * 1.6) : u * u); p = { dir, lift: Math.abs(Math.sin(t * 14)) * 5, rot: 4 }; }],
    ], (t, dt) => fig.place(x, G, p, dt));
  }

  // ---------------------------------------------------------------------------------------------- Santa on a card
  // He sits on the top edge of a card on the page: one whose top edge is in view, not covered, with room above it for his whole body
  // below the title bar, on the page itself (never while Settings, a dialog or a panel covers it). With no such card he does not come.
  const covered = () => !!document.querySelector(".settings-window, .overlay, [role=dialog], .sp-dock, .tp7-pop");
  function surface(h) {
    if (covered()) return null;
    const H = window.innerHeight, W = window.innerWidth, layout = document.querySelector(".layout"), top = (layout ? layout.getBoundingClientRect().top : 46) + 8;
    const cards = [...document.querySelectorAll("main .rp9-card, main .sc-card, main .sb-card, main [class*='-card'], main .tv-card, main .home-agenda, main section")].map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ el, r }) => r.width > 220 && r.top - h * 0.64 > top && r.top < H - h * 0.5 && r.left > 10 && r.right < W - 10 && getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)")
      .filter(({ r }) => { const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 3); return hit && !hit.closest(".xm-stage"); });
    if (!cards.length) return null;
    const c = cards[Math.floor(Math.random() * cards.length)];
    return { x: c.r.left + c.r.width * (0.25 + Math.random() * 0.5), y: c.r.top };
  }
  function santaPerch() {
    const H = window.innerHeight, h = 150 * scale(), seat = surface(h);
    if (!seat) return elfWave();
    const LINES = ["Ho ho ho!", "Merry Christmas!", "Back to work, you!", "Nice list, I promise!", "Oh! Hello there!"];
    let pokes = 0;
    const fig = figure("santaperch", h, { feet: 0.6, shadow: 0.3, onTouch: () => { pokes += 1; fig.poke(0.9); say(pokes > 5 ? "That's enough!" : LINES[Math.floor(Math.random() * LINES.length)], seat.x); } });
    let lift = H, p = {}, vy = 0, landed = !1;
    return play(fig, [
      // drops in from above, lands with a squash and settles on the spring
      [1.1, (u) => { lift = (1 - u * u) * (seat.y + h); p = { squash: -0.04 }; if (u > 0.98 && !landed) { landed = !0; fig.poke(0.5); sound("creak", { volume: 0.35, ambient: !0 }); } }],
      [0.6, (u) => { lift = 0; p = { squash: 0.08 * Math.sin(u * Math.PI) * (1 - u) }; }, () => window.setTimeout(() => say("Ho ho ho!", seat.x), 300)],
      [6.4, (u, t) => { lift = 0; p = { rot: Math.sin(t * 1.3) * 1.5, squash: Math.sin(t * 2.2) * 0.008 }; }],
      // hops up and away
      [0.35, (u) => { p = { squash: 0.1 * Math.sin(u * Math.PI) }; }],
      [0.9, (u) => { vy += 0.04; lift = u * u * (seat.y + h); p = { alpha: 1 - ease(u), rot: -6 * u }; }],
    ], (t, dt) => fig.place(seat.x, seat.y, { ...p, lift }, dt));
  }

  // ---------------------------------------------------------------------------------------------- scheduling and the debug hook
  const jobs = { "elf:wave": elfWave, "snowman:peek": snowmanPeek, "penguin:slide": penguinSlide, "raccoon:sneak": raccoonSneak, "santa:perch": santaPerch };
  const kinds = { elf: "elf:wave", snowman: "snowman:peek", penguin: "penguin:slide", raccoon: "raccoon:sneak", santa: "santa:perch" };
  // force: the Settings button brings visitors in even when someone is already on the stage (several can be out at once).
  const out = new Set();
  function run(name, force) {
    if (busy && !force) return !1;
    let key = jobs[name] ? name : kinds[String(name).split(":")[0]];
    // never two of the same visitor at once: take the next one that is not already out
    if (out.has(key)) key = Object.keys(jobs).find((k) => !out.has(k));
    const fn = jobs[key]; if (!fn) return !1;
    busy = key;
    const actor = fn();
    if (!actor) return !1;
    out.add(key);
    const end = actor.onEnd;
    actor.onEnd = () => { out.delete(key); if (end) end(); };
    return !0;
  }
  const enabled = () => { try { return (It().settings || {}).xmasVisitors32 !== !1; } catch { return !0; } };
  function arm(api) {
    const next = (ms) => api.later(() => {
      if (!E().seasonOn()) return;
      if (E().hidden() || busy || E().actors.size || E().calm() || !enabled()) { next(5 * 60 * 1000); return; }
      run(["elf:wave", "snowman:peek", "penguin:slide", "raccoon:sneak", "santa:perch", "elf:wave"][Math.floor(Math.random() * 6)]);
      next((9 + Math.random() * 11) * 60 * 1000);
    }, ms);
    next((1.5 + Math.random() * 2) * 60 * 1000);
  }
  window.prodiXmasVisitorsArm32 = arm;
  window.prodiXmasVisApi32 = { run, elfGift, isBusy: () => !!busy, setBusy: (v) => { busy = v; }, reset: finish };
  return { run, elfGift, arm, names: Object.keys(jobs) };
})();

// Debug hook: force a visitor or a gift now (the real schedule and the daily caps are untouched).
window.__prodiXmasForce = (what) => {
  const w = String(what || "");
  if (w === "gift" || w === "christmas-day" || w === "elf:juniper") return window.prodiXmasGiftApi32 && window.prodiXmasGiftApi32.deliver({ christmas: w === "christmas-day", force: !0 });
  if (w === "santa:perch") return prodiXmasVisitors32.run(w);
  if (w === "santa" || w.indexOf("santa:") === 0) return prodiXmasEngine32.flyOnce(true, undefined, w.split(":")[1] || undefined);
  return prodiXmasVisitors32.run(w || "elf:wave");
};

// "Show visitors" in Settings: each press brings the next one in turn. No gift and no points; the real schedule is untouched.
window.prodiXmasVisitorsShow32 = (() => {
  const order = ["santa:perch", "snowman:peek", "elf:wave", "penguin:slide", "raccoon:sneak"];
  let i = Math.floor(Math.random() * order.length);
  return () => { const ok = prodiXmasVisitors32.run(order[i], true); i = (i + 1) % order.length; return ok; };
})();
