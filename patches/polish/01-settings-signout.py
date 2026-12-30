"""Sign out sits at the very bottom of the Settings list (owner, 1.5), shown only when signed in to a Prodi server.
The Team page no longer has its own Sign out button (one place per feature). Component: prodiSyncNavSignOut in mod-sync.js."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
if 'prodiSyncNavSignOut' not in P.s:
    P.replace(': prodiSxPageList().map((group) => prodiSxH("div", { key: group.label, className: "sx-group"',
              ': [prodiSxPageList().map((group) => prodiSxH("div", { key: group.label, className: "sx-group"', 'nav: open list')
    P.replace('prodiSxLinks31[item] ? prodiSxH("span", { className: "sx-item-out" }, prodiSxIcon("arrow-up-right", 13)) : null))))),',
              'prodiSxLinks31[item] ? prodiSxH("span", { className: "sx-item-out" }, prodiSxIcon("arrow-up-right", 13)) : null)))), p.jsx(prodiSyncNavSignOut, {}, "sx-signout")]),', 'nav: sign out at the bottom')
P.save()
