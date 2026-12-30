// ====================================================================================================
// Prodi 1.2 performance. An AudioContext that has played a sound keeps the Mac's audio device and Chromium's audio
// thread awake for as long as the app runs, even when nothing plays. Every context now goes to sleep (suspend) eight seconds
// after its last sound ended (long enough for the reverb tail) and wakes by itself when the next sound starts. Sounds that
// are scheduled while it is asleep simply start a few milliseconds later; nothing is lost. The focus-sound loop keeps its
// sources running, so its context is never put to sleep while it plays.
// ====================================================================================================
(function prodiAudioIdle33() {
  if (typeof window === "undefined" || window.__prodiAudioIdle33) return;
  window.__prodiAudioIdle33 = true;
  const live = new WeakMap(), timers = new WeakMap();
  const IDLE = 8000;
  const arm = (ctx) => {
    window.clearTimeout(timers.get(ctx));
    timers.set(ctx, window.setTimeout(() => {
      timers.delete(ctx);
      if ((live.get(ctx) || 0) > 0 || ctx.state !== "running") return;
      try { ctx.suspend().catch(() => {}); } catch {}
    }, IDLE));
  };
  // A context made just to be ready (the timer chime primes one on the first click) also sleeps if no sound starts.
  const AC = window.AudioContext;
  if (AC && !AC.__prodiIdle) {
    const Idle = class extends AC { constructor(...args) { super(...args); try { arm(this); } catch {} } };
    Idle.__prodiIdle = true;
    window.AudioContext = Idle;
    if (window.webkitAudioContext) window.webkitAudioContext = Idle;
  }
  for (const name of ["OscillatorNode", "AudioBufferSourceNode", "ConstantSourceNode"]) {
    const proto = window[name] && window[name].prototype;
    if (!proto || !proto.start) continue;
    const start = proto.start;
    proto.start = function () {
      const ctx = this.context;
      try {
        window.clearTimeout(timers.get(ctx));
        live.set(ctx, (live.get(ctx) || 0) + 1);
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        this.addEventListener("ended", () => { const n = (live.get(ctx) || 1) - 1; live.set(ctx, n); if (n <= 0) arm(ctx); }, { once: true });
      } catch {}
      return start.apply(this, arguments);
    };
  }
})();
