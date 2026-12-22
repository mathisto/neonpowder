# Machines: snowcats, gondolas, the helicopter, and hanging from a chair

Three moving machines can be landed on and ground, and a rider in the air can catch a chairlift chair and hang from
it. A rail in the controller may now move, so the rider is carried by whatever they stand on. Speed and friction on
it are measured against the machine, and jumping off adds the machine's speed.

## What the player gets

| Machine | Where | Named in the trick log | Pay |
|---|---|---|---|
| Snowcat | Loops on the groomed runs, at 2.8 m/s | Snowcat 50-50, Snowcat Boardslide | Twice the rail rate, plus 150 |
| Gondola cabin | Lines of their own, clear of the chairlifts, at 5 m/s | Gondola 50-50 | Twice the rail rate, plus 400 |
| Gondola cable | Between the cabins | Gondola Cable 50-50 | The rail rate |
| Helicopter skid | Past the lip of a big kicker, then low beside the rider | Skid 50-50, Skid Boardslide | 1.5 times the rail rate, plus 1,500 |
| Chairlift chair | Any chair on its way up the hill | Chair Drop, Swinging Chair Drop, Pendulum Drop | See below |

Jumping clear over a machine pays as well: 300 for a snowcat, 400 for a gondola cabin and 1,500 for the helicopter.

**Snowcats** have a ramp at each end and a cage rail over the cab that joins the two. Ride up either ramp from the
snow, or land on the cage from the air. The sides are solid, and meeting them at 4 m/s or more is a crash. The
tiller throws a little snow and leaves fresh corduroy.

**Gondolas** hang from a thick cable that sits in a slot along each cabin's roof, so a slide runs from the cable over
a roof and back to the cable. Ramps under some spans throw the rider up to it. A line speeds up or slows down a
little when a rider is on one of its ramps, which keeps a cabin from arriving at the same place at the same time.

**The helicopter** first comes after 50 s of riding, then every 80 to 125 s. A card and the distance readout announce
it. It hovers past the lip of a kicker at least 1.6 m high for up to 40 s. When the rider leaves the lip it slides in under the
landing with a skid out. A rider who misses the kicker gets a low pass of up to 16 s beside them, where a full
pop reaches a skid. After 5 s of carrying, the skid shakes harder each second until the balance goes.

**Hanging:** hold any grab in the air beside a chair that is going up. W and S (or the stick) pump the swing, A and D
lean it, and jump lets go. The grip meter lasts 11 s hanging still and about 8 s in a full swing. A drop
scores 100, plus 40 for each meter of height, 70 for each m/s of swing and 25 for each second of hanging up to 11.
When the grip runs out more than 3.2 m up, the fall is a bail. The hands come off by themselves 14 m before the top
station, and the meter warns from 34 m.

## Where the code is

Everything is in `game/src/features/machines/`: `index.js` (wiring, HUD, sound placement), `body.js` (a moving body
and a rail fixed to it), `place.js` (where cats and gondola lines may go), `cats.js`, `gondola.js`, `heli.js`,
`hang.js`, `meshes.js`, `lights.js` and `sound.js`.

The contract for a moving rail is written above `STILL` in `character/controller.js`. A rail with `moving: true`
gives its velocity in `vx`, `vy` and `vz` from `pointAt`, and may set `friction`, `shake`, `worth`, `bonus` and a
`next(s, dir)` that hands the rider to another rail.

Other features can read `game.features.by.machines`:

- `on`: what the rider is on, as `{ kind, name, machine }`, or null. Kinds are `snowcat`, `cabin`, `cable`,
  `helicopter` and `chair`.
- `cats`, `cabins` and `helicopter`: positions of the live machines.
- `eachOver` and `forEachSolidNear`: what can be cleared, and what to steer around.

## Testing

@@TESTING@@
