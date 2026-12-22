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

@@NUMBERS@@

## Tested

@@TESTED@@

## Not done

@@NOTDONE@@
