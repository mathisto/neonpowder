# Neon Powder playtest

## What to try

Use Cross on PlayStation, A on Xbox or Space to hold a charge and release to jump. A fresh tap makes a short hop. Preserve speed with a well-timed landing. After riding backward, press R3 on the ground or C to return behind the line of travel. Advanced uses R3 for Tail in the air. At a stop, reset clears the last reverse direction.

Tuck on the way down a halfpipe wall and release as the curve flattens. On the way back up, tap D-pad down or F to ask for a transfer instead of returning to the pipe. The board needs enough speed to clear the lip. Compare D-pad up and both triggers under Controls. Keeping tuck and brake separate protects the existing muscle memory. Watch for accidentally triggering a manual or a transfer while landing. A rider who stalls should be able to steer down the fall line and ride out. Try both directions.

Restart a timed run from a ride, grind or a fall. The timed start is the mountain origin. Hunt also starts at the origin. Races and Daily keep their own starts. Multiplayer parties retain their shared location. Back out of a menu confirmation and check that the active attempt survives.

## Read the park

[FIS section 3102, page 64](https://assets.fis-ski.com/f/252177/x/7224a970bb/sbfsfk-new-icr-spring-2024_clean.pdf#page=64) describes dye at transitions, lips, edges, approaches and landings. Use those locations for contrast. Thin pine, blue and cranberry lines distinguish sizes, with teal for rails. The ramp skin and terrain need matching colors. In a first screenshot an extra illuminated bar hung in the air above the actual lip. The skin now owns that edge. Use a few paired wands to judge distance and a speed sign on padded posts at the pond. Keep short night accents at hardware and remove the vertical sky beams. The top of each freestanding billboard doubles as a grind. Approach along its length and descend onto the top, clear of the face.

[Lowden's account of slope lighting](https://www.saminfo.com/under-the-lights/) describes the value of throwing light downhill and outward. Stagger coverage across the pipe and give the second takeoff its own light where clearance permits. Keep the eight-light limit. Check both walls while carving at night, then judge the exit against the darker open slope. The second approach can remain dark in the foreground. Spot tests and a placement sweep cannot prove every sightline.

## Snow and crashes

A board makes a continuous swept cut. Groomed snow takes a shallow groove, powder a deeper trough. Dropping a stationary rider onto an existing mark should leave it still. The snow layer keeps history in world space as its sampling window shifts. The large-scale surface stays a height field. Blast bowls use a short list of up to eight localized effects lasting 24 seconds. This cannot represent overhangs. Board sink and displaced snow volume are estimates. A synthetic eight-meter stroke produced the same 45.75 mm center depth at 195 samples at 30, 60 and 144 Hz. A CPU test measured a 32 cm bowl. Network agreement and full blast playback remain open.

[Crash solver and limits](riding-falls.md) covers body support on snow. [Jonathan Wachoru](https://www.jonathan-wachoru.com/projet-steep) describes the role of terrain in riding sound. [RoboCo's collision audio breakdown](https://www.roboco.co/devblog/crashes-thuds-and-squeaks-oh-my/) treats the selection of audible contacts as its own design decision. For ordinary player and crowd crashes, lead with a single padded impact, then let the actual bounce events drive smaller thuds. The new sample is mono, 48 kHz, 0.79 s, peak −6.21 dBFS. Existing snow effects cover loading. Hunt keeps its own treatment. Listen for repeats on long slides and whether a nearby crowd crash masks the player's landing.

## One mountain worth learning

Start with the front side of Arapahoe Basin. [The resort's map](https://www.arapahoebasin.com/trail-maps/) places beginner runs, intermediate routes, moguls and three terrain parks in this area. [The base lift position](https://www.trailforks.com/trails/black-mountain-express-quad/) gives the study an approximate finish. The two candidate lines are original design sketches. Neither is a surveyed trail or a navigational aid.

The [USGS bare-earth service](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer) returned a 420 by 400 floating-point GeoTIFF. Requested bounds were −105.892, 39.611 to −105.843, 39.647 in EPSG 4326. The service expanded latitude to square angular pixels. Read the actual origin and spacing from tags 33922 and 33550. Pixels span about 10 by 13 m here. Bilinear interpolation at 10 m intervals provides a grade profile. Snow cover, grooming, vegetation and individual lips are unresolved.

Both paths run from 39.6243, −105.872 to 39.64158, −105.87229. They drop about 468 m. A CPU-only simulation straightens each path, supplies its height and grade to the game controller and coasts from 8 m/s. The test leaves out steering effort, cross-slope acceleration, obstacles and track drag changes.

| Line | Plan distance | 30 Hz | 60 Hz | 144 Hz |
|---|---:|---:|---:|---:|
| Direct | 2,204 m | 108.83 s | 108.32 s | 108.00 s |
| Western detour | 2,319 m | stalled at 886.46 m | 886.44 m | 886.37 m |

The detour crosses several rises totaling 11.8 m. Reroute the uphill shelf before asking riders to learn it. Neither profile yielded unassisted air. Build a convex roll and landing transition on the fast upper pitch, a bypass on the shoulder and a common meeting point below. Keep an uninterrupted direct line for beginners. Test whether riders can recognize the split on their second descent without arrows. Permanent course records need a separate course ID and terrain revision. Keep infinite riding and the existing Daily seed system intact. No course or career changes ship from this study.

Local evidence in the parent checkout's .scratch/ridge-study folder includes ab.tif, profile.py, lines.csv, routes.svg and coast.mjs. Run profile.py in that folder, then run coast.mjs with Node from the candidate game directory. See [brands and progression](brands-and-progression.md) for proposed rewards and copy awaiting review.

## Desktop cost and regression checks

Master 172e5b9 is A and candidate 006cb64 is B. The game ran in a hidden Chromium WebGPU probe on the desktop at 1920 × 1080, Ultra, night, seed 7. After warmup the script moved the rider along a fixed path for 480 rendered frames over 240 m. Runs alternated A, B, B, A without other probes. All four matched at every rider x and z. The largest camera coordinate difference was 0.000004 m. This isolates rendering and streaming. It cannot establish input latency, presented frame rate, performance on a laptop or cost across the whole mountain.

| Run | CPU median / p95 / p99 / max, ms | GPU rolling median, ms | Median draws | New native pipelines | Dynamic vertex requests, MB |
|---|---|---:|---:|---:|---:|
| final-A1 | 5.5 / 8.9 / 11.4 / 141.8 | 3.641 | 235 | 3 | 69.63 |
| final-B1 | 5.2 / 8.1 / 9.2 / 18.4 | 3.646 | 227 | 0 | 61.23 |
| final-B2 | 5.4 / 7.9 / 9.9 / 16.7 | 3.644 | 227 | 0 | 61.23 |
| final-A2 | 5.5 / 8.7 / 10.6 / 147.1 | 3.713 | 235 | 3 | 69.63 |
| crowd-A1 | 6.8 / 10.1 / 13.0 / 120.6 | 3.712 | 254 | 3 | 76.99 |
| crowd-B1 | 6.7 / 10.1 / 12.5 / 15.6 | 3.699 | 251 | 0 | 70.68 |

CPU total comes from the frame marker. GPU timestamps are rolling, so the GPU column cannot establish tail latency. Dynamic vertex bytes exclude textures, static uploads, uniforms, readbacks and indices. The candidate requested about 8.4 MB fewer dynamic vertex bytes across each solo run. The 33.55 MB terrain readback remains. Both solo candidate runs avoided the three observed pipeline creations on master. Single CPU frames still exceeded 16.67 ms. Raw data and scripts live in the parent checkout under .scratch/ridge-cost.

A separate pair with 18 NPCs had matching endpoints but differed by up to 2.55 mm along the path. Treat it as a capacity check only. The candidate accepted 5,013 of 5,287 brush and stroke calls. The remaining calls were culled before writing. Neither run reached capacity. Peak occupancy was 20 of 96 slots. This does not cover a simultaneous avalanche and explosion.

The full check script ran during integration. Hunt, machines, machine replay and review initially failed. Preserving the pending restart through Hunt recovery fixed Ride again. The machines check asserted the old stay-in-place behavior and now requires a release and a mountain start. Device cancellation state belongs to the local input session and stays out of rider snapshots. A replay that yields to a new run now finishes restoring the old pose before placing the rider at the start. All four passed on rerun. The new recenter probe verifies simulated R3 immediately and after three seconds, a billboard grind and the following timed restart. The final build, lint and 168 unit tests passed. The full suite was not repeated from scratch after the last targeted fix. Physical controller feel, screen reader navigation and listening in the live mix still need human review.
