# Snow spray and trails: research and recommendations

Date: 2026-12-20. Scope: what a board throws and leaves behind, and how to render it in Corduroy.
Status key: VERIFIED means we read it in a fetched or searched source this session. UNVERIFIED means field knowledge or
estimate that we could not source here; treat it as a tuning starting point, not a fact.

## Summary

- The "invisible wings" read comes from the swept wave mesh: a coherent sheet that rises and collapses as one surface.
  Real spray is discrete grains and clumps that leave the snow at the edge, fly ballistically, and slow down fast
  because the grains are small. (In our testing the tall carved berms added to that read; see `GAMEPLAY.md`.)
- Real structure, in time order (UNVERIFIED, from rider footage knowledge): a thin, fast, low sheet of clumps at the
  edge, then a plume that fans up and outward, then a fine cloud that hangs and drifts after the board has passed.
- The spray source is the edge and the tail, on the downhill side of a carve, not a mirrored pair of wings. A symmetric
  left-right fan is the first thing to remove.
- Powder and packed snow differ in volume, particle size and persistence, not just color. Powder: large, soft, slow,
  hanging cloud. Groomed: few small hard chunks that fly flat and drop within 0.3 s, plus a thin lip.
- Cheapest wins first: kill the swept mesh, emit one-sided from the edge, add drag and fall-speed to every grain, use
  many small soft low-opacity grains, and let speed times edge angle drive the count.

## Physical behavior

Sources for this section are mostly field knowledge. We found no measured spray-height dataset for snowboards.

**Fresh powder (density about 50 to 150 kg/m3, UNVERIFIED range; one source says new snow is under 100 kg/m3).**
- The board planes with its nose up. Snow ahead is compressed and displaced, not thrown. Most displaced snow moves
  sideways and slightly down into a trench with soft shoulders, not hard berms.
- On a hard carve the edge cuts into the pack and pushes a sheet of snow up and outward on the downhill side. At speed
  this sheet breaks into a plume. The "rooster tail" is the plume leaving behind the tail when the board slides or
  slashes, thrown mostly backward and up, not sideways.
- Fine grains hang. Dendrite fragments and ice crystals of 0.1 to 0.5 mm fall slowly, so a cloud stays visible for
  1 to 3 s and drifts with wind and the rider's wake. Rider speed and a slash can lift it 1 to 2 m (UNVERIFIED).
- Heel-edge turns put the plume behind and uphill-facing of the rider. Toe-edge turns put it in front of the rider's
  trail leg. Either way the plume sits on the outside of the turn, where the edge is most loaded.
- Edge angle drives volume. Flat base: almost no spray, a slight wake. Edge set or slash: the full plume. Speed
  scales ejection velocity roughly linearly (UNVERIFIED).

**Groomed corduroy (density about 330 to 660 kg/m3 across studies).**
- The edge leaves a clean groove with a small lip, 1 to 3 cm. Hard stops or slashes shave a spray of small icy chunks
  (2 to 10 mm) that fly low and short, mostly under 0.3 m high and landing within 1 to 2 m (UNVERIFIED).
- No hanging cloud. A brief thin haze on hard edge sets only.

**Wet or heavy snow (density 300+ kg/m3, UNVERIFIED).**
- Grains stick. Spray comes as a few large clumps and slushy chunks that fly short and land heavy. No cloud.
  The trench is deep and the edges are sharp.

**Reference imagery (descriptions; we could not open or verify these pages this session):**
- Stock and edit footage of Whistler powder turns in slow motion shows the sheet-then-cloud sequence; search results
  list Whistler slow-motion edits and stock clips, e.g. https://whitelines.com/?p=52693 and
  https://www.whistler.com/blog/post/whistler-takes-a-snow-day-video-world-premiere/ (page contents UNVERIFIED).
- The National Film Board stockshot archive lists many skiing and snow-spray clips: https://archives.nfb.ca/stockshot/42019/
  (contents UNVERIFIED).
- Recommended manual check before tuning: pull 3 slow-motion powder turns and 1 groomed carve, scrub frame by frame,
  and time the sheet, plume and cloud against the rider.

## Science numbers

| Quantity | Value | Source | Status |
|---|---|---|---|
| Ski-snow friction coefficient | 0.023 to 0.139 | KIT dissertation, https://publikationen.bibliothek.kit.edu/1000172164/153587108 | VERIFIED (search summary) |
| Groomed snow density | 330 to 490 and 430 to 660 kg/m3 in two studies | same dissertation | VERIFIED (search summary) |
| Fresh snow density | under 100 kg/m3 (one source); 50 to 150 widely quoted | https://tc.copernicus.org/articles/12/1121/2018/tc-12-1121-2018.pdf | partly VERIFIED |
| Groomed penetration force | proportional to volume of snow displaced; failure shear force proportional to depth times tool length | J. Glaciology, https://cambridge.org/core/journals/journal-of-glaciology/article/measurement-of-mechanical-properties-of-snow-for-simulation-of-skiing/00DD7880EF30BFB651D61146B3EFC3FA | VERIFIED |
| Compaction | modeled separately from shear, different force laws | same Glaciology paper | VERIFIED |
| Powder avalanche layers | saltation layer 20 to 50 kg/m3 under suspension layer 1 to 10 kg/m3 | Issler 1998, via https://cambridge.org/core/services/aop-cambridge-core/content/view/8AAF57503580C04AADE2FC19EC238FD4/S0260305500014919a.pdf/modelling-of-snow-entrainment-and-deposition-in-powder-snow-avalanches.pdf | VERIFIED (search summary) |
| Saltation threshold friction velocity, fresh dry snow | 0.07 to 0.25 m/s (Pomeroy and Gray 1990) | https://cambridge.org/core/services/aop-cambridge-core/content/view/41DC91459A55A5DA3F895F7DF7EA1BE5/S0022143000209337a.pdf/snow_saltation_threshold_measurements_in_a_driftingsnow_wind_tunnel.pdf | VERIFIED (search summary) |
| Snow transport modes | creep, saltation, suspension; suspension is small fragments from impact | https://doc.rero.ch/record/319572/files/10546_2004_Article_398369.pdf | VERIFIED |
| Fall speed of fine grains | about 0.3 to 1 m/s | none found | UNVERIFIED |
| Ski-snow friction is not predictable from snow properties alone | no model yet | https://www.sciopen.com/local/article_pdf/10.26599/FRICT.2026.9441260.pdf | VERIFIED (search summary) |

What the numbers give us:
- Snow is highly compressible. Displacement volume is the useful quantity: a board of width w and penetration depth d
  moving at speed v displaces roughly w x d x v of snow per second. On powder (d about 5 to 15 cm) that is many times
  groomed (d about 0.5 to 2 cm), so spray volume should scale with penetration depth, then be gated by edge angle.
- The ejected mass fraction is small. Most displaced snow ends up in the trench shoulders; only a fraction is airborne.
  Budget the trench first and spray second.
- Saltation and suspension are the right mental model for the cloud: heavy grains hop and fall in under 1 s; the fine
  fraction stays aloft and follows the air. That gives us two grain populations with widely different drag, which we need.
- Granular jet and splash-function papers: we searched but found no snow-specific numbers to adopt. UNVERIFIED.
  Federolf, Lieu and Mote are about ski forces and ice cutting, not spray. We take the compaction-versus-shear split
  from them and nothing about plume geometry.

## Graphics techniques

- **Disney MPM (Stomakhin et al. 2013, Frozen):** an elasto-plastic hybrid Lagrangian/Eulerian solver that produced
  the snow in about 43 scenes. It is offline and out of reach for us, but its lesson is that snow reads as snow when it
  clumps and fractures, not flows. Paper: https://www.math.ucdavis.edu/~jteran/papers/SSCTS13.pdf. Details:
  https://disneyanimation.com/publications/a-material-point-method-for-snow-simulation.
  Adopted: clump-and-break behavior as a design target. Rejected: simulation.
- **Batman: Arkham Origins (GDC 2014):** height-field capture with two channels, a minimum height and a projected
  displacement, rendered with tessellation; only 2 surfaces updated per frame, with the one under the player given
  priority. Slides: https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins.
  Adopted: our persistent deformation field is the same idea. Keep it, add additive banks. We found no particle
  detail in the talk. UNVERIFIED.
- **Rise of the Tomb Raider:** deferred snow deformation, GPU Pro 7 chapter by Michels and Sikachev,
  https://www.taylorfrancis.com/books/9780429160035/chapters/10.1201/b21261-5 and SIGGRAPH 2015 slides
  https://history.siggraph.org/wp-content/uploads/2022/10/2015-Talks-Michels_Labs-R_D-Rendering-Techniques-in-Rise-of-the-Tomb-Raider.pdf.
  We did not read the contents. UNVERIFIED beyond title.
- **Horizon Frozen Wilds, RDR2, Steep, Riders Republic, Shredders, SnowRunner:** we found no primary sources on their
  spray in this pass. All claims about them are UNVERIFIED. Worth a targeted follow-up on Steep and Riders Republic,
  the closest to our genre.
- **Particle craft (common practice, UNVERIFIED as cited sources):**
  - Soft particles fade quads where they meet geometry, which prevents hard intersections with the slope.
  - Billboards lit by the sun direction and ambient, not unlit white, read as volume rather than paint.
  - Flipbook sheets with several sprites randomly chosen per grain break up the uniform "bubble" look.
  - Stretch billboards along velocity for fast grains; this is the cheap motion blur for the sheet.
  - Many small, low-opacity grains read as powder. Few large, high-opacity ones read as water or foam.
  - Powder is not pure white: slightly blue in shade, warm in sun, with sparkle on a few grains.
  - Linear drag plus gravity plus a small curl or wind term, with a fall-speed cap, is enough for believable motion.

Why the current effect reads as water: a coherent surface plus large, uniform, opaque billboards with ballistic
motion and no drag looks like a splash. Water droplets fly far because they are heavy. Snow grains are light and stop.

## Recommendations

Ranked cheap-first. Each item names the knob. Numbers are tuning starting points (UNVERIFIED); verify against
reference footage.

1. **Drop the swept breaking-wave mesh** (cheapest, biggest change). It is the "wings". If a sheet is wanted, replace
   it with the high-speed clump population in item 3, not a surface.
2. **Make emission one-sided and edge-driven.** Emit from the loaded edge on the outside of the turn, plus a smaller
   emitter at the tail. No mirrored fan. Gate by edge angle: zero below about 10 degrees, full at about 45 degrees,
   scaled by `speed / vMax`. Slash or skid (velocity versus heading angle above 20 degrees) adds a tail burst.
3. **Three particle populations, all with drag and fall speed.**

   | Population | Size | Launch speed | Direction | Lifetime | Drag | Notes |
   |---|---|---|---|---|---|---|
   | Throw (clumps) | 3 to 8 cm | 0.4 to 0.8 x rider speed, up to 12 m/s | outward and up, 20 to 40 degrees | 0.3 to 0.7 s | low, 0.5 /s | velocity-stretched, opaque 0.6 to 0.9, gravity full |
   | Plume (powder) | 10 to 25 cm | 2 to 6 m/s | up and back, cone about 40 degrees | 0.8 to 1.5 s | medium, 2 /s | grows 1.5x over life, alpha 0.25 to 0.5 |
   | Haze (cloud) | 30 to 80 cm | 0.3 to 1.2 m/s | up and drifting with wind | 1.5 to 3 s | high, 4 /s | fall speed 0.3 to 0.6 m/s, alpha 0.08 to 0.2, fade in then out |

   Rates, per second, powder at full speed and 45 degree edge: throw 120, plume 80, haze 40. Scale each by
   `edge01 * speed01`. Cap the total live count at about 3000 for WebGPU headroom.
4. **Replace the slow "curtain" with the plume.** The curtain is a wall behind the rider; real powder rises from the
   edge and falls back. Use the plume row above and delete the curtain.
5. **Add wind and the rider's wake.** Add a world wind vector (about 1 to 3 m/s) to haze, and a slipstream term that
   pulls haze toward the rider's velocity for the first 0.5 s so the cloud trails behind, then lingers.
6. **Powder versus packed snow, one parameter set per surface type:**

   | Surface | Throw count | Plume | Haze | Grain size | Hang time | Trench |
   |---|---|---|---|---|---|---|
   | Powder | 1.0 | 1.0 | 1.0 | 1.0 | long | deep, soft shoulders |
   | Groomed | 0.4 | 0.1 | 0.1 | 0.4, harder, whiter | under 0.5 s | thin groove, 1 to 3 cm lip |
   | Wet or heavy | 0.3 | 0 | 0 | 1.5, clumps | none | deep, sharp edge |

   Groomed throw clumps launch flatter (under 15 degrees) and land within 2 m.
7. **Shade the particles.** Light with the sun direction, a faint blue in shade, soft-particle depth fade against the
   slope, 3 to 4 random sprites per population. No flat white.
8. **Trench and berm.** Trench width equals board width plus about 20 percent, depth from penetration: about 8 cm
   powder, 1 to 2 cm groomed, with a smooth profile. Berm height is the displaced volume spread on the outside edge,
   not a hard ridge: powder berms low and soft (about 3 to 5 cm, blurred 2 to 3 cells), groomed berms a thin lip.
   Carry the Batman-style additive bank so overlapping tracks stack. Deposit part of the airborne grains back into
   the field where they land (small, scaled by lifetime) so a plume leaves a faint dusting beside the track.
9. **Edge-set puffs.** A hard turn or stop adds a one-shot burst of 30 to 60 plume grains at the contact point, about
   2x launch speed for 0.15 s, to give the "slash" read cheaply.
10. **Later, if budget allows:** lit volumetric haze via a few raymarched or layered quads near the camera, and
    GPU compute particles with a shared curl-noise field. Skip full simulation.

Keep: the persistent deformation field, the billboard pipeline, the throw and drift populations (retuned). Drop: the
swept wave mesh, the symmetric fan, the slow curtain.

## Sources

- Stomakhin et al. 2013, material point method for snow: https://www.math.ucdavis.edu/~jteran/papers/SSCTS13.pdf
- Disney Animation publication page: https://disneyanimation.com/publications/a-material-point-method-for-snow-simulation
- UCLA note on Frozen use: https://www.universityofcalifornia.edu/news/mathematicians-bring-snow-life-disneys-frozen
- Barre-Brisebois, Batman Arkham Origins snow: https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins
- GDC Vault listing: https://www.gdcvault.com/play/1020177/Deformable-Snow-Rendering-in-Batman
- Michels and Sikachev, Rise of the Tomb Raider snow (GPU Pro 7): https://www.taylorfrancis.com/books/9780429160035/chapters/10.1201/b21261-5
- SIGGRAPH 2015 Labs slides: https://history.siggraph.org/wp-content/uploads/2022/10/2015-Talks-Michels_Labs-R_D-Rendering-Techniques-in-Rise-of-the-Tomb-Raider.pdf
- Measurement of mechanical properties of snow for simulation of skiing, J. Glaciology: https://cambridge.org/core/journals/journal-of-glaciology/article/measurement-of-mechanical-properties-of-snow-for-simulation-of-skiing/00DD7880EF30BFB651D61146B3EFC3FA
- KIT dissertation on ski-snow friction: https://publikationen.bibliothek.kit.edu/1000172164/153587108
- Snow saltation threshold wind tunnel: https://cambridge.org/core/services/aop-cambridge-core/content/view/41DC91459A55A5DA3F895F7DF7EA1BE5/S0022143000209337a.pdf/snow_saltation_threshold_measurements_in_a_driftingsnow_wind_tunnel.pdf
- Doorschot and Lehning, drifting snow: https://doc.rero.ch/record/319572/files/10546_2004_Article_398369.pdf
- Issler powder snow entrainment model: https://cambridge.org/core/services/aop-cambridge-core/content/view/8AAF57503580C04AADE2FC19EC238FD4/S0260305500014919a.pdf/modelling-of-snow-entrainment-and-deposition-in-powder-snow-avalanches.pdf
- Fresh snow density, Cryosphere paper: https://tc.copernicus.org/articles/12/1121/2018/tc-12-1121-2018.pdf
- Ski-snow friction models, Friction 2026: https://www.sciopen.com/local/article_pdf/10.26599/FRICT.2026.9441260.pdf
- Reference footage leads: https://whitelines.com/?p=52693, https://archives.nfb.ca/stockshot/42019/

Open gaps: we found neither measured spray heights nor particle sizes for snowboards, developer talks on spray for
Steep, Riders Republic, RDR2 or Horizon are missing, and granular-jet numbers for snow are still to find. The recommendation numbers rest on tuning against footage.
