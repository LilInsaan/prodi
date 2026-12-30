"""Rewards sky canvas (prodiDreamSky32): sleeps when the window is hidden, not focused, or nobody has touched it for 45 s;
slower frame rate (about 9 per second, 20 while a shooting star flies); separate ids for the timer and the animation frame
(the old code cancelled both with one number, which could cancel an unrelated timer); every listener is removed on unmount."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('let raf = 0, stars = [], orbs = [], shots = [], w = 0, h = 0, nextShot = 2;',
          'let raf = 0, tid = 0, asleep = !1, lastInput = performance.now(), stars = [], orbs = [], shots = [], w = 0, h = 0, nextShot = 2;\n    const next = (ms) => { tid = window.setTimeout(() => { tid = 0; raf = requestAnimationFrame(frame); }, ms); };', 'sky vars')
P.replace('''      if (document.hidden) { raf = 0; return; }
      if (document.querySelector(".gm32-layer, .rw32-open-layer")) { last = now; raf = window.setTimeout(() => { raf = requestAnimationFrame(frame); }, 250); return; }''',
          '''      raf = 0;
      if (document.hidden || !document.hasFocus() || now - lastInput > 45000) { asleep = !0; return; }
      if (document.querySelector(".gm32-layer, .rw32-open-layer")) { last = now; next(500); return; }''', 'sky sleep conditions')
P.replace('raf = still || document.hidden ? 0 : window.setTimeout(() => { raf = requestAnimationFrame(frame); }, 66);',
          'if (!still) next(shots.length ? 50 : 110);', 'sky frame rate')
P.replace('''    const wake = () => { if (!document.hidden && !raf && !still) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    document.addEventListener("visibilitychange", wake);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(raf); ro.disconnect(); document.removeEventListener("visibilitychange", wake); };''',
          '''    const wake = () => { lastInput = performance.now(); if (asleep && !document.hidden && !still) { asleep = !1; last = performance.now(); if (!raf && !tid) raf = requestAnimationFrame(frame); } };
    document.addEventListener("visibilitychange", wake);
    const wakeOn = ["pointerdown", "pointermove", "keydown", "wheel", "focus"];
    wakeOn.forEach((type) => window.addEventListener(type, wake, { passive: !0 }));
    return () => { cancelAnimationFrame(raf); window.clearTimeout(tid); raf = tid = 0; ro.disconnect(); document.removeEventListener("visibilitychange", wake); wakeOn.forEach((type) => window.removeEventListener(type, wake)); };''', 'sky wake and cleanup')
P.save()
