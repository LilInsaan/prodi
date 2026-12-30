"""Scratchbook drag: switch off the two old handle systems (prodi-item-grip IIFE and pb-grip mousemove listener).
The new handle lives in source/crm-page/mod-scratch.js. prodiPointerReorder (rail, steps, tabs) is untouched."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('(() => {\n  let handle = null,\n    hovered = null;\n',
          '(() => {\n  if (!0) return; // 1.3: replaced by mod-scratch.js\n  let handle = null,\n    hovered = null;\n',
          'old prodi-item-grip off')
P.replace('if (typeof window !== "undefined") {\n  document.addEventListener("mousemove", (event) => {\n    if (prodiBlockMoveState.drag) return;',
          'if (!1) {\n  document.addEventListener("mousemove", (event) => {\n    if (prodiBlockMoveState.drag) return;',
          'old pb-grip off')
P.save()
