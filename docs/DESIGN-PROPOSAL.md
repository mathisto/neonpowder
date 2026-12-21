<!-- vale Deliverator.Headings = NO -->
# Design proposal: progression, rivals and the next big swings
<!-- vale Deliverator.Headings = YES -->

The riding is good now. Charge, pop, spin, grab, land, chain, the perfect pop and the rail charge all respond the
way a player expects, and the snow under the board is the best-looking thing in the game. What the game lacks is
a reason for the next run to differ from the last one. This proposal covers the four systems the owner asked
about (rider stats, boards and money, other riders, weapons), then the changes we would make to what exists,
then the bigger swings. It ends with a build order.

Numbers below that name a constant are the current tuning in `game/src/character/controller.js`.

## What we would change in the game as it stands

1. **A results screen after a timed run.** The run card is a line in the HUD and then it is gone. A run should end
   on a full screen: score, best trick, longest chain, gates, perfect pops, the place against the saved runs,
   and the two buttons a player wants next (ride again, free ride). It is also where money and experience would
   land later, so it comes first.
2. **A first run that teaches.** The controls live in a two-line hint at the bottom of the screen. A new player
   should get three prompts the first time each matters: hold and release to jump on the first kicker, spin in
   the air on the first big air, and press for a manual on flat snow. After that the hint line can go, or shrink
   to the pause menu.
3. **A mountain with a shape.** The park is a grid of cells, each holding one feature chosen by a hash, so every
   hundred meters looks like the last. Real resorts have zones. We would lay the hill out in bands: a gentle
   bunny area at the top where the beginners ride, the main park with kickers and rails, a halfpipe lane, a
   tree run, and a flank of deep untouched powder. The cell system can stay; the zone decides which features a cell may
   hold.
4. **A quieter HUD while riding.** The records panel, the trick log, the score, the rank and the hints are all
   on screen at once. The records panel could appear only on a new record and in the pause menu, which frees the
   top-right corner for the YouTube card and the AI riders' names.
5. **Measure on a weaker GPU.** The SNOWFLOW renderer was built as a tech demo at "ultra". Before anyone else
   plays it, we should measure frame time on an integrated GPU and make sure the Balanced preset holds 60 fps
   there. Nobody has measured that yet.
6. **The font.** Black Crush is a personal-use demo. A public release needs a commercial license from Figuree
   Studio or a free display face with a similar cut.

## Rider stats

A rider starts at level 0 and earns experience from score. Each level gives one point to spend on six stats.
Each stat moves real constants, within a narrow band: at level 0 a rider is noticeably weaker than today's
tuning, fully trained a little stronger, and today's tuning sits in the middle. A narrow band matters because
these are the same constants a player's hands learn; if Spin doubled with levels, a player's timing from last
week would stop working.

| Stat | What it changes | Level 0 | Today | Maxed |
|---|---|---|---|---|
| Pop | full-charge jump `JUMP_FULL` 10.6 m/s, perfect window `PERFECT_LO`..`PERFECT_HI` | 9.4, 0.07 s wide | 10.6, 0.10 s | 11.6, 0.13 s |
| Spin | top spin rate `SPIN_MAX` 4π rad/s and how fast it spins up | 0.85x | 1x | 1.12x |
| Edge | carve turn rate `TURN` 2.35 rad/s, grip `GRIP` 7.5, power carve | 0.88x | 1x | 1.1x |
| Speed | tuck thrust `TUCK` 5.0, top speed | 0.9x | 1x | 1.08x |
| Balance | manual wobble `BAL_FALL` 4.2, clean landing tolerance `CLEAN_SPIN` 26° | wobblier, 20° | 26° | steadier, 31° |
| Weight | collisions with other riders, sink in powder | light | medium | heavy (a choice, see below) |

Weight is the one stat with a cost: a heavy rider knocks others over and holds a line through a crowd, but sinks
deeper in powder and spins up slower. Moving points costs money, so a build is a decision without being a trap.

## Boards and money

Money comes from runs (a share of the score), from challenges (land a 900, clear a slalom clean, a perfect pop
off every kicker in a lane), and from knocking rivals down in the race mode below. It buys boards, outfits and
stat resets. Outfits are cosmetic only. There is no real-money anything.

A board multiplies the rider's stats, so the same rider rides differently on each:

| Board | Character | Trade |
|---|---|---|
| All-mountain | the starter, no multipliers | none |
| Park twin | spins up fast, presses easily, lands switch clean | lower top speed |
| Free-ride | fast and grippy in a carve, stable at speed | spins slowly |
| Powder swallowtail | floats in deep snow, carves wide | stiff in the park, slow to spin |
| Jib board | long rail grinds, wide balance window on rails and manuals | sketchy on big airs |

Each board also has a look in the board shader (the `topColor` and `stripeColor` uniforms already exist), so a
shop can show it on the rider.

## Other riders

AI riders are being built tonight: beginners who crawl and fall, cruisers, and park riders who hit features.
Stats give their collisions meaning. When two riders meet, compare momentum (weight times speed) and each one's
Balance: the one with less momentum goes down unless their Balance is much higher. That makes Weight and Balance
two different answers to the same problem, and it means a heavy player can plow through a crowd of beginners
while a light, balanced one slips through it. Named rivals (a handful of park riders with their own outfits and
stat builds) can show up across runs, post scores to the run history, and appear in the results screen as
"beat Vex by 1,200".

## Weapons

We think combat belongs in its own mode rather than in free riding. Trick scoring rewards flow and a clean line,
and a chain swing that knocks the player over would punish exactly what the rest of the game teaches. Road Rash
worked because it was a race. So we propose a **brawl race**: a downhill race against six AI rivals through
checkpoint gates, with punches and kicks while riding side by side, and pickups (a chain, a ski pole, a snowball
volley) from crates along the course. A knocked-down rival tumbles and loses ten seconds, ski patrol takes the
place of Road Rash's police, and money is paid for placing and for knockdowns. Weight and Balance carry straight
into it.

## Bigger swings

- **Ghost runs.** Record the player's inputs or transforms every frame of a timed run and replay the best one as
  a translucent rider. A ghost file is small enough to share as a link, which gives asynchronous multiplayer with
  no server at all, and it reuses the AI rider renderer.
- **Fresh tracks.** The snow already keeps every trench the board cuts. Score untracked powder: a bonus for
  carving snow that neither an AI rider nor an earlier run has touched. It turns the deformation system, the most
  impressive tech in the game, into a scoring rule.
- **Daily mountain.** A date-seeded park layout with one shared leaderboard per day.
- **Avalanche run.** A mode where a slab releases behind the rider and the run is an escape, with the spray and
  deformation systems doing the work.
- **Music the lights react to.** The floodlights and rail glow could pulse with the built-in tracks. YouTube's
  player does not expose its audio to the page, so this works only with our own tracks.
- **Photo mode.** Freeze time (`S.freezeTime` already exists), free camera, depth of field and the neon palette:
  players share screenshots, and screenshots sell a game.
- **Weather and time of day.** A run that starts at dusk and ends under the aurora.

## Lodges and quests

Proposed 2026-12-21, from the owner's idea of stops on the way down where people hand out quests for gear,
experience, stats and short boosts.

- **Where.** A lodge every 1.2 km or so down the run, placed by the same deterministic hash as the trees and
  kickers, so a stretch of mountain always has the same lodge. Each is a warm-lit cabin with a deck beside the
  run, a fire pit and three or four people standing on the deck, readable from 200 m at night by its windows.
- **Stopping.** Riding onto the deck under 3 m/s opens the lodge card; riding past costs nothing. A timed run
  keeps its clock running, so stopping is a choice in a run and free in free riding.
- **The card.** One screen in the pause menu's style: who is asking, one line of what they want, the reward,
  and one button to accept. One quest is active at a time, shown as a single line under the speed readout.
- **Quests built from systems we already have**, so each costs little more than its text and a check:
  - a trick ask: "Land a 540 off the next kicker" (the trick report);
  - a courier run: carry a thermos to the next lodge without a bail (bails fail it);
  - a grudge: knock down a named rowdy rider (fights);
  - a pipe score: one chain of 20,000 in the halfpipe lane;
  - a gate run: a slalom streak of six;
  - a search: a lost board or shovel somewhere in the trees (weapon pickups);
  - a cable stunt: two seconds of air under the lift cables.
- **Rewards.** Gear (boards, scarves, weapons), experience toward the rider stats proposed above, and short
  boosts that change how the next minutes play:
  - Hot cocoa: stamina refills 50% faster for three minutes.
  - Fresh wax: 5% more top speed until the next bail.
  - Liquid courage: tricks score 10% more, and rail and manual balance get 20% noisier.
- **First build.** One lodge type, the trick ask, the courier run and the grudge, with boosts as the only
  reward. Gear and experience follow once the board picker and stats exist. The risk is flow: if stops feel
  like menus, players skip them, so the card must open and close with one button each.

## Clothing, the scarf and the board

- **Simpler clothes, one moving piece.** The cloth parts (cape and hood) pass through each other and through
  the legs and elbows, because nothing stops one cloth layer from crossing another. Replace them with static
  puffy jackets and snow pants skinned to the skeleton, slightly oversized so the body never shows through,
  and keep the motion in one scarf: a chain of 10 to 12 points pinned at the neck, integrated each frame,
  pulled back by the wind of the rider's speed, and pushed out of two capsules (torso and head). The scarf
  is the one thing that streams behind a fast rider, and with only capsules to avoid it cannot clip.
- **The board.** Done 2026-12-21: round tips and a neon rim (see `GAMEPLAY.md`, The board). Next, board
  graphics: top-sheet art generated from the prompts in `ART-PROMPTS.md`, chosen in a board picker.

## Build order

1. Results screen and the first-run prompts. They make every later system visible.
2. Zones on the mountain (bunny area, park, pipe lane, trees, powder).
3. Rider stats and experience, with the narrow bands above.
4. Money, the board shop and outfits.
5. Ghost runs, then the daily mountain.
6. The brawl race mode, once AI riders and stats exist.

The decision that most shapes the rest is whether weapons live only in a separate race mode, as we recommend,
or in free riding too. **Decided (2026-12-21): free riding too.** Fights come to the open mountain, with a pause
menu switch to turn them off or limit them to riders who were hit first; the brawl race stays on the list.
