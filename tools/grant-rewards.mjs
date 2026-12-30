#!/usr/bin/env node
// Usage: node tools/grant-rewards.mjs <export.json> [out.json] [--points 1e15] [--tickets 1000]
// Reads a Prodi data export, applies the Rewards inflation migration FIRST (x1000, flag econ34, after the old /15 step if the
// data never had it), then lifts the balance to at least the grant, sets lifetime to at least the grant and tickets to the grant.
// Everything else in the file is left as it was. Keys written, all under settings:
//   rw9.balance, rw9.lifetime, rw9.tickets, rw9.ticketProgress=0, rw9.econ33=1, rw9.econ34=1, rw9.migrated=true,
//   rw9.recClaimed.level=8 and rw9.recClaimed.lifetime=8 (the two record lines that the grant itself completes; no extra payout),
//   xp = rw9.lifetime (the page mirrors lifetime there).
// Without econ33/econ34 the app would divide, then inflate, the grant on first start. Never run this on the live data folder.
import fs from "node:fs";
const args = process.argv.slice(2);
const flag = (name, d) => { const i = args.indexOf(name); if (i < 0) return d; const v = Number(args[i + 1]); args.splice(i, 2); return v; };
const POINTS = flag("--points", 1e15), TICKETS = flag("--tickets", 1000);
const [input, output = input.replace(/\.json$/, "") + " - granted.json"] = args;
if (!input) { console.error("usage: grant-rewards.mjs <export.json> [out.json]"); process.exit(1); }
const K = 1000;
const data = JSON.parse(fs.readFileSync(input, "utf8"));
const settings = data.settings && typeof data.settings === "object" ? data.settings : (data.settings = {});
const rw = settings.rw9 && typeof settings.rw9 === "object" ? settings.rw9 : (settings.rw9 = { balance: 0, lifetime: 0, awarded: {}, log: [], reveals: [], pity: 0, shields: 0, days: {}, shielded: [], offDays: [], flags: [], recent: [], manualTarget: 0 });
const scaleDays = (f) => { for (const d of Object.values(rw.days || {})) if (d && typeof d === "object") { d.points = f(d.points || 0); if (d.target) d.target = f(d.target); } };
if (!rw.econ33) { const f = (v) => Math.round((Number(v) || 0) / 15); rw.balance = f(rw.balance); rw.lifetime = f(rw.lifetime); scaleDays(f); rw.manualTarget = rw.manualTarget > 0 ? Math.max(10, Math.min(300, Math.round(f(rw.manualTarget) / 5) * 5)) : 0; rw.ticketProgress = Math.floor(((rw.ticketProgress || 0) / 100) * 7); rw.econ33 = 1; }
if (!rw.econ34) {
  rw.balance = (Number(rw.balance) || 0) * K; rw.lifetime = (Number(rw.lifetime) || 0) * K; scaleDays((v) => v * K);
  rw.manualTarget = (rw.manualTarget || 0) * K; rw.ticketProgress = Math.floor((rw.ticketProgress || 0) * K); rw.biggest = (rw.biggest || 0) * K;
  for (const v of rw.reveals || []) if (v && v.contents && typeof v.contents.amount === "number" && !v.opened) v.contents.amount *= K;
  rw.econ34 = 1;
}
rw.balance = Math.max(rw.balance, POINTS);
rw.lifetime = Math.max(rw.lifetime, POINTS);
rw.tickets = TICKETS;
rw.ticketProgress = 0;
rw.migrated = true;
rw.recClaimed = { ...(rw.recClaimed || {}), level: 8, lifetime: 8 };
settings.xp = rw.lifetime;
fs.writeFileSync(output, JSON.stringify(data));
console.log("wrote", output, "balance", rw.balance, "lifetime", rw.lifetime, "tickets", rw.tickets);
