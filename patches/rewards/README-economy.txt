Rewards economy engine (mod-rewards.js + patches/rewards/01-03). One unit U drives every points amount.

U = 40 points, fixed, the same for everyone. There are no wealth tiers any more: the old U = 1000 * 10^t grew tenfold for every
21.5 times more lifetime, so a large balance made a gift worth trillions and nothing held its value. Code is written in base points and
read as base * U (table rows use getters). Tickets stay counted in ones; 1 ticket = 7 U = 280 points. Levels use lifetime / U.

Migration econ35 (once, lazily on first read, then written back): every stored amount is divided by the unit it was earned in and
multiplied by 40. A day's unit is read from its stored target (targets were 20 to 100 U); history lines, game log entries, reveals and the
last loss use the unit of their day; balance, ticket progress, the manual target and Originals wagers (mastery) use the unit of the balance
as it stood. Lifetime is rebuilt as max(balance, points earned on recorded days), so a one-time grant does not fix the level for good.
Biggest win is recomputed from the rebased history. Data older than econ34 is first brought to the econ34 scale (times 1000).

Payouts (base -> points)                         Prices
 task 3-6            -> 120-240                   ticket 7 -> 280 (stock cap 10 when buying)
 high priority +2, on time +1-2 -> +80, +40-80    streak shield 10 -> 400
 focus 1 per 6 min (120 min a day) -> 40          day off 20 -> 800
 day won bonus 7     -> 280                       Legend pack 500 -> 20,000
 daily target 30 (20-100) -> 1,200 (800-4,000)    Vault pack 10,000 U -> 400,000 (always offered: the long-term thing to save for)
 no pay after 3 times the target in a day         Standard / Big pack: 12 / 40 tickets
 daily challenge 7+1 ticket, weekly 27+2, sweep 10+1, records 25*(i+1) -> all x U
 Christmas gift 14-25 -> 560-1,000 (x4 on 25 December), Santa's present a third of that. A gift no longer grows with the balance.

Work earns the gifts: the Christmas gift of the day comes only after the first points of the day. Partner giveaways
(settings.partnerDraw = { prize, partner, when }; partner perks in settings.partnerPerks) get entries only from work, one per day the
target is reached that week; points, tickets and games cannot buy entries (no purchase necessary, equal odds for equal work).

Honesty: ticket price 7 U exceeds game EV (wheel ~5.7 U, cards/scratch ~6.2 U, dice 5.8 U); tickets earn at 1 per 7 U of work;
Originals keep a 3 percent house edge, hot streak bonus 2 percent, a 5x win pays a ticket with chance bet / (700 U).
Display: prodiShort32 (K M B T ...); points sentences shorten every numeric arg >= 10,000.

Check: node tools/economy-sim.mjs [years] [seed] simulates years of work and play and must end ALL OK (a year of work earns about
720,000 points, the same every year; no single payout over 10,000; lifetime grows linearly).
