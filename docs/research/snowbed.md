# Wind deposits and the line you leave

The largest measured gap was how little a change of snow depth affected a glide. On unbroken, uncrusted powder the central 80% of simulated flat-board cuts occupied just 15 mm. Mill Creek computed depth for resistance and crust, but its bed received no wind relief. A player's exact stroke also vanished when it left the moving snow texture.

## What the evidence supports

- [Mott et al., 2011, §§27–29](https://www.dora.lib4ri.ch/wsl/islandora/object/wsl%3A3997/datastream/PDF/Mott-2011-Scaling_properties_of_wind_and-%28published_version%29.pdf#page=7) found directional structure in alpine snow distribution, with longer spatial correlations across prevailing winds and differences between exposed and sheltered terrain. [Glacier observations and large-eddy simulations, §5](https://tc.copernicus.org/articles/18/849/2024/) show local differences even within one storm. We keep a fixed storm direction after deposition. A second, shorter pattern bends the long deposits up to 3 m along that bearing. The live weather can change without moving a drift under the board. This remains an approximation to exposure. It does not resolve airflow around each cliff.
- [Mössner et al., *Measurement of mechanical properties of snow for simulation of skiing*, Fig. 6 and discussion](https://www.cambridge.org/core/journals/journal-of-glaciology/article/measurement-of-mechanical-properties-of-snow-for-simulation-of-skiing/00DD7880EF30BFB651D61146B3EFC3FA) distinguish displacement under load from resistance to shearing. Density alone poorly captures hardness. Keep edge load, lateral slip, crust support and loose depth separate. [Filippi Oberegger et al., ISB 2011, methods](https://isbweb.org/images/conf/2011/ScientificProgram/ISB2011_ScientificProgram_files/774.pdf#page=1) model the effect of prior loading in a ski groove. Our swept stroke holds the peak compression and limits further indentation when the tail traverses it. Neither study calibrates our snowboard coefficients in deep powder. Heights, time constants and spray quantities are tunable game values.

## Controlled comparisons

From `game`, run `node tools/snow-study.mjs` and `node tools/snow-study.mjs 7`. For the baseline copy the same script into a separate checkout at `2477dad`. The script includes fallbacks for the old formulas. The comparison isolates the snow layer, with no course features or rider AI. Each seed gets 180,000 samples spaced 2 m apart over x = −120…118 m and z = 0…2998 m. Flat strokes use pressure 0.52 and no crust. The Mill row samples 3,000 positions 12 m beyond the outermost lane on either side, interpolated from the 2 m bed. Mill always uses seed zero.

| Measure | Before | After |
|---|---:|---:|
| Seed 0 flat stroke mm, p10 / median / p90 | 38.2 / 45.0 / 53.0 | 26.3 / 47.2 / 71.2 |
| Seed 7 flat stroke mm, same percentiles | 38.2 / 45.3 / 53.2 | 26.4 / 48.1 / 71.3 |
| Infinite isolated relief m, seed 0 | −0.090 / 0.164 / 1.065 | −0.097 / 0.196 / 1.124 |
| Mill outer bank deposit m | 0 / 0 / 0 | −0.053 / 0.079 / 0.577 |
| Seed 0 mean squared depth change along wind divided by across wind at 8 m | 2.636 | 3.200 |
| Seed 7 same ratio | 2.436 | 2.935 |
| Seed 0 absolute lateral slope over 0.5 m, p99 / max | 0.206 / 0.437 | 0.174 / 0.433 |
| Seed 7 same slopes | 0.204 / 0.372 | 0.171 / 0.470 |

The 99th percentile softened on both seeds. **The steepest seed 7 sample got steeper.** Check for unexpected launch or sudden camera pitch across oblique crests. The Infinite bake feathers deposits over 8.5 m outside the groom. Mill leaves the shaped route and first 2 m beyond it alone, then blends to full accumulation over another 10 m. These isolated numbers exclude supporting crust, grooming, terrain grades and subsequent landscaping.

At 18 m/s for one second with a broad skid (yaw −1.1 radians), the mean CPU shoulder 1 m to the side on seed zero previously hit the 85 mm collision cap at every rate. With the smooth crest limit applied to both paths it measured 73.21 / 73.27 / 73.31 mm at 30 / 60 / 144 Hz. Seed 7 changed from 82.63 / 82.67 / 82.67 to 52.40 / 52.50 / 52.56 mm. Fresh tracks gave zero self-assist at all three rates. On return, mean compression was 0.6765 on both seeds. The contact and particle paths now agree on which side receives the throw in switch. Packed snow suppresses the plume.

## A return beyond the local window

The integration run of `node tools/probe.mjs tools/checks/snowbed.mjs --full --size 1920x1080` used the 2048² deformation field. Readbacks are for this isolated check only. Keep it out of frame benchmarks. Log at `.scratch/combo/snowbed.log` in the root workspace.

| Sample | GPU groove mm | GPU / CPU compression | GPU / CPU shoulder mm |
|---|---:|---:|---:|
| New skid | 112.18 | 0.680 / 0 | 69.76 / 75 |
| Settled | 112.00 | 0.678 / 0.678 | 69.64 / 75 |
| Window moved 54 m, wrapped address | 0 | 0 / 0 | 0 / 0 |
| Back at origin | 112.12 | 0.679 / 0.678 | 69.70 / 75 |

Fresh CPU marks mature after about a quarter second to avoid counting the board's own endcap. The 20 cm CPU grid bridges fine grain, so the shader's shoulder can differ by several millimetres. A coarse CPU shoulder is rideable in solo free rides. Scored modes keep visual cuts without inheriting a player's local physics. Exact negative floor depth remains visual to avoid locking the board in place.

An 80 m toroidal field still handles nearby detail. Each field adds 640,000 bytes of CPU compaction marks and a 212,992-byte ring retaining up to 4,096 coalesced player strokes. Restore at most three per frame through the existing brush upload, retry on a full queue, decay by elapsed refill time and preserve prior crust fractures. No extra GPU buffers or passes. A long revisit may fill in over multiple frames. Oldest strokes expire on ring overwrite. Run resets, large teleports and mode switches can clear the history. Local compression uses the current refill setting for elapsed age, so changing that setting mid-run can affect an existing patch. No per-grain mass conservation or permanent save data.

Core verification at `585d7f3` passed all 264 unit tests and lint. The added tests include a rejected brush, a paused frame, ring overflow, a second crossing, switch and a fractured patch on return. This validates numerical behavior only. For a human check, look across Mill's positive-x shoulder around z = 100 m, then 130 m, roughly 12 m outside the groom. A shallow patch leads into a loaded one. On Infinite, skid across soft snow, swing 50 m away and revisit. Look for a continuous asymmetrical ridge, less powder on the second pass and no copies 80 m away. Judge visual quality, feel and real frame pacing separately.
