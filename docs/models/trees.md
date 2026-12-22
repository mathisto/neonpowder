# Trees

A snow-loaded subalpine forest: tall narrow conifers whose boughs leave the trunk, hang under their snow, and show
dark needles underneath. Each tree is a trunk and up to ninety boughs. The boughs come from four branches modeled in
Blender, and the vertex shader bends them into place.

## The six kinds

| Kind | Shape | Where |
| --- | --- | --- |
| Fir | A spire, short boughs hanging like shingles | Most of the forest |
| Spruce | Full skirts that sweep down and out | The rest of it, and every gate tree of a tree run |
| Flag | Thin, bare on the weather side, turned to the wind in the settings | Windblown patches |
| Young | Few tiers, fat pillows, boughs that still reach up | Trees under 8.4 m |
| Snow ghost | Closed in by snow, boughs pressed to the trunk | Windblown patches |
| Snag | Dead, broken off short, a few stubs | 3% of trees, up to 8% in windblown patches |

A tree's kind comes from its position alone, through its own hash. Positions, heights, widths and trunk radii are the
same as before this change, so collision, brushing and saved courses are too. Every tree also turns, lengthens and
hangs its boughs a little differently, from its seed.

## How it is built

**Boughs** (`art/trees/build.py`). Four branches: loaded, laden, dusted and bare. Each has a stem, fingers, side
twigs, thousands of blade-shaped needles and a sculpted pillow of snow. An orthographic camera photographs each one
from above and from below into two maps, 789 KB together:

- `trees-form.webp`: normal across, normal along, occlusion.
- `trees-stuff.webp`: how readily snow lies there, cover, tone.

**Trees** (`game/src/world/treeMesh.js`). `SPECS` describes each kind: how many boughs, how they rise and bend, how
wide, which cards. `boughs(kind)` turns that into a list, and `buildTreeData` packs the lists into a small texture. The
mesh holds only flat cards and a trunk, so all six kinds share one draw call per band. The list is in bit-reversed
order, which keeps any first part of it spread over all heights and sides. Far trees and the string lights use only
that first part.

**Levels of detail** (`game/src/world/trees.js`, `BANDS`).

| Setting | Near trees to | Middle trees to | Baked pictures to |
| --- | --- | --- | --- |
| Ultra | 60 m | 260 m | 820 m |
| High | 52 m | 215 m | 820 m |
| Balanced | 42 m | 170 m | 820 m |

With distance the last boughs in the list shrink away and the others widen to cover for them (`treeKeep`). Past the
second band a tree is one upright picture. The near shader draws those pictures at load, eight sides of each kind, as
normals and materials. The far shader then lights them with the same function as the near trees
(`lib/treeLight.wgsl`), so color and brightness carry across. Over the last 22 m of the middle band the two trade
places through one shared dither.

**Cover** (`lib/treeCover.wgsl`). The cutout's alpha is raised as the texture shrinks and sharpened to about a pixel, so
crowns keep their density as they recede.

**Light.** Needles and snow rims pass sunlight from behind. Occlusion darkens the crown toward the trunk. Snow uses the
ground's own glints. The windward side of trunks is plastered, and boughs facing the wind carry more.

**Motion.** Boughs breathe with the wind. When a rider brushes a tree its boughs shake for about a second, and the
lower ones drop their snow, which returns over the next minute. The last four brushed trees remember it.

**String lights** (`buildDecor`). Each bulb is anchored to a place on a bough and found by the same function that
bends the bough, so lights droop, sway and shake with it.

## Rebuild

From the repository root:

```sh
blender -b --factory-startup -t 3 -P art/trees/build.py
```

It writes both maps into `game/public/models/` and takes 85 to 150 seconds. Add `-- --small` for quarter-size maps in about 45 seconds while trying shapes.

## Cost

Balanced setting in a 1920x1080 window (1,632 pixels wide after scaling), whole-frame GPU time from the engine's
timestamp counter, median of about 60 frames. Old and new code ran in turn while other work shared the card. Each cell
gives the range over the runs: four of the old code, two of the final code.

| View | Old ms | New ms | Old tree triangles | New tree triangles |
| --- | --- | --- | --- | --- |
| Densest stand | 2.59 to 3.35 | 2.45 to 2.48 | 616,708 | 319,020 |
| Against the boughs | 2.81 to 6.23 | 2.39 to 2.58 | 616,996 | 319,030 |
| Wide view | 2.49 to 2.63 | 2.56 to 2.62 | 654,116 | 255,724 |
| Tree line | 2.63 to 2.81 | 2.61 to 2.69 | 742,808 | 349,952 |
| Tree line at night | 3.11 to 3.21 | 3.06 to 3.57 | 742,808 | 349,952 |

The high old figures in the first two rows come from one run, probably disturbed by the other work. The frame has one
more draw call than before, except in the wide view, which has three fewer. High and ultra were not timed.

## Loader fix

Babylon 9.40 leaves the smaller copies of a texture black when it loads before the first frame, so cutouts vanished
with distance. `loadMaps` in `game/src/core/model.js` now calls `generateMipmaps` again and flushes. Every model that loads its maps
through it gets the fix.

## Tested

- ESLint and the unit tests pass. So do the smoke, landmarks, rivals and daily checks.
- The avalanche check passed four times in five. Its last assertion, that a caught rider is moving again within three
  seconds, failed once. The old code failed the same assertion once in five, so the check was unreliable already.
- Every tree in 2,148 chunks (6,951 trees) has the same position, size, trunk radius, lean, seed, tint and decoration
  as in the old code.
- Pictures by day and at night: inside a stand, against the boughs, toward and away from the sun, across the slope,
  down a tree run, and from the chase camera while brushing a tree.

## Not done

- Needles in full shade go nearly black, most of all at night away from the lamps.
- A bough is a bent card, so from right beside it the snow has no thickness at its edge.
- A brushed bough's snow fades out where it lies. The falling powder is the older spray effect.
- Far trees do not sway, and a gate tree past 200 m has no bulbs.
