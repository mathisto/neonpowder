# The rider and everyone else

The people of Neon Powder come from one set of Blender scripts, `art/rider`. They write two models: the player, and a
wardrobe that dresses the other riders, the six rivals, remote players and the ghost.

## The player

A street snowboarder a little larger than life. Head, hands and boots are about ten percent oversize, so a pose reads
from the chase camera.

- **Head.** Helmet with vents and a brim, wide goggles on a striped strap, a gaiter tucked under the goggles with its
  knot and two loose ends at the nape.
- **Jacket.** Hip length and oversize: a dark yoke with reflective piping, storm flap, chest pocket with a flap, a
  slanted zip pocket, two hip pockets, strapped cuffs, a hem band, drawcords and the hood down behind the neck. Three
  chevrons mark the back, which is the side the camera sees most.
- **Legs.** Loose pants with cargo pockets and a reflective band, stacked over laced boots with thick soles.
- **Hands.** Gloves with a thumb and four fingers, curled enough to close around a board's edge.

The goggle lens is a mirror. It reflects the sky, a line of peaks with trees under it, and lit snow, and its color runs
from magenta to cyan as it curves away. At night it goes dark and picks up the lamps as small glints. The reflective
tape sends lamp light back whatever way it faces.

## How it is made

Everything is modeled in a riding pose, since cloth folds where a body bends, and then turned back to the bind pose.

| File | What it does |
| --- | --- |
| `pose.py` | The skeleton from `figure.js`, the riding pose, bone weights, skinning and its inverse |
| `parts.py` | The clothes and hard parts as sculpts, with a short cloth simulation for jacket, pants, hood and gaiter |
| `bits.py` | Goggles, strap, pockets, flaps, zips, cords, laces |
| `others.py` | Beanie, hair, hood up, puffer, vest, ski boots, backpack |
| `light.py` | Even quads, UVs, two lighter levels, baked normals and shade; keeps results in `.scratch/rider` |
| `dress.py` | Which part is what material, and seams and stitches drawn into the normal map |
| `build.py` | Puts the pieces together and writes the files |

Colors have no texture. Material borders are cut into the mesh, so a yoke or a stripe keeps a sharp edge at any
distance, and a gear unlock changes one number.

Rebuild with:

    sh art/rider/run.sh build.py

The first run bakes everything and takes a few minutes. To keep runs short, bake a few pieces at a time first with
`build.py -- light jacket pants`. Later runs take under a minute. `game/.gitignore` ignores every `.webp`, so a rebuilt
map needs `git add -f`.

## In the game

- `character/build.js` loads both models behind the loading screen.
- `character/palette.js` has the sixteen material slots. The first eight mean what they always have, so outfits and
  gear unlocks work unchanged. The new ones are lens, strap, sole, tape, helmet, metal, hair and backpack.
- `character/drape.js` moves what hangs loose: hem, hood, pant legs, drawcords and the bandana's ends. The simulated
  coat panels and the fur are gone.
- `shaders/lib/charSkin.wgsl` skins everyone. It turns blended bones back into a pure rotation around the joint, which
  keeps a bent knee or elbow as thick as a straight one.
- `shaders/char.fragment.wgsl` shades everyone.

The bindings in `art/gear/binding.py` are built around this boot, so a change to the boot means a gear rebuild.

## The crowd

`npc/wardrobe.js` puts a look together from pieces and packs it at 36 bytes a vertex. A look has:

- a hat: helmet, beanie, hood up, or bare hair in a ponytail;
- a top: shell, puffer, or vest over a sweater;
- baggy or slim pants, and a backpack on about one in five;
- a slight, medium or broad build, and a height from 0.93 to 1.06;
- one of ten patterns: yoke, plain, halves, sleeves, band, diagonal, stripes, camo, plaid, blocks.

Skiers wear ski boots. `npc/outfits.js` draws the look from the same seed as the colors, after them, so an old seed
keeps its colors. `npc/crowd.js` shows the near model within 14 m and the far one past 17 m, and draws only the riders
present.

| Rival | Look |
| --- | --- |
| Quill | Tall and slight, cream helmet, blue shell cut on a diagonal, slim pants |
| Bracken | Broad, orange vest over a brown sweater, beanie |
| Paloma | Ponytail, yellow and pink color blocks |
| Fenn | Camo shell with the hood up, backpack |
| Ottoline | Short, yellow puffer with a black band, white slim pants |
| Sorrel | Broad, purple puffer with gray sleeves, red beanie and backpack |

## Numbers

| Model | Near | Far |
| --- | --- | --- |
| Player | 26,816 triangles | |
| Another rider in a shell, helmet and baggy pants | about 4,840 | about 920 |
| Twenty other riders on a hill, without gear | 49,087 | |

The old player had 20,374 triangles and twenty old riders with their gear had 96,840.

| File | Size |
| --- | --- |
| `rider.npm` and `rider.webp` (2048) | 720 KB and 221 KB |
| `crowd.npm` and `crowd.webp` (1024) | 490 KB and 134 KB |

Frame cost at 1600x900 with the player and twenty riders in view, three close and the rest out to 60 m. Each run shows
and hides the people in turns, and the old and new builds ran alternately, three times each. Milliseconds a frame with
the GPU's work finished, medians:

| Build | With people | People alone | Draw calls with, without people |
| --- | --- | --- | --- |
| Before | 14.6, 14.1, 13.8 | 1.4, 1.4, 1.3 | 159, 146 |
| After | 13.5, 13.9, 13.1 | 0.6, 1.7, 0.4 | 179, 147 |

Other programs shared the GPU, so a difference under half a millisecond means nothing. The extra draw calls are the
crowd's boards, skis and poles, which used to be part of the crowd's one mesh.

## Tested

- `npx eslint .`, `npm test` and `tools/smoke.mjs`.
- The hunt, hunt-replay, goals, daily, rivals, party, clips and machines checks.
- Pictures from the game of a stand, tuck, carve, crouch, four grabs, both hangs and a bail, by day and at night, of all
  six rivals and twelve random riders from both sides, and of the hunt's kill, which cuts up this body.

## Not done

- The arms hold a stiff wide pose when the rider stands still. That comes from `figure.js`, and the clothes were shaped
  for bent arms, so cloth still pulls into a wing under a raised arm.
- Hands have one shape. They do not close on a grab or open in a fall.
- Boards and skis keep one size, so the boots of the tallest and shortest riders sit up to two centimeters off in their
  bindings.
- Other riders have no drawcords, laces or bandana ends, and their loose cloth moves as one.
- The ghost of the daily run wears this body and passes its check, but nobody has looked at it up close.
- Under the gaiter and goggles there is no face, so nobody can take them off.
