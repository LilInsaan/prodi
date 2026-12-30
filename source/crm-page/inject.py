#!/usr/bin/env python3
"""Puts the CRM into Prodi's interface (source/app/app/index.html). Safe to run again after editing the sources:
the code and styles between the crm markers are replaced, and each hook is applied once.

    python3 source/crm-page/inject.py
    node --experimental-vm-modules "test scripts/checkjs.cjs" source/app/app/index.html
"""
import base64
import os
import re
import sys

here = os.path.dirname(os.path.abspath(__file__))
page = os.path.join(here, '..', 'app', 'app', 'index.html')
s = open(page, encoding='utf-8').read()


def read(name):
    return open(os.path.join(here, name), encoding='utf-8').read()


def between(text, begin, end, body, anchor_before):
    """Replace what sits between two markers, or insert both markers right before anchor_before."""
    if begin in text:
        a = text.index(begin)
        b = text.index(end, a) + len(end)
        return text[:a] + begin + body + end + text[b:]
    assert text.count(anchor_before) == 1, ('anchor', anchor_before[:60], text.count(anchor_before))
    i = text.index(anchor_before)
    return text[:i] + begin + body + end + text[i:]


def hook(old, new, name):
    global s
    if new in s:
        return
    count = s.count(old)
    if count == 0 and name in ('ring digits', 'level distance'):
        return  # replaced by a later hook in economy.py
    assert count == 1, ('hook', name, count)
    s = s.replace(old, new)
    print('hooked', name)


# A selector that starts with a state of the page itself (body.side-shut, html[dir="rtl"], .theme-dark on body) has to land on the page's own
# html or body element: nested under them it can never match.
def prodi_scope(part):
    assert not re.match(r'html\s+body\b', part), 'write it without "html body", the build adds it: ' + part
    page = re.match(r'(?:html)?(\[dir="?\w+"?\])\s+(.*)$', part, flags=re.S)
    if page:
        return 'html' + page.group(1) + ' body:not(#p):not(#q) ' + page.group(2)
    state = re.match(r'(?:body((?:\.[\w-]+|\[[^\]]*\]|:not\(\.[\w-]+\))*)|(\.theme-dark))\s+(.*)$', part, flags=re.S)
    if state:
        return 'html body' + (state.group(1) or state.group(2) or '') + ':not(#p):not(#q) ' + state.group(3)
    return 'html body:not(#p):not(#q) ' + part


# The styles, written the way Prodi's patched styles are: high specificity and !important.
def prodi_css(css):
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    out = []

    def rules(block, depth):
        i = 0
        while i < len(block):
            j = block.find('{', i)
            if j < 0:
                break
            head = block[i:j].strip()
            k, level = j + 1, 1
            while level:
                level += {'{': 1, '}': -1}.get(block[k], 0)
                k += 1
            inner = block[j + 1:k - 1]
            if head.startswith('@keyframes'):
                out.append(head + ' {' + inner.strip() + '}')
            elif head.startswith('@media'):
                out.append(head + ' {')
                rules(inner, depth + 1)
                out.append('}')
            else:
                selectors = ', '.join(prodi_scope(part.strip()) for part in head.split(','))
                decls = ';'.join(d.strip() + ('' if d.strip().endswith('!important') else '!important') for d in inner.split(';') if d.strip())
                out.append(selectors + ' {' + decls + '}')
            i = k

    rules(css, 0)
    return '\n'.join(out)


code = '\n' + read('crm-strings.js') + '\n' + read('crm-data.js') + '\n' + read('crm-flags.js') + '\n' + read('crm-fields.js') + '\n' + read('crm-ui.js') + '\n' + read('crm-index.js') + '\n' + read('crm-overview.js') + '\n' + read('crm-settings.js') + '\n' + read('fixes.js') + '\n' + ''.join(read(n) + '\n' for n in sorted(os.listdir(here)) if n.startswith('mod-') and n.endswith('.js'))
# The header pictures (mod-zhead.js) travel inside the page: it may load pictures only from data: addresses.
code = re.sub(r'"@(art/[\w-]+\.jpg)"', lambda m: '"data:image/jpeg;base64,' + base64.b64encode(open(os.path.join(here, m.group(1)), 'rb').read()).decode() + '"', code)
if '</script>' in code.lower():
    sys.exit('The CRM code must not contain a closing script tag.')
s = between(s, '/*crm:begin*/', '/*crm:end*/', code, '\n\nconst _V=[{value:"day"')

style_start = s.index('<style id="prodi-2185">')
style_end = s.index('</style>', style_start)
css_body = '\n' + prodi_css(read('crm.css') + '\n' + read('fixes.css') + '\n' + '\n'.join(read(n) for n in sorted(os.listdir(here)) if n.startswith('mod-') and n.endswith('.css'))) + '\n'
if '/*crm-css:begin*/' in s:
    s = between(s, '/*crm-css:begin*/', '/*crm-css:end*/', css_body, None)
else:
    s = s[:style_end] + '/*crm-css:begin*/' + css_body + '/*crm-css:end*/' + s[style_end:]

# The CRM as a view, in the sidebar and on the rail, like Scratchbook and Agents.
hook('{name:"agents",label:"Agents",color:"#6C5CE7",shortcut:"6"}]',
     '{name:"agents",label:"Agents",color:"#6C5CE7",shortcut:"6"},{name:"crm",label:"CRM",color:"#2F6F8F",shortcut:"7"}]', 'view list')
hook('M21.5 13v2"};function TM(',
     'M21.5 13v2",crm:"M9.5 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 19.5c.6-3.2 3.2-5 6.5-5s5.9 1.8 6.5 5M15.5 4.8a3.3 3.3 0 0 1 0 6.4M17.5 14.7c1.9.6 3.2 2.3 3.5 4.8"};function TM(', 'view icon')
hook('const prodiRailDefault = ["scratchbook", "statistics", "agents", "settings"];', 'const prodiRailDefault = ["scratchbook", "statistics", "agents", "crm", "settings"];', 'rail default')
hook('t.view==="agents")}function cn(t)', 't.view==="agents"||t.view==="crm")}function cn(t)', 'close task panel on open')
hook('e.route.kind==="view"&&e.route.view==="agents"?p.jsx(prodiAgentsView,{}):',
     'e.route.kind==="view"&&e.route.view==="crm"?p.jsx(prodiCrmView,{}):e.route.kind==="view"&&e.route.view==="agents"?p.jsx(prodiAgentsView,{}):', 'page switch')
hook('route.view === "agents" || route.view === "scratchbook")) return null;',
     'route.view === "agents" || route.view === "scratchbook" || route.view === "crm")) return null;', 'next task bar')
hook('agents: x("Agents") }[value]', 'agents: x("Agents"), crm: x("CRM") }[value]', 'Spark place')

# Spark, agents and connected apps reach the CRM through Prodi's one gateway.
hook('const own = [...prodiAgentTools, ...prodiBrainTools].filter(', 'const own = [...prodiAgentTools, ...prodiBrainTools, ...prodiCrmTools].filter(', 'Spark tool list')
hook('return prodiAgentTools.find((tool) => tool.name === name) || prodiBrainTools.find((tool) => tool.name === name) || null;',
     'return prodiAgentTools.find((tool) => tool.name === name) || prodiBrainTools.find((tool) => tool.name === name) || prodiCrmTools.find((tool) => tool.name === name) || null;', 'own tool lookup')
hook('const text = prodiAgentTools.some((item) => item.name === tool) ? await prodiAgentRun(tool, args, runOptions) : await prodiBrainRun(tool, args, runOptions);',
     'const text = prodiAgentTools.some((item) => item.name === tool) ? await prodiAgentRun(tool, args, runOptions) : prodiCrmTools.some((item) => item.name === tool) ? await prodiCrmRun(tool, args, runOptions) : await prodiBrainRun(tool, args, runOptions);', 'gateway dispatch')
hook('  if (prodiAgentTools.some((tool) => tool.name === name)) return prodiAgentRun(name, args, options);\n  return prodiBrainRun(name, args, options);',
     '  if (prodiAgentTools.some((tool) => tool.name === name)) return prodiAgentRun(name, args, options);\n  if (prodiCrmTools.some((tool) => tool.name === name)) return prodiCrmRun(name, args, options);\n  return prodiBrainRun(name, args, options);', 'tool run')
hook('function prodiBrainLabel(name) {\n', 'function prodiBrainLabel(name) {\n  if (prodiCrmLabel(name)) return prodiCrmLabel(name);\n', 'action labels')
hook('(prodiAgentTools.find((tool) => tool.name === name) || {}).readOnly) throw new Error("Prodi only allows reading.',
     '(prodiOwnTool(name) || {}).readOnly) throw new Error("Prodi only allows reading.', 'connector read only')
hook('Never invent ids." +', 'Never invent ids." + prodiCrmBrief() +', 'Spark brief')

# A toast's Undo can carry its own action; without one it undoes the last document change as before.
hook('onClick:()=>{cM(w.id),gp()}', 'onClick:()=>{cM(w.id),typeof w.undo==="function"?w.undo():gp()}', 'toast undo')


# Tabs: Rewards and Automations come back when you return to their tab, and tabs drag like Chrome's (mod-tabdrag.js).
hook('const same = JSON.stringify(tab.route) === JSON.stringify(here.route) && !!tab.spark === !!here.spark && !!tab.settings === settings &&',
     'const same = JSON.stringify(tab.route) === JSON.stringify(here.route) && !!tab.spark === !!here.spark && !!tab.settings === settings && !!tab.rewards === !!prodiG6.state.rewards && !!tab.auto === !!prodiAutoUi31.open &&', 'tab poll same')
hook('Object.assign(tab, { route: here.route, spark: here.spark, settings, label: named.label,',
     'Object.assign(tab, { route: here.route, spark: here.spark, settings, rewards: prodiG6.state.rewards ? { tab: prodiG6.state.rewards.tab || null } : null, auto: !!prodiAutoUi31.open, label: named.label,', 'tab poll assign')
hook('  if (tab.settings) Et("settings");\n  prodiTabsSave31();',
     '  if (tab.settings) Et("settings");\n  if (tab.rewards) prodiG6Set({ rewards: { at: Date.now(), tab: tab.rewards.tab } });\n  try { prodiAutoSet31({ open: !!tab.auto }); } catch {}\n  prodiTabsSave31();', 'tab go restore')
hook('return p.jsxs("div", { className: "s31-tab" + (on ? " on" : ""), role: "presentation", onMouseDown:',
     'return p.jsxs("div", { className: "s31-tab" + (on ? " on" : ""), role: "presentation", onPointerDown: (event) => prodiTabDragStrip31(event, tab), onContextMenu: (event) => prodiTabMenu31(event, tab), onMouseDown:', 'tab drag')


# The session card: the old wheel line (which no longer pays) is gone, and the card closes when its task is done.
hook('function prodiArcadeCheckInReward() {\n  const documentState = et();',
     'function prodiArcadeCheckInReward() {\n  return null;\n  const documentState = et();', 'old wheel line')
hook('function prodiCheckIn({ secondsLeft }) {\n  const documentState = et();\n  const checkIn = documentState.timer.checkIn;\n  if (!checkIn) return null;',
     'function prodiCheckIn({ secondsLeft }) {\n  const documentState = et();\n  const checkIn = documentState.timer.checkIn;\n  const taskDoneAlready = !!(checkIn && (documentState.tasks.find((item) => item.id === checkIn.taskId) || {}).done);\n  L.useEffect(() => { if (taskDoneAlready) F3(); }, [taskDoneAlready]);\n  if (!checkIn) return null;', 'check-in closes when task done')


# Focus mode: session type switch at the top, and one picker (list, then open tasks by recent work, or type a name).
hook('        focus && !task && look.showList ? p.jsx("div", { className: "pf7-pick", children: p.jsx(prodiFocusFor, { large: !0 }) }) : null,',
     '        focus && look.showList ? p.jsx("div", { className: "pf7-pick", children: p.jsx(prodiFocusPicker, {}) }) : null,', 'focus picker')
hook('      p.jsxs("div", { className: "pf7-head", children: [\n        list ?',
     '      p.jsx(prodiFocusModes, {}),\n      p.jsxs("div", { className: "pf7-head", children: [\n        list ?', 'focus modes')



# Rewards overview: the level number stays inside its ring and the distance reads short.
hook('ring(level.progress, 52), p.jsx("b", { className: "tabular", children: level.level })] }),', 'ring(level.progress, 52), p.jsx("b", { className: prodiDigitsClass(level.level), children: level.level })] }),', 'ring digits')
hook('x("{count} points to level {n}", { count: level.toNext, n: level.level + 1 }) })] }),\n      ] }),\n      p.jsxs("div", { className: "ov32-stat wide"', 'x("{count} points to level {n}", { count: prodiCompact(level.toNext), n: level.level + 1 }) })] }),\n      ] }),\n      p.jsxs("div", { className: "ov32-stat wide"', 'level distance')


# Rewards: a Leaderboard tab (infrastructure for several people, see fixes.js).
hook('const knownTabs = ["overview", "challenges", "games", "packs", "records", "history", "how"];', 'const knownTabs = ["overview", "challenges", "games", "packs", "records", "board", "history", "how"];', 'board known tab')
hook('["records", x("Records")], ["history", x("History")]', '["records", x("Records")], ["board", x("Leaderboard")], ["history", x("History")]', 'board tab label')
hook('    tab === "records" ? p.jsx(prodiRecords32, {}) : null,', '    tab === "records" ? p.jsx(prodiRecords32, {}) : null,\n    tab === "board" ? p.jsx(prodiLeaderboard, {}) : null,', 'board tab page')


# Spark in a panel beside your work (see fixes.js): every Ask Spark button, and the CRM's Spark actions, use it.
hook('  prodiSparkPageOpen(starter || "", { draft: !0 });\n}', '  prodiSparkDockOpen(starter || "");\n}', 'ask spark dock')
hook('function prodiSparkPageClose() { prodiG6Set({ spark: null }); }', 'function prodiSparkPageClose() { prodiG6Set({ spark: null, sparkDock: null }); }', 'spark close both')
hook('    p.jsx(prodiRewardMoment9, {}),', '    p.jsx(prodiSparkDock, {}),\n    p.jsx(prodiRewardMoment9, {}),', 'spark dock mount')

hook('const h = document.querySelector("main h1#viewTitle, main h1");', 'const h = document.querySelector("main h1#viewTitle:not(.sp-dock *), main h1:not(.sp-dock *)");', 'tab label ignores dock')


# Toasts: a repeated message refreshes the one on screen (and one Undo undoes them all), and they move in and out.
hook('function Ne(t,e={}){Bk+=1;const n={id:Bk,message:t,undo:e.undo};xe({toasts:[...Us.get().toasts.slice(-2),n]}),setTimeout(()=>cM(n.id),e.undo?6e3:3500)}function cM(t){xe({toasts:Us.get().toasts.filter(e=>e.id!==t)})}',
     'function Ne(t,e={}){Bk+=1;const cur=Us.get().toasts;const dup=cur.find(w=>w.message===t&&!w.leaving);let undo=e.undo;if(dup&&dup.undo&&undo){const a=dup.undo,b=undo;undo=()=>{try{b()}catch{}try{a()}catch{}}}else if(dup&&dup.undo&&!undo)undo=dup.undo;const n={id:Bk,message:t,undo,key:dup?dup.key:Bk,pulse:dup?(dup.pulse||0)+1:0};xe({toasts:[...cur.filter(w=>w!==dup).slice(-2),n]}),setTimeout(()=>cM(n.id),undo?6e3:3500)}function cM(t){const cur=Us.get().toasts;if(!cur.some(e=>e.id===t))return;xe({toasts:cur.map(e=>e.id===t?{...e,leaving:!0}:e)}),setTimeout(()=>xe({toasts:Us.get().toasts.filter(e=>e.id!==t)}),180)}', 'toast logic')
hook('p.jsxs("div",{className:"toast"+(w.undo?"":" plain"),children:[p.jsx("span",{children:w.message}),w.undo?p.jsx("button",{type:"button",onClick:()=>{cM(w.id),typeof w.undo==="function"?w.undo():gp()},children:x("Undo")}):null]},w.id)',
     'p.jsxs("div",{className:"toast"+(w.undo?"":" plain")+(w.leaving?" leaving":"")+(w.pulse?" bump"+w.pulse%2:""),children:[p.jsx("span",{children:w.message}),w.undo?p.jsx("button",{type:"button",onClick:()=>{cM(w.id),typeof w.undo==="function"?w.undo():gp()},children:x("Undo")}):null]},w.key||w.id)', 'toast render')


# Home table: grid with a resizable Name column and a filler, and a minimum width so it scrolls instead of cutting columns.
hook('return ["36px", "minmax(180px, 1fr)", ...cols, "32px"].join(" ");', 'return ["36px", "var(--hmc-name, minmax(180px, 1fr))", ...cols, "32px", "var(--hmc-fill, 0px)"].join(" ");', 'home grid name')
hook('"--hm-grid": prodiHomeGrid31(documentState.settings) }, children: [', '"--hm-grid": prodiHomeGrid31(documentState.settings), "--hm-min": prodiHomeMin(documentState.settings) + "px" }, children: [', 'home grid min')


# The CRM's settings are a page in Prodi's Settings, beside Rewards and the Focus timer.
hook('{ label: "Features", pages: ["Timer", "Reminders", "Automations", "Rewards"] },', '{ label: "Features", pages: ["Timer", "Reminders", "Automations", "Rewards", "CRM"] },', 'settings group')
hook('Mac: "laptop", "Your data": "database", About: "info", "Recently deleted": "database" };', 'Mac: "laptop", "Your data": "database", About: "info", "Recently deleted": "database", CRM: "users" };', 'settings icon')
hook('  Rewards: "Celebrations, points and what earns them.",', '  Rewards: "Celebrations, points and what earns them.",\n  CRM: "Pipelines, owners, fields and the lists you choose from.",', 'settings desc')
hook('    Rewards: () => p.jsx(prodiSxRewards, { settings: n }),', '    Rewards: () => p.jsx(prodiSxRewards, { settings: n }),\n    CRM: () => p.jsx(prodiCrmSettings, { settings: n }),', 'settings page')


# The "Worth doing right now" deck on Home is gone.
hook('        p.jsx(prodiSparkDeck, {}),\n', '        null /* no Spark deck */,\n', 'remove spark deck')
# Search: CRM records, CRM commands and CRM settings.
hook('  const list = L.useRef(null);\n  L.useEffect(() => {\n    if (!ui.open) return;\n    setQuery(ui.seed || "");', '  const list = L.useRef(null);\n  const crmHits = prodiCrmSearchUse(query, ui.open);\n  L.useEffect(() => {\n    if (!ui.open) return;\n    setQuery(ui.seed || "");', 'search crm hook')
hook('    const results = found.flatMap(([title, items]) => items.slice(0, 5).map((item, index) => ({ kind: "result", item, html: item.html, note: item.note, group: x(title), first: index === 0, run: () => { prodiCommandClose(); prodiOpenResult(item, text); } })));',
     '    const results = [...found.flatMap(([title, items]) => items.slice(0, 5).map((item, index) => ({ kind: "result", item, html: item.html, note: item.note, group: x(title), first: index === 0, run: () => { prodiCommandClose(); prodiOpenResult(item, text); } }))), ...prodiCrmSearchRows(crmHits, text)];', 'search crm rows')
hook('row.kind === "result" ? (row.item.kind === "list" ?', 'row.kind === "result" ? (row.item.kind === "crm" ? prodiCrmAvatar({ name: row.item.name, shape: row.item.type === "company" ? "square" : "round", size: 22 }) : row.item.kind === "list" ?', 'search crm icon')
hook('    view("agents", "Agents", "6"),\n', '    view("agents", "Agents", "6"),\n    view("crm", "CRM", "7"),\n    { id: "crm.contact", label: "New contact", group: "Do", keywords: "crm person people add create", run: () => { cn({ kind: "view", view: "crm" }); prodiCrmGo({ record: null, tab: "contacts", create: { type: "contact" } }); } },\n    { id: "crm.company", label: "New company", group: "Do", keywords: "crm organisation add create", run: () => { cn({ kind: "view", view: "crm" }); prodiCrmGo({ record: null, tab: "companies", create: { type: "company" } }); } },\n    { id: "crm.deal", label: "New deal", group: "Do", keywords: "crm opportunity sale add create", run: () => { cn({ kind: "view", view: "crm" }); prodiCrmGo({ record: null, tab: "deals", create: { type: "deal" } }); } },\n    { id: "crm.import", label: "Import contacts", group: "Do", keywords: "crm csv hubspot salesforce spreadsheet", run: () => { cn({ kind: "view", view: "crm" }); prodiCrmGo({ record: null, tab: "contacts", sheet: { kind: "import", object: "contacts" } }); } },\n    { id: "crm.dupes", label: "Find duplicate contacts", group: "Do", keywords: "crm merge same twice", run: () => { cn({ kind: "view", view: "crm" }); prodiCrmGo({ record: null, tab: "contacts", sheet: { kind: "duplicates", object: "contacts" } }); } },\n    { id: "crm.settings", label: "CRM settings", group: "Settings", keywords: "crm pipeline stages currency fields owners", run: () => Et("settings", { settingsTab: "CRM" }) },\n', 'crm commands')

# The rewards economy (see economy.py).
sys.path.insert(0, here)
import economy
s = economy.apply(s, hook)
import hooks_ui
s = hooks_ui.apply(s, hook)
# Further hook files, one per area (hooks_<area>.py, each with apply(s, hook)), in alphabetical order.
import importlib
for _name in sorted(n[:-3] for n in os.listdir(here) if n.startswith('hooks_') and n.endswith('.py') and n != 'hooks_ui.py'):
    s = importlib.import_module(_name).apply(s, hook)

open(page, 'w', encoding='utf-8').write(s)
print('CRM injected:', len(code), 'bytes of code,', len(css_body), 'bytes of styles')
