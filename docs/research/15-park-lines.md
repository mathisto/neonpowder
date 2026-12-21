# Park lines: real lines and what we took

Research for the park lines (December 2026), the owner's request for "more snowpark type lines". Sources are
linked inline. The build is described in `../GAMEPLAY.md`, under The park.

## How real parks build lines

- **A line is a run of features meant to be ridden one after another,** and parks group them by size. Terrain
  parks hold jumps, rails, boxes and pipes; rails come straight, sloped, kinked and rainbow-shaped, and boxes
  are wider and easier than rails ([Wikipedia: Terrain park](https://en.wikipedia.org/wiki/Terrain_park)).
- **Small first.** Burton's beginner guide tells riders to scope a line before riding it and to start on the
  smallest features ([Burton](https://www.burton.com/blogs/the-burton-blog/terrain-park-guide-for-beginners)).
  Resorts sign features S, M, L and XL so a rider can pick a line by size
  ([WinSport sign](https://www.winsport.ca/assets/images/Safety/10469_S-M-L-XL-sign_11x17.pdf)).
- **Resorts run separate jump lines and jib lines side by side,** often at more than one size: Mt Hutt runs
  two jib lines next to each other ([Mt Hutt](https://mthutt.co.nz/parks)); Panorama has beginner and
  intermediate lines and a slopestyle line that mixes rails and jumps
  ([Panorama](https://www.panoramaresort.com/explore/terrain-park)); Timberline splits its parks by
  difficulty ([Timberline](https://timberlinelodge.com/things-to-do/terrain-parks/)).
- **Spacing comes from the landing.** The IMBA Canada dirt-jump guide spaces a line so the rider lands, rolls
  out and sets up for the next lip, about 22 to 26 ft (7 to 8 m) from landing to takeoff at bike speeds, and
  keeps one type of jump within a line so the rhythm holds
  ([IMBA Canada](https://imbacanada.com/?p=74686)).
- **Landings decide safety.** McNeil and Hubbard design snow jumps for a constant equivalent fall height:
  a sloped landing past the knuckle so any takeoff speed meets the snow at a shallow angle, with the runout
  used to approach the next jump
  ([Sports Engineering, 2015](https://link.springer.com/article/10.1007/s12283-015-0182-6);
  [arXiv 1611.04448](https://arxiv.org/abs/1611.04448)). ASTM has a work item on terrain-park feature design
  ([WK95801](https://www.astm.org/membership-participation/technical-committees/workitems/workitem-wk95801)).
- **SSX** builds its courses as hand-made lines through the level; we found only a news summary of the
  level design ([Game Informer](https://www.gameinformer.com/b/news/archive/2011/04/19/hitting-slopes-the-level-design-of-ssx.aspx)).

## What we adopted

- **Three line types, each one feature type at a steady size:** a jump line of four kickers that grow from
  1.3 to 2.3 m, a jib line of five rails (down rail, box, kink, rainbow, down rail), and a mixed line that
  alternates jumps and rails, like Panorama's slopestyle line.
- **Spacing from our own measured air,** the IMBA rule in our units. A full pop at 18 m/s flies 34 to 37 m on
  these kickers, so the feet sit 62 m apart and the rider lands 22 to 25 m before the next lip, enough to
  steer and charge again. Rails sit 29 to 31 m apart, so a roll-off lands well short of the next feed.
- **Kinked and rainbow rails and boxes,** the shapes real parks use, built as polylines that follow the
  existing rail contract, so the controller needed no change.
- **A clear runout** past the last feature, so trees do not stand in the landing.

## What we rejected

- **Built landing slopes and table tops.** Pop decides most of our air, and a landing in the game only trims
  speed (by at most 20%), so a shaped landing would add little. It would also mean a new shape on both the
  CPU and the GPU and in every consumer of the park data.
- **Dirt-jump spacing.** Seven to eight meters fits bikes; our riders fly 35 to 50 m.
- **Endless lines.** A line is two cells long (about 240 m) and then the slope opens up again, so lines read
  as places on the mountain.
- **Controller changes for kinks.** The polyline rail gives the controller a tangent per segment, which is
  all it needs.
