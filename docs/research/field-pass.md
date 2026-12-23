# Snow, shelter and field sound

## What to try

Click the game once to start Web Audio. Leave Arcade chimes off, turn music down and try headphones. Traverse a lift line and listen for a mechanical rattle crossing the stereo image. Roll a gentle edge into a sideways stop. The broader scrape should overtake the edge, then the board should go quiet. Wind should stay audible and turn with the camera.

In solo free ride, look for deep pockets off the groomed line. Ride flat over one, then load an edge in fresh snow. An intact skin supports the board until it gives. Returning to that break should feel softer. Cross a hard skid to feel its raised shoulder. Brush a loaded tree and listen for foliage first, then falling snow. Pause after a crash and look at which sleeve and side of the jacket touched snow.

Mill Creek has spectators and a worked yard. Look for the tool, stacked wood and paths. On Infinite, follow a cruiser pair, watch a lift chair round a terminal and look behind a turning groomer. Paired riders share the existing population limit.

## Simulation boundaries

- An 80 m moving square stores fractured crust and swept berms at one byte per 20 cm cell. The upper bit marks a break. The rest holds height in millimeters, capped at 85 mm. Cutting across a berm knocks it down. This approximates displaced snow without conserving every grain or retaining a mountain-wide snow history.
- Placing the rider resets the field. Timed competition and network rooms exclude local snow changes. Replay uses a separate field. Clothing coverage travels with the pose in nine values. Shed flecks share the spray pool, limited to four per frame.
- Upwind trunks and the difference between the local ground and two samples 22 m away determine exposure eight times per second. Steady grade cancels out. The response eases over about a third of a second. Nearby flakes integrate displacement every step so entering shelter cannot retroactively move several minutes of snowfall. Spray, cloth and sound share the wind response. Wind does not push a rider off a competitive line.

## What is in the mix

The [earlier audit](effects-audit.md) identified repeated electronic sweeps and stacked cues. This pass uses Openverse and Freesound for discovery, with individual CC0 checks on uploader pages. The [bundled ledger](../../game/public/sounds/field/CREDITS.txt) lists each title, credit, source link, cut and source preview digest. The 22 clips come from 21 distinct sources. The original recording circumstances are based on uploader descriptions.

| Event | Recording and treatment |
| --- | --- |
| Glide, edge and scrub | Three takes from [Nox_Sound's snowboard pack](https://freesound.org/people/Nox_Sound/packs/33765/). Surface assignments are mix choices. The uploader does not specify snow type for each take. |
| Wind and lifts | [Swiss Alps gusts](https://freesound.org/people/kyles/sounds/454092/) follow air speed relative to the rider. A [Crystal Mountain chairlift](https://freesound.org/people/dmartinp/sounds/263134/) comes up near sheaves. |
| Trees and crust | [Rustling leaves](https://freesound.org/people/Scottrex05/sounds/593492/), [falling snow](https://freesound.org/people/mikolay/sounds/720057/) and [cracking ice](https://freesound.org/people/ecfike/sounds/177217/) have separate triggers. |
| Landings and equipment | Two cuts of [a fall on hard snow](https://freesound.org/people/craigsmith/sounds/675895/) supply different weights. [Binding clicks](https://freesound.org/people/andriiperevodchyk/sounds/519453/) double as equipment handling. The existing crash and howl files stay intact. |
| Rail | [Skateboard on a rail](https://freesound.org/people/BlackNeon1234/sounds/348326/) supplies the attack. [Elevator metal](https://freesound.org/people/vestibule-door/sounds/669706/) carries the slide. The earlier cut had a recurring knock. |
| Machinery | [Yukon helicopter](https://freesound.org/people/SoundsLikeYukon/sounds/824994/), [diesel idle](https://freesound.org/people/C-V/sounds/565598/) standing in for a groomer, and [Tallinn snow cannon](https://freesound.org/people/inspire153/sounds/843392/). [Rockslide](https://freesound.org/people/craigsmith/sounds/438683/) carries the avalanche over the existing low end. |
| Pond and spectators | Filtered ferry wake, kayak paddle and lake splash separate skimming, bubbles and impact. A brief [football crowd reaction](https://freesound.org/people/D.jones/sounds/528799/) covers the jam. |

## Cost

The bank adds 1,225,206 encoded bytes. Five continuous field loops cover the board, wind and nearby lifts. Six other loops start in context and stop after a fade. Up to eight new one-shots can overlap. These counts exclude existing voices. Spin and neighboring riders share decoded buffers. Selected effects, warning signals, optional arcade cues and missing-file fallbacks still use synthesis.

The field probe measured 16,417,920 decoded bytes at 48 kHz. Its 16 MiB gate scales with sample rate. This measures sample storage, excluding audio graph and decoder overhead. Browser probes are muted. Auditioning excerpts and checking decode and routing cannot establish the final balance on the player's speakers.

## Desktop checks

Hidden Chromium, 1920 × 1080 Ultra, night, seed 7. Each run sampled 480 frames of the same forced path ending at x 33.79, z 580. Baseline was the previous playtest at 712aeb9. Results follow execution order within each group. Timings are milliseconds.

| Workload | CPU p95 | CPU maximum | GPU rolling median | Median draws | New pipelines |
| --- | ---: | ---: | ---: | ---: | ---: |
| Solo baseline | 12.8 | 29.1 | 3.62 | 227 | 0 |
| Solo candidate | 9.6 | 24.3 | 3.68 | 227 | 0 |
| Solo candidate | 13.3 | 27.8 | 3.70 | 227 | 0 |
| Solo baseline | 12.6 | 26.1 | 3.72 | 227 | 0 |
| Eight riders and effects, baseline | 13.7 | 27.7 | 3.67 | 243 | 0 |
| Eight riders and effects, first 12 clips | 12.8 | 24.6 | 3.75 | 240 | 0 |
| Eight riders and effects, full 22 clips | 9.9 | 20.6 | 3.64 | 243 | 0 |
| Eight riders and effects, baseline | 9.2 | 21.2 | 3.63 | 243 | 0 |

The solo series measures world changes with no audio gesture. The crowded probes used EFFECTS=1 and NPCS=8 with the score disabled. They bracket two stages of sound work. Crowd variation, host load and asynchronous readbacks limit the comparison. The numbers support retaining the changes at a 16.7 ms p95 work budget. They do not establish a speedup or locked 60 fps. The worst CPU frames exceeded budget. GPU time and CPU work overlap.

The Mill Creek probe finished both lines without a bail in 133.17 and 134.77 seconds. The replay rerun exported a 1080p clip with zero dropped frames. These are automated paths. The rider's judgment of crust pressure, intelligibility and sound balance remains open.
