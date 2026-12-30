// 1.5 polish: the scroll veil. A sticky toolbar inside a padded scroller sticks below the scroller's top padding, so text used
// to show in that gap above it. While an editor's toolbar is stuck, the editor's text is clipped at the toolbar's bottom edge; any
// other sticky bar ([data-veil]) gets a solid band over the gap that ends at its bottom edge. One listener for the whole app,
// passive, only runs on scroll, nothing when idle.
const prodiVeil15 = (() => {
  const bars = ".rich-top, [data-veil]";
  let queued = new Set(), frame = 0;
  const update = (scroller) => {
    const sr = scroller.getBoundingClientRect(), pad = parseFloat(getComputedStyle(scroller).paddingTop) || 0;
    for (const bar of scroller.querySelectorAll(bars)) {
      const cs = getComputedStyle(bar);
      if (cs.position !== "sticky" || !bar.offsetHeight) { bar.classList.remove("prodi-veiled"); continue; }
      const stuck = scroller.scrollTop > 0 && bar.getBoundingClientRect().top - sr.top <= pad + (parseFloat(cs.top) || 0) + 1;
      // An editor's toolbar: the text is cut off exactly at the toolbar's bottom edge (a clip on the text, so the page behind stays
      // as it is). Nothing is painted over the page, nothing is blurred.
      const body = bar.classList.contains("rich-top") && bar.parentElement ? bar.parentElement.querySelector(":scope > .rich-body") : null;
      if (body) {
        const cut = stuck ? Math.round(bar.getBoundingClientRect().bottom - body.getBoundingClientRect().top) : 0;
        body.style.clipPath = cut > 0 ? "inset(" + cut + "px -80px -100000px -80px)" : "";
        continue;
      }
      bar.classList.toggle("prodi-veiled", stuck);
      if (stuck) bar.style.setProperty("--veil-gap", Math.round(pad + (parseFloat(cs.top) || 0) + 2) + "px");
    }
  };
  const flush = () => { frame = 0; const list = [...queued]; queued.clear(); list.forEach((s) => { if (s.isConnected) update(s); }); };
  document.addEventListener("scroll", (e) => {
    const s = e.target;
    if (!(s instanceof Element) || !s.querySelector(bars)) return;
    queued.add(s);
    if (!frame) frame = requestAnimationFrame(flush);
  }, { capture: true, passive: true });
  return { update };
})();
