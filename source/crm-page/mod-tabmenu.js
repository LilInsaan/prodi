// ---------------------------------------------------------------------------------------------- Right-click menu on the title-bar tabs
// New tab, Duplicate tab, Close tab, Close other tabs, Close tabs to the right: the usual browser set. One small floating menu that closes on
// Escape, outside click, scroll or blur, and moves with the arrow keys.
function prodiMenuShow(event, items) {
  event.preventDefault();
  document.querySelectorAll(".prodi-ctx").forEach((el) => el.remove());
  const menu = document.createElement("div");
  menu.className = "context-menu prodi-ctx";
  menu.setAttribute("role", "menu");
  const close = () => { menu.remove(); document.removeEventListener("mousedown", away, !0); document.removeEventListener("keydown", key, !0); window.removeEventListener("blur", close); window.removeEventListener("resize", close); document.removeEventListener("scroll", close, !0); };
  const away = (e) => { if (!menu.contains(e.target)) close(); };
  const buttons = items.map((item) => {
    if (item === "-") { const hr = document.createElement("div"); hr.className = "prodi-ctx-sep"; hr.setAttribute("role", "separator"); menu.append(hr); return null; }
    const b = document.createElement("button");
    b.type = "button"; b.setAttribute("role", "menuitem"); b.textContent = item.label; b.disabled = !!item.disabled;
    b.addEventListener("click", () => { close(); item.run(); });
    menu.append(b);
    return b;
  }).filter(Boolean);
  const key = (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    const live = buttons.filter((b) => !b.disabled), at = live.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); (live[at + 1] || live[0]).focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); (live[at - 1] || live[live.length - 1]).focus(); }
    else if (e.key === "Home") { e.preventDefault(); live[0].focus(); }
    else if (e.key === "End") { e.preventDefault(); live[live.length - 1].focus(); }
  };
  document.body.append(menu);
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(event.clientX, window.innerWidth - w - 8)) + "px";
  menu.style.top = Math.max(8, Math.min(event.clientY, window.innerHeight - h - 8)) + "px";
  document.addEventListener("mousedown", away, !0); document.addEventListener("keydown", key, !0); window.addEventListener("blur", close); window.addEventListener("resize", close); document.addEventListener("scroll", close, !0);
  const first = buttons.find((b) => !b.disabled); if (first) first.focus();
}
function prodiTabMenu31(event, tab) {
  const tabs = prodiTabs31State.tabs, i = tabs.findIndex((t) => t.id === tab.id);
  prodiMenuShow(event, [
    { label: x("New tab"), run: prodiTabNew31 },
    { label: x("Duplicate tab"), run: () => { const copy = { ...JSON.parse(JSON.stringify(tab)), id: hi() }; tabs.splice(i + 1, 0, copy); if (tabs.length > 12) tabs.shift(); prodiTabGo31(copy); } },
    "-",
    { label: x("Close tab"), disabled: tabs.length < 2, run: () => prodiTabClose31(tab.id) },
    { label: x("Close other tabs"), disabled: tabs.length < 2, run: () => { prodiTabs31State.tabs = [tab]; if (prodiTabs31State.active !== tab.id) prodiTabGo31(tab); else prodiTabsSave31(); } },
    { label: x("Close tabs to the right"), disabled: i >= tabs.length - 1, run: () => { const keep = tabs.slice(0, i + 1); prodiTabs31State.tabs = keep; if (!keep.some((t) => t.id === prodiTabs31State.active)) prodiTabGo31(tab); else prodiTabsSave31(); } },
  ]);
}
