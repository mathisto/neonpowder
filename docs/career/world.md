<!-- vale Vale.Spelling = NO -->
# The world of the career: places, people and reasons to ride

Design proposal, 2026-12-22. It builds on research notes 20, 21 and 22 and on the twelve companies in `art/brands/`.
Prices are in **purses**: what a decent beginner earns in one run of about two and a half minutes, lift included.
Every price and terrain value is a first guess that nobody has played.

## 1. The fiction

You arrive in the town of Runout in the postal seat of a Longabout mail plane, and your bag does not, because it was
put on the flight that goes the long way. You are lent a board nobody collected and two left gloves from the lost
property cupboard, and Longabout promises, sincerely, that the bag is only one mountain ahead of you. The season runs
from first snow to the last chair of spring, counted in days that turn only when you go to bed. You ride for soup
money, then for passes, contracts and seats on small planes, and on each mountain someone has borrowed one thing from
your bag and has opinions about it. The season ends on the Ninefold, where nobody can say which summit is highest and
you are asked to go and find out.

The bag explains why the rider has nothing and why they keep flying. It never blocks anything.

## 2. Home: Runout and the Nickel

Runout is the flat part at the bottom, where things that slide end up. The hill above it is the Nickel, a kilometer
long, named for the first price of the rope tow. The tow is free now and never closes, so nobody can be broke and
stuck.

The town starts with eight working lamps on the hill. Each favor done for somebody in town lights another. By spring
the Nickel is the brightest thing in the valley (`night.only` in `world/night.js` already takes a chosen set of
lamps).

**The lodge** is one room with seven spots, and each replaces a menu page:

| Spot | Who | Does |
|---|---|---|
| Counter, eleven stools | Winnie Tack, Spare Mug | Food, small jobs, gossip about secret places |
| Lost property and Last Run desk | Dolores Finch | Lent gear, cover, event forms |
| Workbench | Dot Harrow and Walt Imrie | Wax, edges, bindings, boards |
| The one telephone | Whoever is calling | Contracts |
| Postcard wall | Ida Larkspur | Map, flights, passes |
| Notice board | Everybody | Open requests, rivals, the daily mountain |
| Bunk | Bram Marsh, whispering | Ends the day |

**Speed rules.** Left and right step between spots with a camera cut of 0.3 s, and one button returns to the snow.
Every spot is also a page in the pause menu. Retry never passes through the lodge. Riding onto the deck under 3 m/s
opens it, as `DESIGN-PROPOSAL.md` planned. The same room, with a different window and local, stands under every
mountain.

Off duty, the Drifthound stands in line at the Last Run desk. It is a member. It has a number, and waits for it.

## 3. The mountains

### Real or invented?

Invented, and all six of Longabout's. The companies already live in invented towns, a real region needs a reviewer
from there before we can write its people honestly, and an invented mountain can follow one strange rule all the way.
We borrow physics from the real places in note 22, such as snow that reaches the sea, and never a people, an accent or
a custom. The cost is that nobody will find their own hill here, so each mountain must be recognizable from one
screenshot.

### What the generator needs first

Today's hill is endless, with the same dunes on every seed. Four changes make it a set of places:

1. **A place file** (`world/places.js`, new), read once at load beside `core/worldSeed.js`. The constants below take
   their values from it. With no place named nothing changes, so the current mountain does not move.
2. **A top and a bottom.** Each away mountain is 6 km of the endless slope: about 1,600 m of drop and three and a half
   minutes. Stations stand at 0, 2, 4 and 5 km. The lodge sits on a level terrace, shaped as the pond's is in
   `reserve.js`.
3. **Bands.** Values can change with distance down the hill. The bowls and Saltmere need this.
4. **Its own land.** One offset added in `terrainMacro` (`lib/terrain.wgsl`).

Changing mountains reloads the page, 9.5 s on a dev server. That is the flight: the plane goes twice around the summit
and lands when the mountain is ready. A catch by the beast ends the run and never takes what the run already earned.

| | Slope and dunes | Forest | Park and lifts | Light and weather |
|---|---|---|---|---|
| Today | `SLOPE_GRADE` 0.27, `macroHeightScale` 0.4 | `PISTE_HW` 74, `D_STAND` 0.032 | `P_KICKER` 0.4, `P_LANE` 0.16, `P_GROOM` 0.34, `P_LIFT` 0.6 | `sunElevation` 13, `snowfall` 0.18, `fogDensity` 0.0055 |
| The Nickel | 0.24, 0.25 | 90, 0.01 | 0.3, 0, 0, one tow; more rails | Night lamps |
| Hushwood | 0.25, 0.35 | 28, 0.045, mostly snow ghosts (`kindAt`) | 0.15, 0, 0, 0.2; `P_TREERUN` 1 | Sun 9, snowfall 0.7, fog 0.011, `windStrength` 0.1 |
| Redstair | 0.27 in steps, 0.15 | None, a few snags | 0.5, 0, 0.1, 0.3 | Sun 8, snowfall 0, fog 0.002 |
| Saltmere | 0.36, 0.5 | 60, top half bare | 0.3, 0.05, 0, none; denser `rockField` | Sun 11, wind 1.4 |
| Ashlantern | 0.30, 0.35 | None | 0.25, 0.35, 0.2, 0.4 | Warm sun 10, steam |
| Latelight | 0.22, 0.32 | None | 0.35, 0.1, 0.8, 0.3; `P_COURSE` 0.8 | Sun 3 and moving, `glintIntensity` 1.1 |
| The Ninefold | 0.30 to 0.36 | By summit | By summit | By summit |

`SLOPE_GRADE` is the hardest knob: the landmark shapes in `reserve.js` have 0.27 written into them and must be redrawn
from the constant. Each place needs its own seed, checked as the daily ones are (`tools/checks/seeds.mjs`). Rows below
the first list values in the first row's order.

### The Nickel (home)

A round little hill of lamps and laundry lines. **Rule: your lines stay.** The town cannot afford a snowcat, so your
good lines stay carved all season, and a packed track is faster than powder (`TRACK_DRAG` 0.9 against 1.4).
`daily/lineStore.js` already keeps the single best one. **Beast:** off duty. It walks you to the last lamp and turns
back. **Hidden place:** the Roofs. After a storm you can ride feed store, laundry and lodge, ridge to ridge, into Main
Street. **Local:** Gus Tolliver, who runs the tow and remembers everyone's worst fall fondly. **Cost:** free.

### Hushwood

Low hills where every tree is buried to the tip and shaped like something else. Sound goes dull (`sfx.muffle`, built
for the avalanche). **Rule: noise wakes it.** Boost, slapped landings, crashes and shouting fill one bar. **Beast:**
it sleeps under the snow, which rises and falls. A full bar wakes it, and eight quiet seconds lose it again. **Hidden
place:** the Choir, a ring of snow ghosts that each hum a note when passed close. **Local:** Agnes Loam, ranger, who
writes everything on a slate. **Cost:** window seat 6 purses, or make five ride-by mail deliveries on the Nickel for
Ida.

### Redstair

Forty red ledges like a flight of steps, each 40 m long with a drop at its edge: one new ground function in
`heightBake`. **Rule: count your steps.** Clearing two, three or four in one air multiplies the landing by that
number. **Beast:** it takes the stairs one at a time and hates them. The readout says "three steps behind." **Hidden
place:** Step Forty-One, below the last, for anyone who clears the final four and does not stop. A chair is bolted
there, facing the view. **Local:** Marl Dunaway, who sweeps the steps and knows which are lying. **Cost:** 6 purses,
or carry her brooms down in one piece.

### Saltmere

Steep fjord walls down to a harbor. Powder on top, wind crust in the middle, wet snow at the tide line. A float plane
does a lift's work. **Rule: the run ends on the water.** Arrive above 45 km/h and you skim to the raft, by the pond's
own physics. The tide moves the raft every run. **Beast:** it won't go in the sea. It stops at the tide line and looks
at its feet, so a chase has a finish you can see. **Hidden place:** Low Tide, a snowed-over sandbar where the posts of
an old pier stand in rows to be ridden. **Local:** Hob Fairlead, harbor pilot, who gives directions by smell.
**Cost:** 13 purses, or a week of mornings hauling his crab pots by board.

### Ashlantern

One great cone, black sand under white snow, and old lava channels that ride as natural halfpipes. **Rule: the
mountain breathes.** Vents blow every twenty seconds or so (the snow-gun plume, aimed up), and a rider over one goes
up with it at half gravity, as off the big jump. **Beast:** asleep on the warm ground in the middle of the best run.
Flying over it pays. Landing on it ends the arrangement. **Hidden place:** the Wick, a lava tube 300 m long made from
the tunnel whale. **Local:** Orrin Vane, who has logged the volcano every hour for nineteen years. The entry is always
"Still asleep." **Cost:** 13 purses, or carry Dot Harrow's thermometer to the rim and read it honestly.

### Latelight

Long glaciers under a sun that rolls along the horizon. **Rule: lit snow grips, shaded snow runs.** The game compares
the slope's facing with the sun, and the sun moves enough in one run to swap the fast side of the valley. **Beast:**
it hasn't slept since May and is short with everybody. It doesn't howl. Its shadow, forty meters long, arrives first.
**Hidden place:** the Dark, an ice cave that is the only night on the island, with the midnight rail jam inside.
**Local:** Ines Farrow, town lamplighter, who has had no work all summer and still does the rounds. **Cost:** 29
purses, or win three races against people who also can't sleep.

### The Ninefold

Nine summits around a frozen lake. **Rule: you don't choose.** The helicopter lands on one of the nine, and each
borrows its rule from a mountain you know, sometimes two at once: vents on stairs, silence on ice. **Beast:** this is
where it lives. It comes from the first turn, on every summit, and in front of its own cave it is briefly shy.
**Hidden place:** the middle of the lake, where a brass survey mark sits under the ice. **Locals:** Cass and Arlo
Penhale, happily married mapmakers who have published two maps. **Cost:** never sold. Ride four other mountains from
top to bottom and a letter comes.

## 4. Passes, helicopters and the mail

### What a pass buys

A better pass starts you higher, so it buys a longer run, and a player feels that on the first ride. One card covers
every mountain. Separate passes would be a toll at each gate.

| Access | Opens | Run | Paid | Worked |
|---|---|---|---|---|
| Free, always | The last kilometer of any mountain you have reached | 35 s | 0 | 0 |
| Day Ticket | Every chair on one mountain for a day | to 2:20 | 2 | One job for the lift crew |
| Near Side | From the 4 km station, everywhere | 1:10 | 4 | 5 host days: walk guests down, find gloves |
| Far Side | From 2 km, the halfway stop, and the bowls past the ridge | 2:20 | 9 | 7 more days packing new snow |
| Top Station | From the summit, first cabin, last cabin after dark | 3:30 | 19 | 14 more days on patrol: ropes at dawn, sweep at dusk |
| All the Way About | The four o'clock helicopter, the mail plane, places off the map | | 42 | Postcards from four mountains, and hold a helicopter skid for five seconds |

An upgrade costs the difference, and a day ticket counts toward a pass bought that day. A "day" of work is one job of
two or three minutes, so the worked route takes about half as long again as the paid one and also earns friends and
lamps. The fourteen days are real: a Colorado hill gives volunteer hosts a season pass for them (note 22).

**First cabin** is one run a day on an empty hill of untouched snow. **Last cabin** is the same hill under lamps. Free
ride keeps its night switch and stays open to everyone.

The pass photo is taken from the left at tower eleven, once, on your first run, whatever you were doing at the time.

### Why it should feel like adventure

- **You see it before you can buy it.** The lift ride is a six-second scene that a button skips. At tower eleven the
  chair slows, the view turns left, and there is the closed upper mountain.
- **The first flight opens the route for good.** Going back is free, and so is going home.
- **Bad luck is credited.** If wind stops the helicopter, the seat waits. A failed drop returns you to the same
  summit.
- **No secret place pays better than the open hill.** Each has one thing found nowhere else.

### The helicopter and the mail plane

**The four o'clock** goes once a day. A single seat is 10 purses, sold once a pilot has seen you ride the skid. They
leave you up there and come back. Miss the ride and it is three unlit kilometers home with something behind you. Some
players will miss it on purpose.

**The postal seat** is 2 purses and goes where the mail goes, for one day, including to mountains you can't afford
yet. It is never a gamble: the sacks are on the runway and the labels can be read.

**Finding a secret place** takes three steps. Tower eleven shows a sign of it, such as smoke or one track. A local
names it once you have seen it. Then you get there by helicopter, by a hard line, or because a friend takes you. Up
there you find something from your bag and a postcard that prints your own best frame of the day.

## 5. Quests

### The grammar

Every request is **giver + spot + feat + catch + payoff**.

- **Spots** come from the placement code: kickers and rails (`cellFeatures`), jump and jib lines (`lineCell`), pipes
  (`pipeCell`), tree runs (`trees.runsIn`), gates (`coursesIn`), towers by number (`liftAt`), gondolas (`gondolaAt`),
  whales (`whalesIn`), landmarks (`landmarksIn`), and the 38 named gaps in `goals/gaps.js`.
- **Feats** are what the trick report knows: spin, flip, grab, press, grind, air, distance, speed, gap, clean or
  switch.
- **The catch** is one thing, chosen by the giver's character. Renate's is exactness and Nell's is quiet.
- **A trick line** strings three to five spots with 45 to 120 m between them, close to one path down.

The generator takes a spot within the next 1.2 km and 80 m of your line. It asks for something you have done with one
part changed, or a tenth more than your best, and fills one of eight or ten templates written for that giver. One
person's words never go into another's mouth. If the trick report can't test it, it isn't generated.

### Delivery

- **The chair.** Whoever sits beside you says one line. Skipping the ride skips the line and keeps the request.
- **Riding past.** People stand at their spot. Pass within six meters and they speak. Doing it is accepting it.
- **The PA**, for the pig and other public matters.
- **The telephone** rings only in the lodge. A missed call becomes a note on the board.

A request shows as one line on the HUD and paint on the snow, and the hand-written ones show a ghost once. Retry puts
you 150 m above the spot, facing down. Three can be open and none expires.

### Twenty-five requests

| # | Giver | The request | What counts | Payoff |
|---|---|---|---|---|
| 1 | Winnie Tack | "Grilled cheese, for the cat driver. Good for ninety seconds. After that it's a roof tile." | Reach the working snowcat in 90 s, no crash | 1 purse; the cat builds a ramp there tomorrow |
| 2 | Old Mr. Ruiz | "My library book is due at the bottom. I ride slowly. Would you go in front?" | Stay 5 to 20 m ahead of him for 800 m | A library card: back issues of Errata, full of hints |
| 3 | Pim, age seven | "I'm doing my first jump. You have to watch. Actually watch." | Stop by the small kicker and keep her in view until she lands it, third try | She turns up on later mountains, going bigger |
| 4 | Dolores Finch | "Child's mitten, left. Handed in 1994. I believe he runs the tow now." | Take it to Gus without going indoors | Gus stops the tow anywhere you ask |
| 5 | Nell Osterby | "Five o'clock. Bring a cup. We won't talk." | Follow her line for 2 km without boost or a slapped landing | A loan of the Forty |
| 6 | Dolores Finch | "The Drifthound's policy is up and it can't hold a pen. A paw print will do. It needn't be a calm one." | Lead it across the form, 3 m square, and get away | One month of Rider 9-D |
| 7 | Walter Pym | "The tree's account differs. Would you go past again while I watch the tree?" | Pass the last tree you hit, within 1.25 m, upright | Your mitten back |
| 8 | Renate Ammelin | "Jump forty meters. I will be standing at forty." | Land between 39.5 and 40.5 m | A typed page. A blank one if you hit 40.0 |
| 9 | Dot Harrow | "Three stakes. Hold your nose down on each till it reads. Don't round, and don't tell me a story." | A 2 s nose press at three stakes in one run | The right tin for tomorrow |
| 10 | Walt Imrie | "Ten landings. Two feet. I'll listen from the shop, the press is on." | Ten clean landings running, each from 2 m or more | Bench check |
| 11 | Bettina Crump | "I'm in the parking lot. Big kicker. I'll know." | 2.5 s of air with a grab held 1.5 s | A case, and Dale says your name |
| 12 | Dodie Marchbanks | "CRASH UNDER THE CHAIR. NICELY." | Land a trick, then fall within 20 m of a full chair | The Defendant |
| 13 | Bram Marsh | "Gentleman asleep on chair nineteen. Could you go over him, not through?" | Cross above both ropes near that chair, no boost | A pillow with your name on the hem |
| 14 | Con Averill | "Slide my rope from tower six to nine. Tell me which wheel squeaks." | Cable grind over three spans; name the wheel you heard | Halfway stop for a day |
| 15 | Dot Marrable | "Land it backward. If you land it right, go back up and [dryer]." | Three features, all landed switch | You name the trick, and people use the name |
| 16 | Ida Larkspur | "A sack came off at tower four. It's airmail, so please collect it in the air." | Grab it off the tower at the top of a jump | One postal seat |
| 17 | Paloma | "Four ramps, four grabs, none twice. I did it half asleep." | Clear a jump line with four different grabs | She draws you her next line |
| 18 | Fenn | "There's a shorter way. I left my hat on it." | Through a tree run and past the last gate to the hat, in his time | The short way goes on your map |
| 19 | Agnes Loam | SLATE: "Something snoring by the big fir. Go round it. Beautifully." | A full slow circle inside 10 m of it, bar under half | The Choir, marked in chalk |
| 20 | Marl Dunaway | "Two, one, two, one. You're stomping about like luggage." | Clear steps in that pattern for twelve steps | The broom, a very good jib board |
| 21 | Ines Farrow | "I have forty lamps and no dark. Find me some." | Ten seconds without leaving shade | She lights the Dark |
| 22 | The PA | "Would whoever is behind the pig please stay behind the pig. She prefers it." | Follow Prudence for 60 s without passing | Her fair ribbon |
| 23 | Runout brass band | "We're short a tuba. The pipe does it, if you keep time." | Eight wall hits, each within 0.4 s of the beat | The band plays at your races |
| 24 | Otti Braddock | From the dark: "SEVEN!" | At night, launch off the whale by gun seven, fly 40 m | Somewhere up the hill, "EIGHT!" |
| 25 | The telephone | "Message for Dot. They hung up." | Find the right Dot, of three, in one run without a crash | All three at the counter that night, comparing messages |

Most of these use checks the game has. New work: a scripted companion for 2, 3 and 5, an object on the hill for 6, 9,
16 and 22, and sound timing for 14 and 23. Requests 19 to 21 wait for their mountains.

## 6. Sponsors

**Starting.** Do three jobs for Walt or Dot Harrow and they mention you to someone. A company then watches one run
from somewhere you can spot them, and its contact calls the lodge. Perrin rides the chair in front instead and doesn't
turn round. The offer is one page.

**Working.** You can hold three contracts. Each covers ten events, two of them the company's choice. Ordinary riding
fills a tally of its `wants`, and perks rise from discount to gear to team board.

**Conflict.** Contracts rarely forbid each other. Two companies score the same deed, and both write to you. Crash
under a full chair and Sunday Racket sends a bonus while Kachunk sends an envelope for the pieces.

| Company | Counts | The clause, as played | Pulls against | A good ending |
|---|---|---|---|---|
| Halflight | First chair, long quiet turns | Greet the stranger, then press nothing until the top | Yowl; anything after dark | Key to the back door |
| Wrongfoot | Switch, long presses, last places | Name your accidents, in writing | Obergrat | The yearly board for finishing last |
| Obergrat | Gates, flat landings, few wobbles | Never pick an answer containing "about" | Uncle Slick's | You climb and measure 2,911.4 |
| Whom | Night laps, unseen passes | When recognized, choose "people do say that" | Sunday Racket | They confirm a fourth rider |
| Kachunk | Runs without a fall | Return the part, drawn to scale (you draw it) | Last Run, Sunday Racket | A part number of your own |
| Big Lump | Slow floats, contented falls | No alarm clock, so no first cabin | Halflight | A King in your size |
| Sunday Racket | Style under full chairs | No gray clothes; the closet is checked | Whom | A returned jacket and Mr. Aldercott's letter |
| Yowl | Big air, close calls | Never call Hollis cute | Halflight, Spare Mug's door | A can with your noise on it |
| Spare Mug | Finished runs, stopping to help | Give up your place in line | Longabout, by dinner time | A stool with your name |
| Uncle Slick's | Speed, long straight runs | Two reports; the taller one is yours to choose | Obergrat | Your story on next year's tin |
| Longabout | New ground, the far line | One postcard from every mountain | Race sponsors | You name a detour |
| Last Run Mutual | Falls, promptly reported | Say "last run" before the last run | Kachunk | Walter's own tape measure |

"Last run" is a button. Pressing it before the day's final run sets Walter walking, and he is at the bottom when you
arrive.

**Ending.** Ten events finish a contract, and you renew, move up or shake hands. Break a clause three times and it
lapses, with a kind letter and no fine. A company you leave well will speak for you to its rival.

## 7. The ending, and after

Renate Ammelin can't bear that the Ninefold is unmeasured, and asks you to carry the staff to all nine summits, one
ride each. The nine readings agree to the tenth of a meter. She checks them twice. The Penhales, who have argued for
thirty years, conclude that the tallest is whichever one you're standing on.

Then somebody has to ride home, and the last run of the season is about eight minutes without a stop. Each stretch
takes its values from a mountain you rode, in the order you rode them. The companies stand at the checkpoints. The
Drifthound runs beside you for the first mile, off the clock, and then remembers itself. The bottom is the Nickel, at
night, with every lamp you lit. A crash costs seconds and nothing else.

Your bag is on the deck. It holds a sensible hat, a beginner's kit and a sandwich in good condition. While you look at
it, the mail plane lands, and somebody gets out of the postal seat with nothing. You give them the bag.

That is also the way on. **A new career** begins as that person, wearing one thing the last rider chose to put in. The
old rider keeps a stool in the lodge and everything stays open. The **daily mountain** goes up on the notice board
each morning and can use any place's values. The Ninefold lands on a new shared summit every week. In **rooms**, the
link must carry the place as well as the seed, since each page builds its own mountain. Friends ride as guests on your
pass.

## 8. Cuts

**Build these three first:** the Nickel, Hushwood and Redstair. The Nickel proves the loop, the lodge and the lamps.
Hushwood is nearly all knobs and turns the beast into a new game. Redstair needs one ground function and is all air.
If those two don't feel like different places, more mountains won't help.

**Drop, in this order:**

1. Latelight, the least different to ride.
2. Saltmere's open sea, the most expensive picture. The raft can sit in a pond-sized harbor.
3. The changing values in the last run. Ride home down the Ninefold and arrive at the Nickel by a cut.
4. The Penhales' nine separate summits. Three would do.
5. Contracts, from twelve to six: Halflight, Yowl, Kachunk, Last Run, Obergrat, Sunday Racket.
6. Generated trick lines. The 25 written requests can carry a first release.

**Keep whatever happens:** the free tow, a worked way beside every price, the top and bottom of the mountain, tower
eleven, and the bag.

**Main risks.** Bands touch every placement rule at once and could break seeds. Quiet riding may bore players who came
for speed, so test Hushwood with them first. The dry voice needs one editor.
