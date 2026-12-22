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

In a timed run it comes up 50 m behind and closes as the clock runs down. A clean straight tuck reaches the buzzer
with it a few meters back. A rider who glides or carves is caught well before that, unless they jump the lunge, lead
it into a tree or hit it. Lasting to the buzzer scores 5,000 and it howls and goes back into the snow.

In Hunted each hunt lasts up to 24 s and is faster than the one before: 90% of a straight tuck's speed the first time,
five points more each time after. The breaks between them shrink from 11 s to 3 s. Runs rank by time survived.

Another mode gets the timed-run chase by adding `hound: true` to what it passes to `registerMode`.

## The kill

It takes 6 s, in slow motion at the moments that matter, seen by a camera of its own. The Drifthound rides the rider
into the snow and skids downhill on top of them, shakes them until an arm and a leg come off, pins the hips and pulls
the body in two at the waist, bites off the head, eats, and howls. The results open over the scene and it goes on
eating behind them. Space or A skips to the results after 1.4 s.

- A catch counts on the snow, on a rail and in a manual. More than 1.5 m above the snow it goes under the rider.
- The body is the rider's own: twelve pieces cut from the same mesh and jacket as the figure, with torn ends,
  bone and gut, hung on breakable joints. Pieces fall, slide, bleed where they land and stay on the hill.
- Blood is a simulation in a 26 m square of snow, 1024 cells on a side. It pools, runs downhill, melts pits and creeps
  outward through the grain of the snow for about 10 s with a pink edge ahead of it, then dries dark. It stays after a
  restart until the rider is 80 m away or something else is killed.
- At night two lights come on over the scene, one from the camera's side and a cyan one from behind.
- In free riding the screen fades and the rider starts again 45 m further down.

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
| `houndBody.js`, `flesh.js`, `flesh.*.wgsl` | The Drifthound's body, legs and gait; the material of it and the remains |
| `sounds.js` | The hit, tearing, bone, chewing, the howl |

How it runs and is hurt stays in `npc/drifthound.js`. `game.features.by.hunt` has `kill`, `field`, `remains`, `drops`
and `setBlood(on)`.

@@TESTS@@
