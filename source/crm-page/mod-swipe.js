// ---------------------------------------------------------------------------------------------- swipe back and forward (mod-swipe)
// A two-finger swipe on the trackpad (or one finger on a Magic Mouse) steps back and forward through the places you have been, like the
// arrows in the title bar and Command [ and ]. One step per swipe, however long its momentum runs. A swipe inside something that scrolls
// sideways (the Scratchbook tabs, a wide table, the board, the calendar), a text field is left alone.
// The three-finger swipe of macOS arrives as the menu action nav.back or nav.forward (main.js) and does the same.
const prodiSwipe = { sum: 0, done: !1, last: 0, blocked: !1, prev: 0, dir: 0 };
function prodiSwipeScrollsSideways(el, dx) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth <= n.clientWidth + 1) continue;
    const overflow = getComputedStyle(n).overflowX;
    if (overflow !== "auto" && overflow !== "scroll") continue;
    const max = n.scrollWidth - n.clientWidth;
    if (dx < 0 ? n.scrollLeft > 0 : n.scrollLeft < max - 1) return !0;
  }
  return !1;
}
if (typeof window !== "undefined" && !window.location.search.includes("surface=")) {
  window.addEventListener("wheel", (event) => {
    const S = prodiSwipe;
    if (event.ctrlKey || Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.5 || !event.deltaX) {
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) S.sum = 0;
      return;
    }
    const now = Date.now();
    // Momentum keeps wheel events coming for a second after the fingers lift, always fading. A swipe started during it shows as the movement
    // growing again, or turning around: that is a new gesture, so a second swipe goes back one more page right away.
    const abs = Math.abs(event.deltaX), dir = Math.sign(event.deltaX);
    const fresh = S.done && (dir !== S.dir || abs > S.prev * 2 + 4) && now - S.last > 30;
    S.prev = abs; S.dir = dir;
    if (fresh || now - S.last > 120) { S.sum = 0; S.done = !1; S.blocked = prodiSwipeScrollsSideways(event.target, event.deltaX) || !!(event.target.closest && event.target.closest("input, textarea, select")); }
    S.last = now;
    if (S.done || S.blocked) return;
    S.sum += event.deltaX;
    if (Math.abs(S.sum) < 140) return;
    S.done = !0;
    // Fingers moving right scroll the page left (negative deltaX): that is Back, as in Safari and Chrome.
    const back = S.sum < 0;
    S.sum = 0;
    const rtl = document.documentElement.dir === "rtl";
    if (typeof prodiNavGo29 === "function") prodiNavGo29(back !== rtl ? -1 : 1);
  }, { passive: !0 });
}
function prodiSwipeMenu(action) {
  if (action === "nav.back" && typeof prodiNavGo29 === "function") prodiNavGo29(-1);
  else if (action === "nav.forward" && typeof prodiNavGo29 === "function") prodiNavGo29(1);
}
if (typeof window !== "undefined" && window.prodiBridge && window.prodiBridge.onMenu) window.prodiBridge.onMenu(prodiSwipeMenu);
