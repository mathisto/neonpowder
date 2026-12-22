# Lodge and billboard

A log cabin with a deck, and a 6 by 3 m board on two timber posts. Where they stand and what they do is in
`docs/features/lodges.md`.

## Design

**The cabin** is 10 m wide and 8.4 m deep, with a 6.7 m ridge and a deck 4.8 m deep on the uphill side, facing the
riders. The doors are 2.1 m. It stands on a stone base 6 m deep, because the hill falls 27 cm a meter and the lower side needs
most of that.

**Snow** lies on the roof as one quilt, up to about half a meter thick, thinner at the ridge and melted back around the
chimney. Icicles hang from the eaves.

**The front** has a red double door, Spare Mug's hatch with a striped awning, the menu beside it, a poster, the rental
sign, and four windows under the ridge. Skis and boards lean on the rails at both ends of the deck.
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

| Piece | Near | Middle | Far |
|---|---|---|---|
| Lodge, triangles | 15,839, to 42 m | 4,481, to 130 m | 1,228, to 900 m |
| Billboard, triangles | 1,156, to 26 m | 330, to 90 m | 88, to 700 m |

`lodge.npm` is 500 KB. There is no `lodge.webp`.

At a lodge with nine boards in reach the frame has 11 more draws, from 157 to 168. That counts the depth prepass and
the shadow maps. Whole frame at 1920x1080 with the same view drawn with and without them in turn, median milliseconds of six:

| Scene | Without | With |
|---|---|---|
| 25 m from a lodge, day | 10.12 | 10.14 |
| 120 m, day | 10.38 | 10.59 |
| 25 m, night | 11.16 | 11.36 |
| 120 m, night | 11.86 | 11.85 |

Other programs shared the GPU, and runs of one kind differ by more than 1 ms, so these differences are inside the
noise. Our own drawing code takes 0.02 to 0.04 ms of CPU a frame.

## Rebuilding

    blender -b --factory-startup -t 3 -P art/lodge/build.py

It takes about 20 s. Add `-- tris` to print the triangle counts without baking the occlusion or writing the file.
