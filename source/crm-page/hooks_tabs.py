"""Hooks for the Scratchbook tab bar (mod-tabs.js, mod-tabdrag.js, mod-scratch-trash.js, mod-scratch-ask.js): groups that move like
Chrome's tab groups (drag the label, a menu with name, colour, collapse, move, ungroup and delete), tabs that join and leave groups by
dragging, a colour per page tab, empty pages deleted at once, and the tab bar's right side reduced to New page and All pages: Attach and
Spark live in the text toolbar, Recently deleted at the foot of All pages.

Applied by inject.py after hooks_ui.py. Each hook asserts that its anchor occurs once and is skipped when already applied."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    def remove(old, name):
        nonlocal s
        count = s.count(old)
        if count == 0:
            return
        assert count == 1, ('remove', name, count)
        s = s.replace(old, '')
        print('removed', name)

    def line(prefix, new, name):
        # the whole line that starts with prefix (after its indent) becomes new
        nonlocal s
        if new in s:
            return
        assert s.count(prefix) == 1, ('line', name, s.count(prefix))
        i = s.index(prefix)
        b = s.rindex('\n', 0, i) + 1
        e = s.index('\n', i)
        s = s[:b] + new + s[e:]
        print('hooked', name)

    # A palette that suits the light theme: deep enough for white text on a group label and for coloured text on a tinted tab.
    hook('''const prodiSbColors24 = [
  { id: "grey", value: "#6b7280", label: "Grey" }, { id: "blue", value: "#3e7bfa", label: "Blue" }, { id: "red", value: "#e5484d", label: "Red" },
  { id: "yellow", value: "#d19a0b", label: "Yellow" }, { id: "green", value: "#2f9e6e", label: "Green" }, { id: "pink", value: "#e255b4", label: "Pink" },
  { id: "purple", value: "#7c5cff", label: "Purple" }, { id: "cyan", value: "#16a5c4", label: "Cyan" }, { id: "orange", value: "#e0781e", label: "Orange" },
];''', '''const prodiSbColors24 = [
  { id: "grey", value: "#5f6673", label: "Grey" }, { id: "blue", value: "#2f6be0", label: "Blue" }, { id: "red", value: "#d93c3f", label: "Red" },
  { id: "yellow", value: "#b87d00", label: "Yellow" }, { id: "green", value: "#21885b", label: "Green" }, { id: "pink", value: "#c93f98", label: "Pink" },
  { id: "purple", value: "#6c4ee0", label: "Purple" }, { id: "cyan", value: "#0f84a0", label: "Cyan" }, { id: "orange", value: "#c9630f", label: "Orange" },
];''', 'tab palette')

    # An empty page is deleted at once: no question (prodiScratchAskClose gets the page's id), no stay in Recently deleted.
    hook('prodiScratchAskClose(nameOf(tab), () => close(tab.id)) },\n    ].filter(Boolean);',
         'prodiScratchAskClose(nameOf(tab), () => close(tab.id), tab.id) },\n    ].filter(Boolean);', 'menu delete knows the page')
    hook('if (event.button === 1 && tab.id !== "main") prodiScratchAskClose(nameOf(tab), () => close(tab.id)); },',
         'if (event.button === 1 && tab.id !== "main") prodiScratchAskClose(nameOf(tab), () => close(tab.id), tab.id); },', 'middle click knows the page')
    hook('onClick: (event) => { event.stopPropagation(); prodiScratchAskClose(nameOf(tab), () => close(tab.id)); }, children: prodiIcon("close", 11) }),',
         'onClick: (event) => { event.stopPropagation(); prodiScratchAskClose(nameOf(tab), () => close(tab.id), tab.id); }, children: prodiIcon("close", 11) }),', 'X knows the page')
    hook('''    const page = pages[id] || { html: "", text: "" };
    const next = tabs.filter((t) => t.id !== id);''', '''    const page = pages[id] || { html: "", text: "" };
    const empty = prodiSbPageEmpty(id, page);
    const next = tabs.filter((t) => t.id !== id);''', 'close sees an empty page')
    hook('''    Gt("scratchPages", rest);
    const entry = { tab, page, at: Date.now(), index };''', '''    Gt("scratchPages", rest);
    if (empty) { prodiSbDiscarded(tab, page, index, nameOf(tab), active === id, next); return; }
    const entry = { tab, page, at: Date.now(), index };''', 'close discards an empty page')
    hook('if ((page.text || "").trim() || t.name) gone.push(', 'if (!prodiSbPageEmpty(t.id, page)) gone.push(', 'close group discards empty pages')

    # The tab bar ends with New page after the tabs and All pages: Spark and Attach are in the text toolbar, Recently deleted in All pages.
    hook('''      p.jsx("button", { type: "button", className: "sb2-icon", "aria-label": x("New page"), title: x("New page") + " (⌘T)", onClick: () => add(), children: prodiIcon("plus", 15) }),
      p.jsx("span", { className: "dp7-grow" }),
      p.jsx(prodiScratchAskButton, {}),
      p.jsx(prodiPageFileButton33, { page: active }),
      closed.length ? p.jsx(prodiScratchTrash, { closed, reopen, remove: (entry) => Gt("scratchClosed", prodiScratchTrashList(It().settings).filter((c) => !(c.at === entry.at && c.tab.id === entry.tab.id))), empty: () => Gt("scratchClosed", []) }) : null,
      p.jsx("button", { type: "button", className: "sb2-icon", "aria-label": x("All pages"),''', '''      p.jsx("button", { type: "button", className: "sb2-icon", "aria-label": x("New page"), title: x("New page") + " (⌘T)", onClick: () => add(), children: prodiIcon("plus", 15) }),
      p.jsx("span", { className: "dp7-grow" }),
      p.jsx("button", { type: "button", className: "sb2-icon", "aria-label": x("All pages"),''', 'tab bar keeps New page and All pages')
    hook('''      p.jsxs("div", { className: "tp7-pop sb2-finder", style: finder.at || { "--pt": "120px", "--pl": "calc(50vw - 190px)" }, role: "dialog", "aria-label": x("All pages"), children: [''',
         '''      p.jsxs("div", { className: "tp7-pop sb2-finder" + (finder.trash ? " sb2-finder-trash-view" : ""), style: finder.at || { "--pt": "120px", "--pl": "calc(50vw - 190px)" }, role: "dialog", "aria-label": finder.trash ? x("Recently deleted") : x("All pages"), children: finder.trash ? [
        p.jsx(prodiScratchTrashView, { closed, reopen, remove: (entry) => Gt("scratchClosed", prodiScratchTrashList(It().settings).filter((c) => !(c.at === entry.at && c.tab.id === entry.tab.id))), empty: () => Gt("scratchClosed", []), back: () => setFinder((f) => (f ? { ...f, trash: !1 } : f)), done: () => setFinder(null) }, "trash"),
      ] : [''', 'all pages opens recently deleted')
    line('        closed.length ? p.jsxs("div", { className: "sb2-closed", children: [p.jsx("h4", { children: x("Recently deleted") }), ...closed.slice(0, 3)',
         '        closed.length ? p.jsxs("button", { type: "button", className: "sb2-finder-trash", onClick: () => setFinder((f) => (f ? { ...f, trash: !0 } : f)), children: [prodiScratchLucide("archive-restore", 15), p.jsx("span", { children: x("Recently deleted") }), p.jsx("small", { className: "tabular", children: closed.length })] }) : null,',
         'recently deleted row in all pages')

    # Attach and Spark in the Scratchbook's text toolbar: the page passes tools to its editor, the toolbar draws them.
    hook('function KD({value:t,onSave:e,variant:n,label:i,placeholder:o,autoFocus:r,status:a}){', 'function KD({value:t,onSave:e,variant:n,label:i,placeholder:o,autoFocus:r,status:a,tools:prodiTools,listKey:prodiLK}){', 'editor takes tools and the list key')
    hook('aiAvailable:!0};return p.jsxs("div",{ref:I,className:"rich-editor "', 'aiAvailable:!0,tools:prodiTools};return p.jsxs("div",{ref:I,className:"rich-editor "', 'editor passes tools')
    hook('value, autoFocus: !1, listKey: "sb:" + active, onSave: (html, text) => prodiScratchSave(active, html, text),', 'value, autoFocus: !1, tools: { page: active }, listKey: "sb:" + active, onSave: (html, text) => prodiScratchSave(active, html, text),', 'scratchbook editor tools')  # after hooks_lists.py
    hook('active: s.link, onClick: n.onLink, children: p.jsx(ph, {}) }, "link"), full ?', 'active: s.link, onClick: n.onLink, children: p.jsx(ph, {}) }, "link"), n.tools ? p.jsx(prodiPageFileButton33, { page: n.tools.page }, "attach") : null, full ?', 'attach beside link')
    hook('          n.aiAvailable ? p.jsx(ze, { label: x("Improve with AI")', '          n.tools ? p.jsx(prodiSbSparkTool, { actions: n }) : n.aiAvailable ? p.jsx(ze, { label: x("Improve with AI")', 'one sparkle with a menu')
    hook('className: "sb2-icon", title: x("Attach files"), children: prodiIcon("paperclip7", 15) });', 'className: "tool-button", title: x("Attach files"), children: prodiIcon("paperclip7", 16) });', 'attach is a toolbar button')

    # Page tabs: their colour, their group for the drag (mod-tabs.js), and no more HTML drag and drop (the drag is pointer based).
    hook('''      className: "sb2-tab" + (tab.id === active ? " on" : "") + (tab.pinned ? " pinned" : "") + (drag === tab.id ? " dragging" : "") + (over === tab.id ? " over" : "") + (g ? " grouped" : ""),
      style: g ? { "--gc": prodiSbColor24(g.color) } : void 0,
      draggable: !1, onPointerDown: (event) => { if (editing !== tab.id) prodiSbTabDrag(event, tab.id); },
      onDragStart: (event) => { setDrag(tab.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", tab.id); },
      onDragOver: (event) => { if (drag) { event.preventDefault(); if (over !== tab.id) setOver(tab.id); } },
      onDrop: (event) => { event.preventDefault(); drop(tab.id); },
      onDragEnd: () => { setDrag(null); setOver(null); },
''', '''      className: "sb2-tab" + (tab.id === active ? " on" : "") + (tab.pinned ? " pinned" : "") + (g ? " grouped" : "") + (prodiSbColorOf(tab.color) ? " tinted" : ""),
      "data-tab": tab.id, "data-group": g ? g.id : void 0,
      style: g || prodiSbColorOf(tab.color) ? { "--gc": g ? prodiSbColor24(g.color) : void 0, "--tc": prodiSbColorOf(tab.color) || void 0 } : void 0,
      onPointerDown: (event) => { if (editing !== tab.id) prodiSbTabDrag(event, tab.id); },
''', 'tab colour and pointer drag')
    hook('''  const [editingGroup, setEditingGroup] = L.useState(null);
  const [drag, setDrag] = L.useState(null);
  const [over, setOver] = L.useState(null);
  const [menu, setMenu] = L.useState(null);''', '''  const [editingGroup, setEditingGroup] = L.useState(null);
  const [menu, setMenu] = L.useState(null);''', 'no html drag state')
    hook('''  const copyText = (tab) => { const page = prodiSbPage24(documentState, tab.id); navigator.clipboard && navigator.clipboard.writeText(page.text || ""); Ne(x("Copied")); };
  const drop = (target, intoGroup) => {
    if (!drag || drag === target) return;
    const moving = tabs.find((t) => t.id === drag);
    const destination = tabs.find((t) => t.id === target);
    const ids = prodiReorder(tabs.map((t) => t.id), drag, target);
    const next = ids.map((id) => tabs.find((t) => t.id === id)).map((t) => (t.id === drag ? { ...t, group: intoGroup !== void 0 ? intoGroup : destination ? destination.group || null : null, pinned: destination ? !!destination.pinned : !1 } : t));
    setTabs(next);
    setDrag(null); setOver(null);
    void moving;
  };
  // Keyboard: Command T new page''', '''  const copyText = (tab) => { const page = prodiSbPage24(documentState, tab.id); navigator.clipboard && navigator.clipboard.writeText(page.text || ""); Ne(x("Copied")); };
  // Keyboard: Command T new page''', 'no html drop')

    # A group's label: click or right click opens its menu, pressing and moving drags the whole group.
    hook('''      if (g) strips.push(p.jsx("div", { className: "sb2-group" + (g.collapsed ? " collapsed" : ""), style: { "--gc": prodiSbColor24(g.color) }, onContextMenu: (event) => openMenu(event, "group", g.id), onDragOver: (event) => { if (drag) event.preventDefault(); }, onDrop: (event) => { event.preventDefault(); const first = tabs.find((t) => t.group === g.id); if (first) drop(first.id, g.id); }, children: editingGroup === g.id''',
         '''      if (g) strips.push(p.jsx("div", { className: "sb2-group" + (g.collapsed ? " collapsed" : ""), "data-group": g.id, style: { "--gc": prodiSbColor24(g.color) }, onContextMenu: (event) => openMenu(event, "group", g.id), children: editingGroup === g.id''', 'group label holder')
    if 'window.prodiGroupEditAt = Date.now();' not in s:  # hooks_zfix_editor.py adds the double click
         hook('''        : p.jsxs("button", { type: "button", className: "sb2-group-chip", "aria-expanded": !g.collapsed, title: g.collapsed ? x("Expand group") : x("Collapse group"), onClick: () => patchGroup(g.id, { collapsed: !g.collapsed }), onDoubleClick: () => setEditingGroup(g.id), children: [''',
         '''        : p.jsxs("button", { type: "button", className: "sb2-group-chip", "aria-haspopup": "menu", "aria-expanded": !!(menu && menu.kind === "group" && menu.target === g.id), "aria-label": (g.name || x("Untitled group")) + ", " + x("Group"), onPointerDown: (event) => prodiSbGroupDrag(event, g.id), onClick: () => patchGroup(g.id, { collapsed: !g.collapsed }), onContextMenu: (event) => { event.preventDefault(); setMenu({ kind: "group", target: g.id, at: prodiFloatAt7({ left: event.clientX, right: event.clientX, top: event.clientY, bottom: event.clientY }, 260, 560) }); }, children: [''', 'group label opens its menu and drags')

    # The tab menu: Move left and Move right follow the screen and step across group edges; a colour of its own; Remove from group
    # puts the tab right after its group.
    hook('''      tabs[0] && tabs[0].id !== tab.id ? { label: x("Move left"), run: () => prodiSbTabStep(tab.id, -1) } : null,
      tabs[tabs.length - 1] && tabs[tabs.length - 1].id !== tab.id ? { label: x("Move right"), run: () => prodiSbTabStep(tab.id, 1) } : null,''',
         '''      prodiSbTabCanStep(tab.id, prodiSbLeft()) ? { label: x("Move left"), run: () => prodiSbTabStep(tab.id, prodiSbLeft()) } : null,
      prodiSbTabCanStep(tab.id, -prodiSbLeft()) ? { label: x("Move right"), run: () => prodiSbTabStep(tab.id, -prodiSbLeft()) } : null,''', 'tab steps follow groups')
    hook('''run: () => patchTab(tab.id, { pinned: !tab.pinned, group: null }) },
      { sep: !0 },
''', '''run: () => patchTab(tab.id, { pinned: !tab.pinned, group: null }) },
      { sep: !0 },
      { colors: !0, none: !0, value: prodiSbColorOf(tab.color) ? tab.color : "", pick: (color) => patchTab(tab.id, { color: color || void 0 }) },
      { sep: !0 },
''', 'tab colour in its menu')
    hook('''tab.group ? { label: x("Remove from group"), run: () => { const next = tabs.filter((t) => t.id !== tab.id); next.push({ ...tab, group: null }); setTabs(next); } } : null,''',
         '''tab.group ? { label: x("Remove from group"), run: () => { const next = tabs.filter((t) => t.id !== tab.id); const at = prodiSbLastIndex(next, (t) => t.group === tab.group) + 1; next.splice(at > 0 ? at : next.length, 0, { ...tab, group: null }); prodiSbSaveOrder(next); } } : null,''', 'remove from group stays beside it')

    # The group menu, as in Chrome: its name (focused), its colour, then what to do with it.
    hook('''  const groupMenu = (g) => [
    { colors: !0, group: g },
    { sep: !0 },
    { label: x("Rename group"), run: () => setEditingGroup(g.id) },
    { label: x("New page in group"), run: () => add(g.id) },
    { label: g.collapsed ? x("Expand group") : x("Collapse group"), run: () => patchGroup(g.id, { collapsed: !g.collapsed }) },
    { sep: !0 },''', '''  const groupMenu = (g) => [
    { field: !0, value: g.name, placeholder: x("Name this group"), label: x("Group name"), save: (name) => patchGroup(g.id, { name: name.trim().slice(0, 30) }) },
    { colors: !0, value: g.color, pick: (color) => patchGroup(g.id, { color }) },
    { sep: !0 },
    { label: x("New page in group"), run: () => add(g.id) },
    { label: g.collapsed ? x("Expand group") : x("Collapse group"), run: () => patchGroup(g.id, { collapsed: !g.collapsed }) },
    prodiSbGroupCanStep(g.id, prodiSbLeft()) ? { label: x("Move left"), run: () => prodiSbGroupStep(g.id, prodiSbLeft()) } : null,
    prodiSbGroupCanStep(g.id, -prodiSbLeft()) ? { label: x("Move right"), run: () => prodiSbGroupStep(g.id, -prodiSbLeft()) } : null,
    { sep: !0 },''', 'group menu')
    hook('''"main").length, () => closeGroup(g.id)) },
  ];''', '''"main").length, () => closeGroup(g.id)) },
  ].filter(Boolean);''', 'group menu skips what cannot be done')
    hook('        : m.colors ? p.jsxs("div", { className: "sb2-menu-colors", children: [\n            ...prodiSbColors24.map((c) => p.jsx("button", { type: "button", className: "sb2-swatch" + (m.group.color === c.id ? " on" : ""), style: { "--gc": c.value }, title: x(c.label), "aria-label": x(c.label), "aria-pressed": m.group.color === c.id, onClick: () => { patchGroup(m.group.id, { color: c.id }); } }, c.id)),\n          ] }, "colors")\n', '''        : m.colors ? p.jsx(prodiSbSwatches, { value: m.value, none: m.none, pick: m.pick }, "colors" + i)
        : m.field ? p.jsx(prodiSbMenuField, { m, close: () => setMenu(null) }, "field" + i)
''', 'menu colours and name field')
    # The tab and group menus are tall (colours, groups): they get room for all of it instead of a scroll bar.
    hook('top: event.clientY, bottom: event.clientY }, 240, 380) }); };', 'top: event.clientY, bottom: event.clientY }, 260, 560) }); };', 'scratch menus have room')
    # The floating "Make it a task" button over selected text is gone (the owner does not want it).
    remove('  const [picked, setPicked] = L.useState("");\n', 'selected lines state')
    remove('  // Selected lines become tasks: the button shows while text is selected in the page.\n  L.useEffect(() => {\n    const watch = () => {\n      const sel = window.getSelection();\n      const node = sel && sel.rangeCount && sel.anchorNode ? (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement) : null;\n      const inside = node && node.closest && node.closest(".scratch-sheet .ProseMirror");\n      const text = inside ? sel.toString().trim() : "";\n      setPicked(text);\n    };\n    document.addEventListener("selectionchange", watch);\n    return () => document.removeEventListener("selectionchange", watch);\n  }, []);\n  const lines = picked ? picked.split(/\\n+/).map((l) => l.replace(/^\\s*(?:[-*•]\\s*)?(?:\\[[ xX]?\\]\\s*)?(?:\\d+[.)]\\s+)?/, "").trim()).filter((l) => l.length > 1).slice(0, 30) : [];\n  const makeTasks = () => {\n    const today = ve();\n    for (const title of lines) Su({ title: title.slice(0, 300), date: today });\n    Ne(x("{count} tasks added to Today", { count: lines.length }));\n    window.getSelection() && window.getSelection().removeAllRanges();\n    setPicked("");\n  };\n', 'selected lines effect and handler')
    remove('    lines.length ? p.jsxs("div", { className: "sb2-make", role: "status", children: [\n      p.jsx("span", { children: lines.length === 1 ? x("1 line selected") : x("{count} lines selected", { count: lines.length }) }),\n      p.jsxs("button", { type: "button", className: "sb2-make-btn", onMouseDown: (event) => event.preventDefault(), onClick: makeTasks, children: [prodiIcon("check", 13), lines.length === 1 ? x("Make it a task") : x("Make {count} tasks", { count: lines.length })] }),\n    ] }) : null,\n', 'selected lines button')
    remove('html body:not(#p):not(#q) .sb2-make {position: fixed!important;bottom: 96px!important;left: 50%!important;transform: translateX(-50%)!important;z-index: 50!important;display: inline-flex!important;align-items: center!important;gap: 12px!important;margin: 0!important;padding: 6px 6px 6px 14px!important;border-radius: 12px!important;background: var(--ink)!important;color: var(--ui-surface)!important;font-size: 13px!important;font-weight: 600!important;box-shadow: 0 10px 30px -12px rgba(0, 0, 0, 0.45)!important;width: max-content!important}\n', 'selected lines css')
    remove('html body:not(#p):not(#q) .sb2-make-btn {all: unset!important;display: inline-flex!important;align-items: center!important;gap: 6px!important;height: 28px!important;padding: 0 12px!important;border-radius: 8px!important;background: #3e7bfa!important;color: #fff!important;font-size: 13px!important;font-weight: 650!important;cursor: pointer!important}\n', 'selected lines css')
    remove('html body:not(#p):not(#q) .sb2-make-btn .pi {color: #fff!important}\n', 'selected lines css')
    remove('html body:not(#p):not(#q) .sb2-make-btn:hover {filter: brightness(1.08)!important}\n', 'selected lines css')
    remove('    ["1 line selected", "1 línea seleccionada", "1 satır seçildi", "سطر واحد محدد"],\n', 'selected lines string')
    remove('    ["{count} lines selected", "{count} líneas seleccionadas", "{count} satır seçildi", "{count} أسطر محددة"],\n', 'selected lines string')
    remove('    ["Make it a task", "Convertir en tarea", "Görev yap", "اجعله مهمة"],\n', 'selected lines string')
    remove('    ["Make {count} tasks", "Crear {count} tareas", "{count} görev oluştur", "أنشئ {count} مهام"],\n', 'selected lines string')
    # Selecting text in a page shows a small Spark button at the end of the selection (mod-scratch-ask.js).
    hook('    p.jsx(KD, { variant: "page", label: x("Scratchbook"), placeholder: x("Write anything here"), value, autoFocus: !1, tools:', '    p.jsx(prodiSbSelectionSpark, {}),\n    p.jsx(KD, { variant: "page", label: x("Scratchbook"), placeholder: x("Write anything here"), value, autoFocus: !1, tools:', 'selection spark')
    # The text toolbar follows settings.toolbarLayout (mod-toolbar.js); the original list stays as a fallback; "Customize toolbar" sits in the More menu.
    hook('    children: [\n      p.jsx("div", { className: "tool-group", children: styleMenu }),', '    children: prodiToolbarOrder({ styleMenu, fontMenu, sizeMenu, colorMenu, spacingMenu, more }, t, s, n, full) || [\n      p.jsx("div", { className: "tool-group", children: styleMenu }),', 'toolbar layout')
    hook('          p.jsx("button", { type: "button", className: "quiet-button", onMouseDown: (event) => event.preventDefault(), onClick: () => { n.onMode(full ? "minimal" : "full"); close(); }, children: full ? x("Compact toolbar") : x("Full toolbar") }),', '          p.jsx("button", { type: "button", className: "quiet-button", onMouseDown: (event) => event.preventDefault(), onClick: () => { close(); prodiToolbarCustomizeOpen(full); }, children: x("Customize toolbar") }),\n          p.jsx("button", { type: "button", className: "quiet-button", onMouseDown: (event) => event.preventDefault(), onClick: () => { n.onMode(full ? "minimal" : "full"); close(); }, children: full ? x("Compact toolbar") : x("Full toolbar") }),', 'customize toolbar button')
    # Ticked reminders stay reachable: a Done section (newest first, 30 days) with undo and delete.
    hook('    upcoming.length ? p.jsxs("section", { className: "s31-rem-group", children: [p.jsx("h3", { children: x("Upcoming") }), ...upcoming.map(row)] }) : null,\n  ] });', '    upcoming.length ? p.jsxs("section", { className: "s31-rem-group", children: [p.jsx("h3", { children: x("Upcoming") }), ...upcoming.map(row)] }) : null,\n    prodiReminderDoneGroup(documentState.settings),\n  ] });', 'reminders done section')
    return s
