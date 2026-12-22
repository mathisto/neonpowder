# Avalanche

The slope behind the rider lets go, and a wall of snow 42 m high and 400 m wide comes down after them. It is a mode of its own, and a menu option brings a smaller one into free riding.

## What the player gets

**Avalanche run** is in the mode list. It has no clock and ranks runs by meters ridden down the hill. The first 4 seconds are quiet, with a rumble building. Then the slope cracks, the camera glances back for two seconds if the way ahead is clear, and the snow is moving.

- **The lead** is on the top line of the HUD, with a bar: "Avalanche 42 m behind". It turns red under 25 m. "surging" is added when the front speeds up.
- **Tuck to gain.** A straight tuck outruns the front for about the first minute. Gliding loses ground from the start of the chase.
- **Landed tricks push.** A clean landing adds up to 1.6 s of extra thrust and 8 m/s of top speed. A sketchy one gives half.
- **Riding the edge pays.** Inside 40 m, points build up beside the lead, slowly at first and 260 a second at the closest. They are paid when the rider pulls away, and on being caught.
- **Slabs** slide out of the front, pass the rider and slow down ahead. Jump onto one and it carries the rider for up to 4 seconds. Steer it with left and right, and jump off before it breaks up. A "Slab Surf" scores 400 points and 350 more a second, and adds a push. Riding into a slab on the ground breaks it and costs speed.
- **Lift ropes** are above the snow. A rider grinding one when the front arrives sees it pass underneath, which pays 1,500 points. A few seconds later the slope lets go again, as fast as before.
- **Caught** means lifted, turned over and buried. The screen goes white, the sound goes dull, and a glove and the tip of the board stick out of the snow. The results follow after 4 seconds; jump skips the wait.

**In free riding**, the option Avalanches (Game page) has three values: "Avalanche run only" (the default), "Free riding too" and "Off". The mode works with any of them. A free-riding avalanche comes after 4 to 7 minutes of riding, then every 5½ to 10. A card and a countdown warn 8 seconds ahead. It is 19 m high, slower, and stops after about 39 seconds. Outrunning it pays 2,500 points. Being caught costs a bail, and the rider gets up again.

Other riders in its way are knocked down and carried along. The Drifthound stays away while an avalanche is out.

## The numbers

| What | Avalanche run | Free riding |
| --- | --- | --- |
| Starts this far behind | 54 m | 105 m |
| Base speed | 21.2 m/s, +0.187 m/s each second for 80 s, then +0.05, at most 43 | 22 m/s, +0.16 each second for 30 s |
| Surge and slack | +5 m/s for 3.6 s, then −4 m/s for 4.2 s, then even for 6.5 s | half of that |
| Height, half width | 42 m, 200 m | 19 m, 85 m |
| Deadly depth over the snow | 5 m | 3.2 m |

Three rules bend the speed around the rider. Far behind, the front runs at least as fast as they do, so a lead stops growing at about 90 m, and at about 60 m after three minutes. Within 16 m it closes at no more than 3.5 m/s over the rider's own speed, and never below 19 m/s, so the last meters can be fought for and a rider who stops is taken at once. A rider who goes down in the first minute gets a moment: the front holds back to 45% of its speed while they are down and for a few seconds after. That fades from 18 s and is gone at 60 s.

## Where the code is

`game/src/features/avalanche/`:

- `front.js`: where the front is, its speed and rhythm, its depth. No engine in it.
- `cloud.js` and `shaders/`: the cloud is one ray-marched rectangle, cut to the part of the screen the front can be in and skipped when that is nowhere. A solid core inside it goes into the shadow cascades and the depth prepass. `shaders/shape.wgsl` repeats the shape in `front.js`; change them together.
- `blocks.js`: thrown blocks, the crack, the slabs, the glove and board tip, all thin instances with the lifts' material.
- `sound.js`: crack, rumble, roar, burial. All synthesized.
- `index.js`: the mode, the option, the rules and the HUD.

In `game/src/audio/sfx.js` there is now a low-pass between the master volume and the compressor (`sfx.muffle`), wide open except under the snow. It dulls the music too.

`ch.ext` is set in `pre`, which lasts for one step (`FEATURES.md`), so other features that set it are left alone.

## In a replay

The replay keeps where the front was 20 times a second and moves it on by its own speed in between, so the cloud follows the rider in the film. The thrown blocks, slabs and crack are not in it. A replay of the burial shows the rider and the board, takes the white and the dull sound away, and puts the grave back afterward.

## What was tested

`npm run probe -- tools/checks/avalanche.mjs` from `game/` takes about 50 seconds and passes. It covers the braking rider, the burial and its results, closing them, a restart in the middle of the tumble, quitting from the burial, a mediocre rider, and a free-riding avalanche both outrun and not. Every time the rider, figure, board, sound and screen come back. Its limits for the mediocre rider are 26 and 52 seconds, because other riders are random and can knock them over. `AV_LONG=1` adds the good rider.

Scripted riders, counted from the start of the run:

| Rider | 30 fps | 60 fps | 144 fps |
| --- | --- | --- | --- |
| Good: tucks, steers clear, a 180 now and then | 116 s | 125 s, 102 s | 114 s |
| Mediocre: weaves, tucks a quarter of the time | 28 s | 37 s, 42 s | 34 s |
| Brakes when it breaks | not run | 10 s | 11 s |

The 102 s ride is on the final numbers. The other three good rides were timed just before the opening speed was lowered from 22.5 to 21.2 m/s.

- **Lift rope:** the front passed under a rider on a real cable, paid the award, and a new one followed.
- **Slab:** a scripted rider jumped onto one, surfed, jumped off, and landed on a second.
- **CPU:** 0.29 ms a frame for all of the feature's phases.
- **GPU:** 0.2 to 0.6 ms for the cloud at 1080p on full quality, by drawing blocks of frames with and without it. Another game was using the card, so this compares the quicker half of the frames; the slower half is noise.
- **Sound:** rendered offline through the game's own compressor with wind and carving at full speed. The loudest peak was 0.89 of full scale, at the burial. Music was not in that mix.

## Not done, not tested

- Nobody has played it by hand, on a pad or with a keyboard, and nobody has listened to it.
- Trees throw up snow when the front reaches them. They do not shake or turn white.
- The snow is broken up only within 40 m of the rider, which is as far as the deformation field reaches.
- Multiplayer: each rider has their own avalanche, and friends do not see it.
- Reduced motion turns off the shake and the look back. The white at the edges and at the burial stays.
