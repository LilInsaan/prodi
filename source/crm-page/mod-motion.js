// ---------------------------------------------------------------------------------------------- motion: panels slide, they do not cut
// A panel that leaves stays on the screen for its exit animation, then goes. prodiUseLeave36(open, ms) is true while the panel is open
// and for ms after it closes; prodiDockKeep36 remembers the docked Spark request so the panel still has its content while it slides out.
function prodiUseLeave36(open, ms) {
  const [shown, setShown] = L.useState(open);
  L.useEffect(() => {
    if (open) { setShown(!0); return; }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(!1); return; }
    const t = window.setTimeout(() => setShown(!1), ms);
    return () => window.clearTimeout(t);
  }, [open]);
  return open || shown;
}
let prodiDockLast36 = null;
function prodiDockKeep36(g6) {
  if (g6.sparkDock) { prodiDockLast36 = g6; return g6; }
  return prodiDockLast36 && prodiDockLast36.sparkDock ? prodiDockLast36 : g6;
}
