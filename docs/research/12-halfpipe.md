# Halfpipes: real dimensions and arcade pipes

Research for the halfpipe lanes (December 2026). Sources are linked inline.

## Real pipes

- **Superpipe walls are 22 ft (6.7 m)** from the flat bottom, the standard at major contests since the early
  2000s. Before that, 18 ft (5.5 m) pipes were called superpipes; they are now the "standard" size and the most
  common at resorts, and many resorts run 12 to 18 ft
  ([Wikipedia: Superpipe](https://en.wikipedia.org/wiki/Superpipe)).
- **Width is greater than the wall height.** FIS World Cup rules recommend 64 ft (about 20 m) wall to wall for
  22 ft walls ([Wikipedia: Superpipe](https://en.wikipedia.org/wiki/Superpipe);
  [SnowBrains](https://snowbrains.com/the-22-foot-superpipe-from-hand-dug-trenches-to-precision-cut-giants/)
  gives 19.5 m).
- **Length is 400 to 600 ft (120 to 180 m)**, set by terrain and budget (same sources).
- **Walls run to near vertical.** The ride depends most on the transition radius and the wall height, less on
  the flat bottom and width; the height is typically 50 to 75% of the radius on pipes that stop short of
  vertical ([Wikipedia: Half-pipe](https://en.wikipedia.org/wiki/Half-pipe)). The pipes are cut by machine
  (the Zaugg Pipe Monster is the common one).
- We found no primary source for the transition radius, the vertical's height or the pitch in degrees; the
  FIS venue guidelines would be the place to look. The 17 to 18 degree pitch in the brief stays unverified.

## Trick names

- **Air to Fakie:** ride up the wall forward, no rotation, land riding backward
  ([FIS tricks list](https://www.fis-ski.com/DB/snowboard/park-and-pipe/tricks-list.html);
  [Burton glossary](https://www.burton.com/blogs/the-burton-blog/snowboarding-terms)).
- **Alley-oop:** a rotation of 180 or more against the direction of travel, such as a backside spin off the
  frontside wall ([REI glossary](https://www.rei.com/learn/expert-advice/snowboarding-glossary.html);
  [Whitelines](https://whitelines.com/snowboarding-advice/trick-tips/halfpipe/how-to-ally-oop.html)).
- **Frontside and backside walls** follow the rider's chest: the frontside wall is the one the chest faces
  ([Wikipedia: Frontside and backside](https://en.wikipedia.org/wiki/Frontside_and_backside)).

## Arcade pipes

We found no design write-up for SSX's pipes. The closest prior art is game-dev practice for skate games: once
the rider enters a pipe at a good angle, a "snapping" mode keeps them in line so they always come back to the
wall, and the board is nudged toward a chosen landing point each frame
([Unreal forum](https://forums.unrealengine.com/t/halfpipe-snapping-in-skate-games/2660711);
[Unity forum](https://discussions.unity.com/t/tony-hawk-style-skateboard-game/67137)).

## What we built, and why

- **Scaled down:** 4.5 m walls (about a 15 ft resort pipe), a 5.5 m transition radius steepening to 80 degrees
  at the lip, an 8 m flat bottom, 18.8 m lip to lip. A 6.7 m wall would cost more speed to climb than our
  arcade gravity leaves after a carve; this size gives 3 to 5 m airs without a charge.
- **Lanes, not single features:** a few cell columns are pipe lanes. Pipe cells that touch join into one long
  pipe, so a lane holds runs of 100 to 700 m; a lone pipe is about 108 m, inside the real range.
- **Pitch is the slope's own 15 degrees.** The bake flattens the dunes under the pipe toward a smooth line, so
  the floor is level across and follows the hill along.
- **Adopted the snapping idea:** at the lip most of the speed across the pipe is cancelled and a small drift
  brings the rider back 0.4 m inside the lip. Spins and grabs use the ordinary landing judge.
- **Rejected a true vertical:** the height texture is 0.5 m per texel, and a vertical drawn through it rounds
  off by tens of centimeters; 80 degrees at the lip keeps the drawn wall within millimeters of the physics.
