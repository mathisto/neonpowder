# Avalanche

The slope behind the rider lets go, and a wall of snow 42 m high and 400 m wide comes down after them. It is a mode of its own, and a menu option brings a smaller one into free riding.

## What the player gets

**Avalanche run** is in the mode list. It has no clock and ranks runs by meters ridden down the hill. The first 4 seconds are quiet, with a rumble building. Then the slope cracks, the camera glances back for two seconds if the way ahead is clear, and the snow is moving.

- **The lead** is on the top line of the HUD, with a bar: "Avalanche 42 m behind". It turns red under 25 m. "surging" is added when the front speeds up.
- **Tuck to gain.** A straight tuck outruns the front for about the first minute. Gliding loses ground from the start of the chase.
- **Landed tricks push.** A clean landing adds up to 1.6 s of extra thrust and 8 m/s of top speed. A sketchy one gives half.
- **Riding the edge pays.** Inside 40 m, points build up beside the lead, slowly at first and 260 a second at the closest. They are paid when the rider pulls away, and on being caught.
- **Slabs** slide out of the front, pass the rider and slow down ahead. Jump onto one and it carries the rider for up to 3.5 seconds. Steer it with left and right, and jump off before it breaks up. A "Slab Surf" scores 400 points and 350 more a second, and adds a push. Riding into a slab on the ground breaks it and costs speed.
- **Lift ropes** are above the snow. A rider grinding one when the front arrives sees it pass underneath, which pays 1,500 points. A few seconds later the slope lets go again, as fast as before.
- **Caught** means lifted, turned over and buried. The screen goes white, the sound goes dull, and a glove and the tip of the board stick out of the snow. The results follow after 4 seconds; jump skips the wait.

**In free riding**, the option Avalanches (Game page) has three values: "Avalanche run only" (the default), "Free riding too" and "Off". The mode works with any of them. A free-riding avalanche comes after 4 to 7 minutes of riding, then every 5½ to 10. A card and a countdown warn 8 seconds ahead. It is 19 m high, slower, and stops after about 39 seconds. Outrunning it pays 2,500 points. Being caught costs a bail, and the rider gets up again.

Other riders in its way are knocked down and carried along. The Drifthound stays away while an avalanche is out.

## The numbers

| What | Avalanche run | Free riding |
| --- | --- | --- |
| Starts this far behind | 54 m | 105 m |
| Base speed | 22.5 m/s, +0.17 m/s each second for 80 s, then +0.05, at most 43 | 22 m/s, +0.16 each second for 30 s |
| Surge and slack | +5 m/s for 3.6 s, then −4 m/s for 4.2 s, then even for 6.5 s | half of that |
| Height, half width | 42 m, 200 m | 19 m, 85 m |
| Deadly depth over the snow | 5 m | 3.2 m |

Two rules bend the speed around the rider. Far behind, the front runs at least as fast as they do, so the lead settles near 90 m at first and near 50 m after three minutes. Within 16 m it closes at no more than 3.5 m/s over the rider's own speed, and never below 19 m/s, so the last meters can be fought for and a rider who stops is taken at once.

## Where the code is

`game/src/features/avalanche/`:

- `front.js`: where the front is, its speed and rhythm, its depth. No engine in it.
- `cloud.js` and `shaders/`: the cloud is one ray-marched rectangle, cut to the part of the screen the front can be in and skipped when that is nowhere. A solid core inside it goes into the shadow cascades and the depth prepass. `shaders/shape.wgsl` repeats the shape in `front.js`; change them together.
- `blocks.js`: thrown blocks, the crack, the slabs, the glove and board tip, all thin instances with the lifts' material.
- `sound.js`: crack, rumble, roar, burial. All synthesized.
- `index.js`: the mode, the option, the rules and the HUD.

In `game/src/audio/sfx.js` there is now a low-pass between the master volume and the compressor (`sfx.muffle`), wide open except under the snow. It dulls the music too.

`ch.ext` is changed in `pre` and put back in `step` of the same frame, so other features that set it are left alone.

RESULTS
