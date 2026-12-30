"""Rewards, How it works: the numbers are the real ones, at the player's tier."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
def rep(old, new, name):
    if new in P.s and old not in P.s:
        print('already applied:', name); return
    assert P.s.count(old) == 1, (name, P.s.count(old))
    P.s = P.s.replace(old, new); print('patched:', name)
rep('chip("50", "A task done"), chip("+25", "High priority, up to 5 a day"), chip("+25", "On time"), chip("3", "A minute of focus, up to 120 a day"), chip("+100", "Winning the day"), chip("100 to 400", "A challenge")',
    'chip(prodiCompact(3 * prodiMult33()) + " to " + prodiCompact(6 * prodiMult33()), "A task done"), chip("+" + prodiCompact(2 * prodiMult33()), "High priority, up to 5 a day"), chip("+" + prodiCompact(prodiMult33()) + " to " + prodiCompact(2 * prodiMult33()), "On time"), chip(prodiCompact(prodiMult33()), "6 minutes of focus, up to 120 minutes a day"), chip("+" + prodiCompact(7 * prodiMult33()), "Winning the day"), chip(prodiCompact(7 * prodiMult33()) + " to " + prodiCompact(27 * prodiMult33()), "A challenge")', 'how chips')
rep('"Every 25 points, daily, every 4 hours"', '"Every " + prodiCompact(7 * prodiMult33()) + " points, daily, every 4 hours"', 'how tickets')
P.save()
