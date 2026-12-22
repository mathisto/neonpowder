# Machines and lifts

The snowcat, the helicopter, the gondola, the chairlift and the snow gun, modeled as a fleet of die-cast toys. Done on
2026-12-22 on `feat/m-machines`.

## Design

One resort owns all of it. Big surfaces are violet black, the second color is magenta, and lift towers keep bare
galvanized steel. Paint is scuffed at the corners and carries frost and packed snow. Each machine has its own number:
snowcat 07, helicopter NP-12, cabin 21, snow gun NP-3. Chairlift towers are numbered up the line.

Cyan light still means "you can ride this". It sits in bars let into the machine: the snowcat's rails and ramp edges, the
helicopter's skids, the edges of a cabin's roof, the front of a chair's footrest. Pink light marks edges that are only
edges.

## What is built

Each model is one script in `art/machines`, one `.npm` file and two pairs of maps in `game/public/models`. The first map
holds normals and occlusion and the second the paint.

| Model | Script | Near, triangles | Far, triangles | Size with maps |
|---|---|---|---|---|
| Snowcat | `cat.py` | 37,897 | 1,187 | 1,003 KB |
| Helicopter | `heli.py` | 15,871 | 4,876 | 569 KB |
| Gondola cabin | `cabin.py` | 15,542 | 335 | 613 KB |
| Gondola tower | `line.py` | 4,838 | 183 | 760 KB with the station |
| Gondola station | `line.py` | 14,029 | 1,539 | |
| Four-seat chair | `lift.py` | 4,386 | 180 | 962 KB for the whole lift |
| Two-seat chair | `lift.py` | 3,514 | 164 | |
| Lift tower | `lift.py` | 11,587 | 135 | |
| Lift terminal and hut | `lift.py` | 8,928 | 844 | |
| Snow gun | `gun.py` | 7,574 | 655 | 289 KB |

`art/machines/hard.py` is the kit under them. It makes plates, bent tubes and turned parts with weighted normals, and
sculpts soft shapes from distance fields. Its painter works out seams, bolts, louvers, lettering, scuffs and frost for
each texel from that texel's place on the finished model, so none of those cost triangles. Small parts share flat patches
of color and keep their occlusion per vertex.

`game/src/render/hardware` draws them all. A `Hardware` is one model file on one material, with a second material for
glass. A set is something that can be placed, and each copy is drawn at the level of detail its distance asks for. The
shader takes the sun, shadows, fog, sky and light pool from the same places the lifts did. It also lights bars, beacons,
lamps, screens and cab interiors at night.

What moves:

- The snowcat's cleats run round the track, and its road wheels turn and ride on their springs.
- Rotor blades are a smeared disc (`features/machines/rotor.js`) that cones upward, with a magenta ring at the tips. The
  blades themselves are drawn only into the shadow maps.
- Sheave wheels, bull wheels and the snow gun's fan turn. The lift's wheels turn at the speed of the rope.
- A chair's safety bar is down when it carries people and up when it is empty.

## What had to stay

Collision boxes, ride heights, attachment points and exported names are unchanged. The models were built around these
numbers: `CAT_LINE`, `SKID`, `ROTOR`, `CABIN` and `STATION` in `features/machines/meshes.js`, the seat and footrest heights
in `features/machines/hang.js`, and the solids in `world/lifts.js`.

One drawn shape differs from its solid. The old crossarm of a lift tower passed through the chairs' hangers. The new one
stops 0.28 m earlier, and its collision box keeps the old length.

The people on the chairs are still blocks. They will be made again from the rider model, so `passengerGeo` in
`world/lifts.js` draws them alone, on the old material, in the old seats.

## Cost

We measured at 1920 by 1080 before the merge with `feat/assets`, on a GPU that other work was using.

| View | Draw calls before | After | Triangles before | After |
|---|---|---|---|---|
| Under a gondola station | 145 | 182 | 190,916 | 131,304 |
| Under a lift terminal | 159 | 207 | 132,950 | 108,866 |
| Open slope | 156 | 169 | 140,486 | 82,308 |

Triangles are those of the machines and lifts in the main pass. Median frame time over two alternating pairs of runs went
from 11.2 to 12.0 ms, from 11.3 to 12.2 ms and from 10.9 to 11.7 ms. The two pairs disagree: the first shows no
difference and the second about 1.7 ms. Switching the models off and on within one session changed the frame by
+1.6, -0.3 and +0.2 ms, while equal runs differed by up to 5 ms. That puts the added cost near 1 ms, and an idle GPU is
needed to say more.

The first version cost 70 to 110 more draw calls than the old game. Three things brought that down: far towers and
terminals are single pieces, each level casts only into the shadow cascades it can reach, and tower numbers skip the
depth prepass.

## Rebuild

```sh
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -t 3 -P art/machines/cat.py -- full
```

Use the same command with `heli.py`, `cabin.py`, `line.py`, `lift.py` or `gun.py`. A build takes between 30 and 100
seconds on three threads. `draft` in place of `full` renders the bare shapes, and `tris` lists the heaviest parts.
Sculpted shapes are cached in `.scratch/cache` by the source of their field.

## Changes to shared files

- `art/lib/npart.py`: `mesh()` takes faces of mixed size, and `export()` can store named streams in bytes.
- `game/src/render/shadows.js`: `registerCaster` has an optional last argument, the first cascade to cast into.
- `game/src/main.js`: the lifts' new materials join the night glow and the light pool, on two lines.
- `game/.gitignore`: maps in `public/models` are kept, with the same line as `feat/assets`.
- `game/src/world/lifts.js`: tower, terminal and chair geometry is gone. `_rampGeo`, its callers, `packGeo`, the vertex
  layout and the exported helpers are as they were. Some palette constants are now unused and were left for the park work.

## Tested

We ran these after merging `feat/assets`, on the final models: ESLint, `npm test` (55 tests, one of which checks that every
model's faces point outward), and the smoke, machines, machines-replay, clips and landmarks checks. All of them passed.

The replay check failed once after the merge, with the rider missing the chair before the replay began. We could not make it
fail again: two full reruns, six more chair replays and 24 more catches in the new game all held, and so did three chair
replays in the old game. The cause is unknown.

We looked at each machine in the game by day and by night, near and at play distance.

## Not done

- Every copy of a machine carries the same number, except lift towers.
- The driver, the pilot and the passengers inside the gondola are simple figures. They do not move.
- A tower switches to a lighter model at 34 m and again at about 100 m, with no fade between them.
- Black trim turns brown in the low sun. It shows most on the helicopter's engine vent and window frames.
- The lift terminal's canopy looks thin from the side.
- Frame cost has not been measured since the merge, or on an idle GPU.
