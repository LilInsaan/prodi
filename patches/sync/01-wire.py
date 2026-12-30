"""Multi-user sync (mod-sync.js): the Team page in Settings, the Assignees row in the task panel, comment authors and @mentions,
mentions in rich text (task notes, Scratchbook), and the Inbox bell on the rail. Each edit only calls into mod-sync.js."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
def once(old, new, name):
    # For edits whose new text contains the old text: patchlib cannot tell they were applied, so look for the new text.
    if new in P.s:
        print('already applied:', name)
    else:
        P.replace(old, new, name)
P.replace('{ label: "You", pages: ["Profile", "Preferences", "Notifications"] },',
          '{ label: "You", pages: ["Profile", "Preferences", "Notifications", "Team"] },', 'settings: Team page in the You group')
once('const prodiSxPageIcons = { Profile: "circle-user",', 'const prodiSxPageIcons = { Profile: "circle-user", Team: "users-round",', 'settings: Team icon')
once('  Profile: "Your name and the hours of your day.",',
          '  Profile: "Your name and the hours of your day.",\n  Team: "Your account, your workspace and the people you share lists with.",', 'settings: Team description')
once('    "Recently deleted": () => p.jsx(prodiSxTrash, {}),',
          '    "Recently deleted": () => p.jsx(prodiSxTrash, {}),\n    Team: () => p.jsx(prodiSyncSettings, { settings: n }),', 'settings: Team body')
CRM = '["crm", () => (prodiCrmKnown.has || t.crm ? row(prodiCrmIcon("contact", 16), x("CRM"), p.jsx(prodiTaskCrmRow, { task: t }), "crm") : null)],'
ROW = '\n          ["assignees", () => (prodiSyncShared(t) ? row(prodiSxIcon("user-round", 16), x("Assignees"), p.jsx(prodiSyncAssignees, { task: t }), "assignees") : null)],'
if CRM + ROW in P.s:
    print('already applied: task panel: Assignees row')
else:
    P.replace(CRM, CRM + ROW, 'task panel: Assignees row')
P.replace('p.jsx("span", { className: "tv-avatar", "aria-hidden": "true", children: x("You").slice(0, 1) }),\n      p.jsx("b", { children: x("You") }),',
          'p.jsx("span", { className: "tv-avatar", "aria-hidden": "true", children: prodiSyncAuthor(item).slice(0, 1) }),\n      p.jsx("b", { children: prodiSyncAuthor(item) }),', 'comment: author')
P.replace('children: prodiLinkify7(item.text) })', 'children: prodiSyncMentionText(item.text, prodiLinkify7) })', 'comment: mention chips')
P.replace('const send = () => { const value = text.trim(); if (!value && !files.length) return; onSend(value, files);',
          'const send = () => { const value = text.trim(); if (!value && !files.length) return; onSend(prodiSyncMentionEncode(value), files);', 'composer: encode mentions')
P.replace('const [text, setText] = L.useState(initial || "");', 'const [text, setText] = L.useState(() => prodiSyncMentionDecode(initial || ""));', 'composer: decode mentions')
P.replace('yV(t.handlers),prodiSpacingExtension()]', 'yV(t.handlers),prodiSpacingExtension(),prodiSyncMentionMark()]', 'rich text: mention mark')
P.replace('p.jsx("div", { className: "rail-bottom", children: [p.jsx(prodiRailExtras31, {}),',
          'p.jsx("div", { className: "rail-bottom", children: [p.jsx(prodiSyncBell, { look }), p.jsx(prodiRailExtras31, {}),', 'rail: Inbox bell')
P.save()
