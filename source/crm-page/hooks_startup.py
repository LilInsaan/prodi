"""Start up (Task: open straight on the page that was open when Prodi quit, with no Home first).

Applied by inject.py after hooks_ui.py. Each hook asserts its anchor occurs once and is skipped when already applied.
"""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    # 1. The old "always open on Home" rule (2.31) sent the app to Home 600 ms after start, before the tabs came back at 1.5 s.
    #    Home is now only where a brand new user starts (their one tab is Home); everyone else starts where they left off.
    old = ('  // 2.31: Prodi always opens on Home, whatever page was open when it quit.\n'
           '  window.setTimeout(() => { try { const r = Vr().route; if (!(r && r.kind === "view" && r.view === "today" && r.home)) '
           'cn({ kind: "view", view: "today", home: !0 }); } catch {} }, 600);\n')
    if old in s:
        assert s.count(old) == 1, ('hook', 'startup: no forced Home')
        s = s.replace(old, '')
        print('hooked startup: no forced Home')
    # 2. The main window restores its active title bar tab after the document loads and before React's first render.
    old = 'async function bq(){await C3(),GD(It().settings);const t=b3();'
    new = 'async function bq(){await C3(),GD(It().settings);const t=b3();t==="main"&&prodiNavStart();'
    hook(old, new, 'startup: restore before first render')
    return s
