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
- **Hands.** Gloves with a thumb and four fingers. They hang loose, and close into a fist around what they hold.

Jackets, pants and hoods are matte. A third of the usual highlight is left on them, roughness never drops below 0.8,
and folds show by shade alone. Close up there is a ripstop grid; the thread fades out first as the camera moves off,
then the grid, then the creases and the mottle of the dye. Zips, clips, helmet, lens and tape keep a sharp highlight.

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
`build.py -- light jacket pants`. Later runs take about a minute.

## In the game

- `character/build.js` loads both models behind the loading screen.
- `character/palette.js` has the sixteen material slots. The first eight mean what they always have, so outfits and
  gear unlocks work unchanged. The new ones are lens, strap, sole, tape, helmet, metal, hair and backpack.
- `character/drape.js` moves what hangs loose: hem, hood, pant legs, drawcords and the bandana's ends. The simulated
  coat panels and the fur are gone.
- `shaders/lib/charSkin.wgsl` skins everyone. It turns blended bones back into a pure rotation around the joint, which
  keeps a bent knee or elbow as thick as a straight one.
- `shaders/char.fragment.wgsl` shades everyone.

`charSkin.wgsl` also does two things a bone cannot:

- `closeHand` bends the fingers at their three joints and brings the thumb round. It reads `figure.grip`, two numbers
  for the left and right hand, 0 loose to 1 closed, which `figure.js` writes with the pose. Skiers in the crowd always
  hold their poles. The fist closes on a line across the palm, and `gripPoint` in `npc/crowd.js` puts poles and weapons
  there. The clip recorder keeps both numbers.
- `underArm` draws in the slack cloth under an arm raised above the shoulder, which used to stand out like a wing.

The bindings in `art/gear/binding.py` are built around this boot, so a change to the boot means a gear rebuild.

## The crowd

`npc/wardrobe.js` puts a look together from pieces and packs it at 36 bytes a vertex. A look has:

- a hat: helmet, beanie, hood up, or bare hair in a ponytail. The hood has three panels, a stiff bill, an edge in the
  trim color, a strap that draws it in behind and folds at the neck;
- a top: shell, puffer, or vest over a sweater;
- baggy or slim pants, and a backpack on about one in five;
- a slight, medium or broad build, and a height from 0.93 to 1.06;
- one of ten patterns: yoke, plain, halves, sleeves, band, diagonal, stripes, camo, plaid, blocks.

Board, bindings and skis scale with their rider's height, so every boot sits in its binding.

The mountain fills 20 slots. Seven more are kept for friends in a room, for when a race or a lineup holds all 20. Those
are always drawn at the far level.

Skiers wear ski boots. `npc/outfits.js` draws the look from the same seed as the colors, after them, so an old seed
keeps its colors. `npc/crowd.js` shows the near model within 14 m and the far one past 17 m, and draws only the riders
present.

<!-- vale Vale.Spelling = NO -->

| Rival | Look |
| --- | --- |
| Quill | Tall and slight, Obergrat's Works Team shell in red and white cut on a diagonal, red skis |
| Bracken | Broad, Kachunk's Second Shift: a yellow vest over dark sleeves, beanie |
| Paloma | Ponytail, Sunday Racket's The Defendant: turquoise with printed sleeves, blue pants |
| Fenn | Uncle Slick's The Tin: a green shell with a yellow yoke, hood up |
| Ottoline | Short, Halflight's One: a peach puffer with a dark blue band |
| Sorrel | Broad, Whom's Third Chair Along: all black, a violet beanie and backpack |

## Sponsors

Half the hill wears a brand, about half of all boards and skis carry brand art, and the rest look as they did before.
The brands, their colors and their two picture sheets are in `game/src/brands`.

- `npc/sponsored.js` dresses people. `hillOutfit(seed, gear)` asks `randomOutfit` first and then puts one brand's
  outfit over it, chosen by a hash of the seed, so no random draw moved. A brand limits the cut too: Big Lump sells
  only puffers, and Whom comes in black. Boards are picked apart from jackets. Branded skis are always Obergrat's.
- `character/worn.wgsl` prints the marks. Its table `WORN` says, per brand, how wide the chest and shoulder badges are
  and what goes on the back. Sunday Racket, Yowl and Big Lump have a badge across the back. Halflight, Obergrat and Whom
  sign once, small. The places are in the bind pose, so a mark follows the cloth, and bone weights keep a back
  print off the arms. The player, the crowd and the people on machines share this file.
- `npc/gear.js` and `gear.fragment.wgsl` draw the boards from the deck sheet. The base art is squeezed to a ski's width
  and the left ski is turned back, so its lettering reads the right way.
- A crowd rider's brand and deck are one number in the crowd's texture (`markCode`), so a clip replay shows them too.
- Friends in a room wear no brand. Their colors come from their name and the color they picked.

`figure.setBrand(brand)` puts a brand's marks on the player's jacket: 0 to 12, or -1 for none, which is how the game
starts. The gear list calls it when a jacket goes on. The colors are set apart from it, in the palette. A sponsor's
jacket loses the three chevrons on the back, which are Neon Powder's own.

Each rival has one sponsor for jacket and board, set in `features/rivals/cast.js`.

| Rival | Sponsor | Why |
| --- | --- | --- |
| Quill | Obergrat | Measures everything |
| Bracken | Kachunk | Hits things |
| Paloma | Sunday Racket | Loud, and always in the air |
| Fenn | Uncle Slick's | Knows a way through the trees |
| Ottoline | Halflight | First out, and done early |
| Sorrel | Whom | Is noticed at the bottom |

<!-- vale Vale.Spelling = YES -->

## Numbers

| Model | Near | Far |
| --- | --- | --- |
| Player | 27,430 triangles | |
| Another rider in a shell, helmet and baggy pants | about 4,840 | about 920 |
| Twenty other riders on a hill, without gear | 49,087 | |

The old player had 20,374 triangles and twenty old riders with their gear had 96,840.

| File | Size |
| --- | --- |
| `rider.npm` and `rider.webp` (2048) | 735 KB and 222 KB |
| `crowd.npm` and `crowd.webp` (1024) | 558 KB and 139 KB |

Frame cost of the first version, at 1600x900 with the player and twenty riders in view, three close and the rest out to 60 m. Each run shows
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
- The hunt, hunt-replay, goals, daily, rivals, party, clips, together and machines checks.
- Pictures of arms held low, forward and overhead, of closed hands on ski poles and a weapon, of the boots of a rider at
  1.06 and one at 0.93, of the ghost by day and at night, and of friends in the kept slots.
- Pictures from the game of a stand, tuck, carve, crouch, four grabs, both hangs and a bail, by day and at night, of all
  six rivals and twelve random riders from both sides, and of the hunt's kill, which cuts up this body.

## Not done

- The arms hold a stiff wide pose when the rider stands still. That comes from `figure.js`.
- A hand closes on a bar three centimeters thick, so a rope or a board's edge leaves a gap or cuts in a little.
- A weapon points along the arm more than across the palm, so its handle leaves the fist at a slant.
- Other riders have no drawcords, laces or bandana ends, and their loose cloth moves as one.
- Under the gaiter and goggles there is no face, so nobody can take them off.
