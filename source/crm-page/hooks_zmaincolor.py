"""The main color (mod-zmaincolor.js): no longer fixed by the house style, black until the person picks one, chosen in Settings, Preferences."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    hook('const Bc={language:"en",accent:"#2B2F36"', 'const Bc={language:"en",accent:"#000000"', 'black by default')
    hook('const prodiHouseStyle={accent:"#2B2F36",glow', 'const prodiHouseStyle={glow', 'main color is a choice')
    hook('const st=n.settings;if(st.sound&&', 'const st=n.settings;if(!st.accentPicked)st.accent=prodiMainColorDefault;if(st.sound&&', 'old fixed color becomes black')
    hook('o={"--accent":n,', 'o={...prodiMainColorVars(n),"--accent":n,', 'button colors on the page')
    hook('''onChange: set("theme") }) }),
    ] }),
    p.jsx(prodiHeadSettings''', '''onChange: set("theme") }) }),
      p.jsx(prodiMainColorRow, { settings: n }),
    ] }),
    p.jsx(prodiHeadSettings''', 'main color in settings')
    hook('''  ["profile-name", "Profile", "Name", "Your name",''', '''  ["main-color", "Preferences", "Theme", "Main color", "main color colour accent button buttons hex black theme color principal botones ana renk düğme siyah اللون الرئيسي الأزرار أسود"],
  ["profile-name", "Profile", "Name", "Your name",''', 'main color search')
    return s
