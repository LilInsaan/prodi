"""Hooks for Seasonal touches, the umbrella over Christmas mode, the countdown and any later occasion (mod-xmas-settings.js draws the
Settings block). Applied by inject.py after hooks_ui.py.

Each hook asserts that its anchor occurs once and is skipped when already applied. Setting keys are untouched: only labels and the
Settings search index change."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    # Settings search: Christmas mode and the countdown are found under Seasonal touches, and the umbrella itself can be searched for.
    hook('''  ["xmas", "Preferences", "Occasions", "Christmas mode", "christmas holiday season snow hat winter navidad noel noel yılbaşı عيد الميلاد"],''',
         '''  ["seasonal", "Preferences", "Seasonal touches", "Seasonal touches", "seasonal touches occasions celebrations holidays birthday toques de temporada mevsimsel dokunuşlar لمسات موسمية"],
  ["xmas", "Preferences", "Seasonal touches", "Christmas mode", "christmas holiday season snow hat winter santa visitors daily gift navidad noel noel yılbaşı عيد الميلاد"],
  ["countdown-on", "Preferences", "Seasonal touches", "Countdown on Home", "countdown occasion new year ramadan eid hijri islamic cuenta atrás geri sayım العد التنازلي"],''',
         'seasonal touches in settings search')
    # The card that says Christmas mode is on tells where it lives now.
    hook('x("Snow, garlands, a hat for Prodi and a visit from Santa until 1 January.")',
         'x("Snow, lights, a tree and a visit from Santa until 1 January. Change it in Settings, Seasonal touches.")',
         'christmas card points to seasonal touches')
    return s
