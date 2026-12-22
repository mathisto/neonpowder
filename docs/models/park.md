# Park

What stands on the snow to be ridden, or to mark where to ride: kickers, rails, boxes, built ramps, light towers,
slalom flags, race gates and the rail jam's stage. The halfpipe keeps its snow and dye. The snow guns belong with the
machines.

## Design

**Kickers.** The terrain is drawn from a height map with a value every half meter, so a kicker's lip came out round and
up to 28 cm lower than the lip a rider leaves. A skin of packed snow now covers the parts that need an edge: the last
meter up to the lip, a groomed band down each side, and the raked face behind. The dye is soaked into its own strips.
On kickers over 0.9 m, a banner in the dye's color hangs from a steel pipe down each flank and disappears into raked snow.
The middle of the deck stays the terrain's own snow, so tracks still show on it.

**Built ramps**, at the cables and over the obstacles, get the whole deck. Their banner is violet and a light tube
runs along both sides and across the lip, cyan for a cable and pink for a gap. `lifts._rampGeo` only records the color;
the park draws the ramp from the list given to `setBuilt`.

**Rails** are 9 cm square bars with round corners, on saddles, painted legs and flanged feet with snow packed around
them. Boards have worn a stripe of bare steel along the top. A hooded tube runs under each edge. **Boxes** have a printed
plastic sheet screwed down between two coping pipes, violet side plates and trestle legs.

**Light towers** are tapered galvanized masts with a laced crash pad, step bolts and a conduit. A pylon has a braced
crossarm with two hung heads, a spot has one head in a fork. The old poles glowed cyan all over at night, which made
them easy to miss. A tube up the uphill side does that now.

**Race gates** are truss arches dressed in printed cloth, with sandbags on the feet. The start has three lamps in hoods.
Checkpoints are violet masts with a lantern, and chevrons of tube on a stayed boom. The rail jam gets a tread-plate deck
and a cloth fence.

**Slalom flags** keep their cloth physics. Their poles gained a screw-in base, a spring, a ferrule and a mound of snow,
and the panel's shader draws seams, stitches, straps and creases.

## Where it is

| File | What |
| --- | --- |
| `art/park/trims.py` | The trim sheet: eleven strips that repeat every 4 m, and the prints |
| `art/park/build.py`, `steel.py` | The modeled pieces, near and far, and their maps |
| `game/src/render/parkware/parkware.js` | Loading, the material, `ParkMesh`, and `Kit`, which merges strips and pieces |
| `rails.js`, `ramps.js`, `towers.js`, `race.js` beside it | One builder for each kind |
| `game/src/terrain/railMeshes.js` | Which rails, kickers and ramps are drawn |
| `game/src/world/night.js` | Which towers are drawn |

`steel.py` started as a copy of the machines' `hard.py`, and the material as a copy of their `Hardware`. The two pairs
can be joined once both branches are in.

A vertex carries roughness, metal, what it is, occlusion, paint, and how much light a tube beside it throws on it. Past
about 5 m that light grows and the worn steel fades, so a rail keeps its color from the chase camera.

## Against the ridden surface

Rays straight down onto the drawn triangles, compared with `heightAt` and with the rail's own line, around six places
in the park. Each skin was measured by itself, so a rail that starts over its feed ramp does not count as snow.

| Surface | Drawn minus ridden, near | Beyond 60 m |
| --- | --- | --- |
| Rails and boxes, coping included | 0.00 cm | not measured |
| Kicker and ramp, last 60 cm to the lip | 0.2 to 1.0 cm | -0.6 to 1.0 cm |
| Kicker and ramp, dyed side band | -1.0 to 1.2 cm | -1.0 to 1.2 cm |
| Built ramp, deck | 0.4 to 1.2 cm | 0.4 to 1.2 cm |

The skin lies 6 mm proud on purpose. The side band and the ramp deck pass the 1 cm we aimed for by 2 mm at worst.

## Numbers

| Piece | Triangles near | Farther off |
| --- | --- | --- |
| Rail with its legs | 2,600 to 5,400 | 760 to 1,570 |
| Box | about 3,160 | about 1,130 |
| Feed ramp | 670 | 510 |
| Kicker | about 1,900 | 880 to 1,270 |
| Built ramp | 2,560 | 1,630 to 1,730 |
| Spot tower | 2,490 | 620, then 190 |
| Pylon | 4,820 | 820, then 340 |

Rails, ramps and kickers switch at 60 m. Towers switch at 34 m and 110 m. `park.npm` is 221 KB, `park.webp` 243 KB and
`park-paint.webp` 147 KB.

Rails, kickers and ramps are one mesh, as the rails were before: 45,000 to 67,000 triangles where the old mesh had
2,000. The towers went from about 2,500 to 26,000, still one draw, and they now cast shadows and lie in the depth
prepass. Each of the two draws once more in every shadow cascade it reaches.

Whole frame at 1920x1080, one at a time with the GPU emptied after each batch, old and new builds in turn, median
milliseconds:

| Scene | Before | After |
| --- | --- | --- |
| At a large kicker, day | 8.2, 9.1 | 8.5, 8.9 |
| At a rail, day | 8.4, 8.7 | 8.8, 8.4 |
| At a large kicker, night | 10.6, 10.5 | 11.0, 10.6 |
| At a rail, night | 10.2, 11.3 | 11.0, 11.3 |

Other programs shared the GPU, so runs of one build differ by up to 1 ms. The new build averages 0.0 to 0.4 ms more in
each scene, which these runs cannot tell from noise.

## Rebuilding

    python art/park/trims.py
    blender -b --factory-startup -t 3 -P art/park/build.py

The first needs NumPy and Pillow and writes `.scratch/park/trims.npz`, which the second packs with the pieces. Add
`-- look` to the second for a preview.

`ONLY=park node tools/probe.mjs tools/studio.mjs --size 960x720` takes the pictures. Names ending in `-far` are the
chase camera about 60 m up the hill.

## Tested

- `npx eslint .`, `npm test` and `tools/smoke.mjs`.
- The goals, boost, rivals, landmarks, daily and modes checks.
- Pictures from close up, from the chase camera and from 60 m, by day and at night, next to the same pictures of the
  old build. Lips read better than before from 60 m. Rails are
  as bright as before, a little thinner and bluer. This was judged by eye.

## Not done

- The halfpipe has no coping or trim.
- The jam's back rows of spectators are still plain tubes.
- A flank banner's lower edge follows the terrain's coarse triangles, so it looks ragged on small kickers.
- When the set of pieces near the rider changes, that frame spends about 4 to 7 ms on the merged mesh. The old rails
  spent under 1 ms by day and up to 3 ms at night.
- The packed snow round a rail's foot sticks out as a pale chip where the feed ramp beside it is steep.
