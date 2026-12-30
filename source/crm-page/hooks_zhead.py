"""The header picture (mod-zhead.js): put on the page before the first paint, chosen in Settings, reached from Home; and the name of each Settings page on its button, for its colour (mod-zset.css)."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    hook('''  const dark = !standard && (mode === "dark" || (mode === "system" && systemDark));
  L.useEffect(() => {
    document.body.classList.toggle("studio", studio);''',
         '''  const dark = !standard && (mode === "dark" || (mode === "system" && systemDark));
  L.useLayoutEffect(() => prodiHeadApply(settings), [settings.headPicture, settings.headOwn, settings.headOwnPart]);
  L.useEffect(() => {
    document.body.classList.toggle("studio", studio);''', 'header picture on the page')
    if 'p.jsx(prodiHeadSettings, { settings: n })' not in s:  # hooks_zmaincolor adds a row above it afterwards
        hook('''onChange: set("theme") }) }),
    ] }),
    p.jsxs(prodiSxSection, { id: "text", title: x("Text"), children: [''',
         '''onChange: set("theme") }) }),
    ] }),
    p.jsx(prodiHeadSettings, { settings: n }),
    p.jsxs(prodiSxSection, { id: "text", title: x("Text"), children: [''', 'header picture in settings')
    hook('''      p.jsxs("div", { className: "hm-actions", children: [
      ] }),''',
         '''      p.jsxs("div", { className: "hm-actions", children: [
        p.jsx(prodiHeadButton, {}),
      ] }),''', 'header picture button')
    hook('''const prodiSxIndex32 = [
''',
         '''const prodiSxIndex32 = [
  ["head-picture", "Preferences", "Header picture", "Header picture", "header picture photo image background wallpaper cover banner dunes silk sea winter snow color imagen cabecera fondo başlık resmi arka plan صورة الترويسة خلفية"],
''', 'header picture search')
    hook('''prodiSxH("button", { key: item, type: "button", className: "sx-item"''', '''prodiSxH("button", { key: item, type: "button", "data-sx-page": item, className: "sx-item"''', 'settings page names')
    return s
