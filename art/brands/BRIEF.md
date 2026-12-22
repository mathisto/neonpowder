# Brands of the mountain: designer's brief

Neon Powder is a browser snowboarding game: a big sunny or aurora-lit mountain, park, jam, races, gondolas, and a snow
beast (the Drifthound) that hunts riders on timed runs. Everything on the hill carries our own name today. We want a
real mountain's worth of sponsors: a dozen fictional companies, each so well thought out that a player could pick its
ad out of a blur at 100 km/h, and would wear the shirt. Neon Powder stays as the house brand (magenta, teal, violet,
painted graffiti letters), so no company may look like it.

You own one company. Think it through before you draw: who started it, why, what it believes, what it would never do,
how it talks, who rides for it, what its rivals say about it. Depth shows up as specific choices in the art.

## Rules

- **Fictional.** Search the web for your name before you commit to it. If a real company in snow sports, clothing,
  drinks, travel, insurance or your own category uses it or something close, change it and say so. No real
  companies, people, slogans, mascots or look-alike logos, and no parody that needs a real brand to work.
- **Family friendly.** Rude is fine, crude isn't. No alcohol, tobacco, drugs, gambling, politics, religion or slurs. No
  stereotypes of any people or place.
- **Funny when it fits, never winking.** The company takes itself seriously; the humor is ours to notice.
- **Copy** must sound like a person at that company wrote it. Load the `prose` skill's ideas: no "not X, it's Y", no
  "no X, no Y" chains, no rule-of-three autopilot, no "elevate", "unleash" or "seamless". Short, concrete, odd. American
  spelling.
- **Honest.** No invented awards, statistics or certifications unless the joke makes plain they're fiction.

## What to deliver

Everything goes in `art/brands/<id>/`, and nothing outside it. Write a `build.py` that draws every SVG (import
`../kit/type.py` for lettering), so a color or a word can be changed later. All art is vector outlines.

| File | viewBox | What |
|---|---|---|
| `wordmark.svg` | 1872 x 312 | The name, wide, transparent ground, reads on `cloth` |
| `lockup.svg` | 936 x 312 | Mark and name, compact, transparent |
| `badge.svg` | 312 x 312 | The mark alone, or a patch; transparent outside its shape |
| `pattern.svg` | 624 x 312 | The brand's cloth, no words, repeats left to right without a seam, opaque |
| `billboard-a.svg`, `billboard-b.svg` | 2048 x 1024 | Two different roadside ads, opaque |
| `poster.svg` | 1024 x 1536 | A wall poster for the lodge, opaque; the one people would steal |
| `deck.svg` | 304 x 1560 | A snowboard top sheet, opaque, full bleed (the game cuts the outline) |
| `brand.json` | | Facts for the game, below |
| `brand.md` | | The company: 400 to 700 words, plain prose |

Board and ski makers also draw `deck-2.svg`, `deck-3.svg` and `base.svg` (the underside) at the same size. For everyone
else the deck is the team board they'd hand a sponsored rider.

**Legibility decides everything.** In the game a wordmark is about 900 px wide in its texture and usually 60 to 200 px on
screen, moving. So: heavy strokes, big simple shapes, open counters, no hairlines under 5 units in the wordmark, no
small print there. Billboards get one picture and at most seven words big; small print may exist as a joke for people who
stop. On a board, bindings cover the middle: keep the mark within 440 units of the ends, and use shapes over 40 units.

**SVG rules** (the renderer checks them): the exact `viewBox="0 0 W H"`; no `<text>`, `<image>`, `<style>`, `<filter>`,
scripts or outside links; gradients, clips, masks and patterns are fine; under 700 kB each, and simpler is better.

**`brand.json`** keys: `id`, `name`, `tagline`, `category`, `story` (one sentence), `colors` (`cloth`, the ground its
marks sit on, plus `ink`, `accent` and up to four more, all hex), `voice` (one sentence on how it talks), `ads` (8 to 12
short lines that could go on signs, loading screens or the PA), `gear` (6 to 8 products a shop would sell: `name`,
`kind` (board, skis, bindings, boots, jacket, pants, goggles, helmet, gloves, beanie, wax, food, drink, pass, trip,
service), `line` (one line of copy), `feel` (what it would change about riding or life, in plain words)), `places`
(ranked: kicker, fence, checkpoint, tower, lift-pad, chair, cabin, cat, helicopter, snow-gun, slalom, billboard, lodge,
jacket, board, loading-screen), `outfits` (2 or 3 with `name`, `jacket`, `panel`, `pants`, `trim`, `hat` as hex),
`sponsor` (`wants`: what kind of rider and riding impresses them; `gives`; `quirk`: an odd clause in the contract;
`contact`: the person who calls you, with a name and one line about them).

## Tools

    python art/brands/kit/type.py                      fonts and weights (all open licenses)
    python art/brands/<id>/build.py                    your art
    node art/brands/kit/render.mjs <id>                checks it, draws .scratch/brands/<id>.png
    node art/brands/kit/render.mjs --one f.svg o.png 1200

Fonts are a start. A logo in an untouched font is not a logo: cut it, bend it (`bend()`), join letters, redraw one,
build it from shapes. Draw the pictures from real construction, with a light, a pose and an idea. Look at your sheet
with the Read tool, judge it like a design director who has seen a thousand student portfolios, and redo what's weak: at
least three rounds. The small previews at the top right show how it looks from the piste.

This PC is busy with other work: one process at a time, no browsers, no Blender, nothing left running. Don't touch git,
and don't install or download anything.

## The roster

Your company must look, sound and feel different from the eleven others. Stay in your lane of color and form.

| id | Company | Lane |
|---|---|---|
| `halflight` | Halflight, powder and all-mountain snowboards. First chair, first light, very quiet. | Huge calm gradients of dawn (peach, slate, pale blue), one thin horizon, small confident lettering made heavy enough to read, lots of air |
| `wrongfoot` | Wrongfoot, park boards by skaters who learned everything switch by mistake | Photocopied zine: black and white, one fluorescent orange, hand-cut shapes, drawings with bad posture |
| `obergrat` | Obergrat, Alpine ski maker, family firm, precise to a fault | Swiss-poster modernism: vermilion, cream, black, hard geometry, grids, a mountain as three triangles |
| `murk` | Murk, goggles for people who would rather not be seen | Op-art and liquid chrome: black, silver, an oil-slick violet to green; almost no words |
| `clacker` | Clacker, bindings and boots by a tool-and-die shop | Machine manual: safety yellow, black, steel gray, exploded drawings, stencil, part numbers, onomatopoeia |
| `bigduvet` | Big Duvet, enormous down jackets | Inflated letters like pillows, butter yellow, lilac, pale sky, soft shading; sleepy, tender |
| `sundayriot` | Sunday Riot, loud ski fashion since the loudest years | Memphis shapes: turquoise, tomato, mustard, cobalt, squiggles, a print you can hear |
| `yowl` | Yowl, a canned drink with a creature on it | Cartoon mascot with attitude, acid lime on deep purple-black, big mouth, sticker outlines |
| `thirdthermos` | Third Thermos, coffee, cocoa and grilled cheese at every lodge | Mid-century diner and enamel signs: burnt orange, cream, brown, script lettering, steam |
| `slicks` | Uncle Slick's, ski and board wax in a tin | Folk sign painting and tall tales: bottle green, gold, oxblood, ornate tin label with drop shadows, a mustache or not |
| `longway` | Longway, lifts, passes, small planes and helicopters | Golden-age travel posters: flat layered landscapes, deep navy, sunset coral, sea green, elegant deco lettering; far places |
| `lastrun` | Last Run Mutual, insurance for skiers, including against the Drifthound | Deadpan 1970s corporate: hospital mint, navy, white, a perfect abstract logo, clip-art people, calm legal wording |

A name here is a starting point: if the search finds a clash, pick a better one and keep the id for the folder.
