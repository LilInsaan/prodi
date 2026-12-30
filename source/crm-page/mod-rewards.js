// Rewards economy, one engine. See patches/rewards/README-economy.txt for the formulas.
// Every points amount in the code is written in base points (a task is 3 to 6) and read through ONE number, the unit U = 40.
// U is the same for everyone and never grows: the old wealth tiers (U times 10 for every 21.5 times more lifetime) made a gift worth
// trillions once a balance was large, so nothing held its value. With a fixed U a task pays 120 to 240, the daily target is about
// 1,200, a day's pay is capped at three times the target, and a heavy year of work adds up to well under a million points.
// Tickets stay counted in ones; a ticket is always worth 7 * U = 280 points.
const prodiK33 = 40;
// Existing data was inflated once (econ34, times 1000) and then grew through the tiers. It is rebased once, lazily, the first time
// it is read (flag econ35): every amount is divided by the unit it was earned in and multiplied by the new U. The unit of each day is
// read from that day's stored target (20 to 100 units), so old days and old history lines keep their real size; amounts with no day
// (balance, ticket progress, wagers) use the unit of the balance as it stood. Lifetime is rebuilt from what was earned and held, so a
// one-time grant does not set the level for good.
const prodiOldTier35 = (w) => (w >= 2e7 ? Math.max(0, Math.min(15, Math.floor(0.75 * Math.log10(w / 2e7)) + 1)) : 0);
function prodiRebase35(rw) {
  const unitOf = (tier) => 1000 * Math.pow(10, tier);
  const now = prodiOldTier35(Math.max(Number(rw.balance) || 0, Number(rw.lifetime) || 0));
  const dayTier = {};
  for (const [key, day] of Object.entries(rw.days || {})) {
    if (!day || typeof day !== "object") continue;
    const ref = day.target > 0 ? day.target / 20 : day.points > 0 ? day.points / 30 : 0;
    if (ref > 0) dayTier[key] = Math.max(0, Math.min(15, Math.round(Math.log10(ref / 1000))));
  }
  const keys = Object.keys(dayTier).sort();
  const tierAt = (at) => {
    const key = typeof at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : ve(new Date(at || Date.now()));
    if (dayTier[key] !== void 0) return dayTier[key];
    let found = null;
    for (const k of keys) if (k <= key) found = dayTier[k];
    return found === null ? (keys.length && key < keys[0] ? 0 : now) : found;
  };
  const conv = (v, tier) => (typeof v === "number" && isFinite(v) ? Math.round((v / unitOf(tier)) * prodiK33) : v);
  const days = {};
  for (const [key, day] of Object.entries(rw.days || {})) {
    if (!day || typeof day !== "object") { days[key] = day; continue; }
    const t = dayTier[key] !== void 0 ? dayTier[key] : tierAt(key);
    days[key] = { ...day, points: conv(day.points || 0, t), target: day.target ? conv(day.target, t) : day.target };
  }
  const log = (rw.log || []).map((e) => (e && typeof e.amount === "number" ? { ...e, amount: conv(e.amount, tierAt(e.at)) } : e));
  const gameLog = (Array.isArray(rw.gameLog) ? rw.gameLog : []).map((e) => {
    if (!e || typeof e !== "object") return e;
    const t = tierAt(e.at);
    const out = { ...e };
    if (e.prize && e.prize.kind === "points") out.prize = { ...e.prize, amount: conv(e.prize.amount, t) };
    if (typeof e.bet === "number" && e.bet > 1000) out.bet = conv(e.bet, t);
    return out;
  });
  const reveals = (rw.reveals || []).map((v) => (v && v.contents && typeof v.contents.amount === "number" && v.contents.kind === "points" ? { ...v, contents: { ...v.contents, amount: Math.max(1, conv(v.contents.amount, tierAt(v.at))) } } : v));
  const mastery = {};
  for (const [game, xp] of Object.entries(rw.mastery && typeof rw.mastery === "object" ? rw.mastery : {})) mastery[game] = xp > 1e5 ? Math.max(0, conv(xp, now)) : xp;
  const balance = Math.max(0, conv(Number(rw.balance) || 0, now));
  const earned = Object.values(days).reduce((a, d) => a + (d && typeof d === "object" ? d.points || 0 : 0), 0);
  const wins = [...log.filter((e) => e && e.amount > 0).map((e) => e.amount), ...gameLog.filter((e) => e && e.prize && e.prize.kind === "points").map((e) => e.prize.amount)];
  const lastLoss = rw.lastLoss && typeof rw.lastLoss.amount === "number" ? { ...rw.lastLoss, amount: conv(rw.lastLoss.amount, tierAt(rw.lastLoss.day || rw.lastLoss.at)) } : rw.lastLoss;
  return { ...rw, econ35: 1, balance, lifetime: Math.max(balance, earned), ticketProgress: Math.max(0, conv(Math.floor(rw.ticketProgress || 0), now)) % (7 * prodiK33), manualTarget: rw.manualTarget > 0 ? Math.max(10 * prodiK33, Math.min(300 * prodiK33, conv(rw.manualTarget, now))) : 0, days, log, gameLog, reveals, mastery, lastLoss, biggest: wins.length ? Math.max(...wins) : 0 };
}
let prodiRebaseSaved35 = !1;
{
  const read = prodiRw9;
  prodiRw9 = function (settings) {
    const rw = read(settings);
    if (rw.econ35) return rw;
    // The rebased state is written back once, so the conversion does not run on every read.
    if (!prodiRebaseSaved35) { prodiRebaseSaved35 = !0; window.setTimeout(() => { try { prodiRwSet9((s) => s); } catch {} }, 0); }
    // A profile that never had points (a new one) only needs the flag.
    if (!rw.econ34 && !(rw.balance || rw.lifetime)) return { ...rw, econ34: 1, econ35: 1 };
    if (rw.econ34) return prodiRebase35(rw);
    // Older still (before econ34): amounts were in base points, a unit of 1, which is the tier 0 unit of 1000 divided by 1000.
    const k = 1000, days = {};
    for (const [key, day] of Object.entries(rw.days || {})) days[key] = day && typeof day === "object" ? { ...day, points: (day.points || 0) * k, target: day.target ? day.target * k : day.target } : day;
    return prodiRebase35({ ...rw, econ34: 1, balance: (rw.balance || 0) * k, lifetime: (rw.lifetime || 0) * k, ticketProgress: (rw.ticketProgress || 0) * k, manualTarget: (rw.manualTarget || 0) * k, days, log: (rw.log || []).map((e) => (e && typeof e.amount === "number" ? { ...e, amount: e.amount * k } : e)), reveals: (rw.reveals || []).map((v) => (v && v.contents && typeof v.contents.amount === "number" ? { ...v, contents: { ...v.contents, amount: v.contents.amount * k } } : v)) });
  };
}
// The Records line "Points earned" counts points in units of U.
{
  const lines = prodiRecordLines32;
  prodiRecordLines32 = function (documentState, rw) {
    return lines(documentState, rw).map((l) => (l.id === "lifetime" ? { ...l, tiers: l.tiers.map((t) => t * prodiK33) } : l));
  };
}
// The unit. It takes the Rewards state for the callers that pass one; the unit no longer depends on it.
function prodiMult33() { return prodiK33; }
const prodiTicketPrice33 = () => 7 * prodiMult33();
const prodiTicketStock33 = 10;

// Short numbers: 999.6T rolls to 1Q, never "1000T". Units K M B T Q Qi Sx.
prodiShort32 = function (n) {
  n = Math.floor(Math.abs(Number(n)) || 0);
  if (n < 1e4) return String(n);
  const units = [[1e21, "Sx"], [1e18, "Qi"], [1e15, "Q"], [1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (let i = 0; i < units.length; i++) {
    if (n >= units[i][0]) {
      let v = n / units[i][0];
      let r = v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
      if (r >= 1000 && i > 0) { v = n / units[i - 1][0]; r = v >= 100 ? Math.round(v) : Math.round(v * 10) / 10; return r + units[i - 1][1]; }
      return r + units[i][1];
    }
  }
  return String(n);
};
// Any big number handed to a points sentence reads short, not only {count}.
prodiShortArgs = function (o, e) {
  if (!e || typeof o !== "string" || !/\bpt\b|point|punto|puan|نقط|نقاط/i.test(o)) return e;
  let out = null;
  for (const k of Object.keys(e)) if (typeof e[k] === "number" && Math.abs(e[k]) >= 1e4) { out = out || { ...e }; out[k] = prodiShort32(e[k]); }
  return out || e;
};

// Levels in closed form (the old loop ran 14 million turns at 1e15 and froze the page).
prodiRwLevel9 = function (lifetime) {
  lifetime = Math.max(0, Number(lifetime) || 0) / prodiK33;
  let L = Math.max(0, Math.floor((-1 + Math.sqrt(1 + 0.8 * lifetime)) / 2));
  while (L > 0 && 5 * L * (L + 1) > lifetime) L -= 1;
  while (5 * (L + 1) * (L + 2) <= lifetime && L < 1e12) L += 1;
  const level = L + 1;
  const floor = 5 * (level - 1) * level, ceiling = 5 * level * (level + 1);
  const rank = prodiRwRanks9[Math.min(prodiRwRanks9.length - 1, Math.floor((level - 1) / 3))];
  return { level, rank, progress: Math.max(0, Math.min(1, (lifetime - floor) / (ceiling - floor))), toNext: Math.max(0, ceiling - lifetime) * prodiK33 };
};

// The daily target: 20 to 100 units, default 30 (about 1,200 points).
prodiRwTarget9 = function (rw, today) {
  const M = prodiMult33(rw);
  const fit = (v) => Math.max(20 * M, Math.min(100 * M, Math.round(v / (5 * M)) * 5 * M));
  if (rw.manualTarget > 0) return Math.max(10 * M, Math.min(300 * M, Math.round(rw.manualTarget / (5 * M)) * 5 * M));
  const recent = Object.keys(rw.days).filter((k) => k < today && rw.days[k] && rw.days[k].points > 0).sort().reverse().slice(0, 14).map((k) => rw.days[k].points);
  if (recent.length >= 3) return fit(prodiRwMedian9(recent));
  try {
    const doc = It();
    const perDay = {};
    for (const t of doc.tasks) if (t.done && t.doneAt) { const d = ve(new Date(t.doneAt)); if (d < today && d >= Be(today, -14)) perDay[d] = (perDay[d] || 0) + 4 * M; }
    for (const s of doc.sessions) if (s.kind === "focus" && s.complete && !s.manual && (s.minutes || 0) >= 15) { const d = ve(new Date(s.start)); if (d < today && d >= Be(today, -14)) perDay[d] = (perDay[d] || 0) + Math.round(Math.min(60, s.minutes) / 6) * M; }
    const vals = Object.values(perDay);
    if (vals.length >= 3) return fit(prodiRwMedian9(vals));
  } catch {}
  return 30 * M;
};

// Task lines scale with M.
{
  const plan = prodiRwTaskPlan9;
  prodiRwTaskPlan9 = function (task, documentState) {
    const out = plan(task, documentState);
    const M = prodiMult33();
    if (M > 1) out.lines = out.lines.map((l) => ({ ...l, n: l.n * M }));
    return out;
  };
}

// The one way points come in. Focus pay arrives in units (info.focus), task pay arrives already in points from the plan.
{
  const original = prodiRwAward9;
  prodiRwAward9 = function (amount, reason, extra) {
    const info = extra || {};
    if (info.focus) amount = amount * prodiMult33();
    const documentState = It();
    if (documentState.settings.rewardsEnabled === !1) return null;
    const today = ve();
    const result = { amount, reason, taskId: info.taskId || null, reveals: [], won: !1, levelUp: null, capped: !1 };
    prodiRwSet9((rw) => {
      const M = prodiMult33(rw);
      const day = prodiRwToday9(rw, today);
      if (day.enough) { result.capped = !0; result.amount = 0; return rw; }
      const before = prodiRwLevel9(rw.lifetime);
      const points = day.points + amount;
      const reveals = [...rw.reveals];
      let pity = rw.pity || 0, bonus = 0;
      const won = !day.won && points >= day.target;
      if (won) {
        bonus = 7 * M; result.won = !0;
        const reveal = prodiRwRoll9({ ...rw, pity });
        pity = reveal.tier === "rare" || reveal.tier === "exceptional" ? 0 : pity + 1;
        reveal.label = x("Day won");
        reveals.unshift(reveal);
        result.reveals.push(reveal);
      }
      const total = amount + bonus;
      const log = [...(bonus ? [{ at: Date.now(), amount: bonus, reason: "Day won" }] : []), { at: Date.now(), amount, reason }, ...rw.log].slice(0, 80);
      const recent = info.taskId ? [{ id: info.taskId, at: Date.now(), amount, day: today }, ...rw.recent.filter((r) => r && Date.now() - r.at < 900000)].slice(0, 40) : rw.recent;
      const oldDay = rw.days[today] && typeof rw.days[today] === "object" ? rw.days[today] : {};
      const next = { ...rw, balance: rw.balance + total, lifetime: rw.lifetime + total, reveals: reveals.slice(0, 60), pity, log, recent, days: { ...rw.days, [today]: { ...oldDay, points: points + bonus, checks: [points + bonus >= day.half, day.won || won], won: day.won || won, target: rw.manualTarget > 0 ? oldDay.target || 0 : day.target, focus: (oldDay.focus || 0) + (info.focus || 0) } } };
      // One ticket per 7 * M points of progress, and one for winning the day.
      const unit = 7 * M;
      const progress = Math.floor(rw.ticketProgress || 0) + total;
      const td = rw.ticketDay && rw.ticketDay.day === today ? rw.ticketDay.n : 0;
      const earned = Math.max(0, Math.floor(progress / unit) + (won ? 1 : 0));
      next.wonDays = (rw.wonDays || 0) + (won ? 1 : 0);
      next.golden = Math.floor(rw.golden || 0) + (won && ((rw.wonDays || 0) + 1) % 5 === 0 ? 1 : 0);
      next.tickets = Math.floor(rw.tickets || 0) + earned;
      next.ticketDay = { day: today, n: td + earned };
      next.ticketProgress = progress % unit;
      next.lastSeenAt = Math.max(rw.lastSeenAt || 0, Date.now());
      const after = prodiRwLevel9(next.lifetime);
      if (after.level > before.level) result.levelUp = after;
      return next;
    });
    prodiMomentShow9(result);
    return result;
  };
  void original;
}

// Getters: a table row keeps its base number and is read in points (base times U).
function prodiScaled33(obj, key, base) {
  Object.defineProperty(obj, key, { get: () => base * prodiMult33(), set: () => {}, enumerable: true, configurable: true });
}
for (const row of [...prodiWheel32, ...prodiPrizeTable32]) if (row.kind === "points") prodiScaled33(row, "amount", row.amount);
prodiScaled33(prodiDailyPay32, "points", prodiDailyPay32.points);
prodiScaled33(prodiWeeklyPay32, "points", prodiWeeklyPay32.points);
for (const perk of prodiRwPerks9) prodiScaled33(perk, "cost", perk.cost);
for (const album of prodiAlbums32) prodiScaled33(album.bonus, "points", album.bonus.points);
for (const key of Object.keys(prodiRarity32)) prodiScaled33(prodiRarity32[key], "dupe", prodiRarity32[key].dupe);
for (const key of Object.keys(prodiRwOdds9)) prodiScaled33(prodiRwOdds9[key], "points", prodiRwOdds9[key].points);
for (const t of prodiPackTypes32) if (t.cost && t.cost.points) prodiScaled33(t.cost, "points", t.cost.points);
// The Vault pack: 8 cards, a legendary guaranteed, 10,000 U (400,000 points, months of work). The long-term thing to save for.
prodiPackTypes32.push({ id: "vault", name: "Vault pack", cards: 8, cost: Object.defineProperty({}, "points", { get: () => 10000 * prodiMult33(), enumerable: true }), floor: "legendary" });
function prodiPackList33() { return prodiPackTypes32; }
function prodiSweepPay33() { return { points: 10 * prodiMult33(), tickets: 1 }; }
function prodiRecordPay33(i) { return 25 * (i + 1) * prodiMult33(); }

// Shield fallback and a fixed copy of the prize in the log.
prodiGamePay32 = function (prize, game) {
  const name = (prodiGames32.find((g) => g.id === game) || { name: "Game" }).name;
  prize = { ...prize };
  prodiRwSet9((rw) => {
    let p2 = prize;
    if (prize.kind === "shield" && (rw.shields || 0) >= 2) p2 = { kind: "points", amount: 13 * prodiMult33(rw) };
    const pts = p2.kind === "points" ? p2.amount : 0;
    const log = pts ? [{ at: Date.now(), amount: pts, reason: name }, ...rw.log].slice(0, 80) : rw.log;
    const gameLog = [{ at: Date.now(), game, prize: p2 }, ...(Array.isArray(rw.gameLog) ? rw.gameLog : [])].slice(0, 300);
    return { ...rw, balance: rw.balance + pts, lifetime: rw.lifetime + pts, tickets: Math.floor(rw.tickets || 0) + (p2.kind === "ticket" ? 1 : 0), shields: (rw.shields || 0) + (p2.kind === "shield" ? 1 : 0), log, gameLog };
  });
};

// A ticket costs 7 U points and cannot be stockpiled past 10.
function prodiBuyTicket33() {
  if (!prodiFair32()) { Ne(x(prodiFairNote32)); return !1; }
  let ok = !1;
  prodiRwSet9((s) => {
    const price = 7 * prodiMult33(s);
    if (Math.floor(s.tickets || 0) >= prodiTicketStock33 || s.balance < price) return s;
    ok = !0;
    const c = s.buyDay === ve() ? Math.floor(s.buyCount || 0) : 0;
    return { ...s, balance: s.balance - price, tickets: Math.floor(s.tickets || 0) + 1, buyDay: ve(), buyCount: c + 1, log: [{ at: Date.now(), amount: -price, reason: "Bought a ticket" }, ...s.log].slice(0, 80) };
  });
  try { prodiSfx32.coin(3); } catch {}
  return ok;
}
prodiBuyTicket32 = function () { return Math.floor(prodiRw9(It().settings).tickets || 0) >= 1 ? !1 : prodiBuyTicket33(); };

// Points games settle with a hot streak bonus of 2 percent (was 5, which beat the 3 percent house edge) and a ticket on a 5x win
// only in proportion to the bet (a full ticket chance at 100 ticket prices), so a 1 point bet cannot farm tickets.
prodiSettle32 = function (game, bet, multi) {
  let paid = 0;
  prodiRwSet9((rw) => {
    const won = multi > 1;
    const bonus = won && Math.floor(rw.origStreak || 0) >= 2 ? 1.02 : 1;
    paid = Math.floor(bet * multi * bonus);
    const best = { ...(rw.origBest && typeof rw.origBest === "object" ? rw.origBest : {}) };
    if (multi > (best[game] || 0)) best[game] = Math.round(multi * 100) / 100;
    const gameLog = [{ at: Date.now(), game: "orig:" + game, prize: paid ? { kind: "points", amount: paid } : { kind: "none" }, multi, bet }, ...(Array.isArray(rw.gameLog) ? rw.gameLog : [])].slice(0, 300);
    const lastLoss = multi <= 0 ? { at: Date.now(), day: ve(), amount: bet, game } : rw.lastLoss;
    const bonusTicket = multi >= 5 && Math.random() < Math.min(1, bet / (700 * prodiMult33(rw))) ? 1 : 0;
    if (bonusTicket) window.setTimeout(() => Ne(x("A {multi}x win: plus one ticket", { multi: multi.toFixed(2) })), 400);
    return { ...rw, tickets: Math.floor(rw.tickets || 0) + bonusTicket, lastLoss, balance: rw.balance + paid, origStreak: won ? Math.floor(rw.origStreak || 0) + 1 : 0, origBest: best, wins: Math.floor(rw.wins || 0) + (won ? 1 : 0), biggest: Math.max(Math.floor(rw.biggest || 0), paid - bet), origDay: { day: ve(), net: prodiOrigNet32(rw) + paid }, gameLog, log: paid ? [{ at: Date.now(), amount: paid, reason: prodiGameName32(game) + " " + multi.toFixed(2) + "×" }, ...rw.log].slice(0, 80) : rw.log };
  });
  try { prodiSfx32.result(multi); } catch {}
  return paid;
};

// Dice: a total of 8 or more pays the total, doubles add 4, double six pays 60 (all times M). Worth about 5.8 of a 7 ticket.
function prodiDiceAmount33(a, b) { return ((a + b >= 8 ? a + b : 0) + (a === b ? 4 : 0) + (a === 6 && b === 6 ? 44 : 0)) * prodiMult33(); }
function prodiDiceText33(done, faces) {
  const M = prodiMult33(), n = prodiNum32;
  if (!done) return x("8 or more pays the total. Doubles add {a}. Double six pays {b}.", { a: n(4 * M), b: n(60 * M) });
  if (faces[0] === faces[1]) return faces[0] === 6 ? x("Double six, {b}", { b: n(60 * M) }) : x("Doubles, plus {a}", { a: n(4 * M) });
  return faces[0] + faces[1] >= 8 ? x("The total, {b}", { b: n((faces[0] + faces[1]) * M) }) : x("Under 8, a miss");
}

// Partner giveaways (settings.partnerDraw = { prize, partner, when }, shown on the Overview only while one runs). Entries come only from
// work: one for each day this week the daily target was reached. Points, tickets and games cannot buy entries, so the draw rewards
// steady work and never the casino, and everyone who works the same days has the same chance.
function prodiDrawEntries35(rw, today) {
  const week = prodiRwWeekKey9(today);
  let n = 0;
  for (let i = 0; i < 7; i++) { const d = (rw.days || {})[Be(week, i)]; if (d && d.won) n += 1; }
  return n;
}
function prodiDrawNote35(rw, today) {
  const n = prodiDrawEntries35(rw, today);
  return (n === 1 ? x("You have 1 entry this week.") : x("You have {count} entries this week.", { count: n })) + " " + x("Every day you reach your target adds one. Points and tickets cannot buy entries.");
}

// Read-only hooks for the test scripts.
try { window.prodiEcon33 = { mult: () => prodiMult33(), ticketPrice: prodiTicketPrice33, rw: () => prodiRw9(It().settings), level: (v) => prodiRwLevel9(v), short: prodiShort32, wheel: () => prodiWheel32[0].amount, pay: (prize, game) => prodiGamePay32(prize, game), arcade: (tab) => prodiOpenArcade(tab) }; } catch {}
