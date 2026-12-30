"""Hooks for lists (mod-lists.js): the list extension in every rich text editor, the toolbar's list buttons, Indent and Outdent tiles and
their active state, and the page key passed to the editor. Each hook asserts its anchor occurs once and is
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

    hook('oP.configure({placeholder:t.placeholder}),G9,', 'oP.configure({placeholder:t.placeholder}),prodiListsExtension(t),G9,', 'lists extension')
    # list buttons change only the selected items
    for kind, cmd in (('bulletList', 'toggleBulletList'), ('orderedList', 'toggleOrderedList'), ('taskList', 'toggleTaskList')):
        hook('onClick: () => chain().%s().run()' % cmd, 'onClick: () => chain().prodiListSet("%s").run()' % kind, 'lists button ' + kind)
    hook('onClick: run(() => chain().liftListItem(listItem).run())', 'onClick: run(() => chain().prodiListOutdent().run())', 'lists outdent tile')
    hook('onClick: run(() => chain().sinkListItem(listItem).run())', 'onClick: run(() => chain().prodiListIndent().run())', 'lists indent tile')
    hook('bulletList:e.isActive("bulletList"),orderedList:e.isActive("orderedList"),taskList:e.isActive("taskList"),',
         'bulletList:prodiListsInner(e)==="bulletList",orderedList:prodiListsInner(e)==="orderedList",taskList:prodiListsInner(e)==="taskList",', 'lists active button')
    # the page key: Scratchbook page id or task id, passed through the editor component to the extension
    # the editor component's listKey prop is added in hooks_tabs.py ("editor takes tools and the list key")
    hook('j=L.useMemo(()=>bV({placeholder:o,compact:n==="compact",handlers:H.current}),[o,n])', 'j=L.useMemo(()=>bV({placeholder:o,compact:n==="compact",handlers:H.current,listKey:prodiLK}),[o,n,prodiLK])', 'lists key memo')
    old, new = 'onSave: (html, text) => prodiScratchSave(active, html, text)', 'listKey: "sb:" + active, onSave: (html, text) => prodiScratchSave(active, html, text)'
    if new not in s:
        assert s.count(old) == 2, ('hook', 'lists key scratch', s.count(old))
        s = s.replace(old, new)
        print('hooked lists key scratch 2')
    hook('onSave: (html, plain) => D3(t.id, html, plain) }, t.id)', 'listKey: "task:" + t.id, onSave: (html, plain) => D3(t.id, html, plain) }, t.id)', 'lists key task notes')
    hook('onSave:(R,Z)=>D3(t.id,R,Z)},t.id)', 'listKey:"task:"+t.id,onSave:(R,Z)=>D3(t.id,R,Z)},t.id)', 'lists key task notes 2')
    return s
