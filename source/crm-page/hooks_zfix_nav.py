"""Back and forward (swipe, title bar arrows, Command [ and ]) treat Settings as a place of its own.

Settings is a window over the page, so the history, which held only the page and Spark, had no stop for it. The history also notices a
new place at once, instead of up to a second later."""


def apply(s, hook_fn):
    def hook(old, new, name):
        nonlocal s
        if new in s:
            return
        count = s.count(old)
        assert count == 1, ('hook', name, count)
        s = s.replace(old, new)
        print('hooked', name)

    hook('''  return { route: Vr().route, spark };
}''',
         '''  return { route: Vr().route, spark, settings: Vr().dialog === "settings" };
}''', 'history knows settings')
    hook('''  prodiPoll31(() => {
    try {
      const here = prodiNavHere31();
      const key = prodiNavKey29(here);''',
         '''  prodiPoll31(() => prodiNavSample29(), 1000);
  prodiNavSample29 = () => {
    try {
      // A step changes the page a moment later: until then the place on screen is still the one it left.
      if (Date.now() - (prodiNav29.moved || 0) < 400) return;
      const here = prodiNavHere31();
      const key = prodiNavKey29(here);''', 'history sample')
    hook('''      prodiNav29.index = prodiNav29.stack.length - 1;
      prodiNav29.listeners.forEach((f) => f());
    } catch {}
  }, 1000);''',
         '''      prodiNav29.index = prodiNav29.stack.length - 1;
      prodiNav29.listeners.forEach((f) => f());
    } catch {}
  };
  // Every change of place counts, even one you leave within the second. The short wait lets a change made in two steps settle.
  let soon = 0;
  Us.subscribe(() => { window.clearTimeout(soon); soon = window.setTimeout(prodiNavSample29, 50); });''', 'history sample end')
    hook('''function prodiNavHere31() {
  let spark = !1;''',
         '''let prodiNavSample29 = () => {};
function prodiNavHere31() {
  let spark = !1;''', 'history sample name')
    hook('''  const next = prodiNav29.index + step;
  if (next < 0''',
         '''  prodiNavSample29();
  const next = prodiNav29.index + step;
  if (next < 0''', 'history sample on step')
    hook('''  prodiNav29.index = next;
  if (document.querySelector(".settings-window")) gt();''',
         '''  prodiNav29.index = next;
  prodiNav29.moved = Date.now();
  const settings = !!(entry && entry.settings);
  if (!settings && Vr().dialog === "settings") gt();''', 'history leaves settings')
    hook('''  if (route) cn(route);
  // cn closes Spark''',
         '''  // cn closes Settings, so a stop with Settings open sets both in one step.
  if (settings) xe({ route: route || Vr().route, selectedTaskId: null, drawerOpen: !1, confirm: null, dialog: "settings", settingsTab: Vr().settingsTab || "General" });
  else if (route) cn(route);
  // cn closes Spark''', 'history opens settings')
    return s
