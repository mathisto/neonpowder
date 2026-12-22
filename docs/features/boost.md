# Boost and signature tricks

Tricks, close calls, gates and knockdowns fill a tank. The tank burns for speed, or a full one buys one signature trick
in the air.

## Controls

| | Burn, on the snow | Signature trick, in the air with a full tank |
|---|---|---|
| Keyboard | Hold Shift | Shift |
| Pad, Classic | Click L3; click again to stop | LB + RB |
| Pad, Advanced | Click L3; click again to stop | L3 + R3 |

The meter sits under the score. It turns lime and names the button when it is full, and the button shows over the jump
bar whenever the jump is long enough for the shortest trick. Two first-ride tips cover the burn and the signature trick.

## Filling the tank

| What | Share of the tank |
|---|---|
| A landing worth `p` points, with whatever it cleared | 0.45 x (1 - e^(-p / 1050)): 13% at 360 points, 38% at 2,000 |
| Perfect pop | 6% |
| Slalom gate | 2.5% |
| Knockdown | 12% |
| Another scored note from the trick system | 10% |
| Close call | 2 to 7.5%, by gap and speed, and up to 1.6 times that in a streak |
| Bail | spills 20% plus up to 25% for the hardest slam |
| Signature trick landed | nothing, so one does not pay for the next |

A run starts with an empty tank.

A close call is a tree trunk, lift tower, light tower (at night) or rider passed at 14 m/s or more. The gap from the
rider's side to its side must be under 1.25 m, or 1.1 m for a rider. Flying more than 3 m over the snow does not count.
The last 24 things passed cannot pay again, and the same rider can pay again after 8 s. Close calls within 1.8 s of
each other make a streak.

## The burn

A full tank burns for 4 s. The push is 16 m/s² along the board, and the speed limit goes from 36 to 44 m/s. After the
burn the limit falls back by 5 m/s each second. In the air the burn rests: it spends nothing and pushes nothing, so a
jump flies on the speed carried into it. In a halfpipe the push is 7 m/s² down the pipe with the usual limit. On a
rail it adds up to 9 m/s², to 30 m/s.

## Signature tricks

The board comes off (0.2 s), the trick runs, and the feet go back on (0.26 s, counted as home after 0.18 s). Landing
before that is a bail, and the tank is gone either way. Holding the button stretches the trick by up to 1.6 s for 2,500
points a second.

| Stick | Trick | What it is | Points | Air needed |
|---|---|---|---|---|
| At rest | Lantern | Board held flat overhead in both hands | 5,000 | 1.0 s |
| Forward | Red-Eye | Flat on the belly, board across the back as wings, one full roll | 6,000 | 1.2 s |
| Back | Snow Day | Lying back, hands behind the head, board tumbling above | 5,500 | 1.1 s |
| Left | Pocket Watch | Board swung in circles by its nose | 5,500 | 1.1 s |
| Right | Ceiling Fan | Cross-legged under a board spinning on one hand | 5,000 | 1.0 s |
| Diagonal | Moonlighter | A cartwheel with the board circling the rider | 7,000 | 1.3 s |

A press with less than 85% of the trick's air left does nothing. With the stick at rest, the spin or flip under way picks the trick. Repeats lose points like any other trick.

## Where the code is

- `game/src/features/boost/index.js`: the tank, burn, close calls, camera and meter, with the numbers at the top.
- `signature.js`: the six poses, the timing, and the board while it is off the feet. `fx.js` and `boostFx.*.wgsl`: the
  light. `sound.js`: the sounds.
- `game/src/character/sweep.js`: collision tests every 0.4 m along each frame's path, for the whole game.
- `game/tools/checks/boost.mjs`: the check. Run it from `game` with `npm run probe -- tools/checks/boost.mjs`.

Other features can read `game.features.by.boost`: `tank`, `active`, `full`, `add(amount, why)`, `nearMisses` (this
frame's) and `signature` (the trick in the air, or an empty string).

## What was tested

All of it ran headless, through `tools/probe.mjs`, on 2026-12-22.

- **Tank.** A scripted rider that only carves and hops with a spin and a grab filled it in 36, 40 and 43 s on three
  lines, with one or two bails on each. On a fourth line three bails kept it short of full after 60 s. Its landings alone
  bring in about two tanks a minute, so half a minute of riding without a bail is enough.
- **Burn.** 4.0 s and a top speed of 42 to 44 m/s at 30, 60 and 144 fps. The rider's own thrust and limit read 0 and 36
  afterward.
- **Kickers.** Eight park kickers at each frame rate: 112 to 115 m on average with boost, 64 to 68 m without. Every lip
  launched. Six of the 24 boosted flights ended in a crash, against two of 24 without. Every one we traced afterward was
  a pine, or now and then a lift, standing in the flight line. The forest was cleared for 34 m past a lip, enough for a
  slow jump. A tucked flight carries about 60 m and a boosted one 110 to 170 m.
- **Kickers, cleared.** The forest now keeps out of a lane 9 m wide for 185 m past every lip. Straight off 24 kickers at 30,
  60 and 144 fps, boosted flights then crashed 0, 1 and 1 times and flights without boost never. Both crashes
  hit the same tree, 170 m out. On 66 kickers at 60 fps with the lane at 150 m, boosted crashes fell from 6 to 2 and the
  others from 13 to 4. What is left is a gondola station, a lift tower and trees that mark a tree run's gate.
- **Built ramps.** 28 ramps (24 throw over an obstacle, 4 up to a cable) at 32, 36, 40 and 44 m/s, on the center line and
  1 m off it, at the three frame rates. The launch refused any throw over 14 m, and at 40 m/s and up that sent riders
  into the light tower behind three ramps. The limit is now 20 m, and every throw clears its own obstacle. At 44 m/s, 10
  of 144 flights hit something else more than 30 m on. At 32 m/s it was 7.
- **Solid things.** 72 runs straight at tree trunks at up to 44 m/s, 24 at each frame rate: all 72 crashed. An earlier
  version of the check, which let the rider drift sideways, once counted a run that got by at 144 fps. We think he drifted
  past the trunk, but that run was not recorded; the check now prints the closest approach if it happens again. Poles were
  not tested this way.
- **Halfpipe and rails.** With boost the speed in the pipe reached 30 m/s against 23, airs stayed under 2 m, and nobody
  bailed. Five rails were ridden to the end at each frame rate, at up to 26.5 m/s against 22.5.
- **Looks.** Screenshots of the burn and all six tricks by day and night, the meter, the cards, and a 390 px screen.
- **Cost.** About 0.23 ms of CPU a frame while burning. GPU time was not measured.

## Not done, not tested

- Sounds and rumble have not been heard or felt by anyone; the probe runs muted and without a pad. The pad buttons were
  checked only for the text they show.
- Friends in a multiplayer room see the rider's normal pose during a signature trick.
- Windows offers Sticky Keys after five quick taps of Shift. The game cannot turn that off.
- Reduced motion drops the camera kick, shake, wider view and meter pulse. Slow motion stays. This was not run.
