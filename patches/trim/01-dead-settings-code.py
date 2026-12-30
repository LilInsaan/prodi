"""Trim: remove Settings code that nothing renders any more (old General, Appearance and Sidebar-and-rail pages, the old
Home and views page) and the unused app icon variables in the Mac page. Cuts by unique start and end anchors."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
def cut(start, end, new, name):
    s = P.s
    if s.count(start) == 0: print('already applied:', name); return
    assert s.count(start) == 1, ('cut', name, 'start matches', s.count(start))
    a = s.find(start); b = s.find(end, a + len(start))
    assert b > a and b - a < 60000, ('cut', name, 'end not found')
    P.s = s[:a] + new + s[b:]
    print('patched:', name)
cut('// ---------------------------------------------------------------------------------------------- 4. General\nfunction prodiSxGeneral(',
    'function prodiSxSidebarView(', '', 'old General, Appearance, Sidebar and rail pages')
cut('function prodiSxHomeViews31(', 'function prodiSxReminders31(', '', 'old Home and views page')
cut('function prodiSxMac({ settings }) {\n  const set = (key) => (value) => Gt(key, value);\n  const choice = prodiIconChoice(settings);', '  const sw = (id, title, hint, checked, key) =>',
    'function prodiSxMac({ settings }) {\n  const set = (key) => (value) => Gt(key, value);\n', 'Mac page: unused app icon variables')
P.save()
