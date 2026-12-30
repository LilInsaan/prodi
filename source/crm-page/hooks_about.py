"""Hooks for About (mod-about.js draws the credit rows). Applied by inject.py after hooks_ui.py.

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

    # Settings, About Prodi: the old "Made by" section (developer, website, source code, report a problem, licence) becomes the credit
    # rows; the privacy row stays.
    start = s.find('    p.jsxs(prodiSxSection, { id: "about-by", title: x("Made by"), children: [')
    if start >= 0:
        end = s.find('      p.jsx(prodiSxRow, { title: x("Licence"), hint: x(prodiProduct.license) }),\n', start)
        assert end > start and s.count('id: "about-by", title: x("Made by")') == 1, ('hook', 'about credits anchor')
        end += len('      p.jsx(prodiSxRow, { title: x("Licence"), hint: x(prodiProduct.license) }),\n')
        s = s[:start] + '    p.jsxs(prodiSxSection, { id: "about-by", children: [\n      ...prodiAboutRows(settings),\n' + s[end:]
        print('hooked about credits')

    # The command list (and the macOS app menu, About Prodi) opens that page.
    hook('{id:"app.settings",label:"Open settings",hint:"Command comma",group:"Prodi",run:()=>Et("settings")},',
         '{id:"app.settings",label:"Open settings",hint:"Command comma",group:"Prodi",run:()=>Et("settings")},{id:"app.about",label:"About Prodi",group:"Prodi",run:()=>Et("settings",{settingsTab:"About"})},',
         'about command')
    return s
