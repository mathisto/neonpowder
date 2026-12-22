<!-- vale Vale.Spelling = NO -->

# Career: how it feels to grow

Design, December 22, 2026. Nothing here is built. Constants and line numbers are from `game/src` today;
`controller.js` means `character/controller.js`. Numbers marked **[bench]** come from stepping the real controller in
Node on a flat 15° plane at 60 fps, with only the named constants changed. No person has felt any of them yet. "Flat snow" below means open slope with no ramp,
ridden at 18 m/s.

## The promise

**On your first day you ride today's game with less than half the height and a bit over half the spin, and week by week
the same hill fills with things you can now clear.**

One rule protects the hands: a stat changes how much happens, and never when. The charge always takes 0.6 s
(`CHARGE_T`, `controller.js:80`) and the perfect window stays at 0.45 to 0.55 s (`:100`). Timing learned on day one is
still right on day one hundred.

### The first ten minutes

| Time | What happens | What the hands feel |
|---|---|---|
| 0:00 | Paloma, from the race cast, lends you her helmet film. You ride her run, at today's full values, down one short pitch with one kicker. | Full charge, long hang, a 720 that fits. |
| 0:45 | The film ends. Your own rider stands there: straight legs, bent waist, arms wide. | Steering, braking and camera are the same. The first full charge ticks at the same moment and lifts 1.25 m, not 3.2. |
| 1:30 | A mellow groomer with a rope strung 1.5 m over the snow. You clip it, and it twangs. | The jump button works. The rope says how much is missing. |
| 2:30 | The third clean full-charge landing raises Pop. | The next jump clears the rope, and a 360 now fits on flat snow. Nobody has opened a menu. |
| 4:00 | A small kicker, and room to try that 360. | The first landing that depends on letting go in time. |
| 5:30 | Dot Marrable of Wrongfoot, laundry basket under one arm, wants a tail press held past two fence posts. | The needle falls fast. Two seconds feels long. |
| 7:00 | She pays, and tells you what the trick is called. | The log prints a name where it had printed a shrug. |
| 8:00 | Level 2, one point, spent at the fence. Most people will buy Spin. | A backflip now fits on flat snow. |
| 9:30 | The run ends at a view: the towers of Overshoot (the big jump), a chair rope 6 m up, and a second rope strung at 2 m. | Three things out of reach, all visible. |

If testers ask what is wrong with the board, we have failed, whatever the later hours are like.

## Six attributes

There are 15 steps in all, and the top rung is today's rider. The number of rungs differs because the smallest step a
player can feel differs.

| Stat | Constants, today's value | Rungs | What changes within one run |
|---|---|---|---|
| **Pop** | `JUMP_FULL` 10.6 m/s (`controller.js:79`) | 6.65, 7.8, 9.1, 10.6 | A full pop rises 1.25, 1.7, 2.4, 3.2 m and hangs 0.78, 0.92, 1.07, 1.23 s **[bench]** |
| **Spin** | `SPIN_MAX` 720°/s (`:114`), `FLIP_MAX` 576°/s (`:115`) | 420/340, 500/400, 600/480, 720/576 | See the next table |
| **Edge** | `GRIP` 7.5 (`:74`) | 5.0, 6.1, 7.5 | Linked turns average 42, 47, 52 km/h, and the skid narrows from 22° to 18° to 15° **[bench]** |
| **Tuck** | `DRAG` 0.42 (`:72`), `TUCK` 5.0 (`:70`), tuck's drag cut 0.3 (`:1293`) | 0.72/2.0/0, 0.58/3.2/0, 0.42/5.0/0.3 | On groomed snow a glide holds 88, 98, 115 km/h and a tuck 99, 117, 129 **[bench]** |
| **Balance** | `BAL_FALL` 4.8 and `BAL_NOISE` 3.9 (`:140`, `:142`); `RAIL_BAL_FALL` 3.0 and `RAIL_BAL_NOISE` 3.4 (`:162`, `:164`) | all four × 1.6, 1.35, 1.15, 1 | A model player with 0.28 s reactions holds a press 3.1, 3.9, 4.8, 5.8 s **[bench]** |
| **Nerve** | `BURN_T` 4 s (`features/boost/index.js:22`) | 2.0, 2.8, 4.0 | The boost bar gets longer on screen. The push stays at 16 m/s² (`:24`) |

Pop and Spin are built as a pair. This is the biggest spin that lands clean from flat snow, by rung **[bench]**:

| | Spin 1 | Spin 2 | Spin 3 | Spin 4 |
|---|---|---|---|---|
| **Pop 1** | 180 | 360 | 360 | 360 |
| **Pop 2** | 360 | 360 | 360 | 540 |
| **Pop 3** | 360 | 360 | 540 | 720 |
| **Pop 4** | 360 | 540 | 720 | 720 |

Raise both evenly and each rung is worth one more half turn: 180, 360, 540, 720. A flat-ground backflip arrives at
rung 2 of both. Kickers and built ramps give more at any rung, and the ramps over lift towers solve the throw for the
rider's own speed (`terrain/park.js:863`), so a first-day rider can clear a tower. We want that.

The last Tuck step is largest in powder, where a tuck goes from 91 to 129 km/h **[bench]**. Elsewhere speed is the
hardest step to see. The research found people miss small changes in speed on screen, so each Tuck rung also needs its
own wind, a jacket that stops flapping, and a line in the log when a new number is reached.

### The weakness that stays charming

The pose exists already. `riderStyle` in `figure.js:263` has a `green` setting, "someone on their first day", which AI
beginners use and the player never does (`PLAIN`, `:256`). Career sets it from the stats.

| Stat | What a beginner looks and sounds like |
|---|---|
| Pop | Both heels lift, the board claps down flat, and the rider says "hup" for a jump of any size. |
| Spin | Arms thrown first, hips later. A short 360 comes round with one hand paddling the air. |
| Edge | The turn smears into a fan of snow, with a chatter like a chair dragged over tile. |
| Tuck | More of a bow than a tuck. The jacket fills like a sail. |
| Balance | Windmilling, and a long "whoa" that climbs in pitch with the needle. |
| Nerve | Boost starts with a cough and ends with a yelp. |

Career needs one kindness that today's game lacks. A slam costs 1.7 s (`BAIL_TIME`, `:128`). Beginners will fall
more, so a career fall under 15 m/s should cost about 1.0 s and end sitting up, covered in snow.

**Never a stat, never touched by gear:** turn rate (`TURN` 2.35, `:73`), brakes (`BRAKE` 14, `:71`), how fast a spin
answers the stick (`:1359`), landing angles (`:124` to `:127`) and the camera. Nothing may lower the tap ollie
(`JUMP_TAP` 4.8, `:78`). We also dropped Toughness: a weak start would punish the people who already fall most.

The request asked for weak turning and control as well. We put that into Edge, which widens the arc and leaves the
board pointing where the stick says. One SSX 3 player in the research took low
stats for worse controls, and that is the reaction we fear most.

Edge is the one we trust least. A wider skid may feel like ice, and low grip also eats speed. If it fails the blind
test below, it starts at 6.1 and has one step.

## Which kind of growth does what

| Source | What it gives | Why |
|---|---|---|
| **Feats** | A stat step, once each | The deed proves the player can use the next step. |
| **Points** | A stat step of your choice | Lets anyone pass a feat they hate. Movable at any lodge, for free. |
| **People** | Names, places and requests | Words are a gift only another person can give. |
| **Gear** | A trade | Money buys a style, and can never buy the ladder. |

Each step has one feat, sized for the rung below it:

| Stat | Feats, in order |
|---|---|
| Pop | Three clean full-charge landings. A perfect pop. 1.5 s of air off a park kicker. |
| Spin | A clean 360. A clean flip. A 720, or a flip and a spin in one air. |
| Edge | Five gates in a row. A whole slalom without a miss. |
| Tuck | Six seconds in a tuck without a brake or a bail. 110 km/h. |
| Balance | A two-second press. 15 m of one rail. A tower-to-tower rope. |
| Nerve | Three close calls in one run. Outlast the Drifthound. |

### People teach names

Nothing on the controller is locked. A move nobody has told you about still works. The log just calls it "Some kind of
grab" or "Something upside down", and pays half. The person who knows it gives you the word, and from then on it pays
in full. A veteran who does the move in front of the teacher gets the name at once: "Oh. You know that one."

This fits the code, since `trickName` (`tricks.js:123`) builds every name from tables. Names to hand out: both
manuals, the four chord grabs, Rodeo, Misty and Cork, Nollie, Rope Swap, and the six signature tricks. Each signature
trick already has an obvious owner:

| Trick | Taught by |
|---|---|
| Snow Day, lying back with hands behind the head | Bram Marsh, Big Lump |
| Red-Eye, flat out with the board for wings | Ida Larkspur, Longabout |
| Pocket Watch | Walter Pym, Last Run Mutual |
| Ceiling Fan | Walt Imrie, Kachunk |
| Lantern | Dot Amsel, Halflight |
| Moonlighter, after dark | Perrin, Whom |

### Gear

An item moves two to four things, at least one of them the wrong way. Items that raise the same thing do not stack;
the larger counts. Gear may pass today's value, in the career only. Top speed never passes today's 36 m/s, or 44 with
boost.

A finding that limits speed gear: on groomed snow a tuck already sits on the 36 m/s cap (`RIDE_MAX`, `:57`)
**[bench]**. Wax and fast boards therefore show in a glide, a carve and in powder, and the shop copy should say so.

| Item | Brand | Effect |
|---|---|---|
| The Forty, board | Halflight | `POWDER_DRAG` 1.4 to 1.05 (`:59`), so powder glides at 104 km/h, up from 90 **[bench]**. `GROOM_DRAG` 0.85 to 0.95 (`:62`), grip −12%. The Drifthound surfaces 65 m back instead of 55 |
| The Twelve, board | Halflight | A sketchy landing costs 12% speed, down from 18 (`:870`). Pop −4% |
| The One, board | Halflight | `DRAG` −8%, grip +12%. Spin −15%, presses 20% harder |
| Long Dennis, board | Wrongfoot | Presses 15% easier, sketchy landings cost 10%. Grip −20% above 25 m/s |
| Eight Lefts, board | Wrongfoot | Pop +6% (12% higher), rails 12% steadier. Sketchy landings cost 28% |
| The Gullet, board | Yowl | Pop +6%, sketchy landings cost 12%. Grip −15% |
| The Pull, board | Spare Mug | Presses 12% easier, hard landings cost half (`:869`). Pop −6% |
| The Exception, board | Obergrat | Grip +20%. Presses and rails 20% harder |
| No. 9 Press, bindings | Kachunk | Grip +10%, hard landings cost half. Spin −12% |
| Loose Tolerance, bindings | Kachunk | Presses 12% easier, tweaks pay 260 a second, up from 200. Grip −10% above 20 m/s |
| Steel Toe Boot | Kachunk | Tap ollie 22% higher. Rails 10% harder |
| Second Shift Boot | Kachunk | Grip +8%, old tracks throw you a third less (`BERM_HOP`, `:65`). Spin −5% |
| No. 15 Squeaker, wax | Uncle Slick's | Powder drag 1.4 to 1.2, groomed 0.85 to 0.92 |
| No. 25 Handshake, wax | Uncle Slick's | Groomed 0.85 to 0.76, tracks 0.9 to 0.8. Powder 1.4 to 1.5 |
| No. 32 Soup, wax | Uncle Slick's | Wet snow-gun mounds 2.3 to 1.4 (`:63`), easier pond skims. All other snow drags 5% more |
| The King, jacket | Big Lump | Bails last 1.1 s. `DRAG` +12%, spin −12% |
| The Twin, jacket | Big Lump | Bails last 1.4 s. `DRAG` +5%, spin −5% |
| Foreman Jacket | Obergrat | Tuck's drag cut 0.3 to 0.38. Bails last 1.9 s |
| The Reversible Alibi, jacket | Whom | Once a hunt, the Drifthound starts again from 55 m. No bonus for outlasting it |
| Pump House Shell, jacket | Yowl | Friends' name tags show from further off. The Drifthound surfaces 45 m back |
| Big Mitts, gloves | Yowl | A grab let go in the last 0.12 s no longer spoils the landing (`:866`). Chord grabs lose their extra 100 |
| Brass Section, helmet | Sunday Racket | The first rider to run into you each run leaves you standing (`npc/npcs.js:459`). It rings, and the Drifthound surfaces 45 m back |
| The Lid, beanie | Wrongfoot | Rails 15% steadier in the midnight jam. Hype builds 10% slower |
| Right Angle File Kit, service | Obergrat | Grip +10%, fading over five runs. Rails 10% harder until it does |
| Yowl Original, drink | Yowl | The next chain banks at × 1.25 (`tricks.gain.all`). The next bail spills the whole tank |

Kachunk's No. 27 is the binding on the lent board, and changes nothing.

**`feel` lines we cannot honor:**

- Obergrat's three pairs of skis. The player has no skis.
- Everything about warmth, hunger, rest and lift lines: most of Spare Mug and half of Big Lump. The game has no cold.
- Team Photo and The Backward Lesson. Riding switch carries no penalty today, and we should not add one to sell a cure.
- Goggles that let you "see sooner" or wider. That would make sight a stat. Offer contrast as a free option.
- The O, Which Way and The Early Coat. Other riders do not read a face or guess a turn.
- Both Ears hears ice, and there is none. Fitted Sheets counts a landing on the seat, which we do not detect.
- "Turns answer sooner" on the No. 27. Turns already answer at once.
- No. 5 Nail needs a snow temperature. The other waxes map to the kinds of snow we have.

## Levels

Twelve levels. The first costs 100 XP and each one after it 50 more, so 3,850 in all. The amounts are first guesses.

| Deed | XP |
|---|---|
| A request finished; its bonus | 100; 50 |
| A stat feat | 60 |
| A named gap, first time | 40 |
| A trick name, first time | 10 |
| A place or run bettered | the gain only, up to 25 |
| Any run finished | 10 |

The 38 gaps are worth 1,520 and the 15 feats 900. The rest has to come from people and places. A player who only
repeats one easy trick earns the floor of 10, and needs 385 runs. Repeats already fade to 0.6 in the score
(`tricks.js:433`), and XP never reads the score.

**Every level gives one thing.** Even levels give a point, six in all. Odd levels give an introduction: somebody calls
from a new place. Points can therefore cover six of the 15 steps, and nine must be ridden for.

**After the cap** the body stops growing and the name keeps going. Each stat has a master feat that pays in style: a
spray color, a grab pose, a board edge that changes with speed. A brand offers a pro model with your numbers on it.
First-Day Rider, all rungs at 1, pays double for anyone who wants the hard way down.

**The ceiling should be today's free-ride rider.** Jump lines are built for about 18 m/s and allow about 20; at 21.5 a
perfect release lands 3.5 m short of the third lip. Trees are cleared 185 m past each kicker, as far as a boosted jump
flies. A stronger rider would outgrow the hill, and every rival, ghost and Drifthound tuned against today's numbers.

## Fairness

| Mode | Rider | Change |
|---|---|---|
| Free ride, timed runs, Hunted, avalanche, races, jam | Today's | None. Open from the first visit, with the same records |
| Daily run, challenge links, any shared board we add | Today's | None |
| Rooms, tag, hot potato | Today's | None. Career clothes and board art may come along |
| Career, with its own hunts, races and jams | Yours, plus gear | Own records and lines, with the level beside each |

Career writes to new storage keys and never to the present ones, such as `corduroy.records.v1`, `neonpowder.lines.v1`
or `neonpowder.daily.v1`. A career ghost carries its rungs and gear, which needs a new field in `daily/codec.js`.
Finding a gap in the career marks the shared book too, since that can only help.

Two facts about the code matter here. The constants belong to the module, and AI riders run the same controller, so
they must become values on each rider or the whole hill turns into beginners. The halfpipe takes its own copy
(`:362`). And the Drifthound works out its pace from its own copy of today's numbers (`npc/drifthound.js:95`). A
rung-1 rider tucks at 99 km/h on groomed snow; the copy assumes 129. It has to read the career rider, or every hunt is
lost.

## Three ideas only this game could do

We found none of these in the research notes.

**The Drifthound runs your old line.** In a career hunt it follows the fastest line you have ever ridden down that
stretch, in the cyan track the snow still holds, at the speed you rode it. To get away you must be better than you
were. If you do, tonight's line is the one it learns. Its pace is already a function a mode can supply
(`drifthound.js:258`), and lines are already carved back into the snow. Today it runs straight at the rider, so it
would have to learn to follow one. Judgment: the best of the three, and it turns growth into something with teeth. It
needs a new store, since we keep the best-scoring line and not the fastest, and it only works on a hill you return to.
Players may miss the point unless the track is plain to see. Build it second.

**Your habits become the piste.** On the home hill, snow you ride often packs down. Deep powder glides at 90 km/h, a
track at 112 and a groomed run at 115 with today's rider. After enough passes your line gets its corduroy, a sign and
a name you choose, and AI riders start using it. Judgment: the most beautiful, and the truest to this game's snow. It
also pays people to repeat one line, so a packed run must lose grip until new snow falls. Many lines at once may cost
too much in the track test each frame. Prototype before promising.

**One jump, two of you.** At level 1 the game quietly keeps four seconds of you off the first kicker. At level 12 it
films the same kicker again, both riders in the air together, and offers the video. Judgment: cheap and shareable, and
no help to minute-by-minute play. The ghost format is too coarse for a close-up at 5 samples a second, so we must keep
the replay recorder's data. Worth it as an ending.

We set aside a stat for how far your board lights the night, because it would sell sight. We also like that the daily
list repeats after 400 days: your ghost could be waiting there. Almost nobody would see it.

## Riskiest assumptions

| Assumption | Cheapest test | Measure, and what fails it |
|---|---|---|
| Rung 1 feels like a beginner and not like bad controls | A page flag that sets the rungs, on an existing gentle run. Eight people, ten minutes, no explanation | Unprompted complaints about controls. Three of eight fails it, and everyone starts one rung up |
| Each step can be felt | The same flag, two blind runs with one stat a rung apart | Which run had more? Under three in four, the step grows. Expect Tuck and Edge to struggle |
| Low Edge is not ice | The same session, slalom only | Gates missed, and the word "slippery" |
| The hill works for a weak rider | `tools/checks/difficulty.mjs` with its casual and decent riders at each rung | Falls a minute, park features cleared, seconds survived. More than twice today's falls fails it |
| Half pay for a nameless trick charms people | Swap the log strings for one session | Do they ask what it was called, or call it a bug? |
| The ladder lasts the right time | A script: XP per run by skill, against four play habits | Longest gap without a step. Over 20 minutes fails it |
| The Drifthound on your line reads as you | Feed it one recorded line, on one hill | Do testers say "that's my line" before we do? |

The first test decides the rest, and it needs only the rung flag and a groomer. We would run it before writing a
single request.
