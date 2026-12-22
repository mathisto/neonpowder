# Light

How the picture is exposed, where shade gets its color, and what lights a person at night. The aim is a clean, bright
mountain by day and a dark night where people still read.

## What was wrong

**Exposure.** The old setting assumed sunlit snow at 12 in linear light. Measured, it is 1.5 to 2, so the picture sat
more than two stops low. Sunlit snow came out as gray-brown, and everything darker than snow went nearly black in
shade. That was one cause for every material, so it is fixed once, in the exposure.

**White.** The AgX curve leaves its brightest values well under display white. Snow stayed gray even when exposed.

**Sky.** The baked sky gave 26% as much light as the sun's beam, in a neutral gray. On a clear day at altitude it is
nearer 10 to 15%, and blue. Shade, haze and distance all take their color from that table.

**Speckled cloth.** The shadow filter looked for blockers with eight samples spread over 24 shadow texels, turned by a
noise pattern fixed to the screen. Near an arm or a pocket some pixels found the blocker and their neighbors missed it.
The pattern never moved, so temporal anti-aliasing could not average it away.

## What changed

| Where | Change |
| --- | --- |
| `core/settings.js` | Exposure 0.105 to 0.33, contrast 1.14 to 1.25, fog density 0.0072 to 0.0055 |
| `shaders/post/tonemap.fragment.wgsl` | `paperWhite` lifts the top of the curve with a soft shoulder, so snow reaches white and nothing clips |
| `shaders/skyBake.fragment.wgsl` | `clearAir` tints the day sky blue, less toward the sun. The "ambient blue" slider drives it |
| `render/sky.js` | Bounce from sunlit slopes, a blue tint on the moon's beam, and moonlight bounced up from the snow |
| `world/night.js` | Exposure 0.195, contrast 1.18, no warm tint |
| `shaders/lib/shading.wgsl` | `contactShadow` and `moonRim`, described below |
| `features/hunt/beast.fragment.wgsl` | The hound's ice shows bent sky and snow through it, and thick ice absorbs red |
| `render/parkware/parkware.fragment.wgsl` | Banner cloth has a deeper dye, the pale dyes most, so white print and size numbers read on lime in sun |
| `vfx/surfWake.js` | On a straight run the plume starts farther behind the tail at half the opacity. Carves and slashes are unchanged |
| `index.html` | HUD type has a dark edge (`--hud-edge`), for bright snow |

**`contactShadow`** is a smooth 4 by 4 filter with fixed weights. It takes over where a shadow is about a texel wide or
the search finds no blocker, and blends into the wide filter by 2.2 texels. A pixel whose nearest texels are all lit
costs one lookup.

**`moonRim`** adds skylight to a figure at night: a little everywhere, most at the outline. It is zero by day. Riders,
gear, machines and the seated people call it. The park's painted parts do not need it.

`render/people/people.fragment.wgsl` is a short copy of `char.fragment.wgsl`, so a change to one belongs in both. Its
clothes are now as matte as the riders'. `parkware.fragment.wgsl` repeats the snow's lighting for kicker decks. Both
read the shared sun, sky and shadow code, so decks follow the hill without a matching edit.

## Numbers

Median brightness of snow, 0 to 255, and the share of the picture that is nearly black. No view clips more than 0.1%.

| View | Snow before | Snow after | Black before | Black after |
| --- | --- | --- | --- | --- |
| Piste | 125 | 209 | 0% | 0% |
| Halfpipe | 94 | 170 | 0% | 0% |
| Rider in shade | 83 | 159 | 3.9% | 0.2% |
| Snowcat | 99 | 183 | 3.2% | 0.8% |
| Low sun | 71 | 127 | 0% | 0% |
| Under lamps | 68 | 114 | 5.0% | 0.1% |
| Night, off the lamps | 48 | 93 | 1.3% | 0.1% |
| Night in the trees | 31 | 65 | 24.9% | 3.1% |
| Jam crowd, off the floodlights | 37 | 113 | 3.0% | 0.5% |
| Hound at night | 31 | 70 | 14.9% | 1.8% |

**Cost.** At 1920 by 1080, three alternating pairs of runs on the final code: the median frame went from 13.5 to 12.4 ms
by day and from 16.9 to 14.8 ms at night. Another game was using the graphics card, and runs of the same code differ by
2 ms, so read it as no added cost. Four earlier pairs on a quieter card gave 9.8 and 9.8 ms by day, 10.9 and 10.8 ms at
night.

## Checking it

`game/tools/light.mjs` takes 26 pictures from fixed seeds, places and times. `game/tools/lightsheet.py` puts folders of
them side by side and prints the numbers above.

```
OUT=../.scratch/after node tools/probe.mjs tools/light.mjs --size 1280x720
python tools/lightsheet.py sheet.jpg before after
```

`ONLY=dark,aurora` takes just those views.

## What is still weak

- Thin people in black trousers far from any lamp are an outline at night, with little inside it.
- Inside a gondola by day the walls are gray and plain, and the sun's glint on the pane can hide a face.
- Low sun is blue almost everywhere. Only the far peaks catch warm light.
- Heavy snowfall and fog have a clear blue sky above them. The game has no overcast sky, so the storm view tests fog and
  flakes only.
