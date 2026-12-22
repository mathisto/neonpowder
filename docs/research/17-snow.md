# Snow: what our engine does, what others do, and what to build next

Date: 2026-12-21. Tags: [V] read in the primary source, [S] search snippet or secondary source, [U] our
inference or arithmetic, [M] measured in our game this session. Builds on `02-snow-and-riding.md` (shipped
deformation systems, MPM, sparkle papers) and `10-snow-spray.md`; neither is repeated here.

**The short answer.** Slow, realistic snowfall would go unnoticed: the heaviest real snowfall adds under 1 cm
in a 5-minute run, and our trails already refill faster than that. What players notice is snow with a place and
a shape: a snow gun's plume and the mound under it, a groomed run their board cuts through, powder stashed behind
a ridge, and a storm that softens the tracks behind them. Those are all cheap. Keeping trails forever is the
expensive idea, and on a mountain that runs downhill without end the rider rarely sees their old line again, so
it waits until the game has a reason to come back up the hill.

## 1. What our engine does today

Read from the code and checked in the running game.

- **Base terrain** is a static 4096² heightfield, baked at load, drawn with an 8-ring geometry clipmap
  (`terrain/heightfield.js`, `terrain/clipmapMesh.js`).
- **Snow you change** lives in one 80 m square around the rider: two 2048² RGBA16F textures (3.9 cm texels)
  ping-ponged by one full-screen pass per frame (`terrain/deformation.js`, `shaders/deformSim.fragment.wgsl`).
  The four channels hold depression depth, berm (the snow pushed aside), compression and ice. Each frame the pass
  scrolls the window, diffuses, lets berms slump, pulls a little snow in from upwind, splats every brush (board,
  feet, other riders, spells) and decays. Time constants are 400 s for depth, 250 s for berms, 300 s for
  compression and 900 s for ice.
- **The window forgets.** A texel that leaves the 80 m window is reset when it wraps back in, so a trail survives
  about 40 m behind the rider: under 2 seconds at 25 m/s. Nothing is saved between sessions.
- **Old tracks** are fake: deterministic S-curves seeded per 260 m segment, stamped into the window as it
  arrives, with matching analytic curves on the CPU so the board feels them (`character/oldTracks.js`). Other
  riders' wakes are CPU polylines that last 45 s (`npc/wakes.js`).
- **Shading** already has multi-scale normals, wrapped diffuse, a subsurface term, GGX specular, blue sky
  ambient, sastrugi and glints, plus tints from the compression and ice channels.
- **Falling snow** is world-space particles drawn in the vertex shader (`vfx/snowfall.js`). It deposits nothing.
- **Feel:** drag depends on fresh powder versus a packed track, and the carve sound switches between powder
  and packed.
- **Cost:** the whole frame used about 3.1 ms of GPU time on the RTX 5070 Ti with 125 draw calls and 1.34
  million triangles [M]. The deformation pass is not timed separately; SNOWFLOW's author reports 3.22 ms for
  terrain and snow together at 1440p on the same card ([SNOWFLOW](https://github.com/Noniv/snowflow_demo)) [V].
- **No groomed snow.** Nothing in the shaders or terrain draws corduroy or cat-track berms [V, code search].
  The one hit for "corduroy" in `clipmapMesh.js` is a comment about an artifact to avoid.

The rendered result is good up close: the board cuts a clean trench with a lumpy berm on each side, and old
tracks read as shallower grooves [M, screenshot].

## 2. What other engines do

**Persistence.** Most shipped games keep a scrolling window and forget the rest, as we do.

- God of War Ragnarök scrolls a persistent top-down carve target with the camera and clears the strip that
  comes into view. A compute pass turns it into displacement and tessellation textures. The talk describes no
  longer-range memory ([Surricchio, GDC 2023](https://media.gdcvault.com/gdc2023/Slides/Re-inventing+the+wheel+for+snow+rendering_Surricchio_Paolo.pdf)) [V].
- Ghost of Yōtei renders particles and geometry into a displacement buffer and lets characters knock snow off
  trees ([Sucker Punch, 2025](https://blog.playstation.com/2025/10/23/ghost-of-yotei-tech-deep-dive/)) [V].
- Far Cry 5 puts tire tracks and ground detail into its terrain virtual texture as decals, with simple meshes
  for shape. The team rejected tessellation on cost ([Moore, GDC 2018](https://media.gdcvault.com/gdc2018/presentations/TerrainRenderingFarCry5.pdf)) [V].
- Lonely Mountains: Snow Riders keeps ski tracks between attempts, and players use them to read lines
  ([review](https://www.gamingdebugged.com/2025/03/25/review-lonely-mountains-snow-riders-xbox/)) [S]. Its
  courses repeat, so the old tracks are information.
- Cordonnier et al. simulate layered snow (compacted, stable, unstable, powder) with wind and skier tracks on a
  1024² grid over up to 10 km, about 10 m a cell ([EG 2018](https://www.cs.purdue.edu/homes/bbenes/papers/Cordonnier18EG.pdf)) [V].
  Snowfall costs 12 ms a step there; wind transport 60 ms and powder diffusion 64 ms. Precipitation is cheap;
  moving snow around is what costs.

We found no primary numbers on persistence for Horizon Forbidden West, Death Stranding 2, Frontiers of
Pandora, SnowRunner or Flight Simulator 2024.

**Look.** The gaps for us are groomed snow and the detail around disturbed snow:

- Ragnarök blends a churned-snow detail normal where the player has stepped, spawns small snow clods around
  displaced areas on the GPU, and gives particles height-field collision within 25 m
  ([GDC 2023](https://media.gdcvault.com/gdc2023/Slides/Re-inventing+the+wheel+for+snow+rendering_Surricchio_Paolo.pdf)) [V].
  Our berm and compression channels already hold the mask that drives all three.
- Groomed runs read through corduroy: fine parallel ridges along the run, faded with distance to avoid moiré,
  and erased where riders have been. Hobby projects do this with a groom mask and direction and a ridge normal
  ([ski-tycoon](https://github.com/JamesBLewis/ski-tycoon/pull/10)) [S]. Nothing in our shader does it.
- Glints: Deliot and Belcour's method costs about 0.2 to 1.1 ms at 1080p on an RTX 2080
  ([arXiv 2306.05051](https://arxiv.org/pdf/2306.05051)) [V]. We have glints already; switch only if ours
  shimmer.

**Feel.** Developer material is thin. Poppermost recorded a pro skier's impacts for powder landings and wanted
the rider to sink in powder ([Game Informer](https://gameinformer.com/games/snow/b/playstation4/archive/2014/10/09/poppermost-wants-its-skiing-game-snow-to-sound-like-cutting-through-fresh-powder-.aspx)) [V].
Steep and Riders Republic's audio team found real skiing too quiet to read and scratched a foam bowl for the
crackle ([Red Bull](https://www.redbull.com/int-en/levels-riders-republic-episode)) [S]. We have powder and
packed; groomed and ice are the missing states, each with its own speed, grip, spray, sound and rumble.

**Drifts and embankments.** Cordonnier builds a wind-effect surface that hugs windward slopes and falls away on
a parabola behind crests; the gap below it is where snow collects and cornices grow ([EG 2018, sections 4.2
and 5](https://www.cs.purdue.edu/homes/bbenes/papers/Cordonnier18EG.pdf)) [V]. A simple version run once on our
heightfield at load gives a drift-depth map for one texture read at run time [U]. Cornice overhangs cannot be a
heightfield; they need a few placed meshes, as Far Cry 5 adds cliff meshes over its terrain [V for cliffs].
Berms beside groomed runs are a cross-section added to the heightfield along the run, so the physics gets them
for free [U].

## 3. Accumulation, snow guns and whether anyone would notice

**Real rates are too slow to see.** Heavy snowfall is about 5 cm an hour and very heavy about 10
([avalanche.org](https://avalanche.org/?p=3038)) [V]. Over a 5-minute run that is 4 to 8 mm [U]. Wind loads lee
slopes 3 to 5 times faster than snow falls ([avalanche.org](https://avalanche.org/?p=2847)) [V], which is why
drifts are worth faking and snowfall is not.

**Our trails already refill faster than any storm.** The 400 s depth constant erases a 10 cm trench at 0.25 mm
a second at first, the rate of about 90 cm of snowfall an hour, nine times "very heavy" [U]. Nobody has
remarked on it, which says slow change passes unseen. For a storm to visibly fill tracks behind you, the time
constant has to drop to roughly 30 to 90 s [U].

**People miss gradual change even when they look for it.** In Simons, Franconeri and Reimer (2000), observers
told to find a change in a still photo caught a color change spread over 12 s only 31% of the time, against
over 90% for an instant swap ([paper](https://visionplus.psych.northwestern.edu/Papers_files/Simons_etal_gradual.pdf)) [V].
A rider at 30 m/s is watching the next turn and will do worse [U].

**One snowboard game did it, and reviewers noticed.** Stoked: Big Air Edition (2009) let snow accumulate
during a run, covering tracks and opening new routes; the Escapist review called it out
([review](https://escapistmagazine.com/?p=52555)) [V]. It worked because it changed where you could ride.

**Snow guns** come in two kinds: fan guns throw about 30 to 50 m and make up to about 100 m³ of snow an hour;
lances throw less, about 18 m³ an hour ([Snowmaking](https://en.wikipedia.org/wiki/Snowmaking),
[sno.co.uk](https://www.sno.co.uk/blog/artificial-snow-making-canons-guns-lances/)) [S]. They usually run at
night and leave mounds that crews call whales, which groomers later push into corduroy
([Holiday Valley](https://www.holidayvalley.com/winter/snowmaking/)) [S]. Five minutes of a big fan gun is
about 8 m³, a cone 5 m across and 1.2 m high [U]; a gun that has run all night has built a pile many times
that. So the realistic choice is a mound that is already there when you arrive, with the plume still feeding
it, rather than one you watch grow.

**What we expect players to notice** [U, to check by recording the same spot with and without each effect]:

| Change | Noticed? | Why |
|---|---|---|
| Ambient depth over a run | No | Millimeters, spread evenly, on white |
| A snow gun's plume and a 1 m mound on the line | Yes | Seen from 100 m (3 s at 30 m/s), changes the line, casts a shadow |
| Groomed corduroy that your board erases | Yes | High-contrast pattern with a clear cause |
| Powder stashes behind ridges | Yes, underfoot | Spray, sound, sink and speed change before the eye does |
| A storm that softens trails behind you | Yes | The sky, wind and sound sell it; the filling confirms it |
| Your own trail on the next visit | Only if you come back | The mountain runs downhill without end |

## 4. Two traps

- **Half-float precision.** A deposit of 5 cm over 3 minutes is about 0.005 mm a frame, below the 0.06 mm step a
  half float has near 0.1 m, so a per-frame add rounds away to nothing [U]. This is the same trap the decay
  code already documents and works around by banking time into 0.4 s steps. Deposits need the same treatment.
- **The window is short.** Anything placed in the 80 m window appears only 40 m ahead, about 1.3 s at 30 m/s. A
  snow gun's mound has to live in the base terrain (or its own map) and in the board physics, not in the
  deformation buffer.

## 5. What to build, in order

Status, 2026-12-21: items 1 and 2 are built (`docs/GAMEPLAY.md`, "Groomed runs and snow guns"). The guns
stand 24 m above their whales rather than beside them, so the plume crosses the run at a fan gun's real
reach.

Times are our working time (P50 / P90), priced with the time-estimation skill; each includes a rendered check
and docs.

1. **Groomed runs.** A groom mask and direction from the run layout; corduroy ridges in the snow shader, faded
   with distance and multiplied by (1 − compression) so every carve erases them; a rounded windrow berm at the
   groomed edge baked into the heightfield; groomed snow fast underfoot, with a fine buzz in sound and rumble. The biggest visual gap and
   almost free on the GPU. About 45 min / 2 h.
2. **Snow guns.** A few fan guns on posts beside the runs, a plume of particles on a ballistic arc that drifts
   with the wind, and a pre-built whale mound in the base terrain and physics, wet and slow on top, with a
   whiteout when you ride through the plume. Optional kicker-shaped whales. Night-heavy, like real ones. About
   1.5 h / 4 h.
3. **Powder stashes and drifts.** A wind-shadow pass at load over the heightfield, giving a drift map: deeper,
   brighter snow and powder drag behind crests, trees and lift towers, matching the existing wind direction.
   About 1 h / 3 h.
4. **Surface feel.** Distinct groomed, powder, chop and ice states across sound, rumble, spray and grip: a low
   thump on powder landings, an ice scrape, a corduroy buzz scaled by speed, an airborne high-pass that releases
   on touchdown. No GPU cost. About 45 min / 2 h.
5. **Storms.** A scripted storm event: heavier, wind-driven flakes, lower visibility, the trail time constant
   down to about 60 s, and the drift map strengthened. This is the honest version of "snow slowly depositing":
   fast enough to see, sold by the weather. About 45 min / 2 h after item 3.
6. **Churned snow detail.** A clumpy detail normal on berms and a smooth one in the trench, then a few hundred
   instanced clods along fresh berms. About 45 min / 2 h.

**Wait on these:**

- **Keeping trails.** Log each rider's line as a polyline (position, width, depth, time; about 24 KB a km) and
  re-stamp it when the window scrolls over it, aged by its timestamp; save to IndexedDB. Cheap, but it pays off
  only when riders return: a lift ride back to the top, a looped course, or a shared multiplayer hill. Build it
  with that feature. About 1.5 h / 4 h.
- **A coarse second window** (2048² at about 30 cm, 8 to 16 MB) to see your line from a lift. Same condition.

**Not worth it:** uniform slow accumulation at real rates (invisible), live wind transport or avalanche
simulation (tens of ms a step for a change the rider passes in seconds), and full tile write-back of the
deformation buffer (the most engineering for persistence nobody sees on an endless downhill).

## Gaps

- How much new snow hides a track: only forum-level claims.
- Fan-gun throw and output: from resort and retailer pages, not a manufacturer sheet; whale sizes are our
  arithmetic.
- Snow feel: nothing primary from the SSX, Steep or Shredders teams.
- Persistence numbers for Horizon Forbidden West, Death Stranding 2, SnowRunner and Flight Simulator 2024.
- The "noticed?" table in section 3 is our judgment, to be tested by recording the same spot with and without
  each change.
