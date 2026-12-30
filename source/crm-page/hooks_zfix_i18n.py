"""Follow-up hooks for the four languages and for keyboard and screen reader use (words in mod-zi18n-strings.js).

Applied by inject.py after the other hook files. Each hook asserts how often its anchor occurs and is skipped when already applied."""


# Every place that builds a visible line from two facts with ", ".
COMMAS = [
    ('return time ? day + ", " + time : day;', 1),
    ('return x("Tomorrow") + ", " + time;', 1),
    ('{ weekday: "short", day: "numeric", month: "short" }) + ", " + time;', 1),
    ('x("Tomorrow")) + ", " + Wi(d) };', 1),
    ('Dn(ve(d), ve())) + ", " + Wi(d);', 1),
    ('return Dn(day, ve()) + ", " + Wi(new Date(at));', 1),
    ('children: t.when + ", " + t.then.toLowerCase()', 1),
    ('children: s.when + ", " + s.then.toLowerCase()', 1),
    ('subtitle: x(prodiCategoryHint(id)) + ", " + Ie(', 1),
    ('children: prodiChatDate(item.updatedAt) + ", " + x(', 1),
    ('data.bars[hover].title + ", " + prodiDuration(', 1),
    ('{ day: "numeric", month: "long" }) + ", " + prodiDuration(day.minutes)', 1),
    ('prodiDuration(data.bestDay.minutes) + ", " + new Date(', 1),
    ('? status.text + ", " + Ie(tools.length, "action") + (blocked ? ", " + x(', 1),
    ('out.push(task.time ? text + ", " + task.time : text)', 1),
    ('prodiRunTime(run.at) + ", " + run.trigger + (run.undone ? ", " + x("undone")', 2),
    ('month: "short", year: "numeric" });\n    return day + ", " + time;', 1),
    ('days.map((day) => prodiWeekdayName(day)).join(", ")', 1),
    ('(entry.to || []).join(", ")', 1),
    ('{ list: parts.join(", ") }', 1),
    ('+ ", " + prodiWhenText(template.when)', 1),
    ('{ day: "numeric", month: "short" }) + ", " + Wi(date);', 1),
]


def apply(s, hook_fn):
    def hook(old, new, name, times=1):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == times, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    # A count that arrives as text ("12", "1.2K") still picks its Arabic form: before, all six forms were shown with their bars.
    hook('''if(e&&typeof e.count==="number"&&typeof o==="string"&&o.indexOf("|")>=0&&jb()){const a=o.split("|"),u=["zero","one","two","few","many","other"],h=u.indexOf(new Intl.PluralRules("ar").select(e.count));''',
         '''if(e&&e.count!=null&&typeof o==="string"&&o.indexOf("|")>=0&&jb()){const a=o.split("|"),u=["zero","one","two","few","many","other"],c=Number(String(e.count).replace(/[,\\s]/g,"")),h=u.indexOf(new Intl.PluralRules("ar").select(Number.isFinite(c)?c:100));''',
         'arabic form for a text count')

    # "Open" as the state of a task or comment, and "Start" as a date are not the commands of the same name.
    for key in ('"list."+e.listId+".now"', '"tag.open"', '"search.open"'):
        hook('sections:[{key:' + key + ',title:x("Open")', 'sections:[{key:' + key + ',title:x("state@@Open")', 'open tasks heading ' + key)
    hook('["open", x("Open")], ["resolved"', '["open", x("comments@@Open")], ["resolved"', 'open comments')
    hook('prodiIcon("calendar", 14), x("Start")]', 'prodiIcon("calendar", 14), x("date@@Start")]', 'start date placeholder')
    hook('prodiDateText7(shown.date, shown.time) : x("Start")', 'prodiDateText7(shown.date, shown.time) : x("date@@Start")', 'start date label')
    hook('{ id: "start", label: "Start",', '{ id: "start", label: "date@@Start",', 'start date column')

    # Reading a stored document normalises its language while the page is still starting, before the list of languages exists. That threw, the
    # error was swallowed, and the web copy began every load with an empty document, which it then saved over yours. (The Mac app loads later.)
    hook('return prodiLangList.some((item) => item.code === short) ? short : "en";',
         'return ["en", "es", "ar", "tr"].includes(short) ? short : "en";', 'stored document survives a reload')

    # A hint in Settings, Sidebar was shown in English whatever the language.
    hook('hint: prodiCategoryHint(id), control:', 'hint: x(prodiCategoryHint(id)), control:', 'category hints in settings')

    # Arabic joins two facts with its own comma.
    for old, times in COMMAS:
        hook(old, old.replace('", "', 'prodiCrmSep()'), 'arabic comma: ' + old[:40], times)
    # The title of an open task was forced left to right, so an Arabic title sat on the wrong side.
    hook('id:"detailTitle",className:i,dir:"ltr",', 'id:"detailTitle",className:i,dir:"auto",', 'task title direction')
    return s
