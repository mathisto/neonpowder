# Models

Every model in the game was built from tubes and boxes in JavaScript. On 2026-12-22 we photographed them up close with
`game/tools/studio.mjs`, ranked them by how much a better one would change what the player sees, and started replacing
them with models made in Blender by script.

## The order

| | Model | What was wrong | Why here |
|---|---|---|---|
| 1 | The rider | Hood with no head in it, jacket in two pieces with a gap at the waist, a skirt, pegs for feet | In the middle of the screen all the time |
| 2 | The other riders and skiers | The same body, stiffer, one shape for everyone | Eighteen on the hill, and in every race and rail jam |
| 3 | Trees | Stacked umbrellas with eight flat sides | They fill more of the frame than anything but snow |
| 4 | Board, bindings, skis, poles | No bindings, planks with square ends on the other riders | Under the rider, and in every grab |
| 5 | The Drifthound | Fur made of flat shards, legs like balloons | Few seconds on screen, all of them close |
| 6 | How the riders move | Arms straight out, no weight in the landings | Shows once the bodies are right |
| 7 | Snowcat, helicopter, gondola | Flat sides, ten-sided wheels, no glass or wear | Ridden and seen close |
| 8 | Chairlifts and the people on them | Passengers are three blocks | Always overhead |
| 9 | Kickers, rails, gates, snow guns, light towers | Plain boxes | Close, but fast |
| 10 | Light and color | Snow leans gray and brown by day | Changes every picture, so it is judged last, with the new models in |

## The look

Neon on a cold mountain, a little larger than life. These are toys a good sculptor made: clean big shapes first, then
seams, folds and straps where a hand would put them. Nothing photographic, nothing blocky.

- **People** are proportioned like action figures: head, hands and boots about 10% oversize, long legs, wide jackets.
  Faces are covered by goggles and a gaiter, so no one has a doll's stare. The mirrored lens is what the eye goes to.
- **Colors** keep their meaning: magenta names things, cyan is what can be ridden or counted, acid lime is rare, red is
  hurt. Big areas are dark and saturated, because the tone curve washes out pale ones.
- **Silhouette first.** A model must read at 15 m from behind at 90 km/h, then reward a close look in a replay.
- **Snow belongs on things**: packed into boots and tracks, resting on boughs and roofs, blown against the windward side.
- Every shape is ours, and nothing carries a brand or comes from another game.

## How a model is made

`art/<model>/build.py` runs in Blender without a window and writes `game/public/models/<model>.npm` (the mesh) and
`<model>.webp` (normal and occlusion). The kit in `art/lib/npart.py` sculpts from distance fields, reduces, bakes,
exports and renders previews; `art/sample/build.py` goes through every step in 25 seconds. `game/src/core/model.js`
reads the result. The script is the source: the files it writes are committed with it, and running it again gives the
same model.

The `.npm` transport envelope is `NPMZ` followed by deterministic gzip of the original `NPM1` payload.
The loader decompresses once behind loading; `parseModel` still accepts raw `NPM1` for development.
`python game/tools/repack-models.py` losslessly repacks existing exports without Blender. Model tests verify the
decoded bytes and parsed streams, including rejection of truncated compressed files.

```sh
"C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup -t 3 -P art/sample/build.py
```

Rules that hold for all of them:

- The bind pose, the parts other code reaches for, collision sizes and anything ridden keep their places.
- A model has its levels of detail, casts shadows, is in the depth prepass, and works by day, at night, in the fog, in a
  replay and in the light pool.
- A model file stays under 1 MB with its maps, and all of them together under 8 MB.
- `npm test` reads every model and checks that its faces point outward.
