"""Trim: Settings search only finds rows that exist. Removes the entries of the rows taken out in 03-settings-rows.py and
stale ones that pointed at nothing (Edit the Statistics page)."""
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
gone = [  # (id, English label) of each removed entry
    ("toolbar", "Formatting toolbar"), ("text-size", "Text size"), ("strike", "Strike through finished tasks"),
    ("edit-stats", "Edit the Statistics page"), ("timer-side", "Timer panel side"), ("density", "Row spacing"),
    ("summary", "Summary cards"), ("wrap-up", "Wrap up button"), ("greeting", "Greeting"), ("week-number", "Show the week number"),
    ("sb-sections", "Sections"), ("sb-width", "Sidebar width"), ("sb-spacing", "Sidebar spacing"), ("sb-dark", "Dark sidebar"),
    ("sb-date", "Day and date"), ("sb-counts", "Counts in the sidebar"), ("sb-rewards", "Rewards card"),
    ("rail-counts", "Counts on the rail"), ("rail-drop", "Drop tasks on it"),
    ("face", "Face"), ("timer-scale", "Timer size, percent"), ("timer-x", "Move left or right, pixels"), ("timer-y", "Move up or down, pixels"),
    ("focus-scale", "Size in focus mode, percent"), ("end-volume", "Volume when a session ends, percent"),
    ("focus-screen", "Focus mode screen"), ("quit", "Quit Prodi"),
    ("celebrations", "Darken the edges"), ("celebrations", "Show a message in the middle"), ("celebrations", "Your own words"),
    ("celebrations", "When to celebrate"), ("focus-screen", "Focus mode background"), ("focus-screen", "Clock font in focus mode"),
    ("focus-screen", "What you see in focus mode"), ("notch", "Notch look"),
    ("bday-mode", "Birthday mode"), ("board-group", "Group cards by"),
]
def row(line):
    try: return json.loads(line.strip().rstrip(','))
    except Exception: return None
removed = 0
for head, tail in [('const prodiSxIndex = [', 'const prodiSxMove32'), ('const prodiSxIndex32 = [', '].map(')]:
    a = P.s.find(head); b = P.s.find(tail, a)
    assert a > 0 and b > a, head
    block = P.s[a:b]
    for id_, label in gone:
        hits = [line for line in block.split('\n') if line.startswith('  ["%s", ' % id_) and (row(line) or [0, 0, 0, 0])[3] == label]
        if not hits: continue
        assert len(hits) == 1, (id_, label, len(hits))
        block = block.replace(hits[0] + '\n', '', 1); removed += 1
    P.s = P.s[:a] + block + P.s[b:]
print('patched: search entries removed', removed)
P.save()
