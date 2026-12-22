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

With the stick at rest, the spin or flip under way picks the trick. Repeats lose points like any other trick.

## Where the code is

- `game/src/features/boost/index.js`: the tank, burn, close calls, camera and meter, with the numbers at the top.
- `signature.js`: the six poses, the timing, and the board while it is off the feet. `fx.js` and `boostFx.*.wgsl`: the
  light. `sound.js`: the sounds.
- `game/src/character/sweep.js`: collision tests every 0.4 m along each frame's path, for the whole game.
- `game/tools/checks/boost.mjs`: the check. Run it from `game` with `npm run probe -- tools/checks/boost.mjs`.

Other features can read `game.features.by.boost`: `tank`, `active`, `full`, `add(amount, why)`, `nearMisses` (this
frame's) and `signature` (the trick in the air, or an empty string).

