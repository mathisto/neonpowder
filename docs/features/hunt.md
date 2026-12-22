# The Drifthound's hunts

The Drifthound now comes for the last stretch of a timed run, has a mode of its own, and eats the rider when it
catches them. A catch ends the run.

## When it comes

| Where | When | How it ends |
|---|---|---|
| A 2-minute or longer timed run | With 30 s left | The buzzer, or a catch |
| A 1-minute timed run | With 21 s left (35% of the run) | The buzzer, or a catch |
| **Hunted**, a run type in the menu | After 7 s, then again and again | A catch |
| Free riding | Only if the menu says so, after 35 s of riding | A catch, a 100 m lead, or 50 s |

In a timed run it comes up 50 m behind and closes as the clock runs down. Its pace goes from 86% to 101.5% of a straight
tuck's top speed, and more when it is far back, so by the last seconds it is 2 to 7 m behind and lunging. Boost holds it
off, and so does a jump over the lunge. A rider who glides or falls late is caught, and so is a straight tuck with no boost, in the last second. Lasting to the buzzer scores 5,000
and it howls and goes back into the snow.

In Hunted each hunt lasts up to 24 s and is faster than the one before: 84% of a straight tuck's speed the first time,
7.5 points more each time after. The breaks between them shrink from 11 s to 3 s. Runs rank by time survived.

Another mode gets the timed-run chase by adding `hound: true` to what it passes to `registerMode`.

## The kill

It takes 6 s, in slow motion at the moments that matter, seen by a camera of its own. The Drifthound rides the rider
into the snow and skids downhill on top of them, shakes them until an arm and a leg come off, pins the hips and pulls
the body in two at the waist, bites off the head, eats, and howls. The results open over the scene and it goes on
eating behind them. Space or A skips to the results after 1.4 s.

- A catch counts on the snow, on a rail and in a manual. More than 1.5 m above the snow it goes under the rider.
- The body is the rider's own: eleven pieces cut from the same mesh and jacket as the figure, with torn ends,
  bone and gut, hung on breakable joints. Pieces fall, slide, bleed where they land and stay on the hill.
- Blood is a simulation in a 26 m square of snow, 1024 cells on a side. It pools, runs downhill, melts pits and creeps
  outward through the grain of the snow for about 10 s with a pink edge ahead of it, then dries dark. It stays after a
  restart until the rider is 80 m away or something else is killed.
- At night two lights come on over the scene, one from the camera's side and a cyan one from behind.
- In free riding the screen fades and the rider starts again 45 m further down.

## In a replay

The catch is the best moment of the run it ends, so "Watch the best moment" on the results screen plays it, and V does
in free riding. The clip starts 2.4 s before the catch, plays the whole kill from the clips feature's own film angles,
slow through the tearing, and ends on the howl. The blood is thrown, lands and spreads again as it did, the sounds
come at their moments, and at the end the scene behind the results is as it was.

Each kill is written down as it happens (`tape.js`): every piece 60 times a second, and each drop, stain, puff of snow
and sound with its time. The film uses a second blood square, 16 MB of video memory, so the live stain stays. The clip
is asked for 2.8 s into the scene with a weight of 2.5: the clips feature gives a catch 2 by itself, at the hit, and
its clip would end before the howl. Without the clips feature nothing is recorded and nothing else changes.

## Options

On the Game page of the pause menu:

- **Drifthound**: "Timed runs" (the default), "Timed runs and free riding", "Off". A saved "on" from before becomes
  the default and "off" stays off. Hunted ignores "Off", since it has nothing else in it.
- **Blood**: on by default. Off, the same attack happens inside a cloud of snow, without blood or body parts.

## Where it is

Everything is in `game/src/features/hunt/`.

| File | What |
|---|---|
| `index.js` | When it comes, the mode, the options, and putting everything back |
| `kill.js` | The timeline, the camera, the night lights |
| `ragdoll.js`, `remains.js` | Bodies and breakable joints; the pieces of the rider |
| `bloodField.js`, `bloodSim.fragment.wgsl`, `bloodSnow.wgsl` | The simulation, and what the snow material reads |
| `droplets.js`, `drops.*.wgsl` | Blood in the air |
| `tape.js` | The kill written down, and shown again in a replay |
| `houndBody.js`, `coat.js`, `beast*.wgsl` | The Drifthound's bones, gait and coat; its material ([the model](../models/beast.md)) |
| `flesh.js`, `flesh.*.wgsl`, `shapes.js` | The materials of the beast and the remains; torn ends, bone and spikes |
| `sounds.js` | The hit, tearing, bone, chewing, the howl |

How it runs and is hurt stays in `npc/drifthound.js`. `game.features.by.hunt` has `kill`, `field`, `remains`, `drops`,
`film` and `setBlood(on)`.

## Tests

`npm run probe -- tools/checks/hunt.mjs` in `game/` runs the whole thing in the real game: when it comes and when it
stays away, a catch at 30, 60 and 144 fps, mid-manual, over a jump, with blood off, in Hunted and in free riding, the
bonus at the buzzer, and every way out of the scene. After each one it checks that the rider, the board, the clock's
speed and the camera are back.

`tools/checks/difficulty.mjs` rides the last 45 s of a timed run and all of Hunted with scripted riders, at 60 fps, with
trees and lifts and no other riders. The riders are described in `rivals.md`; the expert jumps most lunges. "Before" is the
same rider against the first numbers (97.5% at the end; Hunted from 90%, seven points more each time).

| Rider | 2-minute run, before | Now | Gap at the buzzer now, median | 1-minute run now | Hunts seen in Hunted, before | Now |
|---|---|---|---|---|---|---|
| Casual | lasts 0 of 24 | 0 of 24 | | not run | not run | not run |
| Decent | 17 of 24 | 13 of 24 | 3.1 m | 9 of 12 | 1 to 5, median 2.5 of 12 runs | 1 to 7, median 5 of 24 runs |
| Expert | 22 of 24 | 21 of 24 | 3.6 m | 10 of 12 | 1 to 7, median 4 of 12 runs | 3 to 7, median 5 of 12 runs |
| Straight tuck, never boosts or jumps | not run | 2 of 12 | 4.1 m | 11 of 12 | not run | 4 to 5 in 6 runs |

At 30 fps the decent rider lasted 5 of 12 two-minute runs and the expert 11 of 12, and at 144 fps 7 and 10 of 12. The
straight tuck is caught in the last second of a two-minute run, so a rider needs a little boost or one jumped lunge.
In Hunted 7 of the decent rider's 24 runs ended in the first or second hunt, and 13 saw
three to five. The bots do not hit it or lead it into a tree on purpose, and nobody has played it with these numbers yet.

A catch on a rail was tried once by script: the rider came off the rail and the kill ran.

`npm run probe -- tools/checks/hunt-replay.mjs` plays a catch again from the results screen, with blood and without:
the rider is whole before it and in pieces after, and every piece, the beast, the board, the stain and the camera are
back where they were at the end. It passes without the clips feature. The V key in free riding was tried once by script, at
night. The sounds in a replay were not listened to, and no video file of a kill was made.

Cost on the owner's PC at 960x540, with other tests on the GPU at the same time:

- With no blood about: one comparison per snow pixel.
- A chase: 0.8 ms of CPU a frame more than riding alone.
- The kill: 0.5 ms of CPU a frame on average for the scene itself, 2.1 ms at most. A whole frame took 11.4 ms against
  9.0 ms before it, with the camera close to the body.

Not tested: how the sounds sound (their levels were measured, 0.3 to 1.8 before the game's limiter), a gamepad, a
friend in the room watching a kill, and a phone.
