"""Statistics: the CRM section (mod-stats.js) under the board, and CRM cards in the Add a card gallery."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace(
    'children: [prodiIcon("plus", 20), p.jsx("span", { children: x("Add a card") })] }) : null,\n    ] }),\n    gallery ? p.jsxs(p.Fragment, { children: [',
    'children: [prodiIcon("plus", 20), p.jsx("span", { children: x("Add a card") })] }) : null,\n    ] }),\n    p.jsx(prodiStatsCrm, { range, editing, d: data, s: documentState }),\n    gallery ? p.jsxs(p.Fragment, { children: [',
    'stats: CRM section')
P.replace(
    'const missing = prodiStatCards.filter((card) => !ids.includes(card.id));',
    'const missing = [...prodiStatCards.filter((card) => !ids.includes(card.id)), ...prodiStatsCrmMissing(documentState)];',
    'stats: gallery lists CRM cards')
P.replace(
    'onClick: () => save([...ids, card.id]), children: [p.jsxs("span", { children: [p.jsx("b", { children: x(card.name) })',
    'onClick: () => (card.crm ? prodiStatsCrmAdd(card.id) : save([...ids, card.id])), children: [p.jsxs("span", { children: [p.jsx("b", { children: x(card.name) })',
    'stats: gallery adds CRM cards')
P.save()
