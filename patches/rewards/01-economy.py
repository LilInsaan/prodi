"""Rewards economy engine hooks (works on the baseline index.html; re-runnable). Logic lives in source/crm-page/mod-rewards.js.
Every replacement keeps economy.py's own anchor strings intact."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()

def rep(old, new, name, count=1):
    if new in P.s and old not in P.s:
        print('already applied:', name); return
    n = P.s.count(old)
    assert n == count, ('patch', name, n)
    P.s = P.s.replace(old, new)
    print('patched:', name)

# Dice
rep('amount = (sum >= 8 ? sum * 15 : 0) + (a === b ? 100 : 0) + (a === 6 && b === 6 ? 900 : 0);', 'amount = prodiDiceAmount33(a, b);', 'dice amount')
rep('done ? (faces[0] === faces[1] ? x(faces[0] === 6 ? "Double six, a thousand" : "Doubles, plus 100") : faces[0] + faces[1] >= 8 ? x("Fifteen times the total") : x("Under 8, a miss")) : x("8 or more pays fifteen times the total. Doubles add 100. Double six pays 1000.")',
    'prodiDiceText33(done, faces)', 'dice text')

# Buying tickets: one function, one price
rep('disabled: rw.balance < 3, onClick: () => { if (!prodiFair32()) { Ne(x(prodiFairNote32)); return; } prodiRwSet9((s) => { const c = s.buyDay === ve() ? Math.floor(s.buyCount || 0) : 0; if (s.balance < 3) return s; return { ...s, balance: s.balance - 3, tickets: Math.floor(s.tickets || 0) + 1, buyDay: ve(), buyCount: c + 1, log: [{ at: Date.now(), amount: -3, reason: "Bought a ticket" }, ...s.log].slice(0, 80) }; }); try { prodiSfx32.coin(4); } catch {} }, children: x("Buy a ticket, 3 pt") })',
    'disabled: rw.balance < prodiTicketPrice33() || Math.floor(rw.tickets || 0) >= prodiTicketStock33, onClick: () => { prodiBuyTicket33(); }, children: x("Buy a ticket, {price} pt", { price: prodiTicketPrice33() }) })', 'buy button')
rep('const canBuy = g.tickets < 1 && rw.balance >= 3;', 'const canBuy = g.tickets < 1 && rw.balance >= prodiTicketPrice33();', 'canBuy')
rep('if (!canBuy || !prodiFair32()) return; prodiRwSet9((s2) => { const c = s2.buyDay === ve() ? Math.floor(s2.buyCount || 0) : 0; if (s2.balance < 3) return s2; return { ...s2, balance: s2.balance - 3, tickets: Math.floor(s2.tickets || 0) + 1, buyDay: ve(), buyCount: c + 1, log: [{ at: Date.now(), amount: -3, reason: "Bought a ticket" }, ...s2.log].slice(0, 80) }; }); try { prodiSfx32.coin(3); } catch {}',
    'if (!canBuy || !prodiBuyTicket33()) return;', 'tile buy')
rep('canBuy ? x("Play, 3 pt") : x("No tickets")', 'canBuy ? x("Play, {price} pt", { price: prodiTicketPrice33() }) : x("No tickets")', 'tile label')
rep('Math.round((g.progress / 100) * 100) + "%"', 'Math.round((g.progress / prodiTicketPrice33()) * 100) + "%"', 'progress bar')
rep('x("{count} of 7 points", { count: g.progress })', 'x("{count} of {unit} points", { count: prodiCompact(g.progress), unit: prodiCompact(prodiTicketPrice33()) })', 'progress text')
# Challenges sweep, records
rep('prodiClaim32(sweepKey, { points: 10, tickets: 1 }', 'prodiClaim32(sweepKey, prodiSweepPay33()', 'sweep')
rep('points += 25 * (i + 1); tickets += 1;', 'points += prodiRecordPay33(i); tickets += 1;', 'record pay')
# Packs
rep('prodiPackTypes32.map((t) => {\n      const can', 'prodiPackList33().map((t) => {\n      const can', 'pack list')
rep('p.jsx(prodiPackWrapper32, { kind: t.id })', 'p.jsx(prodiPackWrapper32, { kind: t.id === "vault" ? "legend" : t.id })', 'pack art')
rep('t.id === "big" ? x("5 cards, a rare or better") : x("6 cards, an epic or better")', 't.id === "big" ? x("5 cards, a rare or better") : t.id === "vault" ? x("8 cards, a legendary") : x("6 cards, an epic or better")', 'pack line')
# Day won toast and short numbers
rep('x("Day won. +7")', 'x("Day won. +{amount}", { amount: prodiCompact(7 * prodiMult33()) })', 'day won toast')
rep('["+", v.amount]', '["+", prodiCompact(v.amount)]', 'moment amount')
rep('p.jsx("b", { className: "tabular", children: day.points })', 'p.jsx("b", { className: "tabular " + prodiDigitsClass(prodiCompact(day.points)).replace("tabular", ""), children: prodiCompact(day.points) })', 'card ring')
rep('x("{count} to go", { count: Math.max(0, day.target - day.points) })', 'x("{count} to go", { count: prodiCompact(Math.max(0, day.target - day.points)) })', 'to go', 2)
# Target stepper in the units of the tier
rep('p.jsx(prodiSxStepper, { value: rw.manualTarget, min: 150, max: 5000, step: 50, label: x("Daily target"), onChange: (value) => prodiRwSet9((s) => ({ ...s, manualTarget: Math.max(150, Math.min(5000, Math.round(value / 50) * 50)) })) })',
    'p.jsx(prodiSxStepper, { value: Math.round(rw.manualTarget / prodiMult33(rw)), min: 10, max: 300, step: 5, label: x("Daily target"), onChange: (value) => prodiRwSet9((s) => ({ ...s, manualTarget: Math.max(10, Math.min(300, Math.round(value / 5) * 5)) * prodiMult33(s) })) }), p.jsx("small", { className: "tabular", children: "= " + prodiCompact(rw.manualTarget) })',
    'target stepper')
P.save()
