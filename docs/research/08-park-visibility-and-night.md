# Park visibility and night skiing research

Status: first pass, 2026-12-20. Search depth was shallow (about 12 searches, 6 fetches). Game-side sourcing is thin, and most game claims come from search snippets, not from the games' own materials. Items marked UNVERIFIED were seen only in a search snippet or are from memory.

## Summary

- Real parks signal features with a small set of codes: a designated zone (Tahoe Donner marks freestyle areas with an orange oval), a consistent take-off, knuckle and landing vocabulary, and size grading (small, medium, large). Real-world paint or dye on snow at lips and knuckles was not confirmed in this pass.
- Game-side evidence is weak. We found critics calling rail and landing feedback hollow or hard to read in Shredders, Infinite Air and Steep, but no sourced description of how SSX or Riders Republic color or light their rails. Treat the game-technique list in section A as candidate ideas, not as confirmed practice.
- Night lighting numbers are mostly vendor and planning material. The most reliable points: masts of 9 m (30 ft) or more, spacing of about 46 m, cool white of about 5000 K or higher, and a warning that intense colored light causes glare and lights lanes poorly.
- Cheap rendering wins: decal-based markings, emissive rails and beacon billboards for distance, and a small number of clustered point lights per tower with additive light cones. Full volumetric scattering is a later step.

## Readability of park features

### Real-world practice

- Zoning and designation. Tahoe Donner states that "Freestyle Terrain Areas are designated with an orange oval" and that "Some resorts designate features as small, medium and large." Source: https://www.tahoedonner.com/amenities/amenities/downhill-ski/safety/terrain-park-safety/ (fetched). The same page says features "change constantly due to snow conditions, weather, usage, grooming and time of day," which argues for a visual system that does not depend on fixed paint.
- Closure signals. Vail lists a closed sign, roped-off features, crossed skis or poles, bamboo, or any object blocking the entrance. Source: https://www.vail.com/the-mountain/about-the-mountain/safety/terrain-parks.aspx (search snippet, not fetched). Crossed skis or a board upside down at the take-off also appear in search snippets; the source URL is not confirmed.
- Zone vocabulary. Resort and instruction pages describe an approach, a take-off, a maneuver zone, and a landing zone between the knuckle and the run-out, sometimes called the ATML model (Approach, Takeoff, Maneuver, Landing). Sources seen only as snippets: https://www.burton.com/discover/s/article/terrain-park-guide-for-beginners and https://www.tahoedonner.com/?p=3441. UNVERIFIED as to exact wording.
- Landing target. Snippets say the "sweet spot" is between the knuckle and the center of the landing zone. Source: search snippet, UNVERIFIED for exact wording.
- Colored paint or dye on snow at lips and knuckles: no source found in this pass. UNVERIFIED that it is common practice. Next step: search resort operations or trail-marking standards, or a snow-grooming trade source.

### Video games

Sourced observations:

- SSX Tricky. Snippets report that the GameCube version's colors look "a bit drab" and that volumetric fog is more prevalent. Another snippet says the Xbox version added bump mapping to show snow texture, and a PS2 review praised snow particles. Search results: https://www.gamesradar.com/uk/retrospective-ssx-tricky, https://www.gamespot.com/reviews/ssx-tricky-review/1900-2830255/ (snippet-level; exact claim-to-URL mapping not fetched).
- Steep. A review calls the open world "one of the most gorgeous" yet covered in UI clutter that cannot be disabled, and says the map UI is poor for finding challenges. Source: https://www.gamesradar.com/steep-review (snippet). A UX case study notes unclear icons on the Mountain View page. Source: https://medium.com/@fibrouspaper/game-ux-case-study-steeps-onboarding-14c35e890331 (snippet).
- Shredders. A review says rail and landing hit or collision detection can fail on big tricks. Source: https://gamerant.com/shredders-awesome-things-plus-not-fun-things/ (snippet).
- Mark McMorris Infinite Air. Reviews say rotation control in the air is hard to judge and that the game does a poor job introducing concepts. Sources: https://www.pushsquare.com/reviews/ps4/mark_mcmorris_infinite_air, https://www.playstationlifestyle.net/?p=529729 (snippets).
- Riders Republic. A review says the trick system "needs a little work." Source: search snippet only. Ubisoft Annecy's UI work is noted at https://qnci.artstation.com/projects/030BbE (portfolio, no feature-marker detail).
- Rails. One review of Snow says grinding feels like floating on top of rails. Source: search snippet, no URL confirmed.

Not found in this pass (UNVERIFIED or absent): glowing rail outlines, boost or target arrows, colored snow, minimap icons, and light posts in SSX 2012, SSX 3, Amped, Riders Republic, Descenders, Lonely Mountains: Snow Riders, Alto's Odyssey, Stoked, and Mark McMorris. These need direct play, official trailers, or developer postmortems.

### Snow deformation and trail rendering (reference for the cut effect)

- Batman: Arkham Origins, "Deformable Snow Rendering" (GDC 2014, Colin Barré-Brisebois). Runtime dicing and DX11 tessellation for macro deformation. Sources: https://www.gdcvault.com/play/1020177/Deformable-Snow-Rendering-in-Batman, https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins (listed in search; not fetched).
- God of War Ragnarok snow system (GDC 2023, Paolo Surricchio). Any object can displace snow by intersecting the surface. Source: https://80.lv/articles/santa-monica-s-senior-programmer-on-how-god-of-war-ragnar-k-s-snow-system-was-made (snippet).
- Slime Rancher 2. A top-down interaction buffer for snow trails, inspired by the 2016 SIGGRAPH talk on Uncharted 4. Source: https://www.gamedeveloper.com/design/slime-rancher-2-snow-particle-effects (snippet).
- Horizon Zero Dawn: The Frozen Wilds. Press coverage describes lasting indents in powder that persist after passage. Source: https://www.gamebanshee.com/k4ah6 (snippet, press, not a talk).
- Steep deformation: community guesses only (Polycount), pointing to an Assassin's Creed non-planar snow talk. Not a primary source. Source: https://polycount.com/discussion/comment/2574841 (snippet).

Relevance to the cut effect: the trail reads as a wake of displaced snow, not as wings. The usual solutions are a displacement or trail buffer (Slime Rancher style) that the snow shader samples, plus fine particles with low lift and short life, not wide side sprays.

## Night skiing

### Real-world lighting

- Mast height and spacing. A slope lighting handbook, fetched from https://online.flippingbook.com/view/954360411/36, gives 30 ft (about 9 m) pole height with 300 W Snow-Bright fixtures and pole separations of about 150 ft (about 46 m) for tubing layouts. It states overall levels "as low as a 5 lux (~0.5 fc)" for areas not meant for multi-purpose evening use. Verified by fetch.
- Minimum height. The same handbook family says poles should be at least 25 ft (7.6 m) above the surface, and to allow for annual snow build-up. Source: https://online.flippingbook.com/view/954360411/8 (snippet).
- Taller masts. A LED supplier recommends 60 ft (18.3 m) or more for high-output units. Source: https://www.ledlightingsupply.com/led-sports-lighting/ski-mountain-lights (snippet, vendor claim).
- Illuminance standard. A snippet cites IESNA RP-6-01 (developed with NSAA) at 5 lux average vertical illuminance for recreational skiing. Source URL not confirmed. UNVERIFIED. Another vendor table gives 20 to 40 fc for night trails. The two numbers use different metrics and purposes; do not combine them.
- Vemdalen, Sweden (SkiStar). 64 DMX-controlled RGB floodlights (Floodlight Arena RGB 320 W) on 32 masts, a 900 m slope, "optimum visibility at any time of day" with low-flicker light. Source: https://www.ledvance.com/en-uk/professional-lighting/projects/skiing-in-the-most-beautiful-colours (fetched). The page gives no mounting height or color temperature.
- Swedish resort project (Siteco). Floodlights at 12 m mounting height, 208 W, 29,599 lm, 5000 K, CRI above 80. Source: search snippet from the ledvance project pages; not fetched. UNVERIFIED for the exact site.
- Mammoth halfpipe. Six staggered poles on 35 ft poles with seven 300 W Snow-Bright fixtures. Source: search snippet; UNVERIFIED.
- Color. Sources favor cool white of at least about 5000 K for visual clarity. A handbook says orange monochromatic light makes snow look flat with less contrast. Source: https://online.flippingbook.com/view/954360411/22 (snippet).
- Colored light. The handbook warns that direct high-intensity colored LED light causes blinding glare, and that "colored lighting is not good for lane illumination." Source: https://online.flippingbook.com/view/954360411/36 (fetched). Colored LEDs are recommended only as supplemental, adjustable accent lighting.
- Relief. Semi-directional light helps skiers read terrain; uniform light flattens it. Source: https://online.flippingbook.com/view/954360411/8 (snippet).

### What the scene looks like (from sources and general practice)

- Pools of light on the slope with darker bands between towers. Falling snow shows as cones in the light, with the sky dark above. Partly from the spacing numbers above; the visual description is UNVERIFIED as a photo-based source. Next step: resort night photos or the Vemdalen project gallery.

### Rendering techniques

- Clustered volumetric light. luma.gl's clustered volumetric lighting pass integrates scattering from clustered point lights and directional lights, with a god-ray option and temporal history. Source: https://luma.gl/docs/api-reference/shadertools/shader-passes/clustered-volumetric-lighting (docs).
- Froxel volumetrics in WebGPU. Hilo3d's opt-in WebGPU Clustered Forward+ path uses froxels, supports spot cones and Henyey-Greenstein anisotropy, and notes that empty air still needs scattering. Source: https://hilo3d.js.org/docs/media/VOLUMETRIC_LIGHTING.md (docs). Also https://discourse.threejs.org/t/volumetric-lighting-in-webgpu/87959 (forum).
- Frostbite unified volumetrics. Hillaire, SIGGRAPH 2015 Advances: "Towards Unified and Physically-Based Volumetric Lighting in Frostbite." Source: https://advances.realtimerendering.com/s2015/ (fetched listing; slides at the linked PPT).
- Wronski 2014 volumetric fog (SIGGRAPH 2014). Cited in the Three.js forum thread. Not confirmed on the 2015 index; check https://advances.realtimerendering.com/s2014/ directly. UNVERIFIED.
- Anisotropy. Godot's docs note that fog anisotropy near 1 gives the forward-scatter look that makes fog read as light, not smoke. Source: https://docs.godotengine.org/en/4.0/tutorials/3d/volumetric_fog.html (snippet).
- Arm clustered volumetric fog (non-WebGPU reference). https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/clustered-volumetric-fog (snippet).

## Recommendations for our game

Ranked cheap-first. Each item says what it costs in rendering terms.

1. Mark features with decals, not new geometry. Project a colored decal (orange or red, matching the user's request for colored snow) onto the terrain at each take-off lip and knuckle. Cost: one decal material per feature type. Matches the "colored snow" idea and the orange-oval convention.
2. Approach lines. Dotted or chevron decals on the snow leading to each kicker and rail entry, fading in at about 80 to 120 m. Cost: decal strips, no lighting.
3. Distance beacons. A vertical emissive column or a tall billboard above each feature, color-coded by type (jump, rail, box), with distance fade. Cost: one billboard per feature.
4. Emissive rail edges. Give rails a bright rim or end cap, plus a short glow on contact. Cost: material change and a small sprite.
5. Size grading. Use small, medium and large variants (color or icon tint), as resorts do. Cost: one palette value per size.
6. Night base. Set the snow tint to a neutral cool white (about 5000 to 6500 K equivalent in the shader), keep ambient cool, and keep colored light to accents only, following the handbook's guidance.
7. Tower pools. Place a fixed set of point lights on the masts (about 10 to 30 visible), clustered so only nearby lights shade each pixel. Cost: clustered Forward+ in WebGPU, moderate.
8. Light cones. Additive cone billboards under each lamp, with soft radial falloff, plus a snowfall density boost inside the cone. Cost: low; no real volumetrics.
9. Volumetric fog later. A froxel pass with Henyey-Greenstein anisotropy near 0.6 to 0.8 gives true light shafts. Cost: high; defer until 7 and 8 are judged in play.
10. Cut trail. Replace the wide side spray with a short-lived powder trail, and add a displacement or trail buffer the snow shader can sample. Cost: moderate; this is the research question from the user's second request, so treat it as its own pass.

Measure first: capture a frame at a park feature from 150 m with and without decals, and judge readability at speed. Do the same for night pools before tuning any numbers.

## Sources

Real-world
- https://www.tahoedonner.com/amenities/amenities/downhill-ski/safety/terrain-park-safety/ (fetched)
- https://www.tahoedonner.com/?p=3441 (snippet)
- https://www.vail.com/the-mountain/about-the-mountain/safety/terrain-parks.aspx (snippet)
- https://www.burton.com/discover/s/article/terrain-park-guide-for-beginners (snippet)

Games
- https://www.gamesradar.com/uk/retrospective-ssx-tricky (snippet)
- https://www.gamespot.com/reviews/ssx-tricky-review/1900-2830255/ (snippet)
- https://www.gamesradar.com/steep-review (snippet)
- https://medium.com/@fibrouspaper/game-ux-case-study-steeps-onboarding-14c35e890331 (snippet)
- https://gamerant.com/shredders-awesome-things-plus-not-fun-things/ (snippet)
- https://www.pushsquare.com/reviews/ps4/mark_mcmorris_infinite_air (snippet)
- https://www.playstationlifestyle.net/?p=529729 (snippet)
- https://qnci.artstation.com/projects/030BbE (portfolio)

Snow deformation
- https://www.gdcvault.com/play/1020177/Deformable-Snow-Rendering-in-Batman (listed)
- https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins (listed)
- https://80.lv/articles/santa-monica-s-senior-programmer-on-how-god-of-war-ragnar-k-s-snow-system-was-made (snippet)
- https://www.gamedeveloper.com/design/slime-rancher-2-snow-particle-effects (snippet)
- https://www.gamebanshee.com/k4ah6 (snippet)
- https://polycount.com/discussion/comment/2574841 (snippet, community)

Night lighting
- https://online.flippingbook.com/view/954360411/36 (fetched)
- https://online.flippingbook.com/view/954360411/8 (snippet)
- https://online.flippingbook.com/view/954360411/22 (snippet)
- https://www.ledvance.com/en-uk/professional-lighting/projects/skiing-in-the-most-beautiful-colours (fetched)
- https://www.ledlightingsupply.com/led-sports-lighting/ski-mountain-lights (snippet, vendor)

Rendering
- https://luma.gl/docs/api-reference/shadertools/shader-passes/clustered-volumetric-lighting (docs)
- https://hilo3d.js.org/docs/media/VOLUMETRIC_LIGHTING.md (docs)
- https://discourse.threejs.org/t/volumetric-lighting-in-webgpu/87959 (forum)
- https://advances.realtimerendering.com/s2015/ (fetched listing)
- https://advances.realtimerendering.com/s2014/ (not fetched; Wronski, UNVERIFIED)
- https://docs.godotengine.org/en/4.0/tutorials/3d/volumetric_fog.html (snippet)
- https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/clustered-volumetric-fog (snippet)
