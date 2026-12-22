# Machines and lifts

The snowcat, the helicopter, the gondola, the chairlift and the snow gun, modeled as a fleet of die-cast toys. Done on
2026-12-22 on `feat/m-machines`.

## Design

One resort owns all of it. Big surfaces are violet black, the second color is magenta, and lift towers keep bare
galvanized steel. Paint is scuffed at the corners and carries frost and packed snow. Every
snowcat and every cabin has its own number, and the cabins of a line count up. The helicopter is NP-12 and the snow guns
are NP-3. Chairlift towers are numbered up the line.

Cyan light still means "you can ride this". It sits in bars let into the machine: the snowcat's rails and ramp edges, the
helicopter's skids, the edges of a cabin's roof, the front of a chair's footrest. Pink light marks edges that are only
edges.

## What is built

Each model is one script in `art/machines`, one `.npm` file and two pairs of maps in `game/public/models`. The first map
holds normals and occlusion and the second the paint.

| Model | Script | Near, triangles | Far, triangles | Size with maps |
|---|---|---|---|---|
| Snowcat | `cat.py` | 36,670 | 1,183 | 900 KB |
| Helicopter | `heli.py` | 13,971 | 5,250 | 485 KB |
| Gondola cabin | `cabin.py` | 12,100 | 335 | 443 KB |
| Gondola tower | `line.py` | 4,838 | 183 | 653 KB with the station |
| Gondola station | `line.py` | 12,825 | 1,539 | |
| Four-seat chair | `lift.py` | 4,386 | 180 | 881 KB for the whole lift |
| Two-seat chair | `lift.py` | 3,514 | 164 | |
| Lift tower | `lift.py` | 11,587 | 135 | |
| Lift terminal and hut | `lift.py` | 9,538 | 989 | |
| Snow gun | `gun.py` | 7,574 | 655 | 260 KB |

People are counted below. The seven models take 3.71 MB, and everything in `public/models` takes 8.00 MB.

`art/machines/hard.py` is the kit under them. It makes plates, bent tubes and turned parts with weighted normals, and
sculpts soft shapes from distance fields. Its painter works out seams, bolts, louvers, lettering, scuffs and frost for
each texel from that texel's place on the finished model, so none of those cost triangles. Small parts share flat patches
of color and keep their occlusion per vertex.

`game/src/render/hardware` draws them all. A `Hardware` is one model file on one material, with a second material for
glass. A set is something that can be placed, and each copy is drawn at the level of detail its distance asks for. The
shader takes the sun, shadows, fog, sky and light pool from the same places the lifts did. It also lights bars, beacons,
lamps, screens and cab interiors at night.

## People aboard

Chair passengers, gondola riders, snowcat drivers, the pilot and the lift operators wear the crowd's clothes
(`crowd.npm`, see `rider.md`) and carry the crowd's boards and skis (`gear.npm`). Four
pairs of skis and a board from the same file stand in the racks outside each cabin, 2,600 triangles up to 14 m and 350 up
to 60 m. The rail jam's back rows are made the same way (see `park.md`). The code is in `game/src/render/people`:

- `loads.js` lists who sits or stands where: a pose, a look, what is on their feet. Each kind of chair load has two casts
  with the same seats taken, so the empty seats are where they always were.
- `poses.js` solves the pose and bends the clothes to it on the CPU, with the math of `charSkin.wgsl`.
- `people.js` builds each load at three levels when the game loads. It takes about half a second and 16 MB.
- `people.fragment.wgsl` is our own shorter copy of `char.fragment.wgsl`. It leaves out the weave seen under a meter away
  and adds designs on boards and skis and the lamp inside a cab. A change to the crowd's shading has to be made here too.
  Sponsored jackets carry the same marks as the crowd's (`character/worn.wgsl`). Sponsored boards and skis show the
  brand's pattern and name from the marks sheet, since a second sheet for the deck art would cost another texture.

One person is about 5,000 triangles near by, 1,000 from 14 m on a chair, and 300 with their skis past 50 m. The far level is
the middle one with its vertices gathered on a 16 cm grid. Twenty outfits go round, picked by a hash of the chair or cabin,
so a replay shows the same clothes. Heads turn and legs swing a little in the vertex shader. Shadows and the depth prepass
keep the original pose.

## Numbers and black paint

The numbers are drawn in the hardware shader from the point's place on the model, so they need no geometry and follow the
surface. `Hardware.marked` takes the places, and each copy's `mark` carries its number. Sponsors are painted the same way
(see below).

A low sun is orange, and near-black paint shows little except what it mirrors, so trim looked brown. The shader now takes
most of the color out of the sun on paint that is close to black, and lowers its reflectance.

What moves:

- The snowcat's cleats run round the track, and its road wheels turn and ride on their springs.
- Rotor blades are a smeared disc (`features/machines/rotor.js`) that cones upward, with a magenta ring at the tips. The
  blades themselves are drawn only into the shadow maps.
- Sheave wheels, bull wheels and the snow gun's fan turn. The lift's wheels turn at the speed of the rope.
- A chair's safety bar is down when it carries people and up when it is empty.

## Sponsors

| What | Whose | Where |
|---|---|---|
| Chairlift | One for the whole lift, `sponsorOf("lift", [k, j])` | Wordmark or lockup across the slats of every chair's back; every tower's pads in its cloth, read from uphill and from downhill |
| Gondola | One for the whole line, `sponsorOf("gondola", [k, j])` | The cabins' waist in its cloth, a wordmark over the number at both ends, lockups beside the doors; the towers' pads |
| Wrapped gondola | The same; the line beside the first big jump, and 45% of the others | Its pattern all round the cabin, plates of plain cloth under the wordmark and the numbers |
| Snowcat | Kachunk or Uncle Slick's, by a hash of its run | A lockup up both ramps, for whoever is about to ride over it, and a small wordmark under the doors |
| Helicopter | Longabout | Its navy and coral in place of our violet and magenta, a wordmark behind the doors |
| Snow gun | One for each, `sponsorOf("snow-gun", cell)` | A badge on each side of the barrel |

Neon Powder keeps the station signs, the numbers NP-12 and NP-3, the towers, the terminals, the snowcats' paint and the
seats. The light bars and beacons are as they were.

No model carries a sponsor: the marks are decals in `hardware.fragment.wgsl`, taken from the shared sheet by the point's
place on the model. The lists are `LIFT_MARKS` in `world/lifts.js`, `GUN_MARKS` in `world/snowGuns.js` and the `_MARKS` in
`features/machines/meshes.js`; the comment on `Hardware.marked` explains the fields. A copy's tag holds its number and
`nameTag(brand, style)`, where the style picks which of the model's decals it gets.

- **Paint under things stays under them.** A decal keeps off near-black trim and bare metal, and frost lies over it.
- **`repaint`** takes our magenta or violet out of the baked paint and puts another color in, so scuffs, frost and white
  pinstripes stay. The two colors are written down in the shader as well as in `hard.py`; change both together.
- **Numbers turn dark on a pale cloth.** Each number has a plate of plain cloth under it on a wrapped cabin.
- **Mirrored copies** (the chairs of one side) turn their lettering back, from the sign of the matrix's determinant.
- Until the sheet arrives, and if it never does, the machines wear our own colors.

The chevron baked on the back of a chair's cushions is still in the texture. The decal covers it, so nothing was baked
again and the models are the same size.

It adds no draw calls and one texture to the marked materials, for eight in all. We drew the same moment with the marked and
the plain material in turn, at 1920 by 1080, and took the median GPU time of 120 frames of each:

| View | Draw calls | Plain | Marked |
|---|---|---|---|
| A wrapped cabin from 5 m | 192 | 2.59 ms | 2.57 ms |
| Under a chairlift | 244 | 2.60 ms | 2.59 ms |
| Under a gondola line | 178 | 2.22 ms | 2.23 ms |

## What had to stay

Collision boxes, ride heights, attachment points and exported names are unchanged. The models were built around these
numbers: `CAT_LINE`, `SKID`, `ROTOR`, `CABIN` and `STATION` in `features/machines/meshes.js`, the seat and footrest heights
in `features/machines/hang.js`, and the solids in `world/lifts.js`.

One drawn shape differs from its solid. The old crossarm of a lift tower passed through the chairs' hangers. The new one
stops 0.28 m earlier, and its collision box keeps the old length.

The snowcat's seats are lower than before, because a full-sized driver would have had their head in the roof. The driver
is also drawn at 86% size.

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

The people were measured later, by switching only them on and off within one session at 1920 by 1080:

| View | Draw calls without people | With | Triangles added |
|---|---|---|---|
| Gondola station | 154 | 194 | 23,275 |
| Lift terminal | 195 | 219 | 22,490 |
| Under a lift line | 214 | 230 | 25,161 |
| Open slope | 149 | 173 | 22,846 |

Frames took 17 to 22 ms on a GPU shared with other work, and the medians with people were no higher than without. After
that measurement we stopped people indoors from casting shadows, which saves some of those calls.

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
- `game/tools/studio.mjs`: the chair picture finds a chair through the new passenger sets.
- `game/src/world/lifts.js`: tower, terminal and chair geometry is gone. `_rampGeo`, its callers, `packGeo`, the vertex
  layout and the exported helpers are as they were. `chairMaterial` stays for the weapons that are drawn with it. Some palette constants are now unused and were left for the park work.

## Tested

We ran these after merging `feat/assets`, on the final models: ESLint, `npm test` (55 tests, one of which checks that every
model's faces point outward), and the smoke, machines, machines-replay, clips and landmarks checks. All of them passed.

The replay check failed once after the first merge, with the rider missing the chair before the replay began. It has held in
every run since, in the first round and in this one, so the cause is still unknown.

We looked at each machine in the game by day and by night, near and at play distance.

## Not done

- At night the people on a chair away from the lamps are close to black.
- Two bulky jackets side by side on a chair touch and overlap by a few centimeters.
- A hand on the bar rests on it with an open glove. The fingers do not close.
- A tower switches to a lighter model at 34 m and again at about 100 m, with no fade between them.
- Frame cost has not been measured on an idle GPU.
