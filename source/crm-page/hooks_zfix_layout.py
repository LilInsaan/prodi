"""Follow-up hooks for the frame and page scrolling (runs after hooks_ui.py).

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

    # Statistics: the cards and the CRM section under them scroll as one block (mod-zfixedtop.css scrolls .sb-scroll). They were two
    # siblings and only the last one scrolled, so nothing below the first screen could be reached once the CRM section showed.
    hook('''    p.jsxs("div", { className: "sb-grid" + (editing ? " editing" : ""), children: [
      ...ids.map((id) => {''',
         '''    p.jsxs("div", { className: "sb-scroll", children: [p.jsxs("div", { className: "sb-grid" + (editing ? " editing" : ""), children: [
      ...ids.map((id) => {''', 'statistics scroll block')
    hook('''    p.jsx(prodiStatsCrm, { range, editing, d: data, s: documentState }),
    gallery ?''',
         '''    p.jsx(prodiStatsCrm, { range, editing, d: data, s: documentState })] }),
    gallery ?''', 'statistics scroll block end')
    return s
