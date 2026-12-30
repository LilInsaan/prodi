import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('spellcheck:!0,aiProvider:"anthropic"', 'spellcheck:!0,autocorrect:!0,aiProvider:"anthropic"', 'autocorrect default')
OLD='''p.jsx(prodiSxRow, { id: "spelling", title: x("Check spelling"), hint: x(prodiSxApp ? "Underlines misspelled words. Right click a word for suggestions." : "Underlines misspelled words."), control: p.jsx(prodiSxSwitch, { checked: !!n.spellcheck, label: x("Check spelling"), onChange: set("spellcheck") }) }),'''
NEW='''p.jsx(prodiSxRow, { id: "spelling", title: x("Spell check"), hint: x("Underlines misspelled words in red. Right click a word for suggestions."), control: p.jsx(prodiSxSwitch, { checked: !!n.spellcheck, label: x("Spell check"), onChange: set("spellcheck") }) }),
      p.jsx(prodiSxRow, { id: "autocorrect", title: x("Autocorrect"), hint: x("Fixes an obvious typo when you finish the word. Undo brings your word back."), control: p.jsx(prodiSxSwitch, { checked: n.spellcheck !== false && n.autocorrect !== false, disabled: n.spellcheck === false, label: x("Autocorrect"), onChange: set("autocorrect") }) }),'''
n = P.s.count(OLD)
if n == 0: print('already applied: settings rows')
else:
    assert n in (1, 2), n
    P.s = P.s.replace(OLD, NEW); print('patched settings rows x', n)

P.replace('["spelling", "General", "Writing", "Check spelling", "spellcheck red line typos ortografía yazım إملاء"],',
'["spelling", "General", "Writing", "Spell check", "spellcheck red line typos ortografía yazım إملاء"],\n  ["autocorrect", "General", "Writing", "Autocorrect", "fix typos replace correct words"],', 'search index')
P.replace('<input type="search" autocomplete="off" spellcheck="false"><kbd>esc</kbd>', '<input type="search" autocomplete="off" spellcheck="true"><kbd>esc</kbd>', 'search box spellcheck')
P.replace('autoComplete: "off", spellCheck: !1, value: query, placeholder: x("Search, run a command or ask Spark")', 'autoComplete: "off", spellCheck: !0, value: query, placeholder: x("Search, run a command or ask Spark")', 'command bar spellcheck')
P.save()
