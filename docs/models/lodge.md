# Lodge and billboard

A log cabin with a deck, and a 6 by 3 m board on two timber posts, which also stands at half and one and a half times that size. Where they stand and what they do is in
`docs/features/lodges.md`.

## Design

**The cabin** is 10 m wide and 8.4 m deep, with a 6.7 m ridge and a deck 4.8 m deep on the uphill side, facing the
riders. The doors are 2.1 m. It stands on a stone base 6 m deep, because the hill falls 27 cm a meter and the lower side needs
most of that.

**Snow** lies on the roof as one quilt, up to about half a meter thick, thinner at the ridge and melted back around the
chimney. Icicles hang from the eaves.

**The front** has a red double door, Spare Mug's hatch with a striped awning, the menu beside it, a poster, the rental
sign. In the gable hangs a sponsor's picture of 3.8 by 1.9 m under two lamps, with a window at each side and one in the
peak, because the gable is what a rider sees first over a crest. Skis and boards lean on the rails at both ends of the deck.
The eaves of the long walls hang to 2 m, so the posters and boards there are low enough to be read under them.

**The windows** are flat panes. After dark the shader draws a room behind each one from the angle it is seen at, with
a lamp, plank walls and sometimes a person. By day they reflect the sky. Seen from 200 m, the
windows and the door are what shows that there is a lodge.

**Its own lamps** are part of the shading: two by the door, the strings over the deck, and the three over a billboard.
They cost no place in the game's list of lights. One warm light for the nearest lodge does go in that list, so
the snow in front of it is lit too.

**Billboards** are print and do not glow. At night three lamps on top light the picture from above. The back is bare
boards and struts.

## Materials

There is no texture for the building. A vertex says what it is made of (log, plank, stone, snow, glass and so on), and
`lodge.fragment.wgsl` works out the grain and joints from the place on the model. The two textures are the
sponsors' sheet (`brands/ads.webp`, shared with every other sign) and the one `signs.js` draws.

Each copy carries two numbers: which sponsors it shows, and a look that picks one of four trim colors and one of three
stains.

`build.py` and `signs.js` both hold the rectangles of the lettering sheet. Change them together.

## Numbers

| Part of `lodge.npm` | Triangles | What it draws |
|---|---|---|
| `near` | 15,627 | A lodge nearer than 55 m |
| `far` | 5,597 | Every other lodge to 900 m, and every board to 600 m (a low one to 300 m) |
| `shade` | 1,522 | Shadows only, of both |

`far` and `shade` each hold a lodge and a board in one mesh, so one draw does for all of them. `pick` says which of the
two a vertex belongs to and the copy's `tag` says which it is; the vertex shader throws the other away. The first shadow
map is drawn only when a lodge or board is within 48 m.

Positions are worked out from the camera. In world coordinates 32 bits are too coarse 2.6 km down the hill, and the planks
at a board's back showed through its picture.

`lodge.npm` is 505 KB. There is no `lodge.webp`.

Beside a lodge the frame has 8 more draws, counting the depth prepass and the shadow maps, and about 5 to 7 with only boards
or a farther lodge in reach. Whole frame at 1920x1080, drawn with and without them in turn, median milliseconds of four:

| Scene | Without | With |
|---|---|---|
| 25 m from a lodge, day | 2.54 | 2.61 |
| 120 m, day | 2.66 | 2.70 |
| 25 m, night | 2.88 | 2.96 |
| 120 m, night | 3.09 | 3.12 |

Other programs shared the GPU, so differences this small are near the noise. Our own drawing code takes 0.02 to 0.04 ms of CPU a frame.

## Rebuilding

    blender -b --factory-startup -t 3 -P art/lodge/build.py

It takes about 20 s. Add `-- tris` to print the triangle counts without baking the occlusion or writing the file.
