"""Fixes for the text editors and the Scratchbook (runs after every other hooks file). Each change asserts its anchor occurs once and is
skipped when already applied."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    # Typing was only stored after a pause of 350 ms, however long the burst: a quit, a reload or a crash in the middle of it lost
    # everything typed since the last pause. Now long typing is stored every few seconds too, and at once when the window loses the
    # keyboard, hides or closes.
    hook('onUpdate:({editor:ee})=>{E.current!==null&&window.clearTimeout(E.current),E.current=window.setTimeout(()=>$(ee),350)}',
         'onUpdate:({editor:ee})=>{E.current!==null?window.clearTimeout(E.current):E.since=Date.now(),E.current=window.setTimeout(()=>$(ee),Math.max(0,Math.min(350,4e3-(Date.now()-E.since))))}',
         'long typing is saved on the way')
    hook('L.useEffect(()=>()=>{K&&!K.isDestroyed&&$(K)},[K])',
         'L.useEffect(()=>()=>{K&&!K.isDestroyed&&$(K)},[K]),L.useEffect(()=>prodiEditorFlush(()=>{K&&!K.isDestroyed&&E.current!==null&&$(K)}),[K])',
         'unsaved typing is saved on leaving')

    # Deleting a page puts the page as it is now in Recently deleted, not as it was when the question opened.
    hook('''    const tab = tabs[index];
    const page = pages[id] || { html: "", text: "" };
    const empty = prodiSbPageEmpty(id, page);''', '''    const tab = tabs[index];
    prodiEditorSaveNow();
    const pages = (It().settings || {}).scratchPages || {};
    const page = pages[id] || { html: "", text: "" };
    const empty = prodiSbPageEmpty(id, page);''', 'deleted page keeps its newest text')
    hook('''    const rest = { ...pages };
    const gone = [];''', '''    prodiEditorSaveNow();
    const rest = { ...((It().settings || {}).scratchPages || {}) };
    const gone = [];''', 'deleted group keeps its newest text')

    hook('''    const page = prodiSbPage24(documentState, tab.id);
    Gt("scratchPages", { ...pages, [id]:''', '''    prodiEditorSaveNow();
    const page = prodiSbPage24(It(), tab.id);
    Gt("scratchPages", { ...((It().settings || {}).scratchPages || {}), [id]:''', 'a copied page has the newest text')

    # A double click on a group's label renames it. The first click folds it, the second puts it back, so the group ends as it was.
    hook('onClick: () => patchGroup(g.id, { collapsed: !g.collapsed }), onContextMenu: (event) => { event.preventDefault(); setMenu({ kind: "group"',
         'onClick: (event) => { if (event.detail > 1) return; window.prodiGroupWas = !!g.collapsed; patchGroup(g.id, { collapsed: !g.collapsed }); }, onDoubleClick: () => { window.prodiGroupEditAt = Date.now(); patchGroup(g.id, { collapsed: window.prodiGroupWas }); setEditingGroup(g.id); }, onContextMenu: (event) => { event.preventDefault(); setMenu({ kind: "group"',
         'double click renames a group')

    # Files as blocks (mod-attach-inline.js): the editor tells the extension whose text it holds, a stored file is deleted only when
    # nothing else shows it, and an import also finds file places written inside a page's text.
    hook('prodiFileBlockExtension(),prodiSyncMentionMark()]', 'prodiFileBlockExtension(t),prodiSyncMentionMark()]', 'file block knows its page')
    hook('''  write(read().filter((v) => v.id !== file.id));
  const bridge = window.prodiBridge;
  if (bridge && bridge.attachRemove) bridge.attachRemove(file.path);''', '''  write(read().filter((v) => v.id !== file.id));
  const bridge = window.prodiBridge;
  if (bridge && bridge.attachRemove && !prodiAttachUsed(file.path)) bridge.attachRemove(file.path);''', 'a file still shown elsewhere is kept')
    hook('''            swap(file.path, placed.path); swap(file.url, placed.url);''',
         '''            swap(file.path, placed.path); swap(file.url, placed.url); swap(prodiAttachEscaped(file.path), prodiAttachEscaped(placed.path));''', 'import moves files inside pages')
    return s
