"""Rewards Overview: big numbers read short (30B, not 30000000000)."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
def rep(old, new, name):
    if new in P.s and old not in P.s:
        print('already applied:', name); return
    assert P.s.count(old) == 1, (name, P.s.count(old))
    P.s = P.s.replace(old, new); print('patched:', name)
rep('children: [day.points, p.jsxs("em", { children: [" / ", day.target, " ", x("pt")] })]', 'children: [prodiCompact(day.points), p.jsxs("em", { children: [" / ", prodiCompact(day.target), " ", x("pt")] })]', 'today stat')
rep('p.jsx("small", { className: "tabular", children: day.target }) }),', 'p.jsx("small", { className: "tabular", children: prodiCompact(day.target) }) }),', 'goal label')
rep('children: weekPoints[i] || "" })', 'children: weekPoints[i] ? prodiCompact(weekPoints[i]) : "" })', 'week bars')
rep('(e.amount > 0 ? "+" : "") + e.amount', '(e.amount > 0 ? "+" : e.amount < 0 ? "-" : "") + prodiCompact(Math.abs(e.amount))', 'log amount')
P.save()
