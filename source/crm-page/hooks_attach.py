"""Hooks for attachments (Scratchbook pages, the task panel, comments): the old list and its styles give way to the tiles in
mod-attach.js and mod-attach.css. Applied by inject.py after hooks_ui.py. Each change asserts its anchor occurs once and is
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

    def span(begin, end, new, name):
        # replace everything from begin up to (not including) end
        nonlocal s
        if new in s:
            return
        assert s.count(begin) == 1 and s.count(end) == 1, ('span', name, s.count(begin), s.count(end))
        a = s.index(begin)
        b = s.index(end, a)
        s = s[:a] + new + s[b:]
        print('hooked', name)

    # The old thumbnail and the old list become one call to the tiles.
    span('const prodiThumbs33 = new Map();\nfunction prodiThumb33(',
         '// 1.1: files on tasks (task.attachments)',
         'function prodiAttachments7({ files, onRemove }) { return p.jsx(prodiAttachTiles40, { files, onRemove }); }\n',
         'attach tiles')
    # The section: quiet heading, count, Download all, no card.
    span('  if (!list.length) return p.jsx("span", { ref: root, hidden: !0 });\n  return p.jsxs("section", { ref: root, className: "att33 " + className, children: [',
         'function prodiTaskFiles33({ task }) {',
         '  if (!list.length) return p.jsx("span", { ref: root, hidden: !0 });\n'
         '  return p.jsx(prodiAttachSection40, { root, list, className, head, onRemove: (f) => prodiRemoveFile33(f, read, write) });\n}\n',
         'attach section')
    hook('className: "att33-page", head: null', 'className: "att40-page", head: null', 'attach page class')
    # The app hashes each file it stores; the hash is what names the file to teammates.
    hook('path: saved.path, url: saved.url });', 'path: saved.path, url: saved.url, ...(saved.sha256 ? { sha256: saved.sha256 } : {}) });', 'attach keeps the hash')

    # Styles of the old list that nothing uses any more.
    for sel in ['.cm7-files {', '.cm7-images {', '.cm7-image {', '.cm7-image img {', '.cm7-file {', '.cm7-file-icon {', '.cm7-file-name {',
                '.cm7-file-name b {', '.cm7-file-name small {', '.cm7-file-btn {', '.cm7-file-btn:hover {', '.cm7-file-x {',
                '.att33-head {', '.att33-head h3 {', '.att33-page {']:
        head = '\nhtml body:not(#p):not(#q) ' + sel
        if head not in s:
            continue
        assert s.count(head) == 1, ('old style', sel)
        a = s.index(head)
        b = s.index('}', a) + 1
        s = s[:a] + s[b:]
        print('removed style', sel)
    # Files are blocks in the page (mod-attach-inline.js): the extension joins the editor, the toolbar's Attach button inserts at the cursor.
    if 'prodiFileBlockExtension(t)' not in s:  # hooks_zfix_editor.py gives it the page it belongs to
        hook('prodiSpacingExtension(),prodiSyncMentionMark()]', 'prodiSpacingExtension(),prodiFileBlockExtension(),prodiSyncMentionMark()]', 'file block extension')
    return s
