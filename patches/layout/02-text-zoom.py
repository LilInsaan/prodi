"""Text size no longer zooms the body: it is folded into the one page zoom that mod-layout.js sets (interface size x text size)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('const r=t.textSize==="small"?"0.92":t.textSize==="large"?"1.1":"1";document.body.style.zoom=r}function qp(t)',
          'const r=t.textSize==="small"?"0.92":t.textSize==="large"?"1.1":"1";document.body.style.zoom=typeof prodiLxApply==="function"?prodiLxApply(t,r):r}function qp(t)', 'GD zoom')
P.save()
