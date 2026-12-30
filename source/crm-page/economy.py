# Rewards economy 1.2 ("the Kuwaiti dinar model": few points, each worth something). Applied by inject.py.
# Everything is a hook that asserts exactly one match, or a bounded rewrite guarded by a marker, so it can run again safely.
import re


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        if count == 0 and name in ('econ tickets', 'golden overview'):
            return  # replaced by a later hook (golden award)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    def between(text, start, end):
        a = text.index(start)
        b = text.index(end, a)
        return a, b

    def scale_segment(start, end, pattern, fn, marker):
        nonlocal s
        a, b = between(s, start, end)
        seg = s[a:b]
        if marker in seg:
            return
        seg = re.sub(pattern, fn, seg)
        s = s[:a] + seg.replace(start, start + marker, 1) + s[b:]

    # Levels: 5 * L * (L + 1) lifetime points
    hook('while (lifetime >= 75 * level * (level + 1)) level += 1;\n  const floor = 75 * (level - 1) * level, ceiling = 75 * level * (level + 1);',
         'while (lifetime >= 5 * level * (level + 1)) level += 1;\n  const floor = 5 * (level - 1) * level, ceiling = 5 * level * (level + 1);', 'econ level')
    # Daily target: 20 to 100, default 30
    hook('Math.max(150, Math.min(5000, Math.round(rw.manualTarget / 50) * 50))', 'Math.max(10, Math.min(300, Math.round(rw.manualTarget / 5) * 5))', 'econ manual target')
    hook('const fit = (v) => Math.max(250, Math.min(1500, Math.round(v / 50) * 50));', 'const fit = (v) => Math.max(20, Math.min(100, Math.round(v / 5) * 5));', 'econ fit')
    hook('perDay[d] = (perDay[d] || 0) + 12; }', 'perDay[d] = (perDay[d] || 0) + 4; }', 'econ estimate tasks')
    hook('perDay[d] = (perDay[d] || 0) + Math.min(60, s.minutes); }', 'perDay[d] = (perDay[d] || 0) + Math.round(Math.min(60, s.minutes) / 6); }', 'econ estimate focus')
    hook('  } catch {}\n  return 450;\n}', '  } catch {}\n  return 30;\n}', 'econ default target')

    # What a task pays: priority, steps, early finish, streak, and a busy-day factor. Quick or farmed tasks pay 1.
    hook('return { lines: [{ label: "Quick task", n: 15 }], flags: [quick] };', 'return { lines: [{ label: "Quick task", n: 1 }], flags: [quick] };', 'econ quick task')
    if 'label: "Busy day"' not in s:
        a = s.index('  const lines = [{ label: "Task done", n: 50 }];')
        b = s.index('  return { lines, flags: [] };', a)
        new = '''  const lines = [{ label: "Task done", n: { high: 6, medium: 4, low: 3 }[task.priority] || 3 }];
  const stepCount = Array.isArray(task.checklist) ? task.checklist.length : 0;
  if (Math.floor(stepCount / 3)) lines.push({ label: "Steps", n: Math.min(3, Math.floor(stepCount / 3)) });
  if (task.deadline && doneDay <= task.deadline) {
    // The deadline only counts when it existed before the day the task was finished.
    const log = Array.isArray(task.activity) ? task.activity : [];
    const set = [...log].reverse().find((e) => e && e.kind === "deadline" && e.to === task.deadline);
    const setAt = set && set.at ? set.at : task.createdAt;
    if (!setAt || ve(new Date(setAt)) < doneDay) lines.push({ label: "On time", n: Db(doneDay, task.deadline) <= -2 || Db(task.deadline, doneDay) >= 2 ? 2 : 1 });
  }
  let subtotal = lines.reduce((sum, l) => sum + l.n, 0);
  try {
    const streakInfo = prodiRwStreak9(documentState);
    const streakDays = typeof streakInfo === "number" ? streakInfo : (streakInfo && (streakInfo.current ?? streakInfo.days ?? streakInfo.count)) || 0;
    const extra = Math.round(subtotal * Math.min(0.25, streakDays * 0.025));
    if (extra >= 1) { lines.push({ label: "Streak", n: extra }); subtotal += extra; }
  } catch {}
  const busy = [1, 1, 0.9, 0.8, 0.7, 0.6][Math.min(paid, 5)];
  if (busy < 1) {
    const cut = subtotal - Math.max(1, Math.round(subtotal * busy));
    if (cut > 0) lines.push({ label: "Busy day", n: -cut });
  }
'''
        s = s[:a] + new + s[b:]
        print('hooked econ task plan')

    # The day, tickets, golden spin
    hook('bonus = 100; result.won = !0;', 'bonus = 7; result.won = !0;', 'econ win bonus')
    hook('const earned = Math.max(0, Math.floor(progress / 100) + (won ? 1 : 0));',
         'const earned = Math.max(0, Math.floor(progress / 7) + (won ? 1 : 0) + (won && ((rw.wonDays || 0) + 1) % 5 === 0 ? 3 : 0));\n    next.wonDays = (rw.wonDays || 0) + (won ? 1 : 0);', 'econ tickets')
    hook('next.ticketProgress = progress % 100;', 'next.ticketProgress = progress % 7;', 'econ ticket progress')
    hook('prodiRwAward9(allowed * 3, x("Focus {count} min", { count: allowed }), { focus: allowed });', 'prodiRwAward9(Math.max(1, Math.round(allowed / 6)), x("Focus {count} min", { count: allowed }), { focus: allowed });', 'econ focus pay')

    # Wild card (a multiplier on a task, 10 percent, certain after 12 without one) and wild spin (a free ticket, 4 percent)
    hook('  const plan = prodiRwTaskPlan9(task, documentState);\n  const amount = plan.lines.reduce((sum, l) => sum + l.n, 0);\n  prodiRwSet9((st) => {',
         '''  const plan = prodiRwTaskPlan9(task, documentState);
  const baseAmount = plan.lines.reduce((sum, l) => sum + l.n, 0);
  let wildNext = (rw.wildPity || 0) + 1, wildSpin = false;
  if (!plan.flags.length && baseAmount >= 3) {
    const roll = Math.random();
    if (roll < 0.1 || wildNext > 12) {
      const pick = Math.random();
      const times = pick < 0.6 ? 2 : pick < 0.9 ? 3 : 5;
      plan.lines.push({ label: "Wild card", n: baseAmount * (times - 1) });
      wildNext = 0;
    } else if (roll < 0.14) wildSpin = true;
  }
  const amount = plan.lines.reduce((sum, l) => sum + l.n, 0);
  if (wildSpin) setTimeout(() => Ne(x("Wild spin: a free ticket")), 600);
  prodiRwSet9((st) => {''', 'econ wild task')
    hook('return { ...st, awarded, flags: [...st.flags, ...prodiRwFlag9(task, plan.flags, amount)].slice(-200) };',
         'return { ...st, awarded, wildPity: wildNext, tickets: Math.floor(st.tickets || 0) + (wildSpin ? 1 : 0), log: wildSpin ? [{ at: Date.now(), amount: 0, reason: "Wild spin" }, ...st.log].slice(0, 80) : st.log, flags: [...st.flags, ...prodiRwFlag9(task, plan.flags, amount)].slice(-200) };', 'econ wild state')

    # Prize tables, perks, albums, packs, the Originals' edge (below one: the house keeps a little)
    table = {'25': 2, '50': 3, '75': 5, '100': 7, '200': 13, '250': 17, '300': 20, '500': 33, '1000': 67}
    for start, end in (('const prodiWheel32 = [', '];'), ('const prodiPrizeTable32 = [', '];')):
        scale_segment(start, end, r'amount: (\d+)', lambda m: 'amount: ' + str(table.get(m.group(1), max(1, round(int(m.group(1)) / 15)))), '/*econ33*/')
    hook('p2 = { kind: "points", amount: 200 };', 'p2 = { kind: "points", amount: 13 };', 'econ shield points')
    hook('const prodiDailyPay32 = { points: 100, tickets: 1 };', 'const prodiDailyPay32 = { points: 7, tickets: 1 };', 'econ daily pay')
    hook('const prodiWeeklyPay32 = { points: 400, tickets: 2 };', 'const prodiWeeklyPay32 = { points: 27, tickets: 2 };', 'econ weekly pay')
    hook('detail: "Covers one missed workday by itself. You can hold two.", cost: 150,', 'detail: "Covers one missed workday by itself. You can hold two.", cost: 10,', 'econ shield cost')
    hook('detail: "Holds your streak for today. Once a week.", cost: 300,', 'detail: "Holds your streak for today. Once a week.", cost: 20,', 'econ day off cost')
    hook('bonus: { points: 500, tickets: 5 } },', 'bonus: { points: 33, tickets: 5 } },', 'econ album work')
    hook('cards: prodiCardSetFocus32, bonus: { points: 400, tickets: 4 } },', 'cards: prodiCardSetFocus32, bonus: { points: 27, tickets: 4 } },', 'econ album focus')
    hook('cards: prodiCardSetNight32, bonus: { points: 400, tickets: 4 } },', 'cards: prodiCardSetNight32, bonus: { points: 27, tickets: 4 } },', 'econ album night')
    hook('common: { label: "Common", w: 68, dupe: 5 },\n  rare: { label: "Rare", w: 24, dupe: 15 },\n  epic: { label: "Epic", w: 7, dupe: 40 },\n  legendary: { label: "Legendary", w: 1, dupe: 120 },',
         'common: { label: "Common", w: 68, dupe: 1 },\n  rare: { label: "Rare", w: 24, dupe: 3 },\n  epic: { label: "Epic", w: 7, dupe: 8 },\n  legendary: { label: "Legendary", w: 1, dupe: 24 },', 'econ dupes')
    hook('cost: { points: 8000 }', 'cost: { points: 500 }', 'econ legend pack')
    hook('const prodiEdge32 = 1.02;', 'const prodiEdge32 = 0.97;', 'econ edge')
    # One ticket costs 3 points (three places sell one)
    if 'Buy a ticket, 3 pt' not in s:
        start = s.index('className: "gm32-claim", disabled: rw.balance < 40') - 4000
        end = s.index('function prodiBuyTicket32()') + 1200
        seg = s[start:end]
        for old, new_ in (('balance < 40', 'balance < 3'), ('balance - 40', 'balance - 3'), ('amount: -40', 'amount: -3'), ('balance >= 40', 'balance >= 3'), ('x("Buy a ticket, 40 pt")', 'x("Buy a ticket, 3 pt")'), ('x("Play, 40 pt")', 'x("Play, 3 pt")')):
            seg = seg.replace(old, new_)
        s = s[:start] + seg + s[end:]
        print('hooked econ ticket price')
    # Welcome gift: 28 points (420 before), and a marker so the one-time rescale never touches a new profile
    hook('const welcome = 420;', 'const welcome = 28;', 'econ welcome')
    hook('manualTarget: 0, migrated: !0 };', 'manualTarget: 0, migrated: !0, econ33: 1 };', 'econ fresh flag')
    hook('function prodiRwMigrate9() {\n  try {\n    if (window.location.search.includes("surface=")) return;',
         'function prodiRwMigrate9() {\n  try {\n    if (window.location.search.includes("surface=")) return;\n    prodiRwEcon33();', 'econ migrate call')
    if 'function prodiRwEcon33()' not in s:
        i = s.index('function prodiRwMigrate9() {')
        fn = '''// 1.2: the economy was rescaled by 15 (a day is worth about 30 points, not 450). Balances, level progress and day history
// are divided once; the flag keeps it from ever running twice.
function prodiRwEcon33() {
  const rw = prodiRw9(It().settings);
  if (rw.econ33) return;
  const scale = (value) => Math.round((Number(value) || 0) / 15);
  const days = {};
  for (const [key, day] of Object.entries(rw.days || {})) days[key] = day && typeof day === "object" ? { ...day, points: scale(day.points), target: day.target ? Math.max(20, Math.min(100, Math.round(scale(day.target) / 5) * 5)) : day.target } : day;
  prodiRwSet9((st) => ({ ...st, econ33: 1, balance: scale(st.balance), lifetime: scale(st.lifetime), days, ticketProgress: Math.floor(((st.ticketProgress || 0) / 100) * 7), manualTarget: st.manualTarget > 0 ? Math.max(10, Math.min(300, Math.round(scale(st.manualTarget) / 5) * 5)) : 0 }));
}
'''
        s = s[:i] + fn + s[i:]
        print('hooked econ migration')


    # Golden spin: every fifth day won earns one. It spins the Wheel without a ticket, never lands on nothing, and pays three times.
    hook('(won ? 1 : 0) + (won && ((rw.wonDays || 0) + 1) % 5 === 0 ? 3 : 0));\n    next.wonDays = (rw.wonDays || 0) + (won ? 1 : 0);',
         '(won ? 1 : 0));\n    next.wonDays = (rw.wonDays || 0) + (won ? 1 : 0);\n    next.golden = Math.floor(rw.golden || 0) + (won && ((rw.wonDays || 0) + 1) % 5 === 0 ? 1 : 0);', 'golden award')
    hook('free: rw.freeTicketDay !== ve(), log:', 'free: rw.freeTicketDay !== ve(), golden: Math.floor(rw.golden || 0), log:', 'golden state')
    hook('function prodiGameSpend32(game) {\n  if (!prodiFair32()) { Ne(x(prodiFairNote32)); return !1; }\n  let ok = !1;\n  prodiRwSet9((rw) => {',
         'let prodiGoldenLive = false;\nfunction prodiGameSpend32(game) {\n  if (!prodiFair32()) { Ne(x(prodiFairNote32)); return !1; }\n  let ok = !1;\n  prodiGoldenLive = false;\n  prodiRwSet9((rw) => {\n    if (game === "wheel" && Math.floor(rw.golden || 0) >= 1) { ok = !0; prodiGoldenLive = true; return { ...rw, golden: Math.floor(rw.golden) - 1, plays: Math.floor(rw.plays || 0) + 1, mastery: prodiAddMastery32(rw, game, 10), lastSeenAt: prodiSeen32(rw) }; }', 'golden spend')
    hook('    const i = prodiPick32(table);\n    const won = table[i];\n    held.current = won; setPrize(won);',
         '    let i = prodiPick32(table);\n    if (prodiGoldenLive) { for (let tries = 0; tries < 40 && table[i].kind === "none"; tries++) i = prodiPick32(table); }\n    let won = table[i];\n    if (prodiGoldenLive && won.kind === "points") won = { ...won, amount: won.amount * 3 };\n    prodiGoldenLive = false;\n    held.current = won; setPrize(won);', 'golden pick')
    hook('disabled: g.tickets < 1 && !canBuy, onClick:', 'disabled: g.tickets < 1 && !canBuy && !(game.id === "wheel" && g.golden > 0), onClick:', 'golden tile disabled')
    hook('if (g.tickets < 1) { if (!canBuy', 'if (g.tickets < 1 && !(game.id === "wheel" && g.golden > 0)) { if (!canBuy', 'golden tile click')
    hook('g.tickets >= 1 ? x("Play, 1 ticket") : canBuy ? x("Play, 3 pt") : x("No tickets")', '(game.id === "wheel" && g.golden > 0) ? x("Play, golden spin") : g.tickets >= 1 ? x("Play, 1 ticket") : canBuy ? x("Play, {price} pt", { price: prodiTicketPrice33() }) : x("No tickets")', 'golden tile label')
    hook('p.jsx("i", { className: "tabular", children: giftIn ? x("Next gift in {time}", { time: hm(giftIn) }) : x("A gift ticket is ready") })',
         'p.jsx("i", { className: "tabular", children: (Math.floor(rw.golden || 0) > 0 ? x("{count} golden spin ready", { count: Math.floor(rw.golden) }) + ". " : "") + (giftIn ? x("Next gift in {time}", { time: hm(giftIn) }) : x("A gift ticket is ready")) })', 'golden overview')


    # Quintillions read as Qi; big levels stay inside the ring; the tickets line stays on the card.
    hook('if(n>=1e15)return f(n/1e15,"Q");', 'if(n>=1e18)return f(n/1e18,"Qi");if(n>=1e15)return f(n/1e15,"Q");', 'quintillion short')
    hook('p.jsx("b", { className: prodiDigitsClass(level.level), children: level.level })] }),',
         'p.jsx("b", { className: prodiDigitsClass(level.level >= 10000 ? prodiCompact(level.level) : level.level), children: level.level >= 10000 ? prodiCompact(level.level) : level.level })] }),', 'ring compact')
    hook('count: prodiCompact(level.toNext), n: level.level + 1 })', 'count: prodiCompact(level.toNext), n: level.level >= 10000 ? prodiCompact(level.level + 1) : level.level + 1 })', 'level n compact')
    hook('(Math.floor(rw.golden || 0) > 0 ? x("{count} golden spin ready", { count: Math.floor(rw.golden) }) + ". " : "") + (giftIn ? x("Next gift in {time}", { time: hm(giftIn) }) : x("A gift ticket is ready"))',
         'Math.floor(rw.golden || 0) > 0 ? x("{count} golden spin ready", { count: Math.floor(rw.golden) }) : giftIn ? x("Next gift in {time}", { time: hm(giftIn) }) : x("A gift ticket is ready")', 'golden line short')


    # Level numbers read short wherever they show (K, M, B, T, Q, Qi).
    hook('p.jsx("b", { className: "tabular", children: level.level }), p.jsx("span", { children: x(level.rank) })', 'p.jsx("b", { className: "tabular", children: prodiCompact(level.level) }), p.jsx("span", { children: x(level.rank) })', 'rp9 level compact')
    hook('x("{count} points to level {n}", { count: level.toNext, n: level.level + 1 })', 'x("{count} points to level {n}", { count: prodiCompact(level.toNext), n: prodiCompact(level.level + 1) })', 'rp9 note compact')


    # The sidebar card and Records read big numbers short too.
    hook('className: "rc31-lvl tabular", children: x("Level {level}", { level: level.level })', 'className: "rc31-lvl tabular", children: x("Level {level}", { level: prodiCompact(level.level) })', 'card level compact')
    hook('p.jsx("b", { className: "rc32-value tabular", children: l.value.toLocaleString() })', 'p.jsx("b", { className: "rc32-value tabular", children: prodiCompact(l.value) })', 'records value compact')
    hook('x("{value} of {goal} for {tier}", { value: l.value.toLocaleString(), goal: next.toLocaleString(), tier: x(prodiTierNames32[r]) })', 'x("{value} of {goal} for {tier}", { value: prodiCompact(l.value), goal: prodiCompact(next), tier: x(prodiTierNames32[r]) })', 'records goal compact')

    # Texts that quoted the old numbers. The English key and its translations change together.
    def retext(old, new, fix):
        nonlocal s
        if '"' + old + '"' not in s:
            return
        pattern = re.compile(r'"' + re.escape(old) + r'"((?:\s*[:,]\s*"(?:[^"\\]|\\.)*"){1,3})')
        s = pattern.sub(lambda m: '"' + new + '"' + re.sub(r'"((?:[^"\\]|\\.)*)"', lambda v: '"' + fix(v.group(1)) + '"', m.group(1)), s)
        s = s.replace('"' + old + '"', '"' + new + '"')

    def num(a, b):
        return lambda value: re.sub(r'(?<![0-9])' + a + r'(?![0-9])', b, value)

    retext('Day won. +20', 'Day won. +7', num('20', '7'))
    retext('You set this target. Winning the day pays 20 and opens one reveal.', 'You set this target. Winning the day pays 7 and opens one reveal.', num('20', '7'))
    retext('Set from the median of your last 14 active days. Winning the day pays 20 and opens one reveal.', 'Set from the median of your last 14 active days. Winning the day pays 7 and opens one reveal.', num('20', '7'))
    retext('Your daily target is the median of your last 14 active days, between 50 and 300, or the value you set. After three times the target, no more points are paid that day.', 'Your daily target is the median of your last 14 active days, between 20 and 100, or the value you set. After three times the target, no more points are paid that day.', lambda v: num('300', '100')(num('50', '20')(v)))
    retext('{count} of 100 points', '{count} of 7 points', num('100', '7'))
    retext('Buy a ticket, 40 pt', 'Buy a ticket, 3 pt', num('40', '3'))
    retext('Play, 40 pt', 'Play, 3 pt', num('40', '3'))
    retext('Bets are 100 points at most', 'Enter a bet of at least 1 point', lambda v: {'Las apuestas son de 100 puntos como máximo': 'Apuesta al menos 1 punto', 'Bahisler en fazla 100 puandır': 'En az 1 puan bahis yap'}.get(v, 'راهن بنقطة واحدة على الأقل'))
    return s
