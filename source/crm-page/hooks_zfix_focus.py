"""Fixes for focus, statistics, streaks and points found in the 1.6.5 check (22 December 2026). Applied by inject.py after the other hooks.

Each hook asserts that its anchor occurs once and is skipped when already applied."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    # Points: writes are immediate, so the document is always the truth. The copy kept for 3 seconds brought back what Undo had
    # just taken away (the points and the paid flag of the undone task).
    hook('''function prodiRwFresh9() { return prodiRwLatest9 && Date.now() - prodiRwLatestAt9 < 3000 ? prodiRwLatest9 : prodiRw9(It().settings); }''',
         '''function prodiRwFresh9() { return prodiRw9(It().settings); }''', 'zfix_focus: points read')
    hook('''  const current = prodiRwLatest9 && Date.now() - prodiRwLatestAt9 < 3000 ? prodiRwLatest9 : prodiRw9(It().settings);
''', '''  const current = prodiRw9(It().settings);
''', 'zfix_focus: points write')

    # Points by day come from Rewards. The old log (settings.game.xpDays) is no longer filled, so every reader showed 0.
    hook('''  const game = prodiGameRaw(settings);
  return game.xpDays && typeof game.xpDays === "object" ? game.xpDays : {};''',
         '''  return Object.fromEntries(Object.entries(prodiRw9(settings).days).map(([day, value]) => [day, (value && value.points) || 0]));''',
         'zfix_focus: points by day')

    # Statistics, Year: the period is the twelve months the bars show, and the period before it is as long.
    hook('''function prodiStatDays(range, today) {
''', '''function prodiStatDays(range, today) {
  if (range === "year") {
    const date = nt(today), list = [];
    for (let day = ve(new Date(date.getFullYear(), date.getMonth() - 11, 1)); day <= today; day = Be(day, 1)) list.push(day);
    return list;
  }
''', 'zfix_focus: statistics year')
    hook('''  const previous = prodiStatDays(range, Be(first, -1));
''', '''  const previous = days.map((_, index) => Be(first, index - days.length));
''', 'zfix_focus: statistics period before')
    # The page follows the clock past midnight (and the hour of the day chart), not only changes of the document.
    hook('''L.useMemo(() => prodiStatData(documentState, range), [documentState, range]);''',
         '''L.useMemo(() => prodiStatData(documentState, range), [documentState, range, ve(), new Date().getHours()]);''',
         'zfix_focus: statistics midnight')
    # Deleted tasks no longer take the five places of the tasks that are still there.
    hook('''const rows = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, value]) => ({ task: d.taskById.get(id), value })).filter((row) => row.task);
    if (!rows.length) return [p.jsx("p", { className: "sb-empty", children: x("Start a focus session from a task to see it here.") })];''',
         '''const rows = [...totals.entries()].map(([id, value]) => ({ task: d.taskById.get(id), value })).filter((row) => row.task).sort((a, b) => b.value - a.value).slice(0, 5);
    if (!rows.length) return [p.jsx("p", { className: "sb-empty", children: x("Start a focus session from a task to see it here.") })];''',
         'zfix_focus: most focused tasks')

    # One streak everywhere: the one Rewards counts (workdays, shields, days off).
    hook('''    const game = prodiGameState(s);
    return [p.jsx("span", { className: "sb-big tabular"''', '''    const game = prodiRwStreak9(s);
    return [p.jsx("span", { className: "sb-big tabular"''', 'zfix_focus: streak card')
    hook('''      streak = prodiGameState(documentState).streak;
    } catch {}
    return p.jsxs("span", { className: "notch-ear-row"''', '''      streak = prodiRwStreak9(documentState).streak;
    } catch {}
    return p.jsxs("span", { className: "notch-ear-row"''', 'zfix_focus: notch streak')
    hook('''streak_days: prodiGameState(documentState).streak, peak_hour''', '''streak_days: prodiRwStreak9(documentState).streak, peak_hour''', 'zfix_focus: get_stats streak')
    hook('''      streak_days: game.streak,
''', '''      streak_days: prodiRwStreak9(documentState).streak,
''', 'zfix_focus: agenda streak')
    hook('''  const state = prodiGameState(documentState);
  if (!state.atRisk || state.streak < 2) return;
  const game = prodiGameRaw(settings);
  if (game.remindedDay === state.today) return;
  Gt("game", { ...game, remindedDay: state.today });''', '''  const state = prodiRwStreak9(documentState), today = ve();
  if (state.today || state.streak < 2 || !prodiRwIsWork9(settings, today)) return;
  const game = prodiGameRaw(settings);
  if (game.remindedDay === today) return;
  Gt("game", { ...game, remindedDay: today });''', 'zfix_focus: streak reminder')

    # A task finished (or gone) during its session is not the target of the next one.
    hook('''o={finished:i,next:"focus",autoStart:u.autoStartFocus};a.status="idle",''',
         '''o={finished:i,next:"focus",autoStart:u.autoStartFocus};fxDropDone(r);a.status="idle",''', 'zfix_focus: finished task leaves the timer')
    return s
