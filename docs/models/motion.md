# How the riders move

The rider's body was new and its pose was old: arms straight out at shoulder height, a stiff back, the same shape on the
flat and in the air. `game/src/character/figure.js` now poses every rider in the game from a stance a snowboarder would
recognize. There is still no animation data. Each frame is solved from what the ride is doing.

## What a rider does

| State | What to look for |
|---|---|
| Riding | Hips back over the heels, back rounded, knees apart, shoulders open to the nose, hands low and bent |
| Toe side | Knees over the toes, hips forward, chest up, back arm out |
| Heel side | Sits down onto the edge, chest folded over the thighs, both hands forward |
| Tuck, brake | Low and flat above 20 m/s; braking sits back with the front arm up |
| Jump | Loads with the arms back, extends off the lip, tucks, then reaches for the snow |
| Landing | The legs take the drop, deeper for a harder one, and come back with a little overshoot |
| Spin, flip | Shoulders wind up against the turn and lead it, arms come in, and they swing past when it stops |
| Grabs | The board comes up to the hand as the hand goes down, and the other arm goes out or up |
| Press, rail | Hips over the loaded foot; on a rail, low with arms out, giving way to the side the balance falls to |
| Boardslide | Shoulders come square to the rail, or wind round as far as they go when it is behind |
| Hanging | Long arms, long body, legs a beat behind the swing |
| Bail | Limbs thrown by the tumble, then sitting or kneeling, then a push off the snow |
| Skis | Hands ahead, shins on the tongues, chest down the hill over the outside ski, poles swept back |

## How it is built

`Figure.update` runs in four steps, and the comment at the top of the file says the same.

1. **Read.** Vertical speed and its jolts, braking, spin and flip rates and the time until the snow, worked out from
   position, velocity and angles. A crowd rider, a friend on the network and the daily ghost have those too, so they
   move the way the player does. Balance on a press or a rail and a tweaked grab are known only for the player.
2. **Aim.** A target for each of 18 numbers: hip height and offset, the lean of the legs, pelvis, chest and head
   angles, and where each hand wants to be.
3. **Settle.** Each number is a damped spring with its own rate. Hips are quick, the chest follows, hands come last. The
   step is exact for any frame length, so 30 and 144 frames a second agree.
4. **Solve.** Boots go where `stance.js` puts the bindings, then two-bone IK fills in knees and elbows. `_swivel` limits
   how fast a knee, elbow or palm can come round, which is what stops a joint from flipping.

The body's height is a separate spring that the board's jolts push against. It soaks up bumps and landings alike.

**Grabs.** `GRAB_POSE` gives each of the nine grabs its hand, its place on the edge and its body shape. `_fit` then
brings the shoulders within reach. `PULL` in `stance.js` tips the board toward the hand; the player's board, the crowd's
boards, the boots and the hand all read that one function. The trick detector does not read it.

**For other code.**

- `figure.grip` is a `Float32Array(2)`, left and right: 0 open, 1 closed. Poles, weapons, a held board edge, a rope and a
  snowball in the hand all close it. A loose hand sits at 0.3.
- What a hand holds runs along the hand bone's z axis, out on the thumb's side. `_along` picks the direction and the
  wrist turns up to 49 degrees to give it: poles down and back with the baskets above the snow, a weapon forward and up,
  and out from the chest in a swing. `npc/crowd.js` and `combat/weaponMesh.js` read that axis. A skier who picks up a
  weapon carries it in place of the right pole.
- `figure.style` is one rider's own habits: how low, loose, open and wide, how the arms hang, and `green` for someone on
  their first day. `riderStyle(seed, skill)` makes one. The crowd takes it from the outfit and NPCs from their seed and
  poise. The player's is plain.
- `figure.reset()` forgets the last pose, for a body handed to someone else.

## Numbers

From `tools/checks/motion.mjs`: the real controller and figure at 60 frames a second on a synthetic slope, 36 rides.

| | Before | After |
|---|---|---|
| Cruising, lowest hand clearance under its shoulder | 6 cm | 33 cm |
| Share of a bump field's jolt that reaches the head | 100% | 59% |
| Leg short of its boot, worst | 79 mm | 0 mm |
| Middle of the fist to the board's edge in a held grab, worst | 26 cm | 2.0 cm |
| Knee angle, tightest | 21° | 40° |
| Largest turn of one bone in one frame, outside grabs | 148° | 15° |
| The same, going into or out of a grab | 177° | 32° |
| The same, swinging a weapon | 160° | 30° |
| Lowest pole basket in hard ski turns, above the snow | 96 cm | 1 cm |
| Hands at 30 against 144 frames a second | 6.3 cm | 2.3 cm |

One figure takes 9 to 13 microseconds a frame in Node, up from about 7. With 18 riders that is under 0.1 ms. It makes
about 4 KB of short-lived numbers per call, up from 1 KB. Nothing changed on the GPU.

## Testing

```sh
node tools/probe.mjs tools/checks/motion.mjs    # from game/; VERBOSE=1 prints every ride
```

The check fails on a boot off its binding, a hand off the edge, an open hand on the board, a knee or elbow outside human
range, a pole in the snow, a snapping joint, a stiff landing, arms back at shoulder height, or riders in lockstep. The stance itself was
judged by eye, from strips of 10 to 14 frames per move seen from behind and from the side.

On the merged branch, 2026-12-22: ESLint is clean, the 55 unit tests pass, and so do the smoke test and the motion, goals,
boost, hunt, hunt-replay, clips, rivals, party, together, daily, machines, machines-replay and avalanche checks. The daily
check needs `--url "?go=daily"`. Closed hands were looked at up close in the game on ski poles, two weapons, a swing, all
nine grabs and a chairlift seat.

## Not done

- In a hard toe-side turn the knees pass close to the snow.
- In a method the jacket's hem stretches to a point beside the hip.
- Only the arm swinging or throwing reacts in a fight. The legs do not step into it.
- The brake keeps the board pointing downhill, because the physics does. A real stop turns it across the hill.
- Riders do not look at each other or at the thing that hit them.
