# The Drifthound's model

A starved wolf with a bear's shoulders. It stands about 2 m at the hump and measures 3.4 m from nose to rump. Ice
grows out of its spine, skull and left shoulder, and its eyes are lit magenta. The coat is near black along the back
and dirty gray-brown below, so it reads as a dark shape on snow by day. At night its own ice lights the mane, and the
sky and lamps catch the edges of the coat.

It stays a four-legged predator of our own design: a hump over tucked, lean hindquarters, bear paws in front, a long
skull with torn lips and bare bone at the nose, brow and cheek.

## What is built, and where

| File | What |
|---|---|
| `art/beast/shape.py`, `head.py` | The anatomy: ribs, hips, shoulder blades, elbows, hocks, pads; the skull, gums, tongue and scars |
| `art/beast/paint.py` | Bones and weights, color, where blood takes, which way hair lies and how long it is |
| `art/beast/hard.py` | Teeth, claws, eyes, ice, spit |
| `art/beast/fur.py` | Sixteen locks of hair, drawn strand by strand |
| `art/beast/build.py` | Runs all of it and writes the three files below |
| `game/public/models/beast.npm` | Three levels of detail, 755 KB |
| `game/public/models/beast.webp`, `beast-fur.webp` | Relief and occlusion of the skin; the locks. 260 KB together |
| `features/hunt/houndBody.js` | The rig: 32 bones and a node that carries the wind, the gait, the lunge, what swings |
| `features/hunt/coat.js` | Lays the locks over the skin when the game loads |
| `features/hunt/beast.*.wgsl`, `beastDepth.fragment.wgsl`, `flesh.js` | Its material, and its shadow and depth materials |

The skin is sculpted as distance functions at 7.5 mm for the body and 3.4 mm for the head, then reduced, with the
detail baked into the maps.

## The coat

Locks on flat strips, 9,400 of them up close. Shells were considered and left out: sixteen layers over a 12,800
triangle skin come to 205,000 triangles, and shells look like felt at the silhouette, where a ragged winter coat needs
points against the sky. The strips take the normals of the skin under them, so the coat is lit as one mass.

Hair is up to 40 cm on the hump, neck and forelegs, a few centimeters on the ribs, and absent on the muzzle, so the
ribs and the skull show. Locks of one tuft share a lean and a shade. The coat follows the head's movement half a beat
late and lies back at speed.

## How it moves

The feet are placed first and the legs reach for them, as before. The spine arches as the legs gather and flattens as
they reach. Each shoulder blade slides over the ribs and rises as its paw takes the weight. The head stays level on
the rider while the body pumps behind it. In a lunge it bunches for a fifth of the time, uncoils to full length with
the claws forward, and sinks when it lands. Tail, ears, tongue, spit and coat run on springs.

The kill's contacts are where they were: the bite, the pinned forepaws and the height of the chest use the old
numbers. A replay records the bones, the wind in the coat among them.

## Numbers

| Distance | Skin | Teeth, claws, ice | Coat | Total triangles |
|---|---|---|---|---|
| Under 25 m | 12,800 | 7,649 | 33,620 | 54,069 |
| 25 to 70 m | 4,600 | 2,335 | 7,202 | 14,137 |
| Beyond 70 m | 1,900 | 529 | 1,032 | 3,461 |

@COST

## Building it again

From the worktree root, with the path to Blender 5.3 in `BLENDER`:

```sh
for s in fur body sculpt mesh; do "$BLENDER" -b -t 3 --factory-startup -P art/beast/build.py -- $s; done
```

Each stage takes 5 seconds to 2 minutes. The sculpts are kept in `.scratch/beast` until `shape.py` or `head.py`
changes. A change to the coat's color, length of locks or number of them needs only `coat.js` or the `LEVELS` table in
`houndBody.js`.

@TESTED
