# Landmarks

Three places on the hill with their own ground, lights and rules: a jump built for eight seconds of air, a meltwater pond and a snow whale
with a tunnel through it. They come up in that order. Every block of hill 306 m wide and 2.4 km long holds one jump, and
four blocks in five hold a pond and a tunnel whale below it. The first jump is close to the start.

## The big jump

It is called Overshoot in the game. Two 44 m towers with light beams mark it from more than a kilometer away. A pointer with the distance shows at the top
of the screen within 600 m of its first snow.

Ride between the neon rails and off the lip. A launch strip in the last 100 m of the in-run pulls every rider toward
40 m/s, so a slow arrival still flies. A rider who has almost stopped gets a harder pull up the kicker. Gravity past the lip is about half the game's usual, and the air holds up a
falling rider. The landing hill drops at the angle a long flight comes down at.

| Riding | Speed at the lip | Air | Distance |
|---|---|---|---|
| Braking to 10 m/s in the in-run | 12 m/s | 1.8 s | 21 m |
| No tuck | 31 m/s | 6.9 s | 215 m |
| Tuck | 34 m/s | 8.0 s | 272 m |
| Tuck and a perfect pop | 34 m/s | 10.5 s | 359 m |

Boards stand every 50 m down the landing from 50 to 400 m, with a line across the snow at each. Your best distance is
painted across the hill as an acid lime line and stays on this device. A landing pays 6 points a meter, plus 500 for a
new record. The camera drops back and up during the flight, then returns for the landing. A bail there throws the rider
on down the hill for up to four bounces.

## The pond

The log names it `Slushwater Pond`. A level terrace with 76 m of dark water, slush at the edge and plates of broken ice. The board over the run-in reads
75 km/h, the speed that carries a rider across.

- Above 45 km/h the board planes. The water slows it all the way, and a carve slows it much more.
- Below 45 km/h it bogs down, and after about half a second the rider sinks, comes up for air and is put back on the
  near shore with a bail.
- Ice plates hold a rider at any speed.
- A crossing pays 200 points, 9 a meter, 12 more for each meter held in a press, 300 for a trick in or out and 150 for
  each plate. The longest skim is kept on this device.

Other riders steer around the water. For 7 seconds in every 50 or so they stop looking, and some of them go in.

## The tunnel whale

The log names it `The Blue Whale`. A snow-gun whale 84 m long with an arch 7.4 m wide and 4.2 m high cut through it, lined in blue ice with light strips.
There is a long hole in the roof.

- In at the mouth, the rider is on the tunnel's floor. Over the top, the rider is on the whale. Off the edge of the hole,
  the rider falls through to the floor.
- The walls turn a rider along the tunnel, and a jump into the roof ends there. Neither one causes a bail.
- Riding through pays 500 points. Coming in by the roof pays 400 more. Riding over a tunnel whale and through one in the
  same run pays 1,200 in place of the 500.

## Where the code is

| File | Holds |
|---|---|
| `game/src/world/reserve.js` | Which cells belong to a landmark, and the shape of their ground, for the CPU and the shaders |
| `game/src/features/landmarks/index.js` | Scoring, records, other riders, the pointer |
| `jump.js`, `jumpSite.js`, `jumpView.js` | Flight, structures, camera and snow |
| `pond.js`, `pondView.js` | Riding on water and sinking, then the water, ice, wake and lights |
| `floors.js`, `tunnelView.js` | Which floor a rider is on, then the tunnel's walls, lights and camera |
| `kit.js`, `sound.js` | Neon and steel building parts, sounds |

Everything that places things on the hill asks `reserve.js` first: park features, groomed runs, whales, slaloms, lifts,
light towers and trees. The tunnel is a hole cut in the snow surface (`tunnelCut` in the snow, prepass and shadow
shaders) with its own walls inside. `terrain.floor` answers for the ground under the player there, and each of the other
riders has a ground view of its own.

Other features read `game.features.by.landmarks`: `nearest`, `events` and `best`, described at the top of `index.js`.
Events are ready before any feature's `score`.

## Tests

`node tools/probe.mjs tools/checks/landmarks.mjs` rides all three and fails if one breaks.

| Tested | Result |
|---|---|
| Jump, tucked, at 30, 60 and 144 fps | 265, 272 and 273 m, 7.8 to 8.0 s, all clean landings |
| Ground known ahead of a flight | 300 m ahead on every frame |
| Pond, entered at 74 to 100 km/h | Crossed at 30, 60 and 144 fps |
| Pond, entered at 63 km/h, or carved hard | Sank, came up and rode away from the shore |
| Tunnel at 30, 60 and 144 fps, and along the wall | Through at floor level, camera at most 1.9 m over the floor |
| Jump inside the tunnel | Stopped by the roof, no bail |
| Over the top, and in by the roof | On the whale, and down to the floor |
| 28 other riders passing the pond in a minute | 6 touched the water, 3 sank |
| Placement before and after, about 32,000 cells | No change away from a landmark |
| CPU time a frame, all five phases | 0.10 ms |

The flight figures were ridden in the game, except the perfect pop. That one comes from the rider code run alone on an
earlier build.

Not tested: a gamepad, the graphics cost of the tunnel's cut in the snow shader, other players over the network at a
landmark, and flights with the boost feature, which lives on another branch.
