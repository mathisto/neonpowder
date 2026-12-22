# Career money: pay, prices and what will go wrong

<!-- vale Vale.Spelling = NO -->

A plan for the career's economy, with a simulator beside it. `node docs/career/sim.mjs` rides made-up runs through the
game's own scoring, plays 200 careers for each of seven kinds of player, and fails when a target is missed. Add `--why`
to see what each rule is worth. The research is in `../research/20-career-snow-games.md`, `21-career-growth.md` and
`22-career-economy-and-places.md`.

**What the numbers rest on.** Nobody has measured what real people score. How often scripted riders fall, win races and
outlast the Drifthound comes from `../features/rivals.md` and `../features/hunt.md`. Which tricks people choose, how
fast they learn and what they buy are guesses. Replace them after the first playtest.

## One currency

We use dollars, and only dollars. Points stay points: they measure a run and cannot be spent. We found nothing a second
currency would do better. Sponsors, the heli license and worked passes are records of things done, so they can be
neither bought nor spent.

Money never touches the real world. There are no real-money purchases, random boxes, streaks, expiring offers, loans or
interest, and riders cannot give each other money.

**The finding that shaped everything.** In our made-up runs the median two-minute score goes from 1,010 for a casual
rider on day one to 139,743 for an expert, and 511,510 for an expert who rides for tricks. Chains and style rank
multiply each other. Pay by the point and one player earns 17 times what another does for the same evening. So we pay by
the minute, with a step for each doubling of points per minute:

> pay = minutes × (4 + 4.5 × log2(1 + points per minute ÷ 1,000)) dollars

Past a few thousand points, the card for a two-minute run can say "Double your score, earn about $9 more." Short runs
gain nothing: with the wait between runs counted, one-minute runs earn about $12 a minute and five-minute runs $17.

### Money in

| Source | Pays | Limit |
|---|---|---|
| Timed run, jam, Hunted, avalanche | The formula. Two minutes: 1,010 points $13, 15,251 points $36, 139,743 points $63 | Finished runs only. A catch by the Drifthound counts as finished |
| Race, 70 to 90 s | First place $22 Easy, $32 Even, $52 Hard; then 70%, 50% and 35% of it | First win on a course at a level pays double |
| Beating your best | $12 for each doubling of the score, or up to $15 for a time | Pays only the improvement, so it runs dry |
| The three goals | $20 easy, $45 hard, $30 odd | As now, a set at a time |
| A goal of your own | $12 for beating something from your last five runs | One a run |
| Named gaps | $10 plus a twentieth of the gap's points; $1,900 for all 38 | Once each |
| Town jobs, about 3 minutes | $45 at any skill | Or a stamp toward a pass |
| Sponsors | $150, $300 and $600 to sign, then 8% more on runs each | Three at once |
| First daily run of the day | $25, whatever the score | No streak |

The steady kid's first ten hours of money come 30% from runs, 13% from races, 20% from goals, 12% from gaps, 10% from
jobs, 9% from sponsors and 6% from the rest.

### Money out

| Sink | Price | Why it exists |
|---|---|---|
| Boards, bindings, boots | $35 to $1,050 | The change you feel on the next run |
| Passes | $180 to $1,800 | More lifts, so more places to start |
| Flights | $300 to $800, once each | A new mountain |
| Helicopter day | $150 | A summit the lifts do not reach |
| Wax, food, cover | $6 to $15 | A small choice before a run; 3 to 7% of income |
| Coats, goggles, outfits, spare boards | $90 to $1,050 | Taste, and somewhere for late money to go |

A crash never takes money. The game already prints hospital bills of up to $58,000 on a bail, which was harmless while
nobody had a wallet. In the career that card needs a stamp, "Paid, Last Run Mutual", from the first fall on.

The jackets, boards and glows in `features/goals/gear.js` promise that "nothing is sold". That stays true. They are
still earned by goals and gaps, and the shop sells only the brands' things.

## Prices

A beginner takes home about $30 to $45 a run, bonuses included. Prices start under that and climb by about 2.2 times a
tier, close to the ratio Dave the Diver and Stardew Valley use.

| Thing | Price | Reason |
|---|---|---|
| The Fib, rub-on wax, 4 runs | $15 | The first purchase, after run one, at about **minute 3** |
| Spare Pawl, pair | $35 | Get up faster after a fall. It helps the player who needs it most |
| Boards: easy, all-round, specialist | $220, $480, $1,050 | First board at 11 to 23 minutes, inside the first session |
| Bindings, three tiers | $120, $270, $600 | A bit over half a board |
| Boots, two tiers | $140, $310 | The brands make two pairs |
| Day ticket: Near Side, Far Side, Top Station | $45, $95, $210 | A quarter of the pass, like real mountains. Lasts 8 paid runs, however many visits that takes |
| Near Side pass | $180 | Four day tickets |
| Far Side, Top Station, All the Way About | +$370, +$850, +$1,800 | Upgrades cost the difference, and tickets already bought for that tier come off the price |
| First flight, then the next five | $300, $400, $500, $600, $700, $800 | You choose where. Going back is free forever |
| Postal Seat on the mail plane | 60% of the next flight | Leaves after your third run and goes where the mail goes |
| The Four O'Clock Helicopter, a day of three drops | $150 | Needs a license. A fall puts you back at the drop, and bad weather is refunded |
| Day Cover, 8 runs | $12 | $2 for a run with a fall or a catch in it, "paid singly" |
| Spare Mug: cocoa or a grilled cheese | $6 | Start the next career run with a third of a tank of boost |

- **Gear comes back.** Anything returned within eight runs is refunded in full, so a wrong first board costs nothing.
- **Gear is worth about 40% of a rider's growth.** Feats give the rest, as `21-career-growth.md` suggests. Every board
  also trades something away, and a dearer one is more specialized.
- **Passes open lifts, never snow.** SSX 3 was criticized for "Off Limits" messages. Our slope has no walls, so a pass
  decides where you may start and which cabin you may board. A rider who finds a way across on foot keeps the line.
- **The heli license has two routes:** 50,000 points in one run, as in Stoked, or six jobs for the guide. With the score
  alone, our beginner waited 24 hours for a helicopter. With the jobs it took about four.
- **Cover is a small gift to people who fall.** It returns $15 to a casual rider and $9 to an expert for $12. Our first
  version refunded lost chains and gave beginners $3 back, because they had no chains to lose.
- **Passes do not expire.** A new season changes the photo and the color of the card.

All that opens or improves something costs $9,890: gear $3,225, passes $3,200, flights $3,300, plus one helicopter day
and a tin of wax. The rest of the shop is $12,760.

## The free path

- The home hill is free, and so is the loaner board. The loaner is slow and forgiving, pays full rates, and is never
  taken back. We rejected Euro Truck Simulator's lower pay on borrowed gear, since the beginner needs that money most.
- Every pass below the last can be worked for. Near Side takes 5 shifts, Far Side 10 more and Top Station 20 more: rope
  a run, sweep the last riders, test the first chair. A beginner who works three runs in five has them after 31 minutes,
  1.5 hours and 3.4 hours.
- All the Way About can be had for a postcard from each of the six mountains, which is already Longabout's odd clause.
- A wallet cannot go below zero, and no job, lesson or story step costs money.
- Free ride, the daily run, challenge links and rooms never ask about money at all.

## What the simulator says

We set four targets. The first draft already met two of them, so we tightened the first by adding the board.

| Target | First draft | Tuned |
|---|---|---|
| 1. Nine careers in ten buy something inside 10 minutes and own a board inside the hour | Met, 8 and 59 min | Met, 4 and 33 min |
| 2. The 15-minutes-a-week player flies somewhere new by the eighth visit | Met, visit 6 | Met, visit 5 |
| 3. Two runs in three mean something in the first 10 hours, and under 10% of money lies idle | **Missed**, 49% and 79% | Met, 71% and 0% |
| 4. One spot pays no better than riding it all, and the best paid earn at most 2.5 times the beginner | **Missed**, 0.57 and 17.3 times | Met, 0.72 and 2.0 times |

A run "means something" when it brings a first, finishes a goal, beats a best, pays for something bought on the spot, or
pays a tenth of the next thing wanted.

| Tuned rules, median | Beginner who crashes | Steady kid | Trick hunter | One-spot speedrunner | Same skill, rides it all | 15 minutes a week |
|---|---|---|---|---|---|---|
| Own board | 23 min | 17 min | 11 min | 20 min | 11 min | 18 min |
| Near Side pass | 39 min | 29 min | 19 min | never wants it | 19 min | 29 min |
| First flight | 1.5 h | 1.1 h | 43 min | never wants it | 43 min | 1.1 h |
| Helicopter | 4.1 h | 3.3 h | 2.0 h | never wants it | 2.0 h | 3.6 h |
| Top Station pass | 5.6 h | 4.3 h | 2.9 h | never wants it | 2.9 h | 4.0 h |
| All that opens or improves | 11.7 h | 9.0 h | 6.3 h | gear only, 3.5 h | 6.1 h | 8.3 h |
| The whole shop | 24.4 h | 18.8 h | 13.3 h | never | 13.0 h | 17.4 h |
| Earned an hour, first 10 h | $904 | $1,176 | $1,728 | $1,276 | $1,777 | $1,278 |
| Runs that mean something | 71% | 78% | 89% | 42% | 88% | 79% |
| Idle money at 10 h, then 20 h | 0%, 0% | 0%, 6% | 0%, 37% | 67%, 81% | 0%, 37% | 0%, 13% |

**The grinder** earns 0.72 times what the same skill earns by riding everything, and 1.08 times the steady kid. He does
finish his gear in 3.5 hours, well before anyone else. That is harmless while ranked times use one standard rider.

**What moved the numbers.** The first draft paid a dollar for each 100 points and charged about twice as much. The
formula fixed the spread. A goal of your own fixed meaning: without it the lowest share drops to 55%. We also tried a
bonus for mixed riding and double pay after days away. The targets hold without either, so both are cut.

**Where it is weak.**

- If goals, gaps and feats come 40% less often than we guess, target 3 fails at 61%. Measure this first.
- Strong players empty the shop at about 13 hours, and over a third of their money is idle by hour 20.
- The beginner's longest wait between purchases is about two hours, saving for the last pass.
- The idle half of target 3 is easy while the shop still has stock, so it proves little before hour 13.
- Tickets, the mail plane and refunds are not simulated.

Halving or tripling everyone's scores, halving how fast they learn and doubling the time between runs all leave the
targets met.

## Saves

**A browser can delete a career.** Safari clears a site's script-written storage after seven days of browsing without a
visit to it ([web.dev](https://web.dev/articles/storage-for-the-web)), and our weekly player lives on that edge. A site
added to the home screen is exempt, but starts with empty storage of its own. We did not find out whether
`navigator.storage.persist()` prevents the clearing.

- **Format.** One JSON object under `neonpowder.career.v1`, beside the existing keys and never mixed into them. It holds
  `v`, the balance, owned item ids with the price paid, passes, mountains, license, shifts, feats, sponsors, bests by
  spot, and a ledger of the last 200 entries. (`corduroy.runs.v1` keeps only 100 runs, so it cannot stand in.) Prices
  and effects stay in the game's data, so tuning reaches old saves.
- **Versions.** Each step from one version to the next is a small pure function with a saved example as its test. A save
  from a newer build is opened read-only and never overwritten.
- **Safety copies.** Keep the last three saves, one per purchase. Only one tab may write; a second tab says so.
- **Export.** A text code and a file, made the way challenge links are. Offer it after each pass and flight, and on
  Safari after the first purchase. Import shows both careers and asks which to keep.
- **Price changes.** When a price falls, refund the difference to whoever paid more. When pay changes, say so in the
  game. Gran Turismo 7 cut rewards without explaining and had to apologize.

**Tampering.** Anyone can edit their own save, and we let them. A checksum in public code stops nobody and would lock
out honest players with a damaged file. We check an import only so that it cannot break the game: known ids, sane
ranges, a size cap.

**What we protect** is other people's competition. The daily run, challenge links, rooms and any future ranking use one
standard rider with today's full values, and read nothing from the career. Today's links already prove nothing about
their score, and there is no shared leaderboard. If one arrives, it has to check runs on a server.

## The case against

The strongest argument is that Neon Powder's best quality is its first ten seconds. A link opens, and you are a
full-power rider on a huge mountain with everything unlocked. A career asks people to ride worse, then sells back what
they had. Free ride is one menu away, so every price is a price they can walk around. No game we found ships the whole
combination, and one reason may be its cost: six mountains, twelve shops and a town of people, from a team that has not
yet had one person play its latest modes by hand. Goals, gaps and earned gear already give a reason to come back. The
same effort could host the relay, so friends could ride together over the internet, which critics call the best part of
both Descenders and Lonely Mountains: Snow Riders.

We think this argument should decide the order of work and the size of the first step. The failures below are ranked by
likelihood times damage, each from 1 to 5.

| # | What goes wrong | L × D | Early sign | Rule |
|---|---|---|---|---|
| 1 | **Scope.** Mountains, shops and jobs outgrow a tiny team, and nothing gets finished | 5 × 5 | A second mountain starts before strangers have finished the first | One mountain until the smallest version passes. Nothing is on sale that does not work |
| 2 | **It slows the first joy.** Low stats read as bad controls | 4 × 5 | Testers ask what is wrong with the board | The link opens as it does today, at full power. The career is offered after the first finished run. Steering, camera and response are never weak |
| 3 | **A career vanishes** with the browser's storage | 4 × 5 | One report is enough | Export and safety copies ship in the first version |
| 4 | **The mountain is tuned for a full rider.** The Drifthound's pace comes from today's top speed and ignores the rider's own limit, and Even rivals hold 30.5 m/s | 5 × 3 | Day-one riders caught every time, last in every race | Beast and rivals read the career rider's top speed |
| 5 | **Free ride feels lesser**, or makes the career pointless | 3 × 5 | People say "just free ride" as an apology, or never open the career twice | What is free today stays free. No money, prices or locks appear there. New mountains join the daily rotation, so everyone rides them |
| 6 | **It splits the players** into rooms by wealth or gear | 3 × 4 | Someone cannot follow a friend | Rooms use the standard rider, and guests ride wherever the host has been |
| 7 | **Access feels like a toll** | 3 × 4 | Players skip a place they can afford | Never charge to return. Every ticket opens somewhere new |
| 8 | **A scoring change breaks pay** | 4 × 3 | The simulator fails in the build | It imports the real scoring. Pay never drops quietly |
| 9 | **Repetition.** Shifts turn into chores, or one spot becomes the best job | 3 × 3 | Over 40% of someone's runs on one spot, or shifts left halfway | Three kinds of shift in turn. Money can always buy the pass instead. Bests pay only the improvement |
| 10 | **Money outlives the shop** | 4 × 2 | Balances over $2,000 with nothing wanted | Let it end. Print a last page in the ledger and offer a new career. Do not invent fees |

## The smallest version

**One mountain, the one we have.** Two passes (Near Side, Far Side), a loaner, two boards, two bindings, one pair of
boots, the Spare Pawl, one wax, Day Cover, one job in three variations, one sponsor, the pay card, and saves with
export. No flights, helicopter, town or story. That is $1,830 of things, which the simulator says lasts 2.5 hours for
the beginner, 1.9 for the steady kid and 1.3 for the trick hunter.

First comes the blind test from `21-career-growth.md`: two runs with one stat changed, and the tester says which had
more. It needs only `character.ext` and a few people.

**What it proves:** that a weaker start is still fun, that hands can feel a bought upgrade, that a pass is worth
wanting, and whether our guesses about scores are close. The game collects no data, so testers send their exported save.
The ledger holds every run's pay, time and place.

**Stop, or go back a step, if among ten testers who are not friends of the project:**

- three or more ask what is wrong with the board, or leave before their first purchase;
- fewer than three in four can tell the better board in a blind pair, after one retune;
- fewer than five open the career on their next visit without being asked;
- fewer than five earn the Near Side pass;
- the median time to that pass is under half or over twice what the simulator says.

If it fails, keep the parts that need no money: sponsors with odd clauses, jobs from people on the hill, and brand
outfits earned by goals on today's full rider. That may turn out to be the better game.

<!-- vale Vale.Spelling = YES -->
