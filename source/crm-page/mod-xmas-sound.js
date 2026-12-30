// ---------------------------------------------------------------------------------------------- Christmas sounds
// Plays the Christmas sounds (mod-xmas-sounds.js) through one Web Audio context, which mod-perf.js puts to sleep after the last sound.
// Each sound is decoded once, the first time it is needed. Settings, Christmas, Sounds turns them all off (xmasSound32, on unless false).
// Ambient sounds (the bells as Santa flies past) play only while the window is in use; a sound you cause (a touch, a gift) plays always.
// Santa's lines are matched to the words in his speech bubble, so he says what he shows.
const prodiXmasSound = (() => {
  let ctx = null;
  const buffers = {}, pending = {};
  const on = () => { try { return (It().settings || {}).xmasSound32 !== !1; } catch { return !1; } };
  const context = () => {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  };
  const decode = (name) => {
    if (buffers[name]) return Promise.resolve(buffers[name]);
    if (pending[name]) return pending[name];
    const c = context(), b64 = typeof prodiXmasSounds === "object" && prodiXmasSounds[name];
    if (!c || !b64) return Promise.resolve(null);
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    pending[name] = c.decodeAudioData(bytes.buffer).then((buf) => (buffers[name] = buf), () => null);
    return pending[name];
  };
  // play(name, { volume (0..1), ambient, fadeAfter (seconds), pan (-1..1) })
  function play(name, opts) {
    const o = opts || {};
    if (!on()) return;
    if (o.ambient && (document.hidden || !document.hasFocus())) return;
    decode(name).then((buf) => {
      const c = context();
      if (!buf || !c) return;
      const src = c.createBufferSource(), gain = c.createGain();
      src.buffer = buf;
      const v = Math.max(0, Math.min(1, o.volume == null ? 0.5 : o.volume)), now = c.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(v, now + 0.04);
      let node = gain;
      if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); gain.connect(p); node = p; }
      src.connect(gain); node.connect(c.destination);
      if (o.fadeAfter) { gain.gain.setValueAtTime(v, now + o.fadeAfter); gain.gain.linearRampToValueAtTime(0, now + o.fadeAfter + 1.2); src.start(now); src.stop(now + o.fadeAfter + 1.3); }
      else src.start(now);
    });
  }
  const LINES = { "HO HO HO!": "hohoho", "Ho ho ho!": "hohoho", "Oh! Hello there!": "hello", "That tickles!": "tickles", "Merry Christmas!": "merry", "Back to work, you!": "backtowork", "Nice list, I promise!": "nicelist", "Catch!": "catch", "Whoa, steady!": "steady", "That's enough!": "enough", "Whoops!": "whoops", "Left at the cloud?": "cloud" };
  // Santa says a line (the English text of his bubble); pan follows where he is on the screen
  function say(line, x) { const n = LINES[line]; if (n) play(n, { volume: 0.7, pan: x == null ? 0 : (x / window.innerWidth) * 1.6 - 0.8 }); }
  return { play, say, on };
})();
