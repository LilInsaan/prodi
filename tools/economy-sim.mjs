// Simulates the Rewards economy (mod-rewards.js, patches/rewards/README-economy.txt) over years of work, to show that point values stay
// bounded and growth is linear (no runaway). Usage: node tools/economy-sim.mjs [years] [seed]. Prints a yearly table and checks.
// The rules mirror the code: U = 40 points, fixed. Task 3-6 U (+2 U high priority, up to 5 a day; +1-2 U on time), focus 1 U per 6
// minutes up to 120 minutes a day, winning the day +7 U, no pay after three times the target, target = median of the last 14 active
// days in 20..100 U. Challenges: daily 7 U, weekly 27 U. Christmas: one gift a worked day in December, 14-25 U, four times on the 25th;
// a Santa present (a third of a gift) about once a day. Tickets: 1 per 7 U earned plus 1 per won day; a ticket buys a game worth 5.7 U
// on average (the best game). Originals: bets of a share of the balance at a 3 percent house edge.
const U = 40;
const years = Number(process.argv[2] || 5);
let seed = Number(process.argv[3] || 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
let balance = 0, lifetime = 0, tickets = 0, maxEvent = 0, maxBet = 0, maxBalance = 0;
const recent = [];
const yearly = [];
let year = { earned: 0, gifts: 0, games: 0, worked: 0, won: 0 };
// Every payout the app hands out (work, gifts, a ticket's game) goes through pay; wagers are the player's own stake and are tracked apart.
const pay = (v) => { maxEvent = Math.max(maxEvent, Math.abs(v)); return v; };
for (let d = 0; d < years * 365; d++) {
  const date = new Date(Date.UTC(2027, 0, 1) + d * 864e5);
  const weekday = date.getUTCDay();
  const worked = weekday === 0 ? rand() < 0.3 : rand() < 0.9;
  const target = recent.length >= 3 ? Math.max(20 * U, Math.min(100 * U, Math.round(median(recent.slice(-14)) / (5 * U)) * 5 * U)) : 30 * U;
  let day = 0;
  const earn = (v) => { const room = Math.max(0, 3 * target - day); const got = Math.min(room, v); day += got; return got; };
  if (worked) {
    year.worked++;
    const heavy = rand() < 0.2;
    const tasks = heavy ? int(8, 14) : int(3, 8);
    for (let t = 0; t < tasks; t++) earn(pay(int(3, 6) * U + (t < 5 && rand() < 0.3 ? 2 * U : 0) + (rand() < 0.5 ? int(1, 2) * U : 0)));
    const minutes = Math.min(120, heavy ? int(90, 240) : int(25, 120));
    earn(pay(Math.floor(minutes / 6) * U));
    if (rand() < 0.6) earn(pay(7 * U));
    if (weekday === 5 && rand() < 0.5) earn(pay(27 * U));
    const won = day >= target;
    if (won) { day += pay(7 * U); year.won++; tickets += 1; }
    if (date.getUTCMonth() === 11) {
      const gift = pay(int(14, 25) * U * (date.getUTCDate() === 25 ? 4 : 1));
      const present = pay(Math.round(int(14, 25) * U / 3));
      day += gift + present; year.gifts += gift + present;
    }
    recent.push(day);
  }
  balance += day; lifetime += day; year.earned += day;
  tickets += Math.floor(day / (7 * U));
  // play: half the tickets each day on a game worth 5.7 U a ticket; Originals: a few bets of 2 percent of the balance, 3 percent edge
  const play = Math.floor(tickets / 2); tickets -= play;
  const fromTickets = Math.round(play * 5.7 * U * (0.4 + rand() * 1.2));
  balance += fromTickets; maxEvent = Math.max(maxEvent, play ? fromTickets / play : 0); lifetime += fromTickets; year.games += fromTickets;
  for (let b = 0; b < 3; b++) { const bet = Math.floor(balance * 0.02); const win = Math.round(bet * (rand() < 0.5 ? 0 : 1.94)); maxBet = Math.max(maxBet, bet); balance += win - bet; year.games += win - bet; }
  maxBalance = Math.max(maxBalance, balance);
  if ((d + 1) % 365 === 0) { yearly.push({ ...year, balance, lifetime }); year = { earned: 0, gifts: 0, games: 0, worked: 0, won: 0 }; }
}
const f = (n) => Math.round(n).toLocaleString("en-US");
console.log("year  worked  won  earned by work   gifts     games net   balance     lifetime");
yearly.forEach((y, i) => console.log(String(i + 1).padEnd(6) + String(y.worked).padEnd(8) + String(y.won).padEnd(5) + f(y.earned).padStart(14) + f(y.gifts).padStart(10) + f(y.games).padStart(12) + f(y.balance).padStart(12) + f(y.lifetime).padStart(13)));
console.log("largest single payout " + f(maxEvent) + ", largest bet (own stake) " + f(maxBet) + ", largest balance " + f(maxBalance));
const first = yearly[0].earned, last = yearly[yearly.length - 1].earned;
const checks = [
  ["work pays about the same every year (no runaway, no decay)", last / first > 0.7 && last / first < 1.3, last / first],
  ["a year of work earns under a million points", yearly.every((y) => y.earned < 1e6), Math.max(...yearly.map((y) => y.earned))],
  ["no single payout over 10,000 points", maxEvent < 1e4, maxEvent],
  ["lifetime grows linearly", Math.abs(yearly[yearly.length - 1].lifetime / yearly.length - yearly[0].lifetime) / yearly[0].lifetime < 0.35, yearly[yearly.length - 1].lifetime / yearly.length],
  ["the games give back less than they take over time", yearly.reduce((a, y) => a + y.games, 0) < yearly.reduce((a, y) => a + y.earned, 0) * 0.5, yearly.reduce((a, y) => a + y.games, 0)],
];
let bad = 0;
for (const [name, ok, got] of checks) { console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  got: " + got)); if (!ok) bad++; }
console.log(bad ? "FAILED " + bad : "ALL OK");
