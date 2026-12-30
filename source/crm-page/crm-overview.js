// ================================================================================================ CRM Overview
// A picture of the business: money in motion (KPIs, funnel, revenue, forecast), the people (lifecycle, where you met them, who
// they are), and what needs you today. Charts are drawn here in SVG and CSS from the CRM's own numbers; every chart has its
// numbers beside it, so no meaning rests on color alone.

function prodiCrmShort(value, currency) {
  try { return prodiCrmFormatMoney(value, currency, !0); } catch { return String(Math.round(Number(value) || 0)); }
}
function prodiCrmArcPath(cx, cy, r, from, to) {
  const a0 = (from - 0.25) * 2 * Math.PI, a1 = (to - 0.25) * 2 * Math.PI;
  const large = to - from > 0.5 ? 1 : 0;
  return "M" + (cx + r * Math.cos(a0)) + " " + (cy + r * Math.sin(a0)) + " A" + r + " " + r + " 0 " + large + " 1 " + (cx + r * Math.cos(a1)) + " " + (cy + r * Math.sin(a1));
}
// A ring split into labelled parts, with the total in the middle.
function prodiCrmDonut({ parts, size, center, sub }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const box = size || 132, r = box / 2 - 11;
  let at = 0;
  return prodiCrmH("svg", { className: "crm-donut", width: box, height: box, viewBox: "0 0 " + box + " " + box, role: "img", "aria-label": parts.map((part) => part.label + " " + part.value).join(prodiCrmSep()) },
    prodiCrmH("circle", { cx: box / 2, cy: box / 2, r, fill: "none", stroke: "var(--fill-soft)", strokeWidth: 14 }),
    total ? parts.filter((part) => part.value > 0).map((part) => { const from = at; at += part.value / total; return prodiCrmH("path", { key: part.label, d: prodiCrmArcPath(box / 2, box / 2, r, from, Math.min(at, from + 0.9999)), fill: "none", stroke: part.hue < 0 ? "var(--muted)" : "hsl(" + part.hue + " 46% 52%)", strokeWidth: 14, strokeLinecap: "butt" }, prodiCrmH("title", null, part.label + ": " + part.value)); }) : null,
    prodiCrmH("text", { x: box / 2, y: box / 2 + (sub ? -2 : 6), textAnchor: "middle", className: "crm-donut-n" }, center),
    sub ? prodiCrmH("text", { x: box / 2, y: box / 2 + 15, textAnchor: "middle", className: "crm-donut-s" }, sub) : null);
}
// One row per part: dot, name, a bar, the count and the share.
function prodiCrmShareList({ parts, total, empty }) {
  if (!parts.length) return prodiCrmH("p", { className: "crm-empty" }, empty);
  const widest = Math.max(1, ...parts.map((part) => part.value));
  return prodiCrmH("ul", { className: "crm-share" }, parts.map((part) => prodiCrmH("li", { key: part.label, className: "crm-share-row" },
    prodiCrmH("span", { className: "crm-share-name" }, prodiCrmH("i", { style: { background: part.hue < 0 ? "var(--muted)" : "hsl(" + part.hue + " 46% 52%)" }, "aria-hidden": "true" }), prodiCrmH("span", null, part.label)),
    prodiCrmH("span", { className: "crm-share-bar", "aria-hidden": "true" }, prodiCrmH("span", { style: { width: Math.max(4, (part.value / widest) * 100) + "%", background: part.hue < 0 ? "var(--muted)" : "hsl(" + part.hue + " 46% 52%)" } })),
    prodiCrmH("span", { className: "crm-share-n" }, String(part.value)),
    prodiCrmH("span", { className: "crm-share-pct" }, total ? Math.round((part.value / total) * 100) + "%" : ""))));
}
// Columns for a few periods: slim bars on light gridlines. With a second series (weighted), it is drawn inside the first.
function prodiCrmColumns({ items, currency, target, seriesB }) {
  const width = 360, height = 190, left = 4, bottom = 24, top = 20;
  const max = Math.max(1, target || 0, ...items.map((item) => Math.max(item.a, item.b || 0)));
  const band = (width - left * 2) / Math.max(1, items.length);
  const bar = Math.min(30, band * 0.42);
  const y = (value) => top + (height - top - bottom) * (1 - value / max);
  return prodiCrmH("svg", { className: "crm-column-chart", viewBox: "0 0 " + width + " " + height, role: "img", "aria-label": items.map((item) => item.label + " " + prodiCrmShort(item.a, currency)).join(prodiCrmSep()) },
    [0.5, 1].map((share) => prodiCrmH("line", { key: share, x1: left, x2: width - left, y1: y(max * share), y2: y(max * share), stroke: "var(--ui-line)", strokeWidth: 1, strokeDasharray: "2 4" })),
    prodiCrmH("line", { x1: left, x2: width - left, y1: y(0), y2: y(0), stroke: "var(--ui-line-strong)", strokeWidth: 1 }),
    target ? prodiCrmH("g", null, prodiCrmH("line", { x1: left, x2: width - left, y1: y(target), y2: y(target), stroke: "var(--ink)", strokeWidth: 1, strokeDasharray: "4 4" }), prodiCrmH("text", { x: width - left, y: y(target) - 6, textAnchor: "end", className: "crm-chart-note" }, x("Target") + " " + prodiCrmShort(target, currency))) : null,
    items.map((item) => {
      const index = items.indexOf(item);
      const cx = left + band * index + band / 2;
      const two = item.b !== void 0;
      return prodiCrmH("g", { key: item.label },
        prodiCrmH("rect", { x: cx - bar / 2, y: y(item.a), width: bar, height: Math.max(item.a ? 3 : 0, y(0) - y(item.a)), rx: 5, fill: two ? "var(--accent-tint)" : "var(--accent)" }, prodiCrmH("title", null, item.label + ": " + prodiCrmShort(item.a, currency))),
        two && item.b ? prodiCrmH("rect", { x: cx - bar / 2, y: y(item.b), width: bar, height: Math.max(3, y(0) - y(item.b)), rx: 5, fill: "var(--accent)" }, prodiCrmH("title", null, item.label + " " + (seriesB || "") + ": " + prodiCrmShort(item.b, currency))) : null,
        item.a ? prodiCrmH("text", { x: cx, y: y(item.a) - 7, textAnchor: "middle", className: "crm-chart-val" }, prodiCrmShort(item.a, currency)) : null,
        prodiCrmH("text", { x: cx, y: height - 7, textAnchor: "middle", className: "crm-chart-axis" }, item.label));
    }));
}
// One bar split by share, then a legend with the counts: how the people are spread, read at a glance.
function prodiCrmStack({ parts, total }) {
  const sum = total || parts.reduce((all, part) => all + part.value, 0) || 1;
  const tone = (part) => (part.hue < 0 ? "var(--muted)" : "hsl(" + part.hue + " 46% 52%)");
  return prodiCrmH("div", { className: "crm-stack" },
    prodiCrmH("div", { className: "crm-stack-bar", role: "img", "aria-label": parts.map((part) => part.label + " " + part.value).join(prodiCrmSep()) },
      parts.filter((part) => part.value > 0).map((part) => prodiCrmH("span", { key: part.label, style: { flexGrow: part.value, background: tone(part) }, title: part.label + ": " + part.value }))),
    prodiCrmH("ul", { className: "crm-stack-legend" }, parts.map((part) => prodiCrmH("li", { key: part.label },
      prodiCrmH("i", { style: { background: tone(part) }, "aria-hidden": "true" }),
      prodiCrmH("span", { className: "crm-stack-name" }, part.label),
      prodiCrmH("span", { className: "crm-stack-n" }, String(part.value)),
      prodiCrmH("span", { className: "crm-stack-pct" }, Math.round((part.value / sum) * 100) + "%")))));
}
function prodiCrmSpark({ values }) {
  const w = 120, h = 36;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (w - 4) / (values.length - 1) : 0;
  const points = values.map((value, index) => [2 + index * step, h - 3 - (h - 8) * (value / max)]);
  const line = points.map((point) => point.join(",")).join(" ");
  return prodiCrmH("svg", { className: "crm-spark", width: "100%", height: h, viewBox: "0 0 " + w + " " + h, preserveAspectRatio: "none", "aria-hidden": "true" },
    prodiCrmH("polygon", { points: "2," + (h - 1) + " " + line + " " + (w - 2) + "," + (h - 1), fill: "var(--accent)", opacity: 0.1 }),
    prodiCrmH("polyline", { points: line, fill: "none", stroke: "var(--accent)", strokeWidth: 2, vectorEffect: "non-scaling-stroke", strokeLinejoin: "round", strokeLinecap: "round" }));
}
function prodiCrmRing({ share, size, label }) {
  const box = size || 64, r = box / 2 - 6;
  const value = Math.max(0, Math.min(1, share || 0));
  return prodiCrmH("svg", { className: "crm-ring", width: box, height: box, viewBox: "0 0 " + box + " " + box, role: "img", "aria-label": label },
    prodiCrmH("circle", { cx: box / 2, cy: box / 2, r, fill: "none", stroke: "var(--fill-soft)", strokeWidth: 8 }),
    value ? prodiCrmH("path", { d: prodiCrmArcPath(box / 2, box / 2, r, 0, Math.min(value, 0.9999)), fill: "none", stroke: "var(--accent)", strokeWidth: 8, strokeLinecap: "round" }) : null,
    prodiCrmH("text", { x: box / 2, y: box / 2 + 5, textAnchor: "middle", className: "crm-ring-n" }, Math.round(value * 100) + "%"));
}

function prodiCrmDealRow({ deal, hint, currency }) {
  return prodiCrmH("button", { type: "button", className: "crm-row crm-row-button", onClick: () => prodiCrmGo({ record: { type: "deal", id: deal.id } }) },
    prodiCrmH(prodiCrmAvatar, { name: deal.company_name || deal.name, shape: "square", size: 30 }),
    prodiCrmH("span", { className: "crm-row-main static" }, prodiCrmH("span", { className: "crm-row-title" }, deal.name), hint ? prodiCrmH("span", { className: "crm-row-hint" }, hint) : null),
    deal.amount ? prodiCrmH("span", { className: "crm-row-amount" }, prodiCrmMoney(deal.amount, deal.currency || currency)) : null);
}
function prodiCrmPanel({ title, hint, children, wide, action }) {
  return prodiCrmH("section", { className: "crm-panel" + (wide ? " wide" : "") },
    prodiCrmH("header", { className: "crm-panel-head" }, prodiCrmH("div", null, prodiCrmH("h2", null, title), hint ? prodiCrmH("p", null, hint) : null), action || null),
    children);
}
function prodiCrmKpi({ label, value, note, visual, spark, none }) {
  return prodiCrmH("div", { className: "crm-kpi" + (none ? " none" : "") },
    prodiCrmH("div", { className: "crm-kpi-top" },
      prodiCrmH("div", { className: "crm-kpi-text" }, prodiCrmH("span", { className: "crm-kpi-label" }, label), prodiCrmH("span", { className: "crm-kpi-value" }, value), note ? prodiCrmH("span", { className: "crm-kpi-note" }, note) : null),
      visual ? prodiCrmH("div", { className: "crm-kpi-visual" }, visual) : null),
    spark ? prodiCrmH("div", { className: "crm-kpi-spark" }, spark) : null);
}

function prodiCrmOverview() {
  const state = prodiCrmQuery("state", []);
  const documentState = et();
  const [who, setWho] = L.useState("everyone");
  const [pipelineId, setPipeline] = L.useState(null);
  const info = state.data;
  const many = info && info.users.length > 1;
  const scope = { pipeline_id: pipelineId || void 0, owner_id: many && who === "mine" ? "me" : void 0 };
  const board = prodiCrmQuery("dashboard", [scope], [pipelineId, who, many]);
  const cast = prodiCrmQuery("forecast", [scope], [pipelineId, who, many]);
  const d = board.data;
  const today = ve();
  const due = prodiCrmFollowUps(documentState, false).filter((task) => task.date && task.date <= today);
  if (!d) return board.error ? prodiCrmH("p", { className: "crm-error" }, board.error) : null;
  const currency = d.currency;
  const fieldOf = (object, key) => (info ? info.fields[object].find((field) => field.key === key) : null);
  const open = d.pipeline ? d.pipeline.stages.filter((stage) => stage.kind === "open") : [];
  const openTotal = Math.max(1, open.reduce((sum, stage) => sum + (Number(stage.amount) || 0), 0));
  const empty = !d.open.count && !d.recent.length && !due.length && !d.won_month.count && !d.people.total;
  const monthLabel = (key) => new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1, 12).toLocaleDateString(prodiCrmLocale(), { month: "short" });
  const trend = d.trend.map((item) => ({ label: monthLabel(item.month), a: item.amount, won: item.won, contacts: item.contacts }));
  const label = (field, key) => (key ? prodiCrmOption(field, key) : x("Not set"));
  const parts = (rows, field, hueOf) => rows.slice(0, 7).map((row) => ({ label: label(field, row.k), value: row.n, hue: row.k ? hueOf(row.k) : -1 }));
  const lifecycleParts = parts(d.people.lifecycle, fieldOf("contacts", "lifecycle_stage"), (key) => prodiCrmHue("lifecycle_stage", key));
  const sourceParts = parts(d.people.source.filter((row) => row.k), fieldOf("contacts", "source"), (key) => prodiCrmHash(key));
  const relationParts = parts(d.people.relationship.filter((row) => row.k), fieldOf("contacts", "relationship"), (key) => prodiCrmHue("relationship", key));
  const forecastMonths = cast.data ? cast.data.months.filter((month) => month.key !== "none").slice(0, 6).map((month) => ({ label: month.key === "overdue" ? x("Late") : monthLabel(month.key), a: month.amount, b: month.weighted })) : [];
  const noDate = cast.data ? (cast.data.months.find((month) => month.key === "none") || { count: 0 }).count : 0;
  const winParts = d.win_rate ? [{ label: x("Won"), value: d.win_rate.won, hue: 145 }, { label: x("Lost"), value: d.win_rate.lost, hue: 8 }] : [];
  return prodiCrmH("div", { className: "crm-overview" },
    many || (info && info.pipelines.length > 1) ? prodiCrmH("div", { className: "crm-tools" },
      many ? prodiCrmH(prodiCrmSegments, { value: who, onChange: setWho, label: x("Show"), options: [{ value: "everyone", label: x("Everyone") }, { value: "mine", label: x("Mine") }] }) : null,
      info && info.pipelines.length > 1 ? prodiCrmH(prodiCrmPick, { value: pipelineId || info.pipelines[0].id, onChange: setPipeline, label: x("Pipeline"), options: info.pipelines.map((item) => ({ value: item.id, label: item.name })) }) : null) : null,
    empty ? prodiCrmH("p", { className: "crm-empty" }, x("Nothing to show yet. Add a contact and a deal and this page tells you what needs you each day.")) : null,

    prodiCrmH("div", { className: "crm-kpis" },
      prodiCrmKpi({ label: x("Open pipeline"), value: prodiCrmShort(d.open.amount, currency), note: prodiCrmCount(d.open.count, "1 open deal", "{count} open deals") + (d.open.weighted ? ", " + prodiCrmShort(d.open.weighted, currency) + " " + x("weighted") : ""), spark: trend.some((item) => item.a) ? prodiCrmSpark({ values: trend.map((item) => item.a) }) : null }),
      prodiCrmKpi({ label: x("Won this month"), value: prodiCrmShort(d.won_month.amount, currency), note: d.quota ? x("of {target} target", { target: prodiCrmShort(d.quota, currency) }) : prodiCrmCount(d.won_month.count, "1 deal", "{count} deals"), visual: d.quota ? prodiCrmH(prodiCrmRing, { share: d.won_month.amount / d.quota, label: x("Won this month against the target") }) : null }),
      prodiCrmKpi({ label: x("Win rate, last 90 days"), value: d.win_rate ? prodiCrmPercent(d.win_rate.rate) : x("None yet"), none: !d.win_rate, note: d.win_rate ? x("{won} won, {lost} lost", { won: d.win_rate.won, lost: d.win_rate.lost }) : x("No closed deals yet"), spark: winParts.length ? prodiCrmH("div", { className: "crm-stack-bar small" }, winParts.filter((part) => part.value).map((part) => prodiCrmH("span", { key: part.label, style: { flexGrow: part.value, background: "hsl(" + part.hue + " 46% 52%)" } }))) : null }),
      prodiCrmKpi({ label: x("New contacts"), value: String(d.new_contacts), note: x("this week") + (d.cycle_days !== null ? ", " + x("{count} days to win", { count: d.cycle_days }) : ""), spark: trend.filter((item) => item.contacts).length > 1 ? prodiCrmSpark({ values: trend.map((item) => item.contacts) }) : null })),

    prodiCrmH("div", { className: "crm-grid" },
      open.length && d.open.count ? prodiCrmPanel({ wide: !0, title: x("Pipeline by stage"), hint: x("Each bar is the stage's share of your open deal value. The small % is the chance to win there."), action: prodiCrmH("span", { className: "crm-funnel-total" }, prodiCrmShort(d.open.amount, currency) + " " + x("open") + (d.open.weighted ? ", " + prodiCrmShort(d.open.weighted, currency) + " " + x("weighted") : "")), children:
        prodiCrmH("div", { className: "crm-funnel" }, open.map((stage) => prodiCrmH("button", { key: stage.id, type: "button", className: "crm-funnel-row" + (stage.amount ? "" : " zero"), title: stage.name + ": " + prodiCrmShort(stage.amount, currency), onClick: () => prodiCrmGo({ tab: "deals", dealMode: "board" }) },
          prodiCrmH("span", { className: "crm-funnel-name" }, prodiCrmH("span", null, x(stage.name)), prodiCrmH("small", { title: x("Chance to win at this stage") }, stage.probability + "%")),
          prodiCrmH("span", { className: "crm-funnel-track", "aria-hidden": "true" }, stage.amount ? prodiCrmH("span", { className: "crm-funnel-fill", style: { width: Math.max(1.5, (stage.amount / openTotal) * 100) + "%" } }) : null),
          prodiCrmH("span", { className: "crm-funnel-amount" }, stage.amount ? prodiCrmShort(stage.amount, currency) : "0"),
          prodiCrmH("span", { className: "crm-funnel-share" }, Math.round((stage.amount / openTotal) * 100) + "%"),
          prodiCrmH("span", { className: "crm-funnel-n" }, prodiCrmCount(stage.deal_count, "1 deal", "{count} deals"))))) }) : null,
      d.trend.some((item) => item.amount) || d.quota ? prodiCrmPanel({ title: x("Revenue won"), hint: x("Last six months"), children: prodiCrmH(prodiCrmColumns, { items: trend, currency, target: d.quota || 0 }) }) : null,
      forecastMonths.length ? prodiCrmPanel({ title: x("Forecast"), hint: x("Open deals by close month"), action: noDate ? prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => prodiCrmGo({ tab: "deals", dealMode: "forecast" }) }, noDate === 1 ? x("1 deal has no close date") : x("{count} deals have no close date", { count: noDate })) : null, children: prodiCrmH("div", null, prodiCrmH(prodiCrmColumns, { items: forecastMonths, currency, seriesB: x("weighted") }), prodiCrmH("div", { className: "crm-legend" }, prodiCrmH("span", null, prodiCrmH("i", { style: { background: "var(--accent-tint)" } }), x("Amount")), prodiCrmH("span", null, prodiCrmH("i", { style: { background: "var(--accent)" } }), x("Weighted by chance")))) }) : null,
      d.people.total ? prodiCrmPanel({ title: x("People by lifecycle"), hint: prodiCrmCount(d.people.total, "1 contact", "{count} contacts"), children: prodiCrmH(prodiCrmStack, { parts: lifecycleParts, total: d.people.total }) }) : null,
      sourceParts.length ? prodiCrmPanel({ title: x("Where you met them"), hint: x("Contacts by where you met"), children: prodiCrmH(prodiCrmStack, { parts: sourceParts }) }) : null,
      relationParts.length ? prodiCrmPanel({ title: x("Who they are"), hint: x("Contacts by relationship"), children: prodiCrmH(prodiCrmStack, { parts: relationParts }) }) : null,
      due.length ? prodiCrmPanel({ title: x("Follow-ups due"), children: prodiCrmH("div", { className: "crm-list" }, due.slice(0, 5).map((task) => prodiCrmH(prodiCrmTaskRow, { key: task.id, task, showRecord: !0 }))), action: due.length > 5 ? prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => prodiCrmGo({ tab: "follow-ups" }) }, x("All follow-ups")) : null }) : null,
      d.stale.total ? prodiCrmPanel({ title: x("Deals gone quiet"), hint: x("No activity or stage change for {count} days.", { count: d.stale_days }), action: d.stale.total > d.stale.deals.length ? prodiCrmH("button", { type: "button", className: "crm-text-button", onClick: () => prodiCrmGo({ tab: "deals", dealMode: "table", viewId: "quiet" }) }, x("See all {count}", { count: d.stale.total })) : null, children: prodiCrmH("div", { className: "crm-list" }, d.stale.deals.slice(0, 4).map((deal) => prodiCrmH(prodiCrmDealRow, { key: deal.id, deal, currency, hint: [deal.stage_name, x("quiet for {count} days", { count: prodiCrmAgo(deal.last_touch) })].filter(Boolean).join(prodiCrmSep()) }))) }) : null,
      d.closing.total ? prodiCrmPanel({ title: x("Closing this month or late"), hint: d.closing.total === 1 ? x("1 deal, {amount}", { amount: prodiCrmMoney(d.closing.amount, currency) }) : x("{count} deals, {amount}", { count: d.closing.total, amount: prodiCrmMoney(d.closing.amount, currency) }), children: prodiCrmH("div", { className: "crm-list" }, d.closing.deals.slice(0, 4).map((deal) => prodiCrmH(prodiCrmDealRow, { key: deal.id, deal, currency, hint: [prodiCrmDay(deal.close_date), deal.stage_name].filter(Boolean).join(prodiCrmSep()) }))) }) : null,
      d.recent.length ? prodiCrmPanel({ wide: !0, title: x("Recent activity"), children: prodiCrmH("div", { className: "crm-list" }, d.recent.slice(0, 6).map((item) => prodiCrmH("button", { key: item.id, type: "button", className: "crm-row crm-row-button", disabled: !item.record, onClick: () => item.record && prodiCrmGo({ record: { type: item.record.type, id: item.record.id } }) },
        prodiCrmH(prodiCrmAvatar, { name: item.record ? item.record.name : "?", size: 30, shape: item.record && item.record.type === "company" ? "square" : "round" }),
        prodiCrmH("span", { className: "crm-row-main static" }, prodiCrmH("span", { className: "crm-row-title" }, item.subject || (item.body || "").split("\n")[0] || x("Note")), prodiCrmH("span", { className: "crm-row-hint" }, [item.record && item.record.name, prodiCrmSource({ source: item.source, owner_name: item.owner_name })].filter(Boolean).join(prodiCrmSep()))),
        prodiCrmH("span", { className: "crm-event-icon" }, prodiCrmIcon(item.type, 14)),
        prodiCrmH("span", { className: "crm-row-date" }, prodiCrmWhen(item.at))))) }) : null));
}
