# Gives a stopped test profile a 12 day streak (one task done each day), so the streak flame is lit for CPU and look checks.
# Usage: python3 seed-streak.py <profile folder>
import json, os, sys, uuid, datetime
p = os.path.join(sys.argv[1], 'prodi.json')
d = json.load(open(p))
doc = d.get('document', d)
now = datetime.datetime.now()
for i in range(12):
    t = (now - datetime.timedelta(days=i)).replace(hour=10, minute=0, second=0, microsecond=0)
    iso = t.astimezone(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')
    doc['tasks'].append({'id': str(uuid.uuid4()), 'title': 'Streak day ' + str(i), 'notes': '', 'notesHtml': '', 'listId': None, 'tags': [], 'priority': 'none',
                         'date': t.date().isoformat(), 'time': None, 'deadline': '', 'deadlineTime': None, 'checklist': [], 'repeat': None, 'done': True,
                         'doneAt': iso, 'createdAt': iso, 'order': i})
json.dump(d, open(p, 'w'))
print('seeded 12 days')
