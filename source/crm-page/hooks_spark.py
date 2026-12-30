"""Hooks for Spark's button (mod-spark-btn.js). Applied by inject.py after hooks_ui.py.

Each hook asserts that its anchor occurs once and is skipped when already applied."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    # The title bar: Spark has its own button before the display, next-task and reminder buttons.
    hook('''      p.jsx(prodiLxDisplayButton, {}),
      p.jsx(prodiNextButton31, {}),''',
         '''      p.jsx(prodiSparkTitleButton, {}),
      p.jsx(prodiLxDisplayButton, {}),
      p.jsx(prodiNextButton31, {}),''', 'spark title button')

    # The old right-hand Spark column is retired: a document that remembers it opens with the column hidden, and every old way of asking
    # for it opens Spark beside the page instead.
    hook('''  if (mode === "spark" || mode === "hidden") return mode;''',
         '''  if (mode === "hidden" || mode === "spark") return "hidden"; // Spark is the panel beside the page (title bar button), never a column''',
         'spark column retired')
    hook('''function prodiSetRightMode(mode) {
  ha("rightPanel", mode);''',
         '''function prodiSetRightMode(mode) {
  if (mode === "spark") { prodiSparkDockOpen("", !1); return; }
  ha("rightPanel", mode);''', 'spark mode opens the panel')

    # One place per feature: the page's "..." menu no longer carries a Spark entry.
    hook('''            option(x("Spark"), prodiRightMode(It().interface) === "spark", () => prodiSetRightMode(prodiRightMode(It().interface) === "spark" ? "hidden" : "spark"), "M12 3.6l1.9 5.3 5.3 1.9-5.3 1.9L12 18l-1.9-5.3L4.8 10.8l5.3-1.9z"),
''',
         '''            // Spark has its own button in the title bar.
''', 'view menu without spark')
    return s
