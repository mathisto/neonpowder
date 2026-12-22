# Park

What stands on the snow to be ridden, or to mark where to ride: kickers, rails, boxes, built ramps, light towers,
slalom flags, race gates and the rail jam's stage. The halfpipe keeps its snow and dye. The snow guns belong with the
machines.

## Design

**Kickers.** The terrain is drawn from a height map with a value every half meter, so a kicker's lip came out round and
up to 28 cm lower than the lip a rider leaves. A skin of packed snow now covers the parts that need an edge: the last
meter up to the lip, a groomed band down each side, and the raked face behind. The dye is soaked into its own strips.
The middle of the deck stays the terrain's own snow, so tracks still show on it. Both are combed up the ramp in step: the
skin takes its grain from the terrain's map (`snowGrain`), and the snow shader finds the deck through `parkDeck`.

On kickers over 0.9 m, a printed banner in the dye's color hangs from a steel pipe down each flank. At the lip it
says how big the kicker is, 1 to 4, and behind that come three chevrons and one row of the name, hung from the top edge.
`bannerPlan` in `ramps.js` measures how much cloth shows and picks the largest lettering of which two or three whole names
stay at least 4 cm clear of the snow. Where fewer than two fit, up to a height of about 1.9 m, the cloth has slanted bars and no
letters. The big jump's banner has no names either, because the site's neon tube runs across it. The drawn terrain differs from the steep flank by
up to 20 cm, which cut the cloth's foot into teeth. `bank` in `ramps.js` works out where that snow comes through and packs
a strip of snow along the banner just above it, so the cloth ends in one line.

**Built ramps**, at the cables and over the obstacles, get the whole deck. Their banner is violet, printed in white and pink, and a light tube
runs along both sides and across the lip, cyan for a cable and pink for a gap. `lifts._rampGeo` only records the color;
the park draws the ramp from the list given to `setBuilt`.

**Rails** are 9 cm square bars with round corners, on saddles, painted legs and flanged feet with snow packed around
them, except at the head of a rail, where the feed ramp stands. Boards have worn a stripe of bare steel along the top. A hooded tube runs under each edge. **Boxes** have a printed
plastic sheet screwed down between two coping pipes, violet side plates and trestle legs.

**Light towers** are tapered galvanized masts with a laced crash pad, step bolts and a conduit. A pylon has a braced
crossarm with two hung heads, a spot has one head in a fork. The old poles glowed cyan all over at night, which made
them easy to miss. A tube up the uphill side does that now.

**Race gates** are truss arches dressed in printed cloth, with sandbags on the feet. The start has three lamps in hoods.
Checkpoints are violet masts with a lantern, and chevrons of tube on a stayed boom. The rail jam gets a tread-plate deck
and a cloth fence, with our name in two rows or once and large, or a sponsor's, above plain cloth for the snow to lie against.

**Sponsors.** `sponsors.js` says whose name is on what, from a hash of the place, so the mountain and its replays are
unchanged. The art is described in `art/brands/WIRING.md`.

| Thing | Who | Where |
| --- | --- | --- |
| Kicker | One sponsor each, one for all of a line. A sixth stay Neon Powder's, a sixth have bars only | The banner behind the size and the chevrons, which keep the dye's color; and a skirt under the lip on kickers over 1.35 m |
| Built ramp | The same shares | The same places |
| Rail, box | Four in ten, by the sponsor of their line or cell | A cloth laced between two legs where there is room for it; a box's side plates take the cloth's color |
| Race course | One title sponsor | Three pairs of feather flags from behind the start to the lights, a flag on the outside of each checkpoint mast, "presented by" under the start and the finish, the back of both arches |
| Midnight jam | One sponsor shares the front of the stage, and has the box; the fence mixes them | Of six panels three are names, one a pattern, two ours |
| The big jump | One sponsor | Under OVERSHOOT, a skirt, a cloth down each side of the ramp, a strip under every distance board, and feather flags along the approach |
| Halfpipe | One sponsor for each 120 m | A panel on both decks at the top, low banners along the back of the decks, feather flags at the ends and every 40 m |
| Beside kickers, rails, ponds, tunnels and runs | The kicker's own sponsor, or one for the cell | Feather flags in pairs, or three in a row along the edge of a run |
| Light tower | One each. A sixth keep our initials | The pad, with the name running up all four sides |

The name on a banner is as large as the cloth that shows allows, from 13 cm up. Where none fits, as on most kickers of size
1, the bars stay. Slalom flags carry no sponsor: their two colors and their number are what a racer reads.

**Flags and staked banners** are cloth on thin poles that bend, and nobody can hit them. `dressing.js` says where they stand, from
the features of each cell and a hash of its own, so nothing else on the mountain moves. They keep clear of every run-in,
ramp, rail, landing, pipe, whale, slalom, lift, light tower and tree, and of the start area. A race's lanes and a ramp
put up later push them out. Between z = 20 and 3,000 m, down the middle of a groomed run, a flag or banner is near and in
view about 70% of the way; the longest stretch without one was 145 m.

A flag is one sheet. Its `uv` run along the name, and the shader turns them round when they come out mirrored on the screen,
so it reads from both sides and needs no second print. The wave is in both vertex shaders and grows with the vertex's
occlusion, which a flag uses for how loose its cloth is there. Its shadow does not wave.

Close to the camera they get out of the way: from 4 m the cloth, its pole and its stakes thin out in a dither, and at 1.8 m
they are gone. `Kit.soft` marks what does this, in the lowest bit of the vertex's kind. The test is in `parkwareSoft.wgsl`,
and the color pass and the depth prepass both include it. The shadow stays. Along a pipe the flags stand behind the deck,
2 m clear of a rider on its middle, except where something else leaves no room.

In the shader a sponsor's print is kind 6 (`BRAND`). Brand and mark are packed where `metal` would be, `uv` runs 0 to 1 over
the mark, and one texture, `brandTex`, joins the seven the material had. `Kit.panel` lays a flat panel and `Kit.brand` sets
the look for any other shape. Two rules came out of it:

- The skin's snow is drawn 0.6% nearer the eye than it is. Cloth that hangs against it needs `onSnow`, or it is buried
  from a few meters off.
- A banner read from both sides has two prints 1 to 3 cm apart, and from 40 m the depth buffer mixes them. The vertex
  shader moves the one that faces away back by 0.6%, so the front always wins.

**The jam's back rows** are 66 people in twelve standing poses: both arms up, clapping, filming, ringing a cowbell, shouting,
arms folded, hands in pockets, leaning on the fence. The bodies come from `render/people` (see `machines.md`), and
`features/rivals/backRows.js` places them. They stand where the tubes stood and bounce in the same three groups, the quiet
ones less. Those who lean have stepped sideways to the fence.

**Slalom flags** keep their cloth physics. Their poles gained a screw-in base, a spring, a ferrule and a mound of snow,
and the panel's shader draws seams, stitches, straps and creases.

## Where it is

| File | What |
| --- | --- |
| `art/park/trims.py` | The trim sheet: eleven strips that repeat every 4 m, and the prints |
| `art/park/build.py`, `steel.py` | The modeled pieces, near and far, and their maps |
| `game/src/render/parkware/parkware.js` | Loading, the material, `ParkMesh`, and `Kit`, which merges strips and pieces |
| `rails.js`, `ramps.js`, `towers.js`, `race.js` beside it | One builder for each kind |
| `sponsors.js` beside it | Who sponsors which kicker, rail, course, panel and tower |
| `dressing.js`, `flags.js` beside it | Where the flags and staked banners stand, and how they are made |
| `game/src/features/rivals/backRows.js` | The rail jam's back rows |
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
| Kicker, lip and dyed side band | 0.3 to 1.2 cm | -0.1 to 1.2 cm |
| Built ramp, deck | 0.3 to 1.3 cm | -0.6 to 1.3 cm |

The skin lies 6 mm proud on purpose, and passes the 1 cm we aimed for by 3 mm at worst. The flanks are not that close. On
the steep outer 44 cm of a kicker the banked snow stands up to 22 cm above what is ridden, where the terrain already stood
up to 20 cm above it.

## Numbers

| Piece | Triangles near | Farther off |
| --- | --- | --- |
| Rail with its legs | 2,600 to 5,400 | 760 to 1,570 |
| Box | about 3,160 | about 1,130 |
| Feed ramp | 670 | 510 |
| Kicker | about 2,380 | about 1,510 |
| Built ramp | about 3,320 | about 2,130 |
| Someone in the back rows | about 5,300 | 1,100 past 6 m, 300 past 20 m |
| Spot tower | 2,490 | 620, then 190 |
| Pylon | 4,820 | 820, then 340 |

Rails, ramps and kickers switch at 60 m. Towers switch at 34 m and 110 m. `park.npm` is 231 KB, `park.webp` 191 KB and
`park-paint.webp` 156 KB.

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

The banners, the combed decks and the crowd came later and were measured the same way, three runs of each build:

| Scene | Before | After |
| --- | --- | --- |
| At a large kicker, day | 9.6, 9.3, 9.3 | 8.9, 9.7, 9.9 |
| On the jam's stage, night | 12.5, 11.6, 11.7 | 12.4, 11.7, 12.9 |

From the top of the stage the crowd went from 7,600 triangles in 3 draws to 20,600 in 14, not counting shadows. Posing it
takes about 0.1 s behind the loading screen and 7 MB.

The sponsors were measured the same way on 2026-12-22, three runs of each build in turn with other work on the GPU:

| Scene | Before | After |
| --- | --- | --- |
| At a large kicker, day | 9.9, 10.1, 9.6 | 6.2, 9.5, 9.8 |
| At a rail, day | 9.3, 9.8, 10.0 | 5.3, 9.0, 9.8 |
| At a large kicker, night | 10.9, 12.2, 12.0 | 8.0, 11.4, 11.3 |
| On the jam's stage, night | 12.9, 14.3, 13.9 | 7.5, 13.9, 13.5 |
| At a race's start | 11.2, 11.3, 11.6 | 6.3, 10.6, 10.7 |

They cost less than these runs can tell. The banners of the two nearest big jumps add four draws, two of them in the depth
prepass; everything else is in meshes that were there. Riding 190 m past rails three times sent 40, 54 and 147 pieces to the
GPU, as before, and as many kilobytes to within 0.3%.

The flags came later the same day. They are in meshes that were drawn already, so a frame has as many draws as before: 185
to 204 at four places. We rode 10 s past three places and counted what went to the GPU:

| Ride from | Pieces before, after | kB before, after | Most in a frame before, after |
| --- | --- | --- | --- |
| (-60, 260) | 31, 33 | 2,706, 2,789 | 205, 232 |
| (80, 500) | 32, 33 | 2,936, 2,959 | 193, 193 |
| (-200, 900) | 117, 72 | 9,438, 6,019 | 3,695, 193 |

The 3.7 MB was one resend of all the rails' pieces, when they outgrew their buffers. The rails' mesh now has room from the start for
128,000 vertices, where a crowded stretch has 82,000.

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

- The halfpipe has banners behind its decks, but no coping.
- The back rows bounce as they did, but their arms do not move.
- When the set of pieces near the rider changes, that frame spends about 4 to 7 ms on the merged mesh. The old rails
  spent under 1 ms by day and up to 3 ms at night.
- On a terrain kicker the letters are only about 15 cm tall, which is all the cloth that shows allows. They read from the
  side, not from the run-in.
