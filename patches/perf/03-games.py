"""Games: Crash redraws 30 times a second at most (it re-rendered the whole game on every display frame, 120 a second on a
MacBook Pro); Plinko stops its pending drops when the window closes and pays balls still falling (they used to be lost with
the bet)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
# Crash: throttle the trail and the displayed multiplier; the crash/cash checks still run every frame.
P.replace('''    const t0 = performance.now(), target = auto;
    const tick = (now) => {''', '''    const t0 = performance.now(), target = auto; let drawn = -1e9;
    const tick = (now) => {''', 'crash drawn var')
P.replace('trail.current.push([t, Math.min(v, point)]);', 'const draw = now - drawn >= 33 || v >= point; if (draw) { drawn = now; trail.current.push([t, Math.min(v, point)]); }', 'crash trail throttle')
P.replace('''      setM(v);
      run.current = requestAnimationFrame(tick);''', '''      if (draw) setM(v);
      run.current = requestAnimationFrame(tick);''', 'crash setM throttle')
P.replace('filter((_, i) => i % 3 === 0 || i === pts.length - 1)', 'filter((_, i) => i % 2 === 0 || i === pts.length - 1)', 'crash path sampling')
# Plinko: timers and balls in flight.
P.replace('''  const drop = () => {
    if (!can) return;
    let stopped = !1;
    for (let i = 0; i < count; i += 1) window.setTimeout(() => { if (!stopped && !dropOne(i)) stopped = !0; }, i * 120);
  };''', '''  const timers = L.useRef([]), pend = L.useRef(new Map());
  // Closing the window: pending drops are cancelled (nothing taken), balls already falling are paid out at their slot.
  L.useEffect(() => () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = []; [...pend.current.values()].forEach((fn) => fn()); }, []);
  const drop = () => {
    if (!can) return;
    let stopped = !1;
    for (let i = 0; i < count; i += 1) timers.current.push(window.setTimeout(() => { if (!stopped && !dropOne(i)) stopped = !0; }, i * 120));
  };''', 'plinko drop timers')
P.replace('''    setBalls((b) => [...b, { id, points, done: () => {
      setBalls((cur) => cur.filter((v) => v.id !== id));
      setHit(slot); window.setTimeout(() => setHit((h) => (h === slot ? -1 : h)), 700);
      const paid = prodiSettle32("plinko", stake, multi);
      onResult({ multi, win: paid, bet: stake, near: multi < 1 && (slot <= 1 || slot >= rows - 1) });
    } }]);''', '''    const land = () => {
      if (!pend.current.has(id)) return;
      pend.current.delete(id);
      setBalls((cur) => cur.filter((v) => v.id !== id));
      setHit(slot); timers.current.push(window.setTimeout(() => setHit((h) => (h === slot ? -1 : h)), 700));
      const paid = prodiSettle32("plinko", stake, multi);
      onResult({ multi, win: paid, bet: stake, near: multi < 1 && (slot <= 1 || slot >= rows - 1) });
    };
    pend.current.set(id, land);
    setBalls((b) => [...b, { id, points, done: land }]);''', 'plinko land')
P.save()
