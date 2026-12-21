# Board and outfit: look, numbers, and cheap rendering

Scope: how a real snowboard and a rider's outerwear look, and how games render them cheaply. Research only; nothing was downloaded. Items marked UNVERIFIED have no primary source in this pass.

## Summary

- Burton's own measurement guide gives a worked example of a directional board: waist 250 mm, nose 291 mm, tail 266 mm (taper 25 mm), sidecut radius 7.6 m, sidecut depth 20.8 mm, effective edge 1175 mm, stance width 560 mm. Use these as the board's proportions. [S1]
- Stance: Burton's example is 560 mm (22 in) between baseplate centers; the 50–56 cm range in the brief comes from secondary guides and is only partly consistent. [S1, S11]
- Angles: Burton's freestyle example is +8/-8; the +15/-15 setup is a common secondary-source setting, not a Burton figure. [S2, S10]
- Base: sintered and extruded bases are both UHMWPE ("p-tex"); sintered is the faster, higher-maintenance option. For a game, both read as a dark, slightly satin plastic. [S3]
- Outfit: no primary source in this pass; the outfit guidance below is general knowledge marked UNVERIFIED, and the numbers in the recommendations are our starting points to tune by eye.
- Fabric: the only numeric source found is Roblox's material reference, which lists nylon and polyester at roughness 0.6–0.8, metalness 0. No sheen value came back from a primary PBR source. [S7, S8, S9]
- Rendering: no talk or postmortem found that breaks down Riders Republic, SSX (2012), or Lonely Mountains: Snow Riders outfit or board rendering. Reviews give only art-direction language. Readability-first approaches come from Sable's GDC talk and reviews. [S12, S13, S14]

## Board

### Shape and profile

| Item | Value | Source |
|---|---|---|
| Length | "Often expressed in centimeters or millimeters"; example 154 cm; longer is steadier at speed, shorter is easier to maneuver. No range given. | S1 |
| Waist width | Example 250 mm. Wider waists suit larger boots (size 12+). | S1 |
| Nose and tail width | Example nose 291 mm; taper (nose minus tail) 25 mm. Taper 0 means equal widths. Large taper suits powder and freeride; small or zero taper suits hardpack. | S1 |
| Sidecut radius | Example 7.6 m. Smaller radius turns faster; larger radius is steadier at speed. | S1 |
| Sidecut depth | Example 20.8 mm. Depth and radius are inversely related. | S1 |
| Effective edge | Example 1175 mm. | S1 |
| Camber and rocker | Camber is "a bend profile" with even load along the length; Jones sells full camber ("True Camber"), CamRock (camber between bindings, rocker in tip and tail), and a directional rocker profile. | S4, S5 |
| Directional shape | Lib Tech Jamie Lynn: traditional camber, taper 0 in one retailer listing; Backcountry says a tapered tail helps the board settle in soft snow. | S6 |
| Thickness | UNVERIFIED. Not found in this pass. | — |

Directional boards have a longer nose than tail and a wider nose; twin boards are symmetrical. The Burton taper example (25 mm) is a directional powder-style board.

### Base and topsheet

- Both sintered and extruded bases are high-density polyethylene (p-tex). Extruded is UHMWPE pellets melted and compressed into sheet; it is cheaper and easier to repair. [S3]
- Sintered bases are made of longer, more entangled polymer chains (higher molecular weight), are typically faster when freshly waxed, and need more upkeep. [S3]
- Sintered bases look dark and slightly satin; extruded bases look duller and more matte. Visual finish is UNVERIFIED beyond this.
- Topsheets (matte vs gloss) and steel edge construction: no source found in this pass; see UNVERIFIED items in the recommendations.

### Bindings

- Stance width: Burton's example is 560 mm (22 in), measured from baseplate center to baseplate center. [S1]
- A secondary guide gives a height table: 160–165 cm at 50–52 cm, 175–180 cm at 54–56 cm, and a second table places 174–180 cm at 56–58 cm. The two disagree, so treat 50–56 cm as a range, not a rule. [S11, S10]
- Angles: positive points toward the nose, negative toward the tail. Burton's freestyle example is +8/-8 (a duck stance); the (+/-) stance is the most versatile for switch riding. [S2]
- Angle settings: one source gives 0 to +30 and another +30 to -30. Highbacks are commonly turned parallel to the heel edge above about ±15°; this is a secondary-guide claim and is UNVERIFIED as a manufacturer rule. [S10]
- Highback, straps, and baseplate: the visual parts a game needs are a dark or colored highback, two straps, and a flat disc baseplate with a holed pattern (2x4 gives 4 cm per hole; 4x4 gives 8 cm). [S11]

## Outfit

Everything in this section is general knowledge unless linked, and is UNVERIFIED in this pass.

- Silhouette: park style is loose and boxy; racing is tight. Jackets are often 2–3 cm longer than usual at the hem and have a stiff, slightly stand-off shape at the shoulder and sleeve.
- Color blocking: strong panels in one or two saturated hues, with a contrasting trim color and a darker pant. Common combinations are black pants with a bright jacket or the reverse.
- Hoods: a fixed or removable hood, often with a helmet-compatible cut; the hood frames the face and is one of the first readable shapes at distance.
- Goggles: a colored or mirrored lens over the helmet; the lens is the single highest-contrast spot on the rider's face. Strap sits on the helmet or over a beanie.
- Helmet or beanie: helmet is a rounded shell with a matte or gloss finish; beanie is knit with a visible pom or fold.
- Gloves and mittens: mittens are oversized and read as blocks of color; gloves are narrow and often a contrasting color.
- Fabrics: ripstop nylon shells with a light satin sheen; matte waterproof fabric (softshell or 2-layer membrane); fleece is soft and matte. These fabric notes are UNVERIFIED.
- Wrinkles: creases at elbows, knees, and the waist; snow sits on shoulders, hood tops, and the leading thigh.

## Rendering approaches

- Stylized (cel or flat shading): Sable's GDC 2022 talk covers readability-first art for a 3D open world that looks 2D. [S14] A 2024–25 indie snowboarding game was reported as cel-shaded with a Y2K palette. [S16] This is a secondary report.
- Realistic-leaning: Steep and Riders Republic use real-world terrain and an open-world palette (Riders Republic: "colorful" per Ubisoft). Readability at speed is named as a goal by a level designer's portfolio, which is secondary. [S13]
- Lonely Mountains: Snow Riders is described as diorama-like and blocky with impressionistic snow. [S12] A developer source for its snow trail method was not found.
- SSX (2012): reviews praise "vibrant visuals" but say nothing about outfits or contrast. [No primary source found.]
- Shading cheap tricks (general, UNVERIFIED): a rim light on the silhouette; a saturated outfit against white snow; a contrast-colored goggle lens; flat-ish shading on the board so the top stays readable.

## Recommendations for our game

Ranked cheap-first. Hex colors and roughness values are our proposed starting points, not sourced values; tune them by eye at 390 px and 1280 px.

1. **Board proportions (cheap, geometry only).** Use Burton's example as the baseline: waist 250 mm, nose 291 mm, tail 266 mm, sidecut radius 7.6 m, sidecut depth 20.8 mm, length 154 cm for a generic directional board. [S1]
2. **Stance and angles (cheap, data only).** Stance width 560 mm between baseplate centers; angles +8/-8 as the default duck stance; allow ±15° as a presets option. [S1, S2]
3. **Base material.** Use a dark matte-satin base: base color `#1c1f24`, roughness `0.35`, metalness `0`. Treat as a proposal; PBR plastic ranges were not found in a primary source. [S8 gives no plastic values]
4. **Topsheet.** Two-tone topsheet: primary `#e8431c` (signal red) and a secondary `#f2b705` (warm yellow) on a near-black `#15171b`; roughness `0.45` for a satin finish. Proposal.
5. **Edges.** Steel edges as a thin strip, base color `#9aa3ad`, metalness `1.0`, roughness `0.3`. UNVERIFIED; check against a primary PBR reference before shipping.
6. **Shell fabric (jacket and pants).** Base color per outfit, roughness `0.6–0.8`, metalness `0`. [S7] Add a sheen layer only if the engine supports it: sheenColorFactor around `[0.5, 0.5, 0.5]` and sheenRoughnessFactor around `0.5`. The glTF sheen parameters are zero by default and disable the layer at zero, so set them explicitly. [S9] Sheen values are proposals, not sourced.
7. **Goggles.** Lens: saturated color such as `#ff6a00` or `#00c2ff`, roughness `0.1`, metalness `0`, IOR around 1.5 (UNVERIFIED). The lens is the highest-contrast spot on the face; keep it bright.
8. **Snow contrast.** Keep rider outfits in saturated hues against white snow `#eef3f7` (proposal); reserve white for the snow, and give the rider a dark base layer for the leg silhouette.
9. **Rim light.** A single rim light from behind the rider (cool blue-white, intensity low) to separate the silhouette from the snow. Cheap and proven in stylized games; UNVERIFIED against a named game.
10. **Ask for a primary PBR reference before a full material pass.** The physicallybased.info database covers metals and dielectrics, not fabric; the roughness and sheen values above need a fabric source (for example, a material scan or a vendor data sheet) before we commit. [S8]

## Sources

- [S1] Burton, "Understanding Snowboard Measurements": https://www.burton.com/blogs/the-burton-blog/snowboard-measurements (fetched; the numeric examples come from this page)
- [S2] Burton, "Snowboard Stance Angles Explained": https://www.burton.com/blogs/the-burton-blog/snowboard-stance-angles (fetched)
- [S3] Burton, "Sintered vs. extruded snowboard bases": https://www.burton.com/blogs/the-burton-blog/sintered-vs-extruded (search result; cited from the search summary, not fetched)
- [S4] Jones Snowboards, "Snowboard shapes, profiles, flex and sidecut": https://ca.jonessnowboards.com/pages/how-to-understand-snowboard-width-waist-width-flex-and-sidecut (search result)
- [S5] evo, Jones Tweaker 2026 listing (retailer spec): https://www.evo.com/products/264088-jones-tweaker-snowboard-2026 (search result)
- [S6] evo, Lib Tech Jamie Lynn 2027 listing (retailer spec): https://www.evo.com/products/281376-lib-tech-jamie-lynn-snowboard-2027 (search result)
- [S7] Roblox Creator Hub, Material Reference: https://create.roblox.com/docs/art/modeling/material-reference (search result; game-engine values, not a physical standard)
- [S8] physicallybased.info, "A database of physically based values for CG artists": https://physicallybased.info/ (fetched; no fabric or plastic roughness values on the page)
- [S9] Khronos, `KHR_materials_sheen`: https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_sheen/README.md (fetched; defaults sheenColorFactor `[0,0,0]`, sheenRoughnessFactor `0`)
- [S10] Red Bull, "How to adjust snowboard bindings and angles": https://www.redbull.com/us-en/how-to-adjust-snowboard-bindings-and-angles (search result; secondary, source of the ±15° highback advice is not confirmed)
- [S11] evo, "How to set up snowboard bindings": https://www.evo.com/guides/how-to-set-up-snowboard-bindings (search result; the height-to-stance table comes from a secondary guide and is not verified against the page)
- [S12] PC Gamer, Lonely Mountains: Snow Riders review: https://pcgamer.com/games/sports/lonely-mountains-snow-riders-review (search result)
- [S13] Ubisoft, "The wild world of Riders Republic": https://news.ubisoft.com/en-us/article/38It3kpo4GJgTLP6S3SdNA (search result); Red Bull, Riders Republic episode: https://www.redbull.com/us-en/levels-riders-republic-episode (search result)
- [S14] GDC Vault, "The Art of Sable Imperfection": https://gdcvault.com/play/1027721/The-Art-of-Sable-Imperfection (search result; talk not reviewed in full)
- [S15] Stylized rendering course notes: https://www.stylized.realtimerendering.com/intro.pdf (search result; not fetched)
- [S16] Creative Bloq, indie cel-shaded snowboarding game: https://www.creativebloq.com/features/this-unreal-engine-5-indie-snowboarding-game-ditches-realism-for-cel-shading-and-y2k-design (search result)
- [S17] Burton, "Snowboard Stance Angles" (AU mirror): https://www.burton.com/en-au/blogs/the-burton-blog/snowboard-stance-angles (fetched; no stance-width-by-height guidance on this page)

Not found in this pass: a GDC talk or postmortem on Riders Republic or SSX (2012) outfit rendering; a primary source for snowboard thickness, topsheet finish, or steel edge PBR values; a fabric sheen reference from a PBR vendor.
