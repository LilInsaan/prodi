"""Hook for the Arabic font. Prodi's one Arabic font is Noto Sans Arabic (SIL Open Font License 1.1), a variable font with real weights,
subset to Arabic and common punctuation, embedded as woff2 under the family name "Prodi Arabic" (the stacks everywhere keep that name).
It replaces Calvino Arabic, a trial font that may not be redistributed. The font file and its licence are in fonts/ next to this file.

Applied by inject.py after hooks_ui.py. Safe to run again: the embedded block is rewritten from the file in fonts/, so replacing the file
and running inject.py is how the font is updated."""
import base64
import os
import re

here = os.path.dirname(os.path.abspath(__file__))
MARK = '/* prodi-arabic-font */'
RANGE = 'U+0600-06FF,U+0750-077F,U+0870-089F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F'


def apply(s, hook_fn):
    data = open(os.path.join(here, 'fonts', 'NotoSansArabic-subset.woff2'), 'rb').read()
    block = (MARK + "\n@font-face{font-family:'Prodi Arabic';font-style:normal;font-display:block;font-weight:300 800;"
             "src:url(data:font/woff2;base64," + base64.b64encode(data).decode() + ") format('woff2');unicode-range:" + RANGE + "}")
    # The block sits at the end of the base style sheet, right before the root element. The old one (Calvino) is found by its marker.
    pattern = re.compile(r"(?:/\* prodi-calvino-arabic \*/|" + re.escape(MARK) + r")\s+@font-face\{[^}]*\}")
    found = pattern.findall(s)
    assert len(found) == 1, ('arabic font block', len(found))
    if found[0] != block:
        s = s.replace(found[0], block)
        print('hooked arabic font (Noto Sans Arabic)')

    def swap(old, new, name):
        nonlocal s
        if new in s:
            return
        assert s.count(old) == 1, ('hook', name, s.count(old))
        s = s.replace(old, new)
        print('hooked', name)

    swap('// 1.2: one Arabic font for the whole app, Calvino Arabic ("Prodi Arabic"). There is no Arabic font choice.',
         '// One Arabic font for the whole app, Noto Sans Arabic ("Prodi Arabic"). There is no Arabic font choice.',
         'arabic font comment')
    swap('{ id: "default", name: "Calvino Arabic", stack:', '{ id: "default", name: "Noto Sans Arabic", stack:', 'arabic font name')
    return s
