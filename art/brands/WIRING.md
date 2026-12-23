# First winter sponsor art

Use the checked-in SVGs and brand.json files as masters. Run `node art/brands/atlas.mjs` from the repository root after changing any art. Use `--data` for copy and palette changes that do not affect the sheets. Keep the kit's pinned resvg version and Python Pillow available. The outlined lettering is DM Sans Medium and JetBrains Mono Regular. No extra fonts load during play.

The directories still use permanent save and placement keys. The former per-directory build.py and brand.md files record the previous campaign. Running those scripts would overwrite the new artwork.

| Save key | Team |
| --- | --- |
| halflight | North Cut |
| wrongfoot | Bench Nine |
| obergrat | Headwall Press |
| murk | Late Glass |
| clacker | Third Cable |
| bigduvet | Tarn Works |
| sundayriot | Selvedge Snow |
| yowl | Palm Seam |
| thirdthermos | Storm Hem |
| slicks | Rime Room |
| longway | Blue Hour Editions |
| lastrun | Heel House |

The board and jacket slots remain cosmetic. The maker's wider catalog and desired terrain in the sponsor record give context for future events. Actual earnings are governed by sponsorGear.js and gear.js, including separate career contracts.

## Archived wiring notes for the preceding campaign

# Putting a sponsor on something

Import from `game/src/brands/brands.js`; in WGSL, `#include<brandMark>`. A brand is a number: 0 to 11 are the sponsors in
the order of `data.js`, and 12 (`HOUSE`) is Neon Powder. Show people `BRANDS[i].name`, never the id: `murk` is "Whom".

| Export | Gives |
|---|---|
| `BRANDS[i]` | `index id name tagline colors linear ads gear outfits places sponsor decks base`; Longabout also has `tiers destinations slots`, Spare Mug `menu`, Last Run Mutual `policy`. `colors` is hex; `linear` and `outfits` are linear `[r, g, b]`. The house has empty lists and no sponsor |
| `SPONSORS`, `HOUSE`, `brandIndex(id)` | 12, 12, and the number of an id (-1 if there is none) |
| `loadBrands(scene)` | one shared promise of the textures `{ marks, ads, decks }`: mipmaps, anisotropy 8 |
| `markRect(brand, kind)` | UVs of a `"wordmark"` (6:1), `"lockup"` (3:1), `"pattern"` (2:1) or `"badge"` (1:1) |
| `adRect(brand, "a" \| "b" \| "poster")` | UVs of a billboard (2:1) or poster (2:3); null for the house |
| `deckRect(brand, n)` | UVs of top sheet 0, 1 or 2, or `"base"`; null if there is none. Everyone but the house has 0; Halflight, Wrongfoot and Obergrat have them all. Nose at the top |
| `piecePx.mark / .ad / .deck`, `sheetUrl(name)` | the same pieces as `[x, y, w, h]` pixels from the top left, for canvas and CSS |
| `sponsorOf(kind, id)` | the one sponsor of a whole `"kicker"`, `"course"`, `"lift"` or `"gondola"` on this mountain; any name in `SURFACES` works too |
| `brandAt(seed, surface, i, j)` | a sponsor for number `i` of a row or cell `(i, j)` of a grid; never the same as next door |
| `pickBrand(seed, surface, not)` | a sponsor for one thing alone, leaving out the brands in `not` |

UV rects are `[u0, v0, u1, v1]`, v up. The picks are pure functions of their arguments: they use no `Math.random` and take
nothing from the game's own random sequences. Do the same: never add a draw to an existing sequence to choose a brand.
`sponsorOf` with a number or `[i, j]` keeps neighbors apart; with a text key it can't. Ask once for the whole thing and pass
the answer to its parts.

## Two rules

1. **The sheets are sRGB textures, so a sample is linear already.** Don't add the `pow(c, 2.2)` our other maps need.
2. **Draw marks on their own cloth**, `brandCloth(brand)`. Halflight's and Obergrat's lettering vanishes on snow, Last Run
   Mutual's navy vanishes on black, and Kachunk's black is only an outline there. The marks sheet's color is already printed
   on the cloth; alpha says where the mark is, for the rare cutout. Outside a shader, use the color and ignore alpha.

## In a shader

Add `"brandTex"` to the material's `samplers`, then `loadBrands(scene).then((t) => m.setTexture("brandTex", t.marks))`. Set
a 1 x 1 `RawTexture` before that, as `character/board.js` does for its deck, if the mesh is on screen from the start.

```wgsl
#include<brandMark>
var brandTex: texture_2d<f32>;
var brandTexSampler: sampler;
// in main, with uv 0..1 over the panel, (0, 0) at the bottom left. Derivatives come before any branch.
let dx = dpdx(uv); let dy = dpdy(uv);
if (isBanner) {
    // A panel 8 : 1, the 6 : 1 wordmark in the middle, cloth to the ends.
    let s = vec2f(8.0 / 6.0, 1.0);
    albedo = brandPrint(brandTex, brandTexSampler, brand, BRAND_WORDMARK, (uv - 0.5) * s + 0.5, dx * s, dy * s);
}
```

`brand` and the kinds (`BRAND_WORDMARK`, `BRAND_LOCKUP`, `BRAND_PATTERN`, `BRAND_BADGE`) are `i32`; round a float attribute first.
`brandPrint` returns the mark on its cloth. `brandMark` returns the mark alone, `vec4f` (color not multiplied, coverage):
`mix(ground, m.rgb, m.a)`. `brandPattern(tex, samp, brand, uv, ddx, ddy)` repeats the cloth, `uv` counting tiles twice as wide
as tall. It repeats upward too; Halflight's is a landscape and shows a line there, so give it one tile of height.

## On a mesh

```js
import { adRect, loadBrands, sponsorOf } from "../brands/brands.js";
const [u0, v0, u1, v1] = adRect(sponsorOf("billboard", n), "a");
mesh.setVerticesData("uv", [u0, v0, u1, v0, u1, v1, u0, v1]); // bottom left, bottom right, top right, top left
loadBrands(scene).then(({ ads }) => material.setTexture("adTex", ads));
```

`brandMark.wgsl` keeps a small mark clear of its neighbors on the sheet. A plain mesh has only the gutter: drawn under about
1/8 of its size (1/4 for a mark), a piece may take a trace of the next one's color at its edge.

## The sheets

| File in `game/public/brands` | Size | Pieces, with the gutter left out |
|---|---|---|
| `marks.webp` | 2048 x 2048 | row `i` starts at y = 12 + 156 `i`, 148 tall; x and width: wordmark 40, 888; lockup 992, 444; pattern 1500, 296; badge 1860, 148. Gutters: 4 above and below, 32 or more at the sides; the pattern's repeat it |
| `ads.webp` | 2048 x 2592 | billboards 496 x 248, four across; posters 324 x 486, six across from y = 1584; gutter 8 |
| `decks.webp` | 1584 x 1344 | 128 x 656, eleven across; gutter 8 |

The numbers live in `game/src/brands/layout.js`. After changing any art or `brand.json`, run `node art/brands/atlas.mjs` (20 to
40 s; `--data` for facts alone, 1 s). It needs `npm ci` in `art/brands/kit` and Python with Pillow. Longabout's `ticket.svg` and
`pass.svg` are not on a sheet: `slots` in its data gives the blanks to fill, in the SVGs' own units.
