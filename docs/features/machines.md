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
`hang.js`, `meshes.js`, `lights.js`, `sound.js` and `replay.js`.

The contract for a moving rail is written above `STILL` in `character/controller.js`. A rail with `moving: true`
gives its velocity in `vx`, `vy` and `vz` from `pointAt`, and may set `friction`, `shake`, `worth`, `bonus` and a
`next(s, dir)` that hands the rider to another rail.

Other features can read `game.features.by.machines`:

- `on`: what the rider is on, as `{ kind, name, machine }`, or null. Kinds are `snowcat`, `cabin`, `cable`,
  `helicopter` and `chair`.
- `cats`, `cabins` and `helicopter`: positions of the live machines.
- `eachOver` and `forEachSolidNear`: what can be cleared, and what to steer around.

## In a replay

`replay.js` saves the machines 20 times a second for the clips feature and draws them between two saved states. The live
machines rest meanwhile, and a second set of cats, cabins and helicopter is drawn in their place. When a clip plays
more than 100 m from where the rider waits, the gondola lines are looked up around the clip and put back afterwards.
The film's director asks `film.hides`, so it puts the camera on the rider's side of the helicopter.

## Testing

`npm run probe -- tools/checks/machines.mjs` runs the real game for about 8 s after boot. It lands on a snowcat, a
cabin and a helicopter skid, catches a chair, pumps the swing and lets go. It also starts a run on each one, which
leaves the ride alone, and then places the rider at a start line, which must let go of everything. It passed, and so
did `tools/smoke.mjs`. The machines took 0.33 to 0.35 ms of CPU a frame on the test PC.

The physics was also run against the real controller on a plain slope with no GPU, at 30, 60 and 144 fps:

- **Snowcat:** the ramps were entered from the snow at 6 to 28 m/s and the cage was landed on at 12 and 14 m/s, all
  caught. The sides at 12 m/s crash, and 2.5 m/s only pushes. At 30 m/s the rider flies over.
- **Gondola:** 420 rides at a ramp at 9 to 28 m/s all reached the cable. Landing on a cabin works both ways along the
  line. A rider who drops below the roof before reaching it hits the cabin's end.
- **Helicopter:** of 240 runs at kickers from 12 to 26 m/s, 188 landed on a skid. The rest mostly left a
  kicker sideways. On the low pass a full pop landed on a skid at 10 to 28 m/s, and a short one never did.
- **Chair:** a full pop from the snow with a grab held caught a chair at 13 to 18 of 30 spots at 10 and 18 m/s, and 26 of 30
  at 28 m/s. Swings match across the three frame rates to within 1 degree. A lean into a tower stays 2.5 m from
  its pole.

`npm run probe -- tools/checks/machines-replay.mjs` records a snowcat passing, a cabin slide, a helicopter ride and a chair
hang, and plays each one back. The cabin slide is also played from a kilometer down the mountain. In every film
frame the machine was within 0.5 cm of where it had been, and nothing hid the rider behind the helicopter. Afterwards the
live machines, the grip, the swing and the rider matched to the last digit, and the ride went on. Saving a state takes
about 0.02 to 0.03 ms, and drawing the machines in a replay about 0.12 ms a frame.

Not tested, or known to be rough:

- The sounds have not been listened to, and a gamepad has not been tried.
- GPU cost has not been measured.
- The held chair's tilt is drawn one frame late in a replay.
- The replay check runs by day, with no other riders on the machines and without saving a video file.
- AI riders steer around machines but do not collide with them. Of 12 aimed at a snowcat that came near it, 1 passed
  through.
- Each player has their own machines: in multiplayer they are not shared, and others do not see the hanging pose.
- Grip lost close to 3.2 m up can be a clean landing or a bail, depending on where the chair is over the snow.
