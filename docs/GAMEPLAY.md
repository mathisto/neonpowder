# Gameplay: controls, tricks, park

This records what M1 built and which research findings shaped it. The research itself is in
`research/05-controls.md` (control schemes across SSX, Tony Hawk, skate., Steep, Riders Republic and
others) and `research/06-park-and-tricks.md` (park features, trick vocabulary, scoring, judging).

## Controls

Open the pause menu with Escape, P or Menu/Start, then choose Controls for the full action list and
controller or keyboard/mouse diagrams. The table below lists defaults. Keyboard and mouse bindings can
have a primary and alternate assignment, be cleared or reset, and are saved locally. Conflicts are
resolved explicitly; ground and air actions can share a key. Classic and Advanced remain controller presets.
The on-screen Pause button keeps the menu reachable if both keyboard pause bindings are cleared.

| Action | Gamepad (standard mapping) | Keyboard and mouse |
|---|---|---|
| Carve | Left stick | A / D or arrows, or hold right click and move the mouse sideways |
| Tuck, brake | RT, LT | W, S on the snow |
| Jump | Hold A to crouch, release; tap it again on landing to bunny hop | Hold Space or left click, release |
| Halfpipe transfer | Press D-pad down while climbing the wall | Press F while climbing the wall |
| Tweak a grab | Hold A in the air while grabbing | Hold Space in the air while grabbing |
| Spin, flip | Left stick in the air (diagonal is off-axis) | A/D spin, W/S flip in the air |
| Grabs | X Indy, B Melon, Y Method, RB Nose, LB Tail | `J` Indy, `K` Melon, `L` Method, `I` Nose, `U` Tail |
| Chord grabs | X+B Stalefish, X+Y Mute, Y+B Japan, all three Rocket | the same chords on `J`, `K`, `L` |
| Nose, tail manual | Left stick up or down on the snow | `Q`, `E` |
| Swing, shove, snowball | X, B, Y on the snow | `J`, `K`, `L` on the snow |
| Boost | L3 on the snow; click again to stop | Hold `Shift` on the snow |
| Signature trick, with a full tank | LB+RB in the air (L3+R3 in Advanced) | `Shift` in the air |
| Hang from a chairlift chair | Hold any grab in the air beside it; A lets go | the same; `Space` lets go |
| Watch the replay | From the results screen | `V` |
| Rail balance, hop sideways | Left stick left or right; held at the release, the hop goes that way | A / D |
| Timed run | D-pad left starts or restarts | `R` |
| Look | Right stick | Click to capture the mouse, then move it |
| Reset the camera | Click the right stick (R3); in Advanced, on the snow only, since R3 is the Tail grab in the air | `C` |
| Camera distance | D-pad up and down | Mouse wheel |
| Night riding | D-pad right | `T` |
| Mute | n/a | `M` |
| Next music track | View (Back) | `N` |
| Pause menu | Menu (Start) | Escape or P |
| Pad scheme | Choose Classic or Advanced under Controls | the same menu |

The view swings back behind the rider 1.2 s after the mouse or stick stops moving. Resetting the camera puts it
behind the rider at the default height and distance at once. Speed in km/h is optional in the HUD settings.
The default contextual HUD shows riding information when relevant; detailed and hidden presets are also
available. Records and history are available while paused. Goals appear while riding only when explicitly
pinned; no goal is pinned by default. Riding tips can be revisited, and showing a tip does not mark its action learned.

A tap pop (under a third of a full charge) is a bunny hop: it adds 0.95 m/s along the board, and each further
hop within 1.2 s adds 72% of the one before, so a burst is worth about 12 km/h and none adds past 22 m/s
(79 km/h). On a downhill, hopping is slower than riding, because the board gains nothing from the slope in the
air. In a halfpipe, one tap on the floor per crossing keeps the pendulum going.

Holding jump through a grab in the air tweaks it: the body rolls over the grab, the trick is named "Tweaked"
after 0.2 s of it, and each second of tweak adds 200 points (up to 300). Jump still held on landing does not
start a new charge; the next jump waits for a fresh press.

Mouse steering works like the right-drag in World of Warcraft: while right click is held, sideways mouse motion
pushes a virtual stick that springs back to center (so a flick is a short carve and a steady drag holds one),
the camera stays behind the rider, and in the air the same motion spins. With left click as the jump, the
whole run can be ridden with the mouse alone: steer with the right button held, then charge a jump with the
left. The game reads every connected gamepad and ignores one until it sends input, because Windows (and
Steam's controller proxy) can list a silent device ahead of the pad in hand.

The table shows the Classic pad scheme, which copies SSX: the left stick does everything in the air. The
Advanced scheme is the default. It gives each rotation its own control, so spin and flip can be held at
different strengths:

| Action | Advanced pad |
|---|---|
| Spin clockwise, counterclockwise (seen from above) | RB, LB |
| Lean forward | RT: up to three quarters of the pull tucks, a full squeeze is a nose manual; a front flip in the air |
| Lean back | LT: up to three quarters brakes, a full squeeze is a tail manual; a backflip in the air |
| Power carve | Left stick left or right plus the bumper on the same side |
| Nose, Tail grab | L3, R3 (the bumpers are busy spinning) |

Trigger pressure sets the flip speed, and the left stick still spins and flips on top of the buttons. A
trigger held through takeoff does not flip until it is let off, the same latch the stick has, so tucking into
a jump does not throw a front flip. In Advanced the stick's forward and back do nothing on the snow, so a
carve cannot start a manual by accident. The scheme is saved between sessions.

## Decisions

- **Air rotation on the left stick, as in SSX.** The research found stick-driven trick schemes (skate., Steep,
  Shredders) praised for feel but criticized for missed inputs and readability, with Steep's taking the
  harshest reviews. SSX Tricky and SSX 3 rotate with the movement stick, which keeps the right stick free for
  the camera. The controls agent recommended right-stick rotation; we rejected that because it would take
  the camera away from the player in the air.
- **Hold to charge, release to jump.** SSX Tricky, SSX 3 and THPS all charge on a held button. The charge
  curve eases in, so the last of a 0.6 s hold is worth the most: a tap clears about 0.7 m, half a charge
  1.6 m, a full charge 3.4 m on the open slope. A bar under the rider fills while charging, the pad buzzes
  harder as it builds and ticks when it is full, snow kicks up off the tail of the board more thickly as
  the charge grows (a ring of it at full), and the release kicks the camera. The charge makes no sound. A berm or crest hop
  keeps a held charge; let go in the air and the jump fires on touchdown.
- **A held stick does not trick off a bump.** Holding W to tuck, or a carve, over a mogul used to throw a
  flip or spin. Now an axis held at takeoff does nothing in the air until it returns near center. A
  deliberate jump still lets a held carve pre-wind the spin, as in SSX; W and S always need a fresh press.
- **Rotation finishes itself.** Releasing the stick carries a spin to the next 180 and a flip to the next 360,
  as SSX does. The skill is timing the input against the airtime. Spins run at 720°/s and flips at 576°/s,
  so a 360 fits a charged jump on the open slope and bigger spins need a kicker.
- **Forgiving landings.** Within 26° of a clean angle lands clean, within 54° lands sketchy (18% speed
  lost, half points), beyond that bails. Holding a grab into the landing makes it sketchy.
- **Names follow real composition:** direction, flip family and count, spin, grab. For example "BS Double
  Cork 1080 Tweaked Indy". From switch, frontside spins are called Cab.
- **One air can hold several tricks.** A rotation started after the last one finished is a new trick, so
  "BS 180 Method + Switch Backflip" is two tricks in one air, each named and scored.
- **Chains, as in Tony Hawk.** Every trick landed within 3.5 s of the last (on the snow; air and rails do not
  count down) joins the chain. The chain's points multiply by how many tricks it holds, up to 12, and bank
  into the score when the window runs out. A bail loses the whole chain. A small ollie with a grab counts as
  a trick, which is how to link features that are far apart.
- **Points.** Rotation (120 per 180°, 450 per flip, 1.4x when both), grabs (150 plus 250 per second held),
  and the air itself (220 per second past 0.5 s, 25 per metre of height, 4 per metre of distance). A
  sketchy landing halves the air's points. Repeating a trick within the last eight decays it by 0.6x per
  repeat.
- **Style rank.** A meter in the spirit of character-action rank meters, with our own snow ranks: Dusting,
  Flurry, Squall, Blizzard, Whiteout, Avalanche. Tricks fill it; speed and hard carving slow its drain;
  two seconds without a trick starts the drain; a bail takes most of it. The rank multiplies every chain
  banked while it holds, from 1x to 3x.
- **Bails hurt.** The body keeps its rotation and cartwheels down the hill for 1.7 s, the world drops to
  a crawl for a moment, the screen flashes red at the edges, the pad slams twice, a ring of snow blows out
  and the sound is a body hit; a hard one (over 0.7) breaks a bone too. The body is thrown up off the snow and bounces
  two or three times, each bounce lower, with its own crunch, thump, puff of snow and camera kick. The card
  names an injury from what hit first: the head when the rider lands upside down, the back or chest when
  the flip is half round, a shoulder when the spin is off, the knees or a hip otherwise; a rider or a punch
  takes a shoulder or the chest, a tree or a tower the chest or shoulder (the head when hard), a nose
  washout the wrists and a tail washout the tailbone. Over 0.7 of a full hit picks from the bad list. The
  card adds an invented "est. bill" for the injury, from nothing for a bitten tongue to about $58,000 for a
  cracked vertebra (`INJURIES` in `character/tricks.js`).
- **Records** persist in the browser's local storage: hang time, distance, height, top speed, rotation,
  flips, best trick, best chain and longest chain.

## Sound

All sound is synthesized with the Web Audio API in `src/audio/sfx.js`; no samples ship yet. Wind is
band-passed noise that rises with speed, gusts, and pans through a carve. The carve hiss is low and soft
in powder and bright in a packed track. Rails scrape, spins whoosh, a charge rises in pitch, and landings,
chains and rank changes each have a short cue. Music is a shuffled playlist of four CC0 tracks from OpenGameArt, credited in
`game/public/music/CREDITS.md` and on screen as each starts. A bail muffles and ducks the music for a
moment. Other candidates, with licenses, are in `research/07-audio-sources.md`.

## The park

Kickers and rails come from a deterministic grid of 34 by 120 m cells. About 40% of cells hold a kicker
(1.1 to 2.6 m high, 4.5 to 8.5 m long) and 22% hold a rail (9 to 17 m) with a small feed ramp in front.
Riding straight into a feed puts the rider on the rail. The board's angle on contact picks a 50-50 or a
boardslide.

Kickers are part of the terrain bake, so they render as snow, take shadows and get carved. The CPU adds the
same formula exactly, which keeps the lip's angle sharp for the physics. `src/terrain/park.js` generates
the WGSL the bake uses, so the two cannot drift apart.

### Park lines

Research: `research/15-park-lines.md`. About one cell in ten starts a line that runs down that cell and the
next one (about 240 m), so a line takes about 21% of the cells. Lines start on every fourth row, with a
different phase in each column, and never at the start area or next to a halfpipe. Each line sits on a
straight lane with a small random yaw, and a clear runout past its last feature keeps trees out of the
landing. There are three types, in equal shares:

| Line | Features, distance from the first foot |
| --- | --- |
| Jump line | kickers of 1.3, 1.6, 1.9 and 2.3 m at 0, 62, 124 and 186 m |
| Jib line | down rail 12 m, box 10 m, kinked rail 11 m, rainbow rail 10 m, down rail 14 m, 29 to 31 m apart |
| Mixed line | 1.7 m kicker, kinked rail, box, 2.0 m kicker, down rail |

Kinked and rainbow rails are polylines; the trick name gets the shape ("Kink 50-50", "Rainbow 50-50", "Box
50-50"). A pair of line features shares one floodlight tower at night.

We rode each line with a scripted rider:

- **Jump line at 18 m/s.** A full pop flies 34 to 37 m (1.8 to 2.0 s) and lands 22 to 25 m before the next
  lip; a perfect release flies 35 to 40 m and lands 18 m short. No pop flies 16 to 20 m. Every landing was
  clean, and speed stayed between 15 and 19 m/s. At 21.5 m/s a perfect release flies 42 to 53 m and lands
  only 3.5 m before the third lip, so the line is built for about 18 m/s and allows up to about 20.
- **Jib line at 15 m/s.** Rolling off each rail locked all five (12, 10, 11, 10 and 14 m of grind) with
  roll-off air of 4 to 7.5 m. A full pop off a rail flies 31 to 40 m and skips the next feature.
- **Mixed line at 16 m/s.** Kicker (36 m of air), kink, box, kicker (37 m), down rail, all clean, at 14 to
  21 m/s.

AI park riders pick line features too. They size each charge so the predicted landing falls at least 16 m
before the next foot, roll off rails mid-line, and keep their target through a crest hop on the way in. In
the browser an AI rider cleared every feature of all three lines.

Frame time at a line, 1024 by 768 at full resolution with the clock frozen: CPU frame median 2.0 and 1.9 ms
and GPU median 1.5 and 1.4 ms with lines, against 1.8 and 1.9 ms CPU and 1.5 and 1.6 ms GPU before. The
difference is within run-to-run noise.

## Old tracks

The snow carries the lines of earlier riders: deterministic S-curves stamped into the deformation buffer
as they come into range. Crossing one at an angle pops the board up a little. Riding inside one is faster
than breaking fresh powder: drag gives a top speed of about 31 m/s in a track and about 25 m/s in powder.
Other riders' lines count too: the last 84 m each rider cut (45 s at most) is kept, and riding across one
gives the same small hop as an old track, a little softer as the line ages (`npc/wakes.js`).
When persistence lands, recorded runs replace these generated ones.

## Park markings, night riding and spray (M3)

Research: `research/08-park-visibility-and-night.md`, `research/09-board-and-outfit.md` and
`research/10-snow-spray.md`.

- **Dyed snow marks every feature.** The snow shader draws a band across each kicker's lip, lines down its
  sides and dashed lead-in lines up to 46 m back, from the same placement code the height bake uses, so
  the paint can never drift off a ramp. Kickers are colored by size: green under 1.6 m, blue under 2.1 m,
  red above. Rail feeds and rails are yellow. Carving through the dye breaks it up. Real parks mark
  features by size class; we found no primary source for dye lines on lips, so the lines are our call.
- **Rails stay on the snow.** Two bugs made rails float. A rail built before the terrain mirror reached it
  read its height from the mirror's clamped edge, tens of meters off. The clearance pass also checked
  points at the feed's lip, where the rail sits 0.1 m up by design, and divided that shortfall by a small
  fraction, which threw the far end meters up. Rails now build only inside the mirror, rebuild when it
  moves, skip the first 1.2 m in the clearance pass, and end before a dip rather than bridge it. A sweep
  of 213 rails over 1 km of slope found none more than 0.95 m above the snow.
- **Only tricks raise the style rank.** Riding fast and carving still feed the meter, but only up to one
  point below the next rank, and Straight Air no longer feeds it at all. Riding slows the drain to a
  third, so a hard carve holds the meter and a straight tuck lets it sink.
- **Night riding.** Moonlight replaces the sun through the settings, so sky, fog and ambient follow from
  one solve. Floodlight pylons 10 to 13 m tall stand on a jittered 56 by 70 m grid, clear of every
  feature. The eight lamps nearest the view feed the shared light pool as downward cones; it lights the
  snow, rider, board, rails, spray and wake. Lamps fade at the cut-off, so a pool never pops. Snow falls
  only inside lit cones, where it shows, and each lamp has a glow for the bloom and a faint beam.
- **Spray comes off the edge.** The swept wave surface read as wings lifting the snow, so it is off (the
  settings overlay can bring it back). The board now throws clumps, a plume and a hanging haze from the
  loaded edge on the outside of the turn and the tail, scaled by edge angle and speed, with a burst on a
  sideways slash. Packed track throws fewer, flatter chunks and almost no cloud. The carved trench is
  about a third as deep, with lower, wider berms.
- **The rider dresses for the mountain.** The robe is now a hip-length shell jacket in signal orange with
  a teal yoke and a mustard gaiter, over baggy charcoal pants. The board has a black topsheet with orange
  chevrons. Rails are powder-coated yellow to match their dye.
- **The camera zooms** from 2.6 to 16 m, and the distance persists between sessions.

## Modes, and what else is on the hill

The Modes page of the pause menu starts any of these, and the run button repeats the last one.

| Mode | What it is | Ranked by | Details |
|---|---|---|---|
| Timed run | 1, 2, 3 or 5 minutes, with the Drifthound at the end | Score | Below |
| Daily run | One mountain a day, two minutes; the first finished run counts | Score | `features/daily.md` |
| Hunted | No clock, only the Drifthound | Time survived | `features/hunt.md` |
| Avalanche run | The slope lets go behind the rider | Distance | `features/avalanche.md` |
| Race | Three named rivals and eight to ten checkpoints | Time | `features/rivals.md` |
| Midnight rail jam | Sixty seconds on five rails at night, with a crowd | Score | `features/rivals.md` |
| Tag | Alone against AI riders, or with friends in a room | Least time as it | `features/party.md` |
| Hot potato | A snowball with a lit fuse | Last one standing | `features/party.md` |

These are there in every mode that leaves room for them:

- **Boost.** Tricks, gates and close calls fill a tank. Shift (L3 on a pad) burns it for speed. In the air a full tank buys
  a signature trick: Shift, LB and RB on the Classic pad, or L3 and R3 on Advanced (`features/boost.md`).
- **Gaps, goals and gear.** 38 named landings, three goals open at a time, and jackets, boards and edge glows earned by
  riding (`features/goals.md`).
- **Landmarks.** A jump built for eight seconds of air, a pond to skim and a whale with a tunnel through it
  (`features/landmarks.md`).
- **Machines.** Snowcats, gondolas and a helicopter to land on, and chairlift chairs to hang from (`features/machines.md`).
- **Music that follows the ride**, and the aurora hour (`features/soundtrack.md`).
- **Replays.** V plays the last moments from film angles and can save them as a video (`features/clips.md`).

## Trick log, runs, slalom and manuals (M4)

- **Trick log.** Everything landed, banked or bailed scrolls up a log on the left, newest at the bottom, with
  older lines fading. The overlay's Game group sets how many lines show (12 by default, 0 hides it).
- **Timed runs.** `R` or D-pad left starts a run of two minutes (the overlay sets the length), from a score
  of zero and an empty style meter. At the buzzer a trick in the air still counts: the run waits up to 8 s for
  the landing and the chain to bank. Each run is saved (the last 100) with its score, tricks, bails, gates and
  best trick, and the result card gives its place among runs of the same length. Lifetime totals (runs,
  tricks, bails, gates, distance) count free riding too.
- **Manuals.** A lean puts the board on one end, Tony Hawk style. The front end is the nose riding regular and
  the tail riding switch. A manual holds the chain open, so it links an air to the next one, and one held
  0.4 s or longer scores by its length. A balance needle drifts away from center, faster the longer the press
  lasts; steering pushes it back. With no correction it reaches an end in 2 to 3 s (1.8 to 2.9 s measured)
  and the rider washes out, losing the chain. A hop off a bump under 0.4 s does not end it. Leaving a manual on the front end with a
  jump is a nollie, which names and lifts the first trick of the air ("Nollie BS 360"), or scores on its own.
- **Slalom.** Some of the park's empty cells hold a course of 6 to 8 gates, 16 m apart down the fall line and
  offset to alternate sides, red and blue in turn as on a race hill. Each gate holds the chain open and adds to
  a gate streak, which resets on a miss or a bail. Each gate pays 50 points times the streak's multiplier, which
  starts at ×1 and steps up one every three gates in a row, to ×8; the gate card shows the count and the
  multiplier, and each step up gets a log line and a chime. A course or a tree run can be joined at any gate, and
  after a miss it picks up again at the next one. Three gates or more in a row score as a trick; a clean course
  scores half again, or a quarter when it was joined partway down. An autopilot cleared a whole course at 13
  to 17 m/s, using the power carve for 6% of the time.
- **Power carve.** Advanced only: the stick and the bumper on the same side turn two and a half times as hard
  and brake hard, for snapping between gates.
- **Ramp spotlights.** At night every kicker and rail gets a 7.5 m spotlight tower 14 m before it and off to
  one side, aimed at the lip, so features read from far up the hill. The spot lamps share the eight-light pool
  with the pylon lamps; the color slot carries each floodlight's aim, so no new shader uniforms were needed.
- **The center of the HUD** is one column: the live readout and the trick card share the top, and the chain
  sits under them, so a long trick name pushes the chain down instead of running into it.

## Solid towers, glowing rails, chord grabs

- **Light towers are solid** at night: running into a pole at 4 m/s or more crashes the rider (a bail that
  costs the chain), bounces them back off it, and turns them past it so getting up is not a second run at it.
  Sliding or drifting against a pole only leans on it.
- **Rails glow** at night like amber LED strips, brightest on their sides, so a rail reads as a lit line from up
  the hill.
- **Chord grabs.** X, B and Y act as modifiers: two or three held together pick one of four more grabs, worth
  100 more than a one-button grab. A one-button grab held for a frame or two before the second button lands
  is too short to be named, so a chord never reads as "Indy to Stalefish".
- **Bails sound harsher:** a driven, clipped crunch on impact and a gritty stuttering scrape as the body
  slides. A hit over 0.7, where the injury list turns bad, breaks a bone, and the break sounds like the part
  that hit: a wrist snaps clean and high, ribs crackle over a hollow thump, a shoulder or knee pops out of its
  socket, a back, hip or tailbone grinds low, and a head takes a dull knock and a ring. Each break is synthesized
  fresh, so no two sound alike. A milder bail gets a knock and no crack.

## Perfect release, rail pops, the board on the snow

- **No double jump.** A press in the air does nothing; height comes from the charge and the ramp.
- **Perfect release.** On the top of a kicker's ramp (from 55% of the way up to just past the lip), the charge
  bar shows a gold window from 0.45 s to 0.55 s of the 0.6 s charge. Letting go inside it, Mario Kart
  mini-turbo style, pops 20% higher, flashes "Perfect!" with a chime, adds style, and scores a Perfect Pop
  (150) on landing. Landing it clean adds a boost that fades over 1.4 s. In a scripted test a perfect pop left the
  ramp at 15.5 m/s, against 12.7 m/s for a plain full charge, and rose 6.9 m.
- **Charging on rails.** A charge held onto a rail carries over, even through the feed ramp's launch. Holding
  jump on a rail charges, letting go pops off with the same curve as on snow, and holding to the end fires the
  charged pop there. A pop goes up whatever the rail's slope: a full one leaves at 10.6 m/s and rises 3.3 m;
  rolling off without one drops away.
- **The board shows.** The rider stands a few centimeters up on the snow, and the wind ridges and the rider's
  own trench and berms fade out within about 2 m of the board, where the board packs the snow flat. They were
  not in the physics height and used to bury the board to the shins. The trench still shows behind.

## The board

The board is 1.56 m long with a sidecut from 27 cm tips to a 24.5 cm waist. Past each contact point, the last
fifth of each half closes on an elliptical curve, so the tips read round (they were cut almost square before,
which drew a hexagon). The geometry packs its stations toward the tips. A neon magenta rim, 2.5 cm of the top
sheet plus the side wall, glows around the outline bright enough to bloom; the shader recomputes the outline
to place it, so `boardHalfWidth` in `board.fragment.wgsl` must follow `halfWidth` in `character/board.js`.

## Name, type and palette

- **The game is called Neon Powder.** The folder and the saved-data keys (`corduroy.*`) keep the first name, so
  saved runs and records survive the rename. SNOWFLOW's MIT credit moved to the root `README.md`.
- **Type.** Sedgwick Ave Display, a graffiti handstyle, sets the title, the landed-trick name, "Perfect!",
  "Bail", "Paused", "Run over" and the results score. Barlow (600, 700 and 800) sets everything else, with
  tabular digits so numbers that change while riding hold still. Nothing read during play is smaller than
  16 px on a desktop (14 px on a phone). Both are OFL fonts served from the site itself; the choice and what we
  rejected are in `docs/research/16-typography.md`.
- **The palette** is one set across the HUD and the world. Magenta names things: trick names, the rank, the
  rider's jacket, large kickers and slalom gates. Cyan counts things: points, bars, the board graphic, rails and
  their night glow. Acid lime marks the exceptional: perfect pops, chain banks, new records, small kickers.
  Red is a bail. Medium kickers are electric violet, so kicker size still reads small to large.

## Pause menu and YouTube music

- **Opening it:** Start, Menu or + on a pad, Escape or P on the keyboard, or losing the mouse capture once riding
  has started. The world stops while it is open; B, Start or Resume closes it (Start works even from a text
  field). The scheme switch moved here from the Menu button.
- **Pages:** Resume and the timed run sit on top; below them are Modes, Game, Music, Graphics, Goals, Gaps, Mountain,
  Races and Multiplayer. The long ones scroll.
- **Pad navigation:** the D-pad or left stick moves between rows, left and right change a value, LB and RB turn
  the page, A selects.
- **Options, saved between visits:** YouTube music, built-in tracks on or off, music and master volume, pad
  scheme, timed run length (1, 2, 3 or 5 minutes), trick log lines, night riding, snowfall (off to 500% of
  the usual amount), quality preset, resolution,
  bloom, depth of field, reflections, film grain and distant mountains. "All settings (F1)" opens the full
  developer panel.
- **First-run quality check:** the game starts on Ultra. Four seconds into the first ride it measures the median
  frame over four seconds, and while that is longer than 22 ms (under about 45 fps) it steps down to High, then
  Balanced, then lowers the resolution to 60%, measuring again after each step. It saves what it settled on, says
  so once in the tip line, and never runs again. Choosing a quality or resolution in the menu stops it for good.
- **YouTube:** paste a watch, youtu.be, shorts, playlist or music.youtube.com link, a video ID or a playlist ID.
  It plays through YouTube's embedded player on the privacy-enhanced host, which stays visible bottom-right at
  356 by 200 px with a "Now playing" line, as YouTube's terms require (at least 200 by 200). The built-in tracks
  pause while it plays. A video whose owner blocks embedding says so, and a playlist skips past it.

## Results screen

A timed run ends on a results screen that stops the world: the score, its place among earlier runs of the same
length (or "New best 2-minute run"), the best trick, the biggest banked chain, tricks landed, perfect pops,
gates, bails, top speed and distance, and the five best runs of that length with this one marked. "Ride again"
starts another run of the same length; "Free ride" closes it. On a pad, A presses the focused button and B rides
free. Buttons held through the buzzer are ignored for 0.6 s so a held jump cannot restart the run.

## Falling snow

Snow in the air is world-space: flakes in three boxes (8, 18 and 40 m) wrap around the camera and stay put in
the world, so riding fast slides them past instead of streaming them out of the center like a starfield. A fast
flake shows as a short dash, never longer than twice its width. Flakes fade in from 0.4 m and never get smaller
than 1.5 px. Snowfall is light by day and three times heavier at night, where the floodlights pick it out. The
F1 "Snowfall" group sets the amount, the night multiplier, flake size and flake wind. The old radial speed
strands drawn in the final screen pass are gone; the peripheral speed blur stays at half its old strength.

## Slalom gates you can hit

Each gate is two flags, each built like a giant-slalom panel: two 3 cm poles on spring hinges with a 1.0 by
0.72 m fabric panel sleeved between them, printed with a hem, a hatched band and the gate number. Brushing a pole
folds it over (up to about 80°); it springs back with a damped wobble and settles in about two seconds. Riding
into a panel pushes the fabric aside, and its pull folds both poles. Gates break away and never crash the
rider, but a hit costs a little speed: a pole takes 1.5 to 5% of it and the panel across the body 2.5 to 8%,
and one frame's hits take at most 14% between them. At 17.7 m/s, riding square into a panel cost 1.3 m/s and
clipping either pole 0.8 m/s, against the same line with the slowdown switched off. Judging is unchanged. The
panels flutter in the game's wind with gusts and a ripple traveling downwind. A pole hit is a plastic whack
over a crunch of snow at the hinge and a panel hit is a sharp slap; either one buzzes the pad and jolts the
camera a little. Only flags within 80 m of the rider are simulated, at half rate past 30 m, for about 0.4 ms
of CPU a frame.

## Multiplayer

Pause, open Multiplayer, pick a name and an outfit color, then press Host to make a room code, or type a friend's
code and press Join. "Same computer" connects tabs in one browser with no server; "Relay server" connects through
`server/relay.mjs` (`node server/relay.mjs --port 8787`) at the address entered. Up to 8 riders share a room.
The others ride about a tenth of a second behind real time, each with a name tag, and their landings and bails
appear in the trick log as "Name: trick +points". Each rider plays their own run on the same mountain: riders
do not collide yet, and nobody's score affects anyone else's. Leaving, or closing the tab, removes a rider from
the others' view. Internet play needs the relay hosted behind TLS; that is not set up. The design and research
are in `research/13-multiplayer.md`.

## Other riders

About eighteen AI riders share the mountain: beginners who traverse slowly and fall often, cruisers who carve
at medium speed, and park riders who hit kickers and rails with spins, flips and grabs. Some ride skis. Each
wears its own colors. They steer around park features, gates, light towers, the player and each other, and
appear and vanish out of sight ahead of and behind the player. Each rider runs the player's own controller,
driven by a small brain instead of a pad. Collisions knock down whoever takes the bigger hit, weighed by mass
and poise (the player: 75 kg, 0.6). A much faster player plows through a rider who is not coming at them; a
crossing or head-on hit puts the player down too ("Ran into a rider"). The pause menu's "Other riders" sets
how many (none, a few, some, busy). All riders draw in one call through the crowd renderer
(`src/npc/crowd.js`), and multiplayer friends draw through it too, wearing their chosen color; when every
slot is taken, a friend replaces an AI rider.

Riders cut the snow the way the player does: a groove behind a snowboard and two thin lines behind skis, in the
same deformation field, so the slope around the player fills with fresh tracks. Within 30 m they are heard too:
the three nearest grounded riders each carve in stereo, panned by where they are and duller with distance, and a
bail or a hard landing nearby is a quieter crunch or thump than the player's own.

## Chairlifts

Chairlifts run up the fall line on the night pylons' column boundaries, so no pylon ever cuts a line, with one
on each side of the start. Towers stand every 40 to 70 m, clear of every feature's run-in, ramp and landing and
of slalom courses; a span can stretch to 160 m to cross a slalom. The haul ropes sag between towers and stay
about 6 m above the snow mid-span.

The ropes are rails. Come down onto one from a big air and the board locks to it as a "Cable 50-50" or "Cable
Boardslide", scored like a rail. Rolling off at a tower drops onto the next span, so a grind can run tower to
tower, and drag holds it near 18 m/s. Chairs travel the loop round the bull wheels, many carrying riders; a grind
passes their grips with a knock in the pad, since bailing on every chair would end a grind every second or two.
Towers, terminals and huts are solid day and night, by the light towers' rule. At night the ropes glow cyan like
the rails, and each tower carries a magenta beacon.

Rails and ropes ask for balance. A needle under the rider drifts side to side, a little faster the longer the
grind, and steering pushes it back; at either end the rider falls off the side it leaned to, which counts as a
bail. With no correction a rider falls off a rope in 2.6 to 3.6 s; one who keeps the needle centered rides an
81 m span to its end. Holding left or right as the jump is released hops that way, 4.7 m at full stick whatever
the charge, which carries a rider from one rope of a lift to the other on a double chair (4.2 m apart) or a quad
(5.2 m). A straight hop lands back on the same rope. AI riders balance by themselves, the less poised ones more
loosely.

Cable kickers put the ropes in reach. Most lifts have one or two: a built ramp with a packed-snow deck, steel
skirts and cyan LED edges, standing under the downhill rope 10 m below a tower. It throws a rider to 1.4 m over
the rope 16 m past its lip, whatever their speed, so riding it straight drops the board onto the cable. Measured
on one ramp, every entry speed from 10 to 23 m/s locked onto the rope about 18 m past the lip. The park's CPU
height includes these ramps, but the snow bake and `featuresIn` do not, so trees, lights and the lift layout
stay as they were.

## Halfpipes

Some park columns are lanes of long superpipes (8 m flat bottom, 5.5 m transitions to an 80° lip, 4.5 m deep),
marked by magenta coping, violet lines at the foot of each wall, and dashed magenta lead-ins above each run. Drop
in and carve across: the walls launch the rider on their own, and holding jump to charge on the way up adds
height. Straight up and back down is an Air to Fakie (the rider lands switch), while an air carried along the
pipe is a Frontside or Backside Air. A grab alone takes the same names ("Indy to Fakie"), and spins, flips and
grabs score as usual. Lip airs come back to the same wall, so a rider can pump from wall to wall down the lane.

To leave the pipe, press F or D-pad down as you climb a wall. The rider aims for the deck if the board
can clear the coping. Reversing or pausing cancels the request. A slow approach returns to the wall.
In Controls, select Controller and Halfpipe transfer to change the button to D-pad up or both triggers.
For the trigger option, release both first and squeeze them together on the climb. A normal tuck still
works. The D-pad controls zoom outside the climb. The final 34 m flatten gradually into the run-out.

If you lose speed across the pipe, turn downhill, build speed and carve toward the opposite wall.
A tap jump from rest pushes in the direction you face. Braking blocks the push. To pump, tuck on the
upper descent and release near the foot of the wall. Each descent can add up to 0.95 m/s once, up to
17 m/s across and 22 m/s overall. A hold fired at the lip needs a fresh press for the next charge.

The pipe's slope pulls the rider down it whichever way the board points, so a rider carving straight across
still drifts downhill (up to 7 m/s) even when the rider stops moving across the pipe. A clean landing with a trick in it (a
grab, a spin of 180 or more, or a flip) adds speed into the wall: 1.6 m/s, then 60% of the last boost on each
boosted landing in a row. A sketchy landing, a bail, leaving the pipe or 4 s without one starts it over.
An off-angle landing bails like anywhere else. At night a floodlight beside each pipe shines across onto its
floor. AI park riders leave pipes alone for now. The research is in `research/12-halfpipe.md`.

## Trees

Pine forest lines both edges of wandering runs about 300 m apart, with clumped stands between them out to the
horizon. Feature lanes, halfpipes, slalom courses, light towers and chairlift lines are cut clear, and so is a lane 9 m
wide for 185 m past every kicker, as far as a boosted jump flies. Trunks are
solid: hitting one at 4 m/s or more is a bail ("Hit a tree") that turns the rider past the tree, and slower
contact just leans the rider on it.

The outer branches slow the rider without a crash. Depth into a tree runs from 0 at the edge of the crown to 1
at the trunk's crash reach, and below the crown base the lowest tier counts, since its skirt droops to the
snow. Riding in takes 2% of the rider's speed at the edge and up to 7% on a line that will pass close to the
trunk, judged from the closest point of the current heading. While the rider stays in the branches they drag
off 10 to 45% of the speed per second, by depth. Each entry plays a swish of needles over a crackle of twigs and
a soft thump of falling snow, throws a puff of snow off the boughs, buzzes the pad and jolts the camera; a long
push keeps rustling. Measured against the same line with the branches switched off, at about 17 m/s a skim of
the edge (depth 0.1) cost 0.5 m/s, a pass halfway in (depth 0.5) 1.2 m/s and a close pass (depth 0.8) about
2.5 m/s. At 24 m/s, halfway in cost 1.7 m/s.

About 70% of the park cells left empty by features and slalom courses hold a tree run: 5 to 8 pairs of pines
15 m apart, with an alternating swing. Pass between each pair for gate points and a slalom bonus at the end;
missing a pair after the first ends the run. The gate trees are Christmas trees. A strand of bulbs in warm
white, red, green, blue and amber is studded round every tier, red baubles with some gold and silver ones hang
under the branch tips, and a gold star on top turns to face the camera. By day the bulbs are colored glass. At
night the bulbs and the star light up like the lift cables, twinkle slowly (about one bulb in ten fades down
and back now and then), and spill colored light onto the needles round each tier. Magenta and cyan tape on the
trunk still marks each gate's side. About 2% of the trees in view are decorated, the same gate trees that
carried the old painted string lights.

The trees are six kinds of conifer built from boughs modeled in Blender; `docs/models/trees.md` has the design, the
cost and how to rebuild them. The decorations are one extra mesh for each of the two near levels of detail (out to
200 m), thin-instanced over the decorated trees only, so an undecorated tree costs nothing more.
A tree the camera swings into fades out: each tree checks the camera against its own crown and dithers away
within 2.5 m of it, so a chase camera in a tree run sees the rider instead of a screen of needles. The
decorations fade with their tree.

## Sky, far ranges and the aurora

The distant mountains are drawn in the sky shader, not as geometry: a heightfield marched from 0.9 to 48 km
that follows the rider at one fifth of their speed and sits in a valley that levels off below the run, so a run
never reaches them. Haze pools on the valley floor and thickens with distance, which separates the ridges by
depth. Below the horizon the sky now fades smoothly into the ground color, which removed the flat gray band.

With night riding on, an aurora fades in: folded green curtains with vertical rays, pink and violet along the
lower edge and cyan and magenta higher up, plus twinkling stars that dim under bright curtains. It casts a faint
green-cyan tint on the snow and costs about 0.2 to 0.6 ms at 720p. The F1 overlay tunes it under "Night sky"
(strength, speed, how far the colors push toward cyan and magenta, stars), and "Range haze" and "Mountain
height" under Atmosphere.

## Fights

Fights follow Road Rash and SSX Tricky; the research and the numbers are in
[research/14-combat.md](research/14-combat.md). On the snow, the grab buttons fight: X (or `J`) swings at the
nearest rider in reach, B (or `K`) shoves with both hands, and Y (or `L`) throws a snowball along the view, with
aim assist and lead on a moving rider. In the air they stay grabs.

A swing is a flat sweep at chest height to one side. It goes to the side the target is on, or, if the left stick
(or A/D) is held more than halfway over when you press X, to that side, at whoever is there or at the air. The arm
winds up behind and out on that side and sweeps through the target; a weapon is always in the right hand, so a
swing to the left with one is a backhand. Fists throw a hook with the arm on that side.

Every rider has a stamina bar. A hit takes some of it and pushes the rider sideways; an empty bar knocks them down,
for points by who it was (a beginner 40, a rowdy rider 500), times the style rank. Knock down an armed rider
bare-handed and their weapon is yours; knock one down while armed, or get knocked down holding one, and the weapon
falls in the snow. The ski pole reaches furthest, the neon chain hits harder, and the shovel hits hardest and
slowest. Each breaks after a set number of hits. A rider who gets up has a full bar again.

**Steals.** An AI rider draws back for about a third of a second before it swings, with a rising rasp when it is
winding up at you. Land your own swing on it while it is drawn back and you snatch the weapon out of its hands: its
swing is canceled, your hit still lands, and the log says "Snatched the neon chain from Vex". If you already hold a
weapon, theirs is knocked loose and lands in the snow behind them. Rowdy riders can do the same to you, at a lower
rate.

**Weapons in the snow.** Weapons lie beside some kickers' landings and rails' far ends, in tree runs (in a gate,
or at the edge by the wall of pines) and behind the operator's hut at some lift terminals. The same ones are in the
same places in every game. Each has a small magenta diamond over it that turns and flares, and glows at night.
Ride over one on the snow to pick it up. Holding a weapon, you swap for another kind or for one with more hits left,
and yours drops where the new one lay; otherwise you ride past it. A taken weapon comes back after two and a half
minutes; a dropped one lies for a minute and a half. Rowdy riders with empty hands ride to one nearby.

A cruiser or park rider you hit may come after you; beginners never do. Rowdy riders, named and armed, start fights
with you and with each other, ride alongside to swing, and throw snowballs from behind. The fight panel (bottom
left, top right on a phone) shows your bar and weapon and the rider you are fighting. The pause menu's **Fights**
option turns this off (weapons in the snow too), limits it to riders you hit first, or leaves rowdy riders on (the
default). In a multiplayer room, a hit on a friend's rider is applied by their game; weapons you take from the snow
or drop are only gone from your own game.

## The Drifthound

A snow beast of our own design, low, wide and shaggy, with ice horns and spine shards that glow. It comes for the last
30 seconds of a timed run (21 seconds of a one-minute run) and of the daily run. If it catches the rider, it tears them
apart in the snow and the run is over. Lasting to the buzzer pays 5,000. **Hunted**, a mode of its own, has no clock and
sends it back faster every time.

It never steers around anything. A tree or a lift tower stops it for about a second, it bowls over a rider standing in
its path, and it trips on one already down. A jump high enough clears its lunge, and a lunge dodged scores 300. Swings,
shoves and snowballs reach it behind the rider: a weapon staggers it for up to 1.4 s, and 110 points of weapon damage
knock it down for 3 s and score 800.

The Game page has two switches: **Drifthound** (timed runs, timed runs and free riding, or off) and **Blood**. With blood
off, the attack happens inside a cloud of snow. How the hunts, the kill and the blood in the snow work is in
`features/hunt.md`.

## Groomed runs and snow guns

About a third of the park-cell columns carry a groomed run: a 20 m strip down the middle of the column that
meanders a few meters either way. The start area is groomed too, 48 m wide, and narrows into the run below it.
Halfpipe lanes never carry one, and a run fades out over 15 m around a stray pipe.

- **Corduroy.** Inside a run the wind sastrugi is gone and the snow carries fine ridges along the run, 4.5 cm
  apart, with a low seam every 5 m where one cat pass overlaps the last. Neighboring passes catch the light a
  little differently, so the stripes still read once the ridges are too fine to see. Any track, a rider's or an
  old one, erases the corduroy where the snow was pressed or cut (`terrain/groom.js`, `snow.fragment.wgsl`).
- **Windrows.** Just outside each edge the blade leaves a rounded berm, 24 cm high, baked into the heightfield,
  so the board rides it. Trees and tree runs keep 2.5 m clear of a run's edge.
- **Feel.** Groomed snow is fast (drag 0.85 against 1.4 in powder and 0.9 in an old track) and buzzes: a
  zipper sound chopped at the rate the ridges pass the edge, about 440 Hz at 20 m/s, and a light steady rumble.
- **Snow guns and whales.** Half the empty cells of a groomed run (no park feature, slalom course or line runout,
  and 12 m clear of any lift line) hold a whale: an oblong mound of machine snow, 1.6 to 2.6 m high, 14 to 20 m
  long and 7.6 to 10 m wide, baked into the terrain, so it launches a rider like a soft kicker. A yellow fan
  gun on a pole stands at the run's edge 24 m above it and throws a plume onto it: a dense jet off the barrel
  and a cloud that settles over about 7 s. A whale is wet, slow snow (drag 2.3) that sounds low and heavy.
  Every gun runs, harder at night, and a beacon on top glows after dark.
- **Riding through a plume.** The screen whites out, up to 72%, easing in fast and out slowly, and the fan's
  roar drops to a low rush.

Research and what we chose not to build (slow ambient deposition, wind transport): `docs/research/17-snow.md`.
The 3D snow layer this could grow into (tunnels through whales, cornices) is costed in
`docs/research/18-sdf-layer.md`.

## Ramps over towers and trees

A built ramp with magenta edges throws the rider over whatever stands behind it. (Cyan edges still mean a cable
kicker, which throws to the rope.) There are three kinds:

- **Chairlifts.** A ramp stands before a lift's terminals and towers wherever the strip is clear: no park feature,
  slalom or spotlight tower on it, and at least 45 m below the tower before. In a sample of 66 lifts, 323 of 574
  terminals and towers had one, so a lift line can be ridden as a string of ramps.
- **Light towers.** About a third have one. The towers stand only at night; by day the ramp is a plain kicker.
- **Tree hops.** A stand of five pines, 5.6 to 9.5 m tall, 13 to 21 m past the lip. They sit between two columns of
  the park, where the snow is open: 108 in a sample 2 km wide and 3 km long.

The ramp solves the launch for the rider's own speed, so slow and fast riders both pass about 1.7 m over the top. A
rider under 12 m/s is sped up to that at the lip. One fast enough to come down right in front of the next tower is
thrown higher and clears that one too. We flew every ramp near the start (41 of them) at 10 to 38 m/s, on the center
line and 1 m off it, at 30, 60 and 144 steps a second. Of 1,722 flights, 1,715 cleared the obstacle and landed. The
other seven, all at 31 m/s or more, hit trees 72 to 89 m past it.

**Points for going over.** Anything the board passes above in one air joins the landing as its own trick, "Over a
lift tower" or "Over 3 trees", and so adds to the chain's multiplier. It works from any jump, not only these ramps.

| Cleared | Points |
|---|---|
| Lift tower or terminal | 400 |
| Light tower (at night) | 350 |
| Chairlift, across both ropes | 300 |
| Another rider | 250 |
| Lift hut or snow gun | 200 |
| Tree | 120 |

A trick in the same air doubles it. Several of a kind in one air add half their points again for each one after the
first, so three trees are worth 720. A repeat keeps 80% for each of the same kind in the last six clears. A sketchy
landing halves the points, as it does for any trick, and a bail loses them. While the rider is up, the air readout
names what was just cleared and two rising notes play. Example from a test: a backflip over a tree hop at 20 m/s paid
2,690, and the same air with no trick paid 1,520.

Two physics fixes came with the ramps. A board at 30 m/s or more could step across a ramp's lip between two frames
and miss the launch; the check now always looks at least one step ahead, which covers the park's own kickers as well.
Old tracks no longer pop the board into a small hop partway up a ramp.

Code: `world/lifts.js` (ramps), `world/trees.js` (light towers and tree hops), `terrain/park.js` (`launch`) and
`character/overs.js` (what was cleared).

## Not done yet

- Goggles, and a real helmet or beanie; the hood is the SNOWFLOW one in jacket orange.
- Rail tricks beyond 50-50 and boardslide.
- Quarterpipes and step-downs. Halfpipes run straight down the fall line only, and just outside a pipe's lip the
  drawn deck sits up to 0.28 m below the physics for a few centimeters, where the bake smooths the corner.
- A breakbeat track. None of the verified CC0 candidates is one yet.
- Rumble works in Chrome and Edge through `dual-rumble`; it has not been felt on a real pad yet.
- Internet multiplayer needs the relay (`server/relay.mjs`) running somewhere public; it is not deployed. Two
  tabs on one machine already ride together over BroadcastChannel.
- A pause-menu text-size option, for players who want the HUD text at Xbox's 18 px guideline or larger.
- The first-run quality check has only been exercised with simulated slow frames, not on a weak GPU.
- Fights between friends in a room are tested on the wire format only, not played on two machines.
- The Drifthound, avalanches, machines and landmarks' effects belong to your own rider; friends in a room do not see them.
- Nobody has ridden the modes of 2026-12-22 by hand or heard their sounds. Scripted riders set the difficulty
  (`tools/checks/difficulty.mjs`), and the points are first guesses. Each file in `features/` ends with what was not tested.
- There is no shared leaderboard, and a challenge link proves nothing about the score written in it.
- Old fake tracks are stamped across groomed runs as everywhere else, so a fresh run already shows a few lines.
- The snow guns and whales have been checked in stills and by teleporting the rider; nobody has ridden a whale
  at speed yet.
- The ramps over towers and trees are tested by stepping the physics and in stills; nobody has ridden them live, and
  the points are a first guess to tune by play.
