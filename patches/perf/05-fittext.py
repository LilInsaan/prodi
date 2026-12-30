"""prodiFitText (shrinks text that overflows its box) ran on the next animation frame after ANY change anywhere in the page
(a MutationObserver on the whole body) and measured every matching element, forcing a layout each time. In Crash, Slots,
Keno and the balance count-up that is every frame. Now at most four times a second, and not at all while the window is hidden."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''  const soon = () => { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; try { prodiFitText(); } catch {} }); };''',
          '''  let lastFit = 0;
  const soon = () => { if (queued) return; queued = window.setTimeout(() => { queued = requestAnimationFrame(() => { queued = 0; lastFit = performance.now(); if (document.hidden) return; try { prodiFitText(); } catch {} }); }, Math.max(0, 250 - (performance.now() - lastFit))); };''', 'fit text throttle')
P.save()
