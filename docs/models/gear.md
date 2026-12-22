# Gear

What people ride and hold: the player's snowboard and bindings, the other riders' boards, skis and poles, and the
three weapons that are more than a snowball.

## The player's board

A true twin, 1.56 m long, 0.302 m at the tips and 0.254 m at the waist, with 4 mm of camber and tips that kick up
75 mm. It is a sandwich 16.5 mm thick: base, steel edge, a sidewall with a core of light, topsheet. The topsheet has a
gloss coat, a stomp pad, inserts, and snow packed around the bindings and dusted toward the tips. The sidewall light is
nicked where edges wear. At night it fills the sidewall. In sun it thins to a line, which leaves the steel edge to
catch the light.

Each binding has a baseplate, a disc with four bolts, a heel hoop, a highback with forward lean, and ankle and toe
straps with ladders and ratchets. The stance is 0.50 m wide with both feet turned out 12 degrees, the same both ways,
so the board looks right ridden switch. The highbacks take their color from the edge light, and
the whole binding is lit a little by it, so straps and plates still read in shade and at night.

**Boots and bindings** share one set of numbers, `game/src/character/stance.js`. `plantFoot` puts each foot in the
board's own frame, edge angle included, and `figure.js` uses it whenever the rider is strapped in. Riding switch turns
the board model half a turn with the rider.

**Straps** open when no ankle is near a binding and close when one returns. `Board.fit` compares the ankles with the
bindings each frame, after everything that moves either, so nothing has to tell it about signature tricks, a crash, the
hound or a replay. The open shape is a second set of positions in the mesh, blended in the vertex shader.

**Designs.** `features/goals/boardArt.js` draws all nine at load, a topsheet and a base for each, as shapes in the
game's palette. A topsheet is loud from each tip to about 440 mm in and quiet between the feet, where the legs hide it.
From the chase camera the deck is about 60 pixels long on a straight run and seen nearly edge on, so shapes under 40 mm
are lost. The shader also caps how much sky the print mirrors at that angle. Ids, names and unlock rules are unchanged. The goals page shows both sides.

## The other riders

`game/src/npc/gear.js` draws boards, skis and poles as thin instances, a near and a far mesh of each, switching at
15 m. Positions come from the crowd's transform texture, so clip replays move them too. A hash of the rider's palette
picks one of eight mask designs, and the palette's gear, trim and jacket colors fill it. A rider keeps the same board.
About half of them ride a brand's art from the deck sheet in place of a design (see Sponsors in `rider.md`).

## Friends in multiplayer

A friend takes a crowd slot, so they ride crowd gear. The network messages carry a name and a color but no board
design, so the board comes from those two and stays the same for that friend. When all 20 slots are taken the friend
gets one of seven slots kept for that (`GUESTS` in `npc/crowd.js`), with the same body and gear.

## Weapons

`game/src/combat/weaponMesh.js` holds the pole, the chain and the avalanche shovel from the same model file. Grip
position, length and reach are as before. The snowball and the glint are unchanged.

## Shading

`shaders/gear.*.wgsl` with `character/gearMaterial.js` shades all of it. A slot number per vertex selects the material,
so the whole board is one draw. The `board` shader still draws rails, pylons and gates, and was not edited.

## Numbers

| Model | Triangles near | Triangles far |
| --- | --- | --- |
| Player's board, both bindings | 11,636 | |
| Crowd board with bindings | 592 | 58 |
| Pair of skis with bindings | 504 | 72 |
| Pole | 235 | 28 |
| Pole, chain, shovel (weapons) | 1,430 / 1,958 / 1,710 | |

`gear.npm` is 403 KB and `gear.webp` 417 KB.

Frame cost at 1920x1080, old and new builds run in turn three times each, median GPU milliseconds of 200 frames:

| Scene | Before | After | Draw calls before | After |
| --- | --- | --- | --- | --- |
| Chase camera, 20 riders | 2.80, 3.03, 2.77 | 2.77, 2.71, 2.70 | 167 to 171 | 175 to 191 |
| Fixed camera 5 m behind, 20 riders | 2.82, 3.04, 2.59 | 2.68, 4.72, 2.60 | 167 to 171 | 187 to 191 |
| Close on the board, no riders | 1.59, 1.61, 1.58 | 1.65, 1.61, 1.61 | 159 | 159 |

The times are from before the second pass on topsheets and binding light, and were not taken again. Other programs
shared the GPU, which is the likely cause of the 4.72. The crowd's gear is now its own set of meshes, so
draw calls go up by as much as 24. Triangles on the crowd went down by about 10,000. The game's triangle count leaves
out the player's board, before and after.

## Rebuilding

    blender -b --factory-startup -t 3 -P art/gear/build.py

Run it until it prints "built". Each run stops after a slow step and keeps the result in `.scratch/gear-cache`.
`planks.py` has the boards, skis and poles, `binding.py` the bindings, `weapons.py` the weapons. `game/.gitignore`
ignores every `.webp`, so a rebuilt map needs `git add -f`.

## Tested

- `npx eslint .`, `npm test` and `tools/smoke.mjs`.
- The goals, boost, hunt, hunt-replay, clips, machines, machines-replay, rivals and daily checks.
- Pictures of all nine topsheets from the game's own chase camera, carving and straight.
- The together check fails if a friend on a full hill has no board.
- The review and party checks, for the edge light and the crowd.
- Pictures of every design on the snow and in the air, day and night, a carve, riding switch, a grab from both sides,
  the board thrown clear by the hound, the three weapons in hand and on the snow, and the daily run's ghost.
- Pictures at four moments of all six signature tricks. The straps open as the board leaves and stay open in the hand.
- The distance from each binding to the nearest ankle, every frame through a ride, a carve, nose and tail presses, an
  ollie and five grabs, with a tail press and a grab ridden switch: at most 0.01 cm, straps shut throughout.

## Not done

- The crowd's straps do not open when a rider loses a board.
- A friend does not see the design you earned. That needs a new field in the network messages.
- On a straight run in deep snow, spray and the angle hide most of any topsheet.
- No check fails if a boot drifts out of its binding. The distances above were measured once, by hand.
- The bindings were fitted to the old boots. New boots of another width or sole height need `stance.js` and a rebuild.
