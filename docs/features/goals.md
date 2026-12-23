# Named gaps, three goals and earned gear

Ideas 2 and 3 of `../research/19-ideas.md`. The code is in `game/src/features/goals/`.

## What the player gets

**Gaps.** Some landings have a name: over a lift tower is Toll Free, from one lift rope to the other is Rope Swap.
Landing one shows its name on the card in cyan and adds it to the chain. The points stay the same however often it is
landed, and a bail earns nothing. There are 38.

**The book.** The Gaps page of the pause menu lists all of them. A found gap shows its name, the best air it was
part of and how often it was landed. The others show what to do and what they pay. Pressing a row keeps that gap on
screen under the goals until it is found or the row is pressed again.

**Goals.** Three are open at any time, one easy, one hard and one odd, listed under the records. They count in runs
and in free riding, and carry over between runs and visits. Outside a run the list dims and drops its bars until one
of the goals moves. On a phone-wide screen it steps aside while a trick card or the airtime shows. When all three are done, a harder set follows after 3.5 s. The Goals page has a Swap button
beside each goal.

**Gear.** Pick Jackets, Boards or Edge glow. Earned pieces come first. Select one to wear it or choose a locked piece
to track its goal on the mountain. Another selection replaces that target. Finishing the task or choosing Untrack clears
it. Named landings share the gap book's existing pin. Hidden HUD still hides tracking.

A fresh rider has the Magenta Shell, Chevron board, magenta edge glow, Long Dennis and The Daybed. Gear stays cosmetic.
The first finished run earns Spare Mug's jacket. The next Gear visit opens to that reward without changing the outfit.

## Gaps

One air pays for two gaps at most, and only for the hardest of a kind, so flying over two towers does not pay for one
as well. Every gap the air made is marked in the book, paid or not. The points come on top of what the trick system
pays for the trick and for clearing things (400 for a tower, twice that with a trick), and they are multiplied only
by the chain and the style rank.

| Gap | What to do | Points |
| --- | --- | --- |
| Toll Free | Fly over a lift tower | 200 |
| Wrong Way Toll | Take off switch and fly over a lift tower | 600 |
| Tower Twister | Spin a 720 or more over a lift tower | 900 |
| Double Toll | Fly over two lift towers in one air | 1,600 |
| Last Stop | Fly over the wheel at the end of a lift | 250 |
| Roof Rack | Fly over a lift hut | 150 |
| Station Break | Fly over a lift hut and the wheel beside it in one air | 800 |
| Cut the Line | Cross a chairlift above both ropes | 150 |
| Laundry Day | Cross a chairlift above both ropes with two flips | 1,200 |
| Lamplighter | Fly over a light tower at night | 200 |
| Long Exposure | Fly over a light tower holding one grab for a second | 700 |
| Two Bulbs | Fly over two light towers in one air | 1,800 |
| Power Line | Clear a lift and a light tower in one air | 1,200 |
| Timber | Fly over three trees in one air | 250 |
| Canopy Flip | Flip over three trees in one air | 700 |
| Evergreen Express | Fly over six trees in one air | 1,100 |
| Fan Mail | Fly over a snow gun | 150 |
| Blowhole | Fly over a snow gun and land on the mound of snow it made | 700 |
| Breach | Take off from a snow gun's mound and fly 40 m | 400 |
| Heads Up | Fly over another rider | 150 |
| Photo Bomb | Flip over another rider | 500 |
| Crowd Surf | Fly over two riders in one air | 800 |
| Leash Law | Fly over the Drifthound while it hunts | 1,500 |
| Loading Dock | Jump from a kicker down onto a rail | 300 |
| Track Change | Jump from one rail to the next without touching snow | 500 |
| High Wire | Jump from a kicker up onto a lift rope | 350 |
| Rope Swap | Hop from one rope of a lift to the other | 1,000 |
| Next Stop | Pop off a lift rope and land past the tower on the same rope, 15 m on | 1,000 |
| Wire Transfer | Jump between a lift rope and a park rail | 1,300 |
| Off the Hook | Pop off a rail or a rope and clear something | 450 |
| Storm Drain | Jump right across a halfpipe, deck to deck | 800 |
| Off the Map | Take off between two gates and clear something | 600 |
| Grand Tour | Clear three different kinds of thing in one air | 1,400 |
| Everything Must Go | Clear four different kinds of thing in one air | 3,000 |
| Long Shot | Fly 75 m | 200 |
| Nosebleed | Get 20 m above the snow | 500 |
| Century | Fly 100 m | 800 |
| Long Haul | Fly 150 m | 2,200 |

Light towers count only at night, when they stand on the hill. Distances are measured along the ground from takeoff to
landing. A jump at 33 m/s flies about 75 m, so Long Haul needs a big ramp and a lot of speed.

## Goals

The table in `goalData.js` has 73: 21 easy, 26 hard and 26 odd. The numbers grow with each finished set, up to a cap
(trees go from 3 by 2 a set up to 25). Three goals in a set never share a family, such as spins or gates, and a goal
stays away for 15 draws after it was drawn.

Some goals depend on settings. Fights are drawn only while fights are on, and the Drifthound only while it hunts. A
goal that can no longer be done is replaced when a run starts. Four depend on other features and are drawn only when
those are in the build:

| Goal | Needs |
| --- | --- |
| Burn boost for N seconds | `features.by.boost` with a boolean `burning`, `active`, `boosting` or `on` |
| Last N seconds in the avalanche run | a mode with "avalanche" in its id or name |
| Ride up under a chair, let go and land a trick | `machines` or `landmarks` with a `chairs`, `hang` or `chair` field, and a launch named "lift" or "chair" |
| Ride "a mode" to the end | any mode besides the timed run |

Goals pay no points, because two riders on the same daily run would have different ones.

## Gear

| Item | Kind | Earned by |
| --- | --- | --- |
| Magenta Shell | jacket | From the start |
| Cold Cathode | jacket | Finish a set of goals |
| Sour Lime | jacket | Find 6 gaps |
| Taillight | jacket | Finish 3 sets of goals |
| Ultraviolet | jacket | Finish 5 sets of goals |
| Sodium Lamp | jacket | Finish 7 sets of goals |
| Aurora | jacket | Find 14 gaps |
| Blackout | jacket | Finish 10 sets of goals |
| First Tracks | jacket | Find 26 gaps |
| Chevron | board | From the start |
| Equalizer | board | Finish 2 sets of goals |
| Contour Lines | board | Find 3 gaps |
| Night Grid | board | Finish 4 sets of goals |
| Last Light | board | Find 10 gaps |
| Short Circuit | board | Finish 6 sets of goals |
| Checkpoint | board | Finish 9 sets of goals |
| Constellation | board | Find 22 gaps |
| Hound Teeth | board | Finish 12 sets of goals |
| Magenta | edge glow | From the start |
| Ice | edge glow | Finish 8 sets of goals |
| Acid | edge glow | Find 18 gaps |
| Ember | edge glow | Finish 14 sets of goals |

A jacket changes the shell, yoke, trim and pants on the rider. Friends in a room see the shell's color: it travels in
the `color` field of the hello message as "#rrggbb". A build from before this change shows the first outfit color for
it, so the protocol version stays at 1. In the Magenta Shell, friends see the outfit color picked under Multiplayer.
The board and the edge glow are not sent.

The board designs are drawn on a canvas when they are put on (`boardArt.js`) and give off a little light of their own,
so they read at night.

## Sponsors' gear

| Brand | Item | Kind | Earned by |
| --- | --- | --- | --- |
| Halflight | The One | board | Ride 1 km in all |
| Halflight | The Twelve | board | Ride 12 km in all |
| Halflight | The Forty | board | Ride 40 km in all |
| Halflight | The Early Coat | jacket | The gap Timber |
| Wrongfoot | Long Dennis | board | From the start |
| Wrongfoot | Eight Lefts | board | The gap Track Change |
| Wrongfoot | Team Photo | board | The gap Wrong Way Toll |
| Obergrat | The Exception | board | Pass 10 gates |
| Obergrat | The Exception, Datum print | board | Pass 12 gates in a row |
| Obergrat | The Exception, Compass print | board | Pass 150 gates |
| Obergrat | Foreman Jacket | jacket | Pass 20 gates in a row |
| Whom | Somebody Else | board | The gap Heads Up |
| Whom | The Reversible Alibi | jacket | The gap Lamplighter |
| Kachunk | Fig. 1 and Fig. 2 | board | Get 12 m above the snow and land it |
| Big Lump | The Daybed | board | From the start |
| Big Lump | The King | jacket | Stay in the air for 3 seconds and land it |
| Sunday Racket | The Defendant | jacket | Bank a chain worth 5,000 |
| Sunday Racket | Now in Louder | board | The gap Laundry Day |
| Yowl | The Gullet | board | Fly 50 m in one air and land it |
| Yowl | Pump House Shell | jacket | Fly 100 m in one air and land it |
| Spare Mug | Tomato Soup, To Wear | jacket | Finish a run |
| Spare Mug | The Pull | board | Finish 10 runs |
| Uncle Slick's | The Thermometer | board | Reach 100 km/h |
| Uncle Slick's | Counter Coat | jacket | Reach 125 km/h |
| Longabout | Purser's Coat | jacket | The gap Last Stop |
| Longabout | Detour | board | The gap Cut the Line |
| Last Run Mutual | Covered Area | board | Fall once |
| Last Run Mutual | The Adjuster | jacket | Fall 40 times |

The rows describe a gap and never name it, because the book keeps the name until it is found. The numbers come from
the trick system's records and the lifetime totals of `game/runs.js`, which were saved before this gear existed. A rider
with a history may own several pieces on the first visit; those are not announced. The older gear keeps
its ids, its prices and its save.

A sponsor's item has `brand`, its index in `src/brands` (0 to 11), and `need`, a pair such as `["gates", 10]`; our own
items have neither. When a jacket goes on, the feature calls `game.figure.setBrand(brand)` if the figure has it, with -1
for our own. The figure can draw the mark from that.

`sponsorBoards.js` prints the boards from the deck sheet. The sheets load when Boards is first opened or a
sponsor's board is worn, never during boot, and the board shows its brand's cloth until they arrive. Brands without a
base design get their lettering on their cloth. Obergrat's base is squeezed into the waist of the board, because its
lettering is wider than that. The front "This area is covered." label on Last Run Mutual's board is printed again just
ahead of the front binding; the drawing puts it under the boot. A deck is 128 pixels across on the sheet, so the prints
are soft in a close-up.

`sponsorLine.js` compares the gear owned when a run starts with the unlocks after final banking. Spare Mug's
first jacket has priority, followed by the pinned gap, other gaps, then catalog order. One receipt appears above
the stats with the actual feat and count of other rewards. If nothing unlocked, the strongest sponsor notice
wins and ties fall back to the existing rotation. The campaign lines and notes live alongside the taglines in each
`brand.json`. The worn item's maker shows its campaign line in Gear. The billboard atlas remains separate artwork.

## For other features

`game.features.by.goals` has `goals`, `sets`, `gapsFound`, `gapsLeft` and `events`. Read `events` in the `draw`
phase: it holds the frame's gaps, finished goals, finished sets and earned gear. A paid gap is also a "land" event of
the trick system with the tone "gap". It is added in the `score` phase of this feature, so a feature that runs its
`score` earlier in the frame (boost does) has to look for it in `camera` or `draw`.

## Files

| File | What it holds |
| --- | --- |
| `gaps.js` | the gaps and the book, saved as `neonpowder.gaps.v1` |
| `air.js` | describes a landing: takeoff, what was cleared, the tricks, where it came down |
| `goalData.js`, `goals.js` | the goals, and drawing, counting and saving them (`neonpowder.goals.v1`) |
| `gear.js`, `boardArt.js` | the gear and the board designs (`neonpowder.gear.v1`) |
| `sponsorGear.js`, `sponsorBoards.js` | the sponsors' gear with what earns it, and the printing of their boards |
| `sponsorLine.js` | the sponsor the results thank |
| `hud.js`, `page.js`, `goals.css` | the list on the HUD, the results block and the three menu pages |

## Two bugs this uncovered

Pausing on the frame of a landing scored that landing again on every paused frame, because the controller kept its
report while the clock stood still. Half a second of pause turned a chain of 1 trick into 31. The results screen could
do the same. The controller now clears its one-frame reports when time stops.

`hud.card()`, the hook for a feature's own card, could never be called, because the HUD kept its card element in a
field of the same name. The element is now `hud.cardEl`.

## Tested

`node tools/probe.mjs tools/checks/goals.mjs` runs the real game headless and throws on a failure. It flies over a
lift tower at 30, 60 and 144 fps (46.7, 46.7 and 46.8 m, Toll Free for 200 each time), backflips over one, bails one,
crosses a halfpipe, pauses on a landing, finishes a set, wears the gear and reads the menu and the results. It then
earns each of the 26 locked sponsors' pieces from an empty history, one at a time, and requires one announcement, a tile
that opens and a board print unlike the others. The feature's own work came to about 1 microsecond a frame.

`npm test` covers the rules without the game: all 38 gaps with a made-up landing each, the pay cap, the growth of the
goals, saving, and the gear. An old gear save loads unchanged, our own gear keeps its prices, and each sponsor's piece
opens at its number and not just below it.

These 11 gaps were landed in the real game: Toll Free, Double Toll, Last Stop, Cut the Line, High Wire, Rope Swap, Off
the Hook, Storm Drain, Nosebleed, Fan Mail and Blowhole. Most of those airs were launched by script at a set speed. High
Wire and Rope Swap were ridden up a cable ramp at 20 m/s; at 15 m/s the rider missed the rope.

The HUD and both menu pages were looked at in pictures at 1280 and 390 px, the jackets and boards by day, and four of
each by night.

## Not done or not tested

- The other 27 gaps were checked with made-up landings only, so their difficulty and points are estimates.
- Nobody has played it with a pad or by hand. The check moves the book's focus the way the pad code does.
- The sponsors' numbers (gates, meters, falls) are estimates. Nobody has earned the set by playing.
- The sponsors' boards and jackets were looked at on the rider by day; Yowl and Last Run Mutual also by night.
- Friends seeing the jacket was not tried with two players. Only the reading of the color is tested.
- The four goals that need other features were tested with stand-ins that copy the fields those branches use now
  (`boost.active` and `burning`, the mode id `avalanche`, `machines.hang` with the launch "lift"), never with the real
  features.
- At night, away from the lamps, the boards with thin lines (Contour Lines, Night Grid) are dim.
