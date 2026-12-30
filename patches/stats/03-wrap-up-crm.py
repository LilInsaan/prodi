"""Wrap up today: CRM follow-ups finished and interactions logged join the day's numbers."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace(
    '    card.appendChild(stats);\n    const section = document.createElement("div");\n    section.className = "wrap-open";',
    '    card.appendChild(stats);\n    try { prodiCrmWrapCells(card, documentState, today); } catch {}\n    const section = document.createElement("div");\n    section.className = "wrap-open";',
    'wrap up: CRM cells')
P.save()
