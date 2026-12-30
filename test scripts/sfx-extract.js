let prodiAudio32 = null, prodiNoise32 = null;
function prodiCtx32() {
  try {
    if (It().settings.rewardSounds === !1) return null;
    if (!prodiAudio32) prodiAudio32 = new (window.AudioContext || window.webkitAudioContext)();
    if (prodiAudio32.state === "suspended") prodiAudio32.resume();
    if (!prodiNoise32) {
      const len = prodiAudio32.sampleRate * 2;
      prodiNoise32 = prodiAudio32.createBuffer(1, len, prodiAudio32.sampleRate);
      const data = prodiNoise32.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return prodiAudio32;
  } catch { return null; }
}
function prodiVol32() { const v = It().settings.rewardVolume; return typeof v === "number" ? v : 0.85; }
// 2.31.1: every sound runs through one bus: a compressor so it can be loud without clipping, and a room reverb so it
// sounds like a hall full of machines rather than a beep.
let prodiBus32v = null;
function prodiBus32(ctx) {
  if (prodiBus32v && prodiBus32v.ctx === ctx) return prodiBus32v;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.18;
  const master = ctx.createGain(); master.gain.value = 1.5;
  master.connect(comp); comp.connect(ctx.destination);
  const verb = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 1.7);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 3.2); }
  verb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.2;
  verb.connect(wet); wet.connect(master);
  prodiBus32v = { ctx, dry: master, verb };
  return prodiBus32v;
}
function prodiOut32(ctx, node, wet) { const b = prodiBus32(ctx); node.connect(b.dry); if (wet !== !1) node.connect(b.verb); }
function prodiOsc32(ctx, { type = "sine", f = 440, f2 = null, at = 0, d = 0.15, v = 0.2, a = 0.01, wet }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v * prodiVol32()), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); prodiOut32(ctx, g, wet);
  o.start(t); o.stop(t + d + 0.05);
}
function prodiNoiseHit32(ctx, { at = 0, d = 0.4, from = 400, to = 3200, q = 1.2, v = 0.25, type = "bandpass", a, wet }) {
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource(); src.buffer = prodiNoise32; src.loop = !0;
  const filter = ctx.createBiquadFilter(); filter.type = type; filter.Q.value = q;
  filter.frequency.setValueAtTime(from, t); filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + d);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v * prodiVol32()), t + (a != null ? a : d * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(filter); filter.connect(g); prodiOut32(ctx, g, wet);
  src.start(t, Math.random() * 1.5); src.stop(t + d + 0.05);
}
// A single coin: inharmonic metal partials that ring briefly, with a bright click on top.
function prodiClink32(c, at, v) {
  const base = 2100 + Math.random() * 1500, vol = v || 0.12;
  [[1, 1, 0.32], [2.32, 0.55, 0.22], [4.25, 0.35, 0.14], [6.63, 0.22, 0.09]].forEach(([m, g, d]) => prodiOsc32(c, { type: "sine", f: base * m, at, d: d + Math.random() * 0.08, v: vol * g, a: 0.002 }));
  prodiNoiseHit32(c, { at, d: 0.03, from: 7000, to: 9000, q: 0.7, v: vol * 0.9, type: "highpass", a: 0.002 });
}
// A bell: the partials of a struck bell, long and bright.
function prodiBell32(c, at, f, v, d) {
  const vol = v || 0.14, dur = d || 1.4;
  [[0.56, 0.5], [0.92, 0.45], [1.19, 0.6], [1.71, 0.35], [2, 1], [2.74, 0.4], [3, 0.35], [3.76, 0.22], [4.07, 0.18]].forEach(([m, g], k) => prodiOsc32(c, { type: "sine", f: f * m, at, d: dur * (1 - k * 0.07), v: vol * g * 0.6, a: 0.003 }));
}
// A heavy mechanical stop: a low thump with a click, as a reel locks.
function prodiClunk32(c, at, v) {
  const vol = v || 0.5;
  prodiOsc32(c, { type: "sine", f: 150, f2: 48, at, d: 0.22, v: vol, a: 0.003, wet: !1 });
  prodiNoiseHit32(c, { at, d: 0.07, from: 2600, to: 900, q: 1.4, v: vol * 0.7, a: 0.002 });
  prodiOsc32(c, { type: "square", f: 820, at, d: 0.025, v: vol * 0.12, a: 0.001, wet: !1 });
}
// A ratchet: a run of small clicks that slows down, like a wheel or reels turning.
function prodiRatchet32(c, d, rate, slow) {
  let t = 0, r = rate || 24;
  while (t < d) {
    prodiNoiseHit32(c, { at: t, d: 0.018, from: 3200, to: 2400, q: 6, v: 0.32, a: 0.001, wet: !1 });
    prodiOsc32(c, { type: "triangle", f: 1900 + Math.random() * 300, at: t, d: 0.02, v: 0.05, a: 0.001, wet: !1 });
    t += 1 / r; if (slow) r = Math.max(5, r * 0.985);
  }
}
const prodiSfx32 = {
  // A rush of air: a ball dropped, cards dealt, a rocket launched.
  whoosh: (long) => { const c = prodiCtx32(); if (!c) return; prodiNoiseHit32(c, { d: long ? 0.9 : 0.42, from: 260, to: long ? 5200 : 3000, q: 0.9, v: 0.42 }); },
  // A wheel or reels winding up: a motor hum, rising air and the ratchet clicking past.
  spin: (seconds) => { const c = prodiCtx32(); if (!c) return; const d = seconds || 2; prodiNoiseHit32(c, { d, from: 1200, to: 260, q: 0.7, v: 0.22, type: "lowpass" }); prodiOsc32(c, { type: "sawtooth", f: 70, f2: 48, d, v: 0.07 }); prodiRatchet32(c, d, 26, !0); },
  // The slot machine: reels spinning for d seconds with a motor whirr and fast clicks.
  reels: (d) => { const c = prodiCtx32(); if (!c) return; const dur = d || 1.6; prodiOsc32(c, { type: "sawtooth", f: 58, f2: 64, d: dur, v: 0.09, a: 0.08, wet: !1 }); prodiNoiseHit32(c, { d: dur, from: 700, to: 900, q: 0.8, v: 0.16, type: "lowpass", a: 0.1 }); prodiRatchet32(c, dur, 30, !1); prodiOsc32(c, { type: "triangle", f: 300, f2: 620, d: 0.35, v: 0.12 }); },
  // One reel locking in place; the last one lands harder.
  reelStop: (i, last) => { const c = prodiCtx32(); if (!c) return; prodiClunk32(c, 0, last ? 0.62 : 0.45); if (last) prodiOsc32(c, { type: "triangle", f: 660, at: 0.02, d: 0.12, v: 0.1 }); },
  // A peg, floor or number going by: a short wooden tok.
  tick: (pitch) => { const c = prodiCtx32(); if (!c) return; const f = (pitch || 1600) * (0.92 + Math.random() * 0.16); prodiNoiseHit32(c, { d: 0.035, from: f * 1.4, to: f, q: 9, v: 0.42, a: 0.001, wet: !1 }); prodiOsc32(c, { type: "sine", f, f2: f * 0.8, d: 0.05, v: 0.1, a: 0.001, wet: !1 }); },
  // A tile or card turning: a papery flick and a soft knock.
  pop: (pitch) => { const c = prodiCtx32(); if (!c) return; prodiNoiseHit32(c, { d: 0.07, from: 4200, to: 1800, q: 0.9, v: 0.3, type: "highpass", a: 0.002 }); prodiOsc32(c, { type: "triangle", f: pitch || 660, f2: (pitch || 660) * 1.5, d: 0.1, v: 0.18, a: 0.003 }); },
  // Coins: real clinks, a handful or a pile.
  coin: (count) => { const c = prodiCtx32(); if (!c) return; const n = Math.max(1, Math.min(40, count || 2)); let t = 0; for (let k = 0; k < n; k++) { prodiClink32(c, t, 0.13); t += 0.035 + Math.random() * 0.06; } },
  // A win: two bells, a run up and coins in the tray.
  win: () => { const c = prodiCtx32(); if (!c) return; prodiBell32(c, 0, 1046, 0.16, 1.1); prodiBell32(c, 0.14, 1318, 0.16, 1.3); [784, 988, 1175, 1568].forEach((f, k) => prodiOsc32(c, { type: "square", f, at: 0.05 + k * 0.06, d: 0.1, v: 0.05 })); window.setTimeout(() => prodiSfx32.coin(8), 180); },
  // The jackpot: bells ringing, a siren run, a held chord and a shower of coins.
  big: () => { const c = prodiCtx32(); if (!c) return;
    for (let k = 0; k < 14; k++) prodiBell32(c, k * 0.11, k % 2 ? 1568 : 1318, 0.12, 0.7);
    for (let k = 0; k < 16; k++) prodiOsc32(c, { type: "square", f: [523, 659, 784, 1047][k % 4] * (k > 7 ? 2 : 1), at: k * 0.07, d: 0.09, v: 0.06 });
    [523, 659, 784, 1047, 1319].forEach((f) => prodiOsc32(c, { type: "sawtooth", f, at: 1.15, d: 1.6, v: 0.045, a: 0.04 }));
    prodiOsc32(c, { type: "sine", f: 600, f2: 1400, at: 0, d: 1.1, v: 0.06 });
    prodiNoiseHit32(c, { at: 1.1, d: 1.4, from: 2500, to: 9000, q: 0.6, v: 0.16, type: "highpass" });
    window.setTimeout(() => prodiSfx32.coin(34), 250); },
  // A loss: a soft low thud and a falling tone. Short, so the next try comes quickly.
  lose: () => { const c = prodiCtx32(); if (!c) return; prodiOsc32(c, { type: "sine", f: 170, f2: 60, d: 0.4, v: 0.38, wet: !1 }); prodiOsc32(c, { type: "sawtooth", f: 330, f2: 196, at: 0.06, d: 0.42, v: 0.05 }); prodiNoiseHit32(c, { d: 0.12, from: 900, to: 300, q: 1, v: 0.16, type: "lowpass", a: 0.004 }); },
  // A mine or a crash: a deep blast with a rumble and crackle.
  boom: () => { const c = prodiCtx32(); if (!c) return; prodiNoiseHit32(c, { d: 1.3, from: 2400, to: 60, q: 0.5, v: 0.6, type: "lowpass", a: 0.004 }); prodiOsc32(c, { type: "sine", f: 95, f2: 32, d: 1.0, v: 0.5, a: 0.004 }); for (let k = 0; k < 10; k++) prodiNoiseHit32(c, { at: 0.08 + Math.random() * 0.6, d: 0.03, from: 3000, to: 2000, q: 2, v: 0.14, a: 0.001 }); },
  // The result for a multiplier: jackpot from 3×, a win above 1×, a coin back below, a thud for nothing.
  result: (multi) => { if (multi >= 3) prodiSfx32.big(); else if (multi > 1) prodiSfx32.win(); else if (multi > 0) prodiSfx32.coin(2); else prodiSfx32.lose(); },
};

// ====================================================================================================
// 2.31.3. Every game has its own sound. A game window sets prodiTheme32; every sound it asks for (a start, a tick, a
// win, a big win, a loss) then comes from that game's palette, made with Web Audio like the rest: Plinko is a marimba,
// Mines a gem and a cash register, Crash a rocket, Limbo a laser, Hi-Lo cards and piano, Towers stone and brass, Keno
// bingo balls and bells, the Wheel keeps its ratchet and bells, Scratch a scrape and glitter, Cards a harp, Dice wood
// and chips. The pack opening has its own build up, impact and shimmer.
// ====================================================================================================
let prodiTheme32 = "";
const prodiSfxBase32 = { ...prodiSfx32 };
const prodiPent32 = (base, n) => base * Math.pow(2, ([0, 2, 4, 7, 9][((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);
const prodiKaChing32 = (c, big) => {
  prodiNoiseHit32(c, { d: 0.03, from: 7500, to: 9000, q: 0.7, v: 0.22, type: "highpass", a: 0.002 });
  prodiBell32(c, 0.02, 1568, 0.14, 0.9); prodiBell32(c, 0.14, 2093, 0.14, 1.1);
  window.setTimeout(() => prodiSfxBase32.coin(big ? 22 : 7), 200);
};
const prodiBrass32 = (c, notes, v) => notes.forEach((f, k) => { prodiOsc32(c, { type: "sawtooth", f, at: k * 0.13, d: 0.55, v: v || 0.05, a: 0.03 }); prodiOsc32(c, { type: "square", f: f / 2, at: k * 0.13, d: 0.5, v: (v || 0.05) * 0.6, a: 0.03 }); });
const prodiPiano32 = (c, f, at, d) => { prodiOsc32(c, { type: "triangle", f, at: at || 0, d: d || 0.55, v: 0.17, a: 0.003 }); prodiOsc32(c, { type: "sine", f: f * 2, at: at || 0, d: (d || 0.55) * 0.5, v: 0.05, a: 0.002 }); };
const prodiThemes32 = {
  plinko: {
    whoosh: (c) => { prodiOsc32(c, { type: "sine", f: 560, f2: 170, d: 0.16, v: 0.24, wet: !1 }); prodiNoiseHit32(c, { d: 0.05, from: 2600, to: 1200, q: 2, v: 0.1 }); },
    tick: (c, pitch) => { const f = 520 + ((pitch || 1400) % 700) * 1.1; prodiOsc32(c, { type: "sine", f, d: 0.22, v: 0.15, a: 0.002 }); prodiOsc32(c, { type: "sine", f: f * 3.9, d: 0.06, v: 0.05, a: 0.001 }); },
    coin: (c) => { prodiOsc32(c, { type: "sine", f: 880, d: 0.2, v: 0.14 }); prodiOsc32(c, { type: "sine", f: 1175, at: 0.08, d: 0.2, v: 0.12 }); },
    win: (c) => [0, 2, 4, 5, 7].forEach((n, k) => prodiOsc32(c, { type: "sine", f: prodiPent32(523, n), at: k * 0.07, d: 0.3, v: 0.16, a: 0.003 })),
    big: (c) => { for (let k = 0; k < 12; k++) { prodiOsc32(c, { type: "sine", f: prodiPent32(392, k), at: k * 0.06, d: 0.4, v: 0.15, a: 0.003 }); prodiOsc32(c, { type: "triangle", f: prodiPent32(784, k), at: k * 0.06, d: 0.2, v: 0.06 }); } window.setTimeout(() => prodiSfxBase32.coin(18), 500); },
    lose: (c) => prodiOsc32(c, { type: "sine", f: 230, f2: 120, d: 0.28, v: 0.22, wet: !1 }),
  },
  mines: {
    whoosh: (c) => { prodiOsc32(c, { type: "sine", f: 90, f2: 150, d: 0.22, v: 0.3, wet: !1 }); prodiNoiseHit32(c, { d: 0.2, from: 600, to: 200, q: 0.8, v: 0.14, type: "lowpass" }); },
    pop: (c, pitch) => { const f = (pitch || 700) * 2; prodiBell32(c, 0, f, 0.1, 0.55); prodiOsc32(c, { type: "sine", f: f * 2, at: 0.02, d: 0.3, v: 0.06 }); },
    win: (c) => prodiKaChing32(c, !1),
    big: (c) => prodiKaChing32(c, !0),
    lose: (c) => prodiOsc32(c, { type: "sine", f: 120, f2: 60, d: 0.3, v: 0.16, wet: !1 }),
  },
  crash: {
    whoosh: (c) => { prodiNoiseHit32(c, { d: 1.4, from: 200, to: 2800, q: 0.7, v: 0.36, type: "lowpass", a: 0.2 }); prodiOsc32(c, { type: "sawtooth", f: 55, f2: 200, d: 1.3, v: 0.11, a: 0.1 }); for (let k = 0; k < 8; k++) prodiNoiseHit32(c, { at: 0.1 + k * 0.1, d: 0.03, from: 2500, to: 1500, q: 2, v: 0.08 }); },
    tick: (c, pitch) => prodiOsc32(c, { type: "square", f: (pitch || 900) * 1.2, d: 0.05, v: 0.05, wet: !1 }),
    boom: (c) => { prodiOsc32(c, { type: "sine", f: 80, f2: 28, d: 1.1, v: 0.5, a: 0.004 }); prodiNoiseHit32(c, { d: 1.2, from: 3000, to: 80, q: 0.5, v: 0.5, type: "lowpass", a: 0.004 }); for (let k = 0; k < 9; k++) prodiNoiseHit32(c, { at: 0.05 + Math.random() * 0.5, d: 0.05, from: 7000, to: 4000, q: 1.5, v: 0.12, type: "highpass" }); },
    win: (c) => { prodiOsc32(c, { type: "sawtooth", f: 300, f2: 1400, d: 0.35, v: 0.07 }); prodiKaChing32(c, !1); },
    big: (c) => { prodiOsc32(c, { type: "sawtooth", f: 250, f2: 1800, d: 0.5, v: 0.08 }); prodiKaChing32(c, !0); },
    lose: (c) => prodiOsc32(c, { type: "sine", f: 100, f2: 45, d: 0.25, v: 0.1, wet: !1 }),
  },
  limbo: {
    whoosh: (c) => { prodiOsc32(c, { type: "sawtooth", f: 2000, f2: 160, d: 0.22, v: 0.12, wet: !1 }); prodiOsc32(c, { type: "square", f: 1000, f2: 90, d: 0.22, v: 0.05, wet: !1 }); },
    tick: (c, pitch) => prodiOsc32(c, { type: "triangle", f: pitch || 1200, d: 0.04, v: 0.08, wet: !1 }),
    coin: (c) => { prodiOsc32(c, { type: "square", f: 1320, d: 0.06, v: 0.05 }); prodiOsc32(c, { type: "square", f: 1760, at: 0.07, d: 0.06, v: 0.05 }); },
    win: (c) => { [392, 494, 587, 784].forEach((f, k) => prodiOsc32(c, { type: "square", f, at: k * 0.06, d: 0.12, v: 0.06 })); prodiBell32(c, 0.2, 1568, 0.1, 0.8); },
    big: (c) => { for (let k = 0; k < 14; k++) prodiOsc32(c, { type: "square", f: prodiPent32(262, k), at: k * 0.05, d: 0.1, v: 0.05 }); prodiNoiseHit32(c, { at: 0.5, d: 0.8, from: 800, to: 9000, q: 0.6, v: 0.12, type: "highpass" }); window.setTimeout(() => prodiSfxBase32.coin(14), 500); },
    lose: (c) => { prodiOsc32(c, { type: "square", f: 190, f2: 80, d: 0.4, v: 0.08 }); prodiOsc32(c, { type: "sawtooth", f: 95, d: 0.4, v: 0.05 }); },
  },
  hilo: {
    whoosh: (c) => { prodiNoiseHit32(c, { d: 0.06, from: 3200, to: 6500, q: 0.8, v: 0.32, type: "highpass", a: 0.002 }); prodiOsc32(c, { type: "sine", f: 150, f2: 70, d: 0.1, v: 0.2, wet: !1 }); },
    pop: (c, pitch) => prodiPiano32(c, (pitch || 800) * 0.8, 0, 0.5),
    win: (c) => [262, 330, 392, 523].forEach((f, k) => prodiPiano32(c, f, k * 0.05, 0.9)),
    big: (c) => { [262, 330, 392, 523, 659, 784].forEach((f, k) => prodiPiano32(c, f, k * 0.06, 1.1)); prodiBell32(c, 0.4, 2093, 0.1, 1.2); window.setTimeout(() => prodiSfxBase32.coin(14), 400); },
    lose: (c) => { prodiOsc32(c, { type: "triangle", f: 233, f2: 208, d: 0.32, v: 0.12 }); prodiOsc32(c, { type: "triangle", f: 208, f2: 175, at: 0.3, d: 0.55, v: 0.12 }); },
  },
  towers: {
    whoosh: (c) => prodiNoiseHit32(c, { d: 0.4, from: 220, to: 110, q: 3, v: 0.3 }),
    pop: (c, pitch) => { prodiClunk32(c, 0, 0.28); prodiBell32(c, 0.03, (pitch || 600) * 1.8, 0.07, 0.6); },
    boom: (c) => { prodiSfxBase32.boom(); prodiNoiseHit32(c, { at: 0.1, d: 1.8, from: 400, to: 40, q: 0.6, v: 0.4, type: "lowpass" }); },
    win: (c) => prodiBrass32(c, [262, 330, 392, 523], 0.05),
    big: (c) => { prodiBrass32(c, [262, 330, 392, 523, 659], 0.06); prodiOsc32(c, { type: "sine", f: 110, f2: 70, at: 0.5, d: 0.5, v: 0.4 }); window.setTimeout(() => prodiSfxBase32.coin(16), 500); },
    lose: (c) => { prodiOsc32(c, { type: "sine", f: 90, f2: 40, d: 0.5, v: 0.3, wet: !1 }); prodiNoiseHit32(c, { d: 0.3, from: 600, to: 120, q: 0.8, v: 0.15, type: "lowpass" }); },
  },
  keno: {
    whoosh: (c) => prodiNoiseHit32(c, { d: 0.7, from: 400, to: 2200, q: 0.8, v: 0.26 }),
    tick: (c, pitch) => { prodiOsc32(c, { type: "triangle", f: pitch || 1500, d: 0.05, v: 0.12, wet: !1 }); prodiNoiseHit32(c, { d: 0.02, from: 5000, to: 3500, q: 1, v: 0.1, type: "highpass", wet: !1 }); },
    pop: (c) => { prodiNoiseHit32(c, { d: 0.05, from: 5000, to: 3000, q: 1, v: 0.25, type: "highpass", a: 0.002 }); prodiOsc32(c, { type: "sine", f: 1100, f2: 1600, d: 0.09, v: 0.15 }); },
    win: (c) => [1568, 1760, 2093].forEach((f, k) => prodiBell32(c, k * 0.17, f, 0.13, 0.9)),
    big: (c) => { for (let k = 0; k < 9; k++) prodiBell32(c, k * 0.11, prodiPent32(1046, k), 0.1, 0.8); window.setTimeout(() => prodiSfxBase32.coin(16), 500); },
    lose: (c) => prodiOsc32(c, { type: "sine", f: 340, f2: 230, d: 0.5, v: 0.1 }),
  },
  slots: {
    win: (c) => { [523, 659, 784, 1047, 1319].forEach((f, k) => prodiOsc32(c, { type: "triangle", f, at: k * 0.05, d: 0.15, v: 0.1 })); window.setTimeout(() => prodiSfxBase32.coin(12), 250); },
  },
  scratch: {
    win: (c) => { for (let k = 0; k < 9; k++) prodiBell32(c, k * 0.05, 2000 + Math.random() * 2200, 0.05, 0.5); },
    big: (c) => { for (let k = 0; k < 16; k++) prodiBell32(c, k * 0.045, 2000 + Math.random() * 2600, 0.06, 0.6); window.setTimeout(() => prodiSfxBase32.coin(14), 350); },
    lose: (c) => { prodiNoiseHit32(c, { d: 0.25, from: 1500, to: 400, q: 0.7, v: 0.14, type: "lowpass" }); prodiOsc32(c, { type: "sine", f: 180, f2: 110, d: 0.25, v: 0.1, wet: !1 }); },
  },
  cards: {
    whoosh: (c) => prodiNoiseHit32(c, { d: 0.08, from: 3500, to: 7000, q: 0.8, v: 0.25, type: "highpass", a: 0.003 }),
    win: (c) => { for (let k = 0; k < 6; k++) { prodiOsc32(c, { type: "sine", f: prodiPent32(330, k), at: k * 0.07, d: 0.55, v: 0.13, a: 0.003 }); prodiOsc32(c, { type: "triangle", f: prodiPent32(660, k), at: k * 0.07, d: 0.3, v: 0.04 }); } },
    big: (c) => { for (let k = 0; k < 14; k++) prodiOsc32(c, { type: "sine", f: prodiPent32(262, k), at: k * 0.05, d: 0.6, v: 0.12, a: 0.003 }); prodiBell32(c, 0.5, 2093, 0.1, 1.2); window.setTimeout(() => prodiSfxBase32.coin(12), 500); },
    lose: (c) => prodiOsc32(c, { type: "sine", f: 260, f2: 190, d: 0.35, v: 0.12 }),
  },
  dice: {
    whoosh: (c) => { for (let k = 0; k < 9; k++) prodiNoiseHit32(c, { at: k * 0.05, d: 0.03, from: 1700 + Math.random() * 900, to: 1200, q: 2, v: 0.2, wet: !1 }); },
    tick: (c) => { prodiNoiseHit32(c, { d: 0.02, from: 4000, to: 3000, q: 1, v: 0.3, type: "highpass", wet: !1 }); prodiOsc32(c, { type: "sine", f: 700, f2: 420, d: 0.04, v: 0.15, wet: !1 }); },
    win: (c) => { prodiSfxBase32.coin(6); prodiOsc32(c, { type: "sawtooth", f: 392, d: 0.22, v: 0.05, a: 0.02 }); prodiOsc32(c, { type: "sawtooth", f: 494, d: 0.22, v: 0.05, a: 0.02 }); },
    big: (c) => { prodiSfxBase32.coin(24); [392, 494, 587].forEach((f) => prodiOsc32(c, { type: "sawtooth", f, d: 0.4, v: 0.05, a: 0.02 })); },
    lose: (c) => prodiOsc32(c, { type: "sawtooth", f: 150, f2: 85, d: 0.4, v: 0.08 }),
  },
};
for (const key of Object.keys(prodiSfxBase32)) {
  prodiSfx32[key] = (...args) => {
    const theme = prodiThemes32[prodiTheme32], make = theme && theme[key];
    if (make) { const c = prodiCtx32(); if (c) make(c, ...args); return; }
    return prodiSfxBase32[key](...args);
  };
}
// The scrape of a scratch card, the build up and impact of a pack, and a card turning by rarity.
prodiSfx32.scratch = () => { const c = prodiCtx32(); if (c) prodiNoiseHit32(c, { d: 0.08, from: 2800, to: 1600, q: 1.2, v: 0.1, a: 0.005, wet: !1 }); };
prodiSfx32.riser = (d) => { const c = prodiCtx32(); if (!c) return; const t = d || 1.4; prodiNoiseHit32(c, { d: t, from: 300, to: 6500, q: 0.8, v: 0.3, a: t * 0.7 }); prodiOsc32(c, { type: "sawtooth", f: 80, f2: 760, d: t, v: 0.09, a: t * 0.6 }); prodiRatchet32(c, t * 0.9, 12, !1); };
prodiSfx32.impact = () => { const c = prodiCtx32(); if (!c) return; prodiOsc32(c, { type: "sine", f: 120, f2: 35, d: 1.0, v: 0.55, a: 0.003, wet: !1 }); prodiNoiseHit32(c, { d: 1.2, from: 6000, to: 200, q: 0.6, v: 0.5, type: "lowpass", a: 0.003 }); prodiNoiseHit32(c, { d: 0.35, from: 2000, to: 9000, q: 0.8, v: 0.35, type: "highpass", a: 0.004 }); [2093, 2637, 3136, 4186].forEach((f, k) => prodiBell32(c, 0.05 + k * 0.06, f, 0.07, 1.2)); };
prodiSfx32.cardHit = (rarity, i) => {
  const c = prodiCtx32(); if (!c) return;
  if (rarity === "legendary") { prodiSfxBase32.big(); prodiOsc32(c, { type: "sine", f: 90, f2: 40, d: 0.8, v: 0.45, wet: !1 }); return; }
  if (rarity === "epic") { for (let k = 0; k < 6; k++) prodiBell32(c, k * 0.06, prodiPent32(784, k), 0.1, 1.0); prodiOsc32(c, { type: "sine", f: 100, f2: 50, d: 0.5, v: 0.35, wet: !1 }); return; }
  if (rarity === "rare") { prodiBell32(c, 0, 1318, 0.14, 1.0); prodiBell32(c, 0.1, 1760, 0.12, 1.0); prodiNoiseHit32(c, { d: 0.15, from: 3000, to: 8000, q: 0.8, v: 0.2, type: "highpass" }); return; }
  prodiNoiseHit32(c, { d: 0.09, from: 3000, to: 6000, q: 0.8, v: 0.22, type: "highpass", a: 0.003 }); prodiOsc32(c, { type: "triangle", f: 660 + (i || 0) * 60, f2: 990, d: 0.12, v: 0.14 });
};