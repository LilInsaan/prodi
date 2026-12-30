"""Hooks into the built interface for: new tasks on top, Tags opt in, the rewards ring, the Undo in the points popup, Scratchbook page names and
the Christmas visitors button and hint. Applied by inject.py after economy.py.

Each hook asserts that its anchor occurs once and is skipped when already applied. The code they call lives in mod-ui.js and mod-ui.css."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    def hook_every(old, new, name):
        # the same change at every place the anchor occurs (it must occur at least once unless already applied)
        # Places already changed are set aside first, so running it again changes only the places still as they were.
        nonlocal s
        mark = '\u0000hook-every\u0000'
        done = s.count(new)
        s = s.replace(new, mark)
        count = s.count(old)
        assert count + done >= 1, ('hook_every', name, count)
        s = s.replace(old, new).replace(mark, new)
        if count:
            print('hooked', name, count)

    def remove(old, name):
        nonlocal s
        count = s.count(old)
        if count == 0:
            return
        assert count == 1, ('remove', name, count)
        s = s.replace(old, '')
        print('removed', name)

    # New tasks always go on top: every task is made by Su, whose second argument chose where it lands (the default was the bottom).
    hook('function Su(t,e="bottom"){const n=hi();', 'function Su(t,e="top"){const n=hi();', 'new tasks on top')

    # Tags in the sidebar: not forced. They are opt in (a new setting, tagsOn52, that no profile has yet, so every profile starts with Tags
    # off and Settings, Sidebar, Sections turns them on), and a section with nothing in it is not shown.
    hook('  return settings.showTags !== !1;\n}', '  return !!settings.tagsOn52;\n}', 'tags opt in 1')
    hook('if (name === "tags") Gt("showTags", !prodiSectionShown(settings, name));', 'if (name === "tags") Gt("tagsOn52", !prodiSectionShown(settings, name));', 'tags opt in 2')
    hook('tags: settings.showTags !== !1 };', 'tags: !!settings.tagsOn52 };', 'tags opt in 3')
    hook('const blockKey = { pinned: "showPinned", lists: "showLists", tags: "showTags" };', 'const blockKey = { pinned: "showPinned", lists: "showLists", tags: "tagsOn52" };', 'tags opt in 4')
    hook('tags:u.showTags?p.jsxs("div",{className:"sidebar-section",style:{gap:6}', 'tags:u.tagsOn52&&b.length?p.jsxs("div",{className:"sidebar-section",style:{gap:6}', 'tags only when on and there are some')

    # The rewards card in the sidebar: the ring grows with the number inside it (the number never crosses the ring).
    hook('const r = 19, c = 2 * Math.PI * r;\n  return p.jsxs("button", { type: "button", className: "rc9 rc31"',
         'const ringFit = prodiRingFit(prodiCompact(day.points)), ringSize = ringFit.size, r = ringSize / 2 - 5, c = 2 * Math.PI * r;\n  return p.jsxs("button", { type: "button", className: "rc9 rc31"', 'ring size')
    hook('p.jsxs("span", { className: "rc31-ring", "aria-hidden": "true", children: [\n        p.jsxs("svg", { width: 48, height: 48, viewBox: "0 0 48 48", children: [',
         'p.jsxs("span", { className: "rc31-ring", "aria-hidden": "true", style: { "--rs": ringSize + "px", "--rf": ringFit.font + "px" }, children: [\n        p.jsxs("svg", { width: ringSize, height: ringSize, viewBox: "0 0 " + ringSize + " " + ringSize, children: [', 'ring svg')
    hook('p.jsx("circle", { cx: 24, cy: 24, r, className: "rc31-track" }),', 'p.jsx("circle", { cx: ringSize / 2, cy: ringSize / 2, r, className: "rc31-track" }),', 'ring track')
    hook('p.jsx("circle", { cx: 24, cy: 24, r, className: "rc31-fill", style:', 'p.jsx("circle", { cx: ringSize / 2, cy: ringSize / 2, r, className: "rc31-fill", style:', 'ring fill')

    # The points popup after a task is done gets its own Undo (the same undo as the toast's), and stays long enough to use it.
    hook('      p.jsx("span", { className: "mm9-text", children: p.jsx("b", { children: levelText || title }) }),\n      bar,\n    ] });',
         '      p.jsx("span", { className: "mm9-text", children: p.jsx("b", { children: levelText || title }) }),\n      bar,\n      prodiMomentUndo(),\n    ] });', 'points popup undo')
    hook('prodiMoment9.timer = window.setTimeout(prodiMomentClose9, 2400);', 'prodiMoment9.timer = window.setTimeout(prodiMomentClose9, prodiMomentUndoReady() ? 6000 : 2400);', 'points popup stays')

    # Scratchbook page names: up to 100 characters, kept whole, and the name box selects the old name when it opens.
    hook('className: "sb2-input", autoFocus: !0, defaultValue: tab.name,', 'className: "sb2-input", autoFocus: !0, ref: prodiSbNameRef, defaultValue: tab.name,', 'page name box focus')
    hook('patchTab(tab.id, { name: event.target.value.trim().slice(0, 40) });', 'patchTab(tab.id, { name: event.target.value.trim().slice(0, 100) });', 'page name length')

    # Christmas: the Settings hint names everyone who visits now.
    hook('hint: x("The Grinch and the elves drop by now and then. Nothing in your data is ever touched.")', 'hint: x("The Grinch, the elves, a snowman and a penguin drop by now and then. Nothing in your data is ever touched.")', 'christmas visitors hint')
    hook('onClick: () => { if (window.prodiXmasVisitorsShow32 && !window.prodiXmasVisitorsShow32()) Ne(x("Someone is already visiting. Try again in a moment.")); }', 'onClick: () => { if (window.prodiXmasVisitorsShow32) window.prodiXmasVisitorsShow32(); }', 'show visitors at once')

    # Focus: a finished session goes straight back to the idle focus phase (the Focus menu). No wrap-up screen, no break chooser, no
    # dialog in the middle of the window and no automatic break; the cup button starts a break by hand. The cycle still counts.
    hook('a.cycle=b==="long"?0:g,a.checkIn={taskId:a.taskId,intention:a.intention,minutes:h,sessionNumber:w,nextMode:b,createdAt:t},a.mode=b,a.intention="",o={finished:i,next:b,autoStart:u.autoStartBreaks}',
         'a.cycle=b==="long"?0:g,a.checkIn=null,a.mode="focus",a.intention="",o={finished:i,next:b,autoStart:!1,minutes:h}', 'session end returns to focus')
    hook('u.notifications&&ah(x("Focus session done"),a.next==="long"?x("Time for a long break."):x("Time for a short break."))',
         'u.notifications&&ah(x("Focus session done"),x("{time} focused",{time:On(a.minutes)}))', 'session end notification')
    remove('t.timer.checkIn&&(!lq(t.settings.notchBand)||o||e.focusMode)?p.jsx(_L,{secondsLeft:i}):null,', 'no wrap-up dialog')
    remove('function _L({secondsLeft:t}){return p.jsx(prodiFocusWrapDialog,{secondsLeft:t})}', 'no wrap-up dialog component')
    hook('children:S?p.jsx(prodiNotchCheckIn,{checkIn:S,task:I}):null', 'children:null', 'no notch break chooser')
    remove('            p.jsx(Lt, { label: x("Start breaks on their own"), hint: x("The break starts 10 seconds after a session ends"), checked: n.autoStartBreaks, onChange: set("autoStartBreaks") }),\n', 'no auto break setting')

    # Slash commands (mod-slash.js).
    # checked items no longer sink to the end of their checklist: drop the extension an older build wired in (then the slash hook is already applied)
    hook('prodiSlashExtension(t),prodiChecklistOrderExtension(),prodiSpacingExtension(),', 'prodiSlashExtension(t),prodiSpacingExtension(),', 'checklist order removed')
    hook('G9,fV,yV(t.handlers),prodiSpacingExtension(),', 'G9,fV,yV(t.handlers),prodiSlashExtension(t),prodiSpacingExtension(),', 'slash commands')

    # Scratchbook pages close safely (mod-scratch-trash.js): every way to close asks first, a closed page keeps its text, name, group and
    # place for 30 days in Recently closed, restores where it was, and the toast offers Undo. The tab bar's hooks (tabs, groups, colours,
    # Spark and Attach in the toolbar, Recently deleted in All pages) are in hooks_tabs.py.
    hook('const closed = Array.isArray(settings.scratchClosed) ? settings.scratchClosed : [];', 'const closed = prodiScratchTrashList(settings);', 'scratch trash list')
    hook("""    if ((page.text || "").trim()) Gt("scratchClosed", [{ tab, page, at: Date.now() }, ...closed].slice(0, 20));
    if (active === id) open((next[Math.max(0, index - 1)] || next[0]).id);
    if ((page.text || "").trim()) Ne(x("Page closed. Command Shift T brings it back."));""", """    const entry = { tab, page, at: Date.now(), index };
    Gt("scratchClosed", prodiScratchTrashAdd(closed, [entry]));
    if (active === id) open((next[Math.max(0, index - 1)] || next[0]).id);
    Ne(x("{name} moved to Recently deleted", { name: nameOf(tab) }), { undo: () => reopen(entry) });""", 'scratch close keeps every page')
    hook("""    const item = entry || closed[0];
    if (!item) return;
    const id = item.tab.id && !tabs.some((t) => t.id === item.tab.id) ? item.tab.id : hi();
    Gt("scratchPages", { ...pages, [id]: item.page });
    setTabs([...tabs, { ...item.tab, id, group: groups.some((g) => g.id === item.tab.group) ? item.tab.group : null }]);
    Gt("scratchClosed", closed.filter((c) => c !== item));""", """    const now = It().settings;
    const list = prodiScratchTrashList(now);
    const item = entry ? list.find((c) => c.at === entry.at && c.tab.id === entry.tab.id) : list[0];
    if (!item) return;
    const live = prodiScratchTabs(now);
    const id = item.tab.id && !live.some((t) => t.id === item.tab.id) ? item.tab.id : hi();
    Gt("scratchPages", { ...(now.scratchPages || {}), [id]: item.page });
    const back = [...live];
    back.splice(Math.min(Number.isInteger(item.index) ? item.index : back.length, back.length), 0, { ...item.tab, id, group: prodiSbGroups24(now).some((g) => g.id === item.tab.group) ? item.tab.group : null });
    setTabs(back);
    Gt("scratchClosed", list.filter((c) => c !== item));""", 'scratch reopen in place')
    hook("""    if (gone.length) Gt("scratchClosed", [...gone, ...closed].slice(0, 20));""", """    if (gone.length) Gt("scratchClosed", prodiScratchTrashAdd(closed, gone));""", 'scratch close group to trash')
    hook("""    { label: x("Delete group"), danger: !0, run: () => closeGroup(g.id) },""", """    { label: x("Delete group"), danger: !0, run: () => prodiScratchAskCloseGroup(g.name || x("Untitled group"), tabs.filter((t) => t.group === g.id && t.id !== "main").length, () => closeGroup(g.id)) },""", 'scratch close group asks')

    # Spark's docked panel knows the open Scratchbook page (mod-scratch-ask.js).
    hook('context: () => (here ? prodiCrmRecordBrief(here.type, here.id) : ""),', 'context: () => (here ? prodiCrmRecordBrief(here.type, here.id) : prodiScratchBrief()),', 'spark dock knows the scratch page')
    hook(': [x("What needs me today?"), x("Summarize this page"), x("What should I do next?")], intro:', ': route.view === "scratchbook" ? [x("Summarize this page"), x("Turn this page into tasks"), x("What is missing from this plan?")] : [x("What needs me today?"), x("Summarize this page"), x("What should I do next?")], intro:', 'spark dock scratch ideas')
    hook('route.view === "scratchbook" ? [x("Summarize this page"), x("Turn this page into tasks")', 'route.view === "scratchbook" ? [x("Improve this page"), x("Summarize this page"), x("Turn this page into tasks")', 'spark dock improve idea')

    # Partner giveaways: the draw card says how many entries this week's work has earned (mod-rewards.js).
    hook("""        p.jsx("p", { className: "rp9-note", children: x("This week: {prize} from {partner}. Drawn {when}.", { prize: draw.prize || "", partner: draw.partner || "", when: draw.when || "" }) }),""", """        p.jsx("p", { className: "rp9-note", children: x("This week: {prize} from {partner}. Drawn {when}.", { prize: draw.prize || "", partner: draw.partner || "", when: draw.when || "" }) }),
        p.jsx("p", { className: "rp9-note", children: prodiDrawNote35(rw, today) }),""", 'draw entries from work')

    # Christmas settings: one section with every part on its own (mod-xmas-settings.js).
    hook('''    p.jsxs(prodiSxSection, { id: "season", title: x("Occasions"), children: [
      p.jsx(prodiSxRow, { id: "xmas", title: x("Christmas mode"), hint: x("Automatic runs from 1 December to 1 January. Snow, garlands, lights, a hat for Prodi and a visit from Santa now and then."), control: p.jsxs("div", { className: "xm-set-ctl", children: [prodiXmasMode32(n) !== "off" ? prodiSxButton({ label: x("Show Santa"), small: !0, onClick: () => window.prodiXmasSanta32 && window.prodiXmasSanta32() }) : null, p.jsx(prodiSxSeg, { label: x("Christmas mode"), value: prodiXmasMode32(n), options: [{ value: "auto", label: x("Automatic") }, { value: "on", label: x("On") }, { value: "off", label: x("Off") }], onChange: (v) => Gt("xmasMode32", v) })] }) }),
      prodiXmasMode32(n) !== "off" ? p.jsx(prodiSxRow, { id: "xmas-visitors", title: x("Christmas visitors"), hint: x("The Grinch, the elves, a snowman and a penguin drop by now and then. Nothing in your data is ever touched."), control: p.jsxs("div", { className: "xm-set-ctl", children: [prodiSxButton({ label: x("Show visitors"), small: !0, onClick: () => { if (window.prodiXmasVisitorsShow32) window.prodiXmasVisitorsShow32(); } }), p.jsx(prodiSxSwitch, { checked: n.xmasVisitors32 !== !1, label: x("Christmas visitors"), onChange: (v) => Gt("xmasVisitors32", v) })] }) }) : null,
    ] }),
''', '''    p.jsx(prodiXmasSettings32, { settings: n }),
''', 'christmas settings section')
    # The countdown under the greeting follows the next occasion all year, not only Christmas (mod-occasions.js).
    hook('prodiSeasonNow32(settings) === "xmas" ? prodiXmasCountdown32() : null,', 'p.jsx(prodiOccasionLine36, { settings }),', 'occasion countdown')
    # Model picker (Settings, Spark): opening it lists every model; it filters only once you type. The list of the service's models loads by
    # itself when the page opens with a key and is kept per service (aiModelList), so it is there without pressing Load models.
    hook("""function prodiSxCombo({ value, options, onChange, onCommit, label, placeholder }) {
  const [open, setOpen] = L.useState(!1);""", """function prodiSxCombo({ value, options, onChange, onCommit, label, placeholder }) {
  const [open, setOpen] = L.useState(!1);
  const [typed, setTyped] = L.useState(!1);""", 'combo typed state')
    hook("""  const needle = String(value || "").trim().toLowerCase();
  const shown = options.filter((option) => !needle || option.toLowerCase().includes(needle) || option === value).slice(0, 80);""", """  const needle = typed ? String(value || "").trim().toLowerCase() : "";
  const shown = options.filter((option) => !needle || option.toLowerCase().includes(needle) || option === value).slice(0, 200);""", 'combo shows all until typing')
    hook("""onFocus: () => setOpen(!0), onChange: (event) => { onChange(event.target.value); setOpen(!0); },""", """onFocus: () => { setTyped(!1); setOpen(!0); }, onChange: (event) => { onChange(event.target.value); setTyped(!0); setOpen(!0); },""", 'combo typing filters')
    hook("""onMouseDown: (event) => event.preventDefault(), onClick: () => setOpen(!open) }, prodiSxChevron(14))""", """onMouseDown: (event) => event.preventDefault(), onClick: () => { setTyped(!1); setOpen(!open); } }, prodiSxChevron(14))""", 'combo toggle shows all')
    hook("""  L.useEffect(() => { prodiBalanceLoad9(); }, [provider]);
  L.useEffect(() => {
    setKey(Hc(provider));""", """  L.useEffect(() => { prodiBalanceLoad9(); }, [provider]);
  L.useEffect(() => {
    if (!Hc(provider) && prodiAiProviders[provider].needsKey) return;
    let live = !0;
    prodiListModels().then((names) => { if (!live || !names.length) return; setModels(names); Gt("aiModelList", { ...(It().settings.aiModelList || {}), [provider]: names }); }).catch(() => {});
    return () => { live = !1; };
  }, [provider]);
  L.useEffect(() => {
    setKey(Hc(provider));""", 'models load by themselves')
    hook("""      setModels(names); setStatusKind(names.length ? "good" : "");""", """      setModels(names); setStatusKind(names.length ? "good" : "");
      if (names.length) Gt("aiModelList", { ...(It().settings.aiModelList || {}), [prodiProviderOf(It().settings)]: names });""", 'loaded models are kept')
    # Spark's model picker (models and effort) in every Spark box, not only on the Spark page: the docked panel and every native chat.
    hook('''    p.jsxs("div", { className: "ta7-compose", children: [
      p.jsx("textarea", { ref: fieldRef, rows: 2, dir: "auto", value: text, placeholder, onChange: (event) => setText(event.target.value), onKeyDown: (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); ask(); } event.stopPropagation(); } }),''', '''    p.jsxs("div", { className: "ta7-compose", children: [
      p.jsx("textarea", { ref: fieldRef, rows: 2, dir: "auto", value: text, placeholder, onChange: (event) => setText(event.target.value), onKeyDown: (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); ask(); } event.stopPropagation(); } }),
      p.jsx(prodiModelPicker9, {}),''', 'model picker in every spark box')
    # Spark streams its answers (mod-scratch-ask.js): the request asks for a stream whenever someone is reading along (onText), and the
    # text is shown as it is written.
    hook("""      response = await prodiSend(base + (anthropic ? "/messages" : "/chat/completions"), { method: "POST", signal: request.signal, headers: prodiHeaders(anthropic ? "anthropic" : "openai", key, !0), body: JSON.stringify(body) });""", """      response = await prodiSend(base + (anthropic ? "/messages" : "/chat/completions"), { method: "POST", signal: request.signal, headers: prodiHeaders(anthropic ? "anthropic" : "openai", key, !0), body: JSON.stringify(request.onText && !request.headless ? { ...body, stream: !0 } : body) });""", 'spark asks for a stream')
    hook("""    if (/event-stream/i.test(response.headers.get("content-type") || "")) return prodiJoinStream(await response.text(), anthropic);
    return response.json();
  };
  const finish = (text) => {""", """    if (/event-stream/i.test(response.headers.get("content-type") || "")) return prodiJoinStream(await prodiReadStream36(response, anthropic, request.onText), anthropic);
    return response.json();
  };
  const finish = (text) => {""", 'spark shows the stream')
    # Spark's answers in the docked panel and every native chat are formatted (bold, lists, code), like on the Spark page.
    hook_every("""          p.jsx("p", { dir: "auto", children: m.text || (busy && i === messages.length - 1 ? x("Thinking...") : "") }),""", """          m.role === "assistant" && m.text ? p.jsx("div", { className: "ta7-md", dir: "auto", children: p.jsx(prodiMarkdown22, { text: m.text }) }) : p.jsx("p", { dir: "auto", children: m.text || (busy && i === messages.length - 1 ? x("Thinking...") : "") }),""", 'spark answers formatted')
    # The docked Spark panel slides in and out instead of appearing and vanishing (mod-motion.js, mod-motion.css).
    hook("""function prodiSparkDock() {
  const g6 = prodiUseG6();""", """function prodiSparkDock() {
  const g6live = prodiUseG6();
  const g6 = prodiDockKeep36(g6live);""", 'spark dock keeps its content while leaving')
    hook("""  const open = prodiSparkDockHere(g6) && !g6.spark;""", """  const open = prodiSparkDockHere(g6live) && !g6live.spark;
  const shown = prodiUseLeave36(open, 220);""", 'spark dock open state')
    hook("""  if (!open) return null;
  const here = prodiCrmCurrent;""", """  if (!shown) return null;
  const here = prodiCrmCurrent;""", 'spark dock stays for its exit')
    hook('p.jsxs("aside", { className: "sp-dock", role: "complementary"', 'p.jsxs("aside", { className: "sp-dock" + (open ? "" : " sp-leaving"), role: "complementary"', 'spark dock leaving class')
    # Effort for every model (mod-scratch-ask.js): offered for Claude and every OpenAI-style model; a refusal retries without it once.
    hook("""function prodiEffortSupported9(model) { return /^(o\\d|gpt-5)/i.test(model) || /claude-(opus|sonnet)-(4|5)/i.test(model); }""", """function prodiEffortSupported9(model) { if (!model || prodiEffortRefused36.has(String(model))) return !1; if (/claude-(opus|sonnet|haiku|fable)-\\d/i.test(model) || /^(o\\d|gpt-5)/i.test(model)) return !0; try { const settings = It().settings; return prodiProtocol(settings, prodiProviderOf(settings)) === "openai"; } catch { return !1; } }""", 'effort offered for every model')
    hook("""  if (/\\/messages$/.test(url) && /claude-(opus|sonnet)-(4|5)/i.test(model)) {""", """  if (/\\/messages$/.test(url) && /claude-(opus|sonnet|haiku|fable)-\\d/i.test(model)) {""", 'effort for every claude model')
    hook("""  if (/chat\\/completions$/.test(url) && /^(o\\d|gpt-5)/i.test(model)) { body.reasoning_effort = effort === "max" ? "high" : effort; return !0; }""", """  if (/chat\\/completions$/.test(url) && !prodiEffortRefused36.has(model)) { body.reasoning_effort = effort === "max" ? "high" : effort; return !0; }""", 'effort for every openai style model')
    hook("""  if (body && init.method !== "GET" && prodiEffortApply9(body, url)) init = { ...init, body: JSON.stringify(body) };
  const started = Date.now();
  const response = await prodiSend184(url, init);""", """  const effortSent = !!(body && init.method !== "GET" && prodiEffortApply9(body, url));
  if (effortSent) init = { ...init, body: JSON.stringify(body) };
  const started = Date.now();
  let response = await prodiSend184(url, init);
  if (effortSent && body.reasoning_effort && (response.status === 400 || response.status === 422)) {
    // this service does not take an effort: ask again without it, and stop offering it for this model
    prodiEffortRefused36.add(String(body.model || ""));
    delete body.reasoning_effort;
    init = { ...init, body: JSON.stringify(body) };
    response = await prodiSend184(url, init);
  }""", 'effort refused retries without it')
    # The streak flame: its three tongues are three stacked SVGs instead of three paths in one, so each is its own layer and the flame
    # ticker (mod-ui.js) moves them with a transform that needs no repaint.
    hook('''    p.jsxs("svg", { viewBox: "0 0 24 24", width: size, height: size, children: [
      p.jsx("path", { className: "fl32-o", d: "M12 1.5c1.3 3.4 6 5.9 6 11.6a6 6 0 0 1-12 0c0-2.8 1.3-4.5 2.6-5.8.3 1.7 1.2 2.8 2.3 3.1C10.6 7.3 10.9 4.4 12 1.5z" }),
      p.jsx("path", { className: "fl32-m", d: "M12 8.6c.9 2.1 3.7 3.6 3.7 6.9a3.7 3.7 0 0 1-7.4 0c0-1.6.8-2.6 1.5-3.4.2 1 .8 1.6 1.4 1.8-.2-2.1.1-3.8.8-5.3z" }),
      p.jsx("path", { className: "fl32-i", d: "M12 13.6c.6 1.1 1.9 1.9 1.9 3.4a1.9 1.9 0 0 1-3.8 0c0-1.1.9-2.1 1.9-3.4z" }),
    ] }),''', '''    p.jsx("svg", { className: "fl32-t", viewBox: "0 0 24 24", width: size, height: size, children: p.jsx("path", { className: "fl32-o", d: "M12 1.5c1.3 3.4 6 5.9 6 11.6a6 6 0 0 1-12 0c0-2.8 1.3-4.5 2.6-5.8.3 1.7 1.2 2.8 2.3 3.1C10.6 7.3 10.9 4.4 12 1.5z" }) }),
    p.jsx("svg", { className: "fl32-t", viewBox: "0 0 24 24", width: size, height: size, children: p.jsx("path", { className: "fl32-m", d: "M12 8.6c.9 2.1 3.7 3.6 3.7 6.9a3.7 3.7 0 0 1-7.4 0c0-1.6.8-2.6 1.5-3.4.2 1 .8 1.6 1.4 1.8-.2-2.1.1-3.8.8-5.3z" }) }),
    p.jsx("svg", { className: "fl32-t", viewBox: "0 0 24 24", width: size, height: size, children: p.jsx("path", { className: "fl32-i", d: "M12 13.6c.6 1.1 1.9 1.9 1.9 3.4a1.9 1.9 0 0 1-3.8 0c0-1.1.9-2.1 1.9-3.4z" }) }),''', 'flame tongues as layers')
    # One definition of "overdue" everywhere (prodiIsLate in fixes.js): the due date when there is one, else the planned day. A task started
    # before today with its due date still ahead is not overdue, and one due today stays in Today.
    hook_every('!task.done && ((task.date && task.date < today) || (task.deadline && task.deadline < today))', 'prodiIsLate(task, today)', 'overdue rule, tasks')
    hook('open.filter((task) => (task.date && task.date < today) || (task.deadline && task.deadline < today));', 'open.filter((task) => prodiIsLate(task, today));', 'overdue rule, plan ideas')
    hook('const late = (task) => (task.date && task.date < n) || (task.deadline && task.deadline < n);', 'const late = (task) => prodiIsLate(task, n);', 'overdue rule, today view')
    hook('const late = (task.date && task.date < today) || (task.deadline && task.deadline < today);', 'const late = prodiIsLate(task, today);', 'overdue rule, widget')
    hook('open.filter((t) => (t.date && t.date < today) || (t.deadline && t.deadline < today));', 'open.filter((t) => prodiIsLate(t, today));', 'overdue rule, brief')

    # Task rows show the due date, never the start date next to it: the planned day is shown only when there is no due date (the task's
    # details, one click away, hold both). Overdue tasks no longer print their old start day.
    hook('n&&t.date&&!(t.deadline===t.date&&!t.time)?p.jsxs("span",{className:"meta-item",children:[Dn(t.date,S),t.time?x(", ")+t.time:""]}):null,', 'n&&t.date&&!t.deadline?p.jsxs("span",{className:"meta-item",children:[Dn(t.date,S),t.time?x(", ")+t.time:""]}):null,', 'rows: planned day only without a due date')
    remove('!n&&k&&t.deadline!==t.date?p.jsxs("span",{className:"meta-item",children:[Dn(t.date,S)]}):null,', 'rows: no old start day on late tasks')
    # Rewards: one "Claim all" button when two or more rewards wait, on the Records tiers and on the daily and weekly challenges.
    hook('const claim = (l) => {\n    if (!prodiFair32()) { Ne(x(prodiFairNote32)); return; }', 'const claim = (l, quiet) => {\n    if (!prodiFair32()) { Ne(x(prodiFairNote32)); return; }', 'claim all records 1')
    hook('    try { prodiSfx32.big(); } catch {}\n  };\n  return p.jsxs("div", { className: "rc32", children: [', '    if (!quiet) try { prodiSfx32.big(); } catch {}\n  };\n  const claimAll = () => { lines.filter((l) => reached(l) > (claimed[l.id] || 0)).forEach((l) => claim(l, !0)); try { prodiSfx32.big(); } catch {} };\n  return p.jsxs("div", { className: "rc32", children: [', 'claim all records 2')
    hook('children: waiting === 1 ? x("1 tier to claim") : x("{count} tiers to claim", { count: waiting }) }) : null,\n    ] }),', 'children: waiting === 1 ? x("1 tier to claim") : x("{count} tiers to claim", { count: waiting }) }) : null,\n      waiting > 1 ? p.jsx("button", { type: "button", className: "rw32-btn gold rw-claim-all", onClick: claimAll, children: x("Claim all") }) : null,\n    ] }),', 'claim all records 3')
    hook('function prodiClaim32(key, pay, label) {', 'function prodiClaim32(key, pay, label, quiet) {', 'claim all challenges 1')
    hook('  try { prodiSounds8.rare(); } catch {}\n}', '  if (!quiet) try { prodiSounds8.rare(); } catch {}\n}', 'claim all challenges 2')
    hook('  const resetIn = (() =>', '  const waitingCh = [...daily.map((c) => [today + ":" + c.id, c, prodiDailyPay32]), ...weekly.map((c) => [week + ":" + c.id, c, prodiWeeklyPay32])].filter(([key, c]) => !claimed[key] && Math.min(c.goal, m[c.m] || 0) >= c.goal);\n  const sweepReady = !claimed[sweepKey] && daily.every((c) => claimed[today + ":" + c.id] || waitingCh.some(([key]) => key === today + ":" + c.id));\n  const claimAllCh = () => { for (const [key, c, pay] of waitingCh) prodiClaim32(key, pay, x(c.title), !0); if (sweepReady) prodiClaim32(sweepKey, prodiSweepPay33(), x("Clean sweep"), !0); try { prodiSounds8.rare(); } catch {} };\n  const resetIn = (() =>', 'claim all challenges 3')
    hook('return p.jsxs("div", { className: "rw32-challenges", children: [\n', 'return p.jsxs("div", { className: "rw32-challenges", children: [\n    waitingCh.length + (sweepReady ? 1 : 0) > 1 ? p.jsx("div", { className: "rw-claim-bar", children: p.jsx("button", { type: "button", className: "rw32-btn gold rw-claim-all", onClick: claimAllCh, children: x("Claim all") }) }) : null,\n', 'claim all challenges 4')
    # Lists use the same table as Home: columns you can reorder, resize and add (settings.homeColumns), one Done group. No agenda, no greeting.
    hook('const home = route.kind === "view" && route.view === "today" && !!route.home && mode !== "board";', 'const home = (route.kind === "view" && route.view === "today" && !!route.home || route.kind === "list") && mode !== "board";', 'lists use the home table')
    hook('  const groups = [\n    { id: "overdue"', '  const prodiIsList = ui.route.kind === "list";\n  const groups = prodiIsList ? prodiListGroups(documentState, view, ui.route) : [\n    { id: "overdue"', 'list groups')
    hook('children: [settings.greeting === !1 ? x("Today") : prodiGreeting31(),', 'children: [prodiIsList ? ((documentState.lists.find((l) => l.id === ui.route.listId) || {}).name || x("List")) : settings.greeting === !1 ? x("Today") : prodiGreeting31(),', 'list title')
    hook('p.jsx("p", { className: "hm-summary", children: summary }),', 'prodiIsList ? null : p.jsx("p", { className: "hm-summary", children: summary }),', 'list no summary')
    hook('p.jsxs("div", { className: "hm-grid", children: [', 'p.jsxs("div", { className: "hm-grid" + (prodiIsList ? " hm-solo" : ""), children: [', 'list solo grid')
    hook('hour >= 15 || doneToday.length ? p.jsx("div", { className: "hm-wrap-zone"', '!prodiIsList && (hour >= 15 || doneToday.length) ? p.jsx("div", { className: "hm-wrap-zone"', 'list no wrap up')
    hook('      p.jsx(prodiAgenda22, { today, clock, todayTasks: [...overdue.filter((t) => t.date === today), ...todayTasks, ...doneToday.filter((t) => t.date === today)], onOpen: open }),\n    ] }),\n    menu ?', '      prodiIsList ? null : p.jsx(prodiAgenda22, { today, clock, todayTasks: [...overdue.filter((t) => t.date === today), ...todayTasks, ...doneToday.filter((t) => t.date === today)], onOpen: open }),\n    ] }),\n    menu ?', 'list no agenda')
    # Moving to another page puts the scrolling part back at the top (the sheet itself no longer scrolls on these pages).
    hook('document.querySelectorAll("main .sheet-scroll, main .sb2-scroll")', 'document.querySelectorAll("main .sheet-scroll, main .sb2-scroll, main .task-sections, main .hm-grid, main .scratch-sheet .rich-body")', 'scroll to top of inner scrollers')
    # Sidebar words as in Gemini: Open sidebar / Close sidebar, with a dark label beside the button (mod-zfixedtop.css).
    hook_every('x("Show sidebar")', 'x("Open sidebar")', 'open sidebar word')
    hook_every('x("Hide sidebar")', 'x("Close sidebar")', 'close sidebar word')
    # The sidebar toggle lives in the sidebar, beside the name; the sidebar slides (mod-layout.js prodiUseSideAnim, mod-layout.css).
    hook('m=t.interface.sidebarHidden||h,g=n<1180', 'm=prodiUseSideAnim(!!t.interface.sidebarHidden)||h,g=n<1180', 'sidebar animation')
    # The app icon at the top left opens and closes the sidebar; it no longer goes Home (the rail has a Home button).
    hook('onClick: () => { try { prodiNavHome31(); } catch {} }, children: [p.jsx("span", { className: "brand-mark"', 'onClick: () => { try { ha("sidebarHidden", !It().interface.sidebarHidden); } catch {} }, children: [p.jsx("span", { className: "brand-mark"', 'rail mark toggles sidebar')
    hook('p.jsx("button", { type: "button", className: "s31-rail-mark", "aria-label": x("Home"),', 'p.jsx("button", { type: "button", className: "s31-rail-mark", "aria-label": It().interface.sidebarHidden ? x("Open sidebar") : x("Close sidebar"),', 'rail mark label')
    return s
