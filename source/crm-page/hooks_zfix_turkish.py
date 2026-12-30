"""Search boxes find Turkish words whichever i was typed. Runs after hooks_zfix_tasks.py, which already gave the task and trash searches
prodiFold (it also covers Arabic and accents); this covers the boxes that are left."""

# The boxes where you type to find something, and what they compare with.
SEARCHES = ['prodiSnippet', 'prodiSearchResults', 'prodiFocusFor', 'prodiFontPicker', 'prodiTaskPicker', 'prodiSettingsSearch184',
            'prodiCommandMatches', 'prodiAuditTable', 'prodiPriorityPop7', 'prodiTagPop7', 'prodiSparkPage7', 'prodiTrashTab',
            'prodiSxSearch', 'prodiSxMark', 'prodiSxTrash', 'prodiAppGallery']


def apply(s, hook_fn):
    # "istanbul" finds "İstanbul" and "ILIK" finds "ılık". Plain lower case turns İ into two characters and keeps ı apart.
    fold = '.replace(/[İı]/g, "i").toLowerCase()'
    for name in SEARCHES:
        start = s.index('\nfunction ' + name + '(')
        end = s.index('\n}\n', start)
        body = s[start:end]
        if fold in body:
            continue
        if '.toLowerCase()' not in body:
            assert 'prodiFold' in body, ('hook', 'turkish search', name)
            continue
        s = s[:start] + body.replace('.toLowerCase()', fold) + s[end:]
        print('hooked turkish search', name)
    return s
