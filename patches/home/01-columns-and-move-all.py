# (The Move all to today button fix lives in source/crm-page/fixes.css, because inject.py regenerates that CSS.)
# 1) Home columns: you can remove every column (including the last one) and add any back. An empty choice is respected;
#    the defaults only apply when you never chose. 2) "Move all to today": its header row no longer gives the group title a
#    640 px minimum width (that squeezed the button into three wrapped lines).
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''  return saved && saved.length ? [...new Set(saved)] : ["list", "status", "priority", "due"];''',
          '''  return saved ? [...new Set(saved)] : ["list", "status", "priority", "due"];''', 'empty column choice is respected')
P.replace('''    Gt("homeColumnOrder", next.length ? next : ["due"]);
  };
  const show = () => {''', '''    Gt("homeColumnOrder", next);
  };
  const show = () => {''', 'header menu can remove the last column')
old = '''const toggleCol = (id, on) => { const next = on ? [...order, id] : order.filter((c) => c !== id); Gt("homeColumnOrder", next.length ? next : ["due"]); };'''
new = '''const toggleCol = (id, on) => { const next = on ? [...order, id] : order.filter((c) => c !== id); Gt("homeColumnOrder", next); };'''
n = P.s.count(old)
assert n >= 1 or new in P.s, n
P.s = P.s.replace(old, new); print('settings toggle: %d copies patched' % n)
P.save()
