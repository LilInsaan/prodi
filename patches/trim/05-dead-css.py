"""Trim: remove style rules whose every selector targets a class that only the removed Settings rows used (Exact sizes,
face preview, accent picker, celebration look/sound/words editor, try buttons, the rail Customize dialog)."""
import sys, os, re
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
dead = ['sx32-more', 'sx32-more-chev', 'sx-with-preview', 'sx-face-preview', 'sx-picker', 'style-grid', 'palette-grid',
        'celebration-sound-grid', 'own-words', 'try-row', 'cn-look', 'cn-look-art', 'cn-look-rail', 'cn-look-item', 'cn-look-page',
        'cn-look-label', 'cn-list', 'cn-item', 'cn-all']
pat = re.compile(r'\.(' + '|'.join(re.escape(c) for c in dead) + r')(?![\w-])')
def selectors(head):
    out, depth, cur = [], 0, ''
    for ch in head:
        if ch == '(': depth += 1
        elif ch == ')': depth -= 1
        if ch == ',' and depth == 0: out.append(cur); cur = ''
        else: cur += ch
    return out + [cur]
lines = P.s.split('\n')
keep, removed = [], 0
for line in lines:
    t = line.strip()
    if pat.search(t) and t.endswith('}') and t.count('{') == 1 and not t.startswith(('p.', 'const', 'function', 'return')) and '=>' not in t:
        head = t[:t.index('{')]
        if ':is(' not in head and ':where(' not in head and ':has(' not in head and all(pat.search(sel) for sel in selectors(head)):
            removed += 1; continue
    keep.append(line)
P.s = '\n'.join(keep)
left = [m.group(0) for m in pat.finditer(P.s)]
print('patched: dead style rules removed', removed, '| still mentioned', len(left))
P.save()
