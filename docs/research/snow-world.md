# What the board should tell you

**The first question for a rider is “am I holding an edge?”** The next is “what am I riding into?” Keep arcade generosity in recovery, airtime and scoring. Let the board, snow and air agree about what just happened. A tree hit should give you a branch recoil, a fall of snow, several delayed soft hits and a patch of deeper snow on the next lap.

## A small experiment that changes the recommendation

Run `node tools/snowSignals.mjs` from game. The script calls the actual track routine and compares the original continuous carve gain formula with the new skid response in audio/sfx.js. It does not render audio. At 18 m/s, lean 0.5 and equal packed surface, rotate the travel vector relative to the board while keeping the endpoint fixed.

| Motion | Lateral speed | Stroke radius | Cut depth | Original carve gain |
|---|---:|---:|---:|---:|
| Holding edge | 0 m/s | 16.35 cm | 1.75 cm | 0.5635 |
| 30° skid | 9 m/s | 44.35 cm | 2.09 cm | 0.5635 |
| Riding backward cleanly | ~0 m/s | 16.35 cm | 1.75 cm | 0.5635 |
| Heavy landing | 0 m/s | 22.20 cm | 3.59 cm | 0.5635 |

With the new mix the clean edge and switch both send 0.3703, while the skid sends 0.6903. These are control values before the mixer. The separate impact one-shot already distinguishes a landing. This test isolates a blind spot in the sustained sound. The skid cuts 2.71 times the radius yet gets the same sustained input. An angle-only solution also risks sounding like braking when riding switch. Reuse signed lateral velocity from the same local slope frame as the track. On pipe walls use the unrolled displacement. Absolute lateral velocity controls scrape energy, direction controls which edge speaks. Suppress the signal on teleports, rails, bails and loss of contact.

## What to borrow from the field

- [Post Magazine, March 2012, SSX, p. 52](https://digital.copcomm.com/i/57245-march-2012/51) describes EA recording six perspectives, including the rider, board ends and two nearby microphones. The team reduced the material for memory and exaggerated it with other sources. Borrow the perspectives. Keep our rush of speed grounded in actual air and fabric. This interview is stronger evidence for production technique than guessing from a mixed video.
- [The Sound Architect's Steep review, movement Foley](https://archive.thesoundarchitect.com/steep-audio-review/) describes on-mountain recording and environmental variation. This is a critic's account. It supports an emphasis on place and movement, without identifying Ubisoft's runtime parameters.
- [Snowboard recordings on Sonniss](https://sonniss.com/sound-effects/snowboard/) list individual bindings, pass-bys, impacts and drops. [Ski Slopes](https://www.asoundeffect.com/sound-library/ski-slopes/) provides a lead for lift and resort ambience. These are commercial catalogues, useful as shot lists. No samples acquired or bundled.
- [Snow sounds when rubbing or impacting a snow bed, abstract and experiments](https://www.researchgate.net/publication/277346126_Snow_sounds_when_rubbing_or_impacting_a_snow_bed) separates the rubbing object's resonances from other sources. The authors used rods, boots and impacts. A universal “snow frequency” extrapolated to a board would be misleading.
- [Snowboard vibration study, abstract and test rig](https://www.mdpi.com/2673-3161/3/3/59) tested two inclined boards under excitation. Give the board a short mechanical response to chatter. These bench results do not specify the loudness of a real carve.
- [Snow friction field study, abstract and methods](https://www.frontiersin.org/journals/mechanical-engineering/articles/10.3389/fmech.2021.728722/full) combines measured conditions and over 200 straight glides. Separate wetness and compaction in a future material model. Straight gliding cannot calibrate a side slip by itself.
- [Wind near a cyclist's ears, methods and results](https://pubmed.ncbi.nlm.nih.gov/28742424/) varied head angle and speed. Use relative airflow and a modest left/right difference. This is an analogy. Helmet shape, jacket and microphone placement matter. Never reproduce field sound-pressure levels as listening targets.
- [Hedstrom and Pomeroy, snow interception, pp. 1–3](https://research-groups.usask.ca/hydrology/documents/pubs/papers/hedstrom_pomeroy_1998.pdf) discuss snow storage, unloading and redistribution in forests. Use finite branch loads. Neither that model nor this prototype establishes a calibrated mass for a rider impact.

**Footage queue.** [Icy carve and park POV](https://www.youtube.com/watch?v=JNBHclIwock) and [Shredders gameplay](https://www.youtube.com/watch?v=Y-4DKAVhZcY) surfaced in search. The browser research interface did not expose playable audio. I did not listen to these, extract recordings or infer their mixes. For a controlled listening comparison use clean source clips with no music, record viewpoint and camera mounting, and compare straight glide, unloaded transition, skid, takeoff and landing at matched loudness. A helmet mic can exaggerate turbulent wind and automatic gain can exaggerate silence after a jump.

## A practical sound pass

**First vertical slice.** One banked S-turn at Mill Creek. Fix the input trace and camera. Capture clean edge, intentional scrub, a drift, a bridge approach and the landing. Keep the present mix as A. For B, separate glide, skid and wind using existing material. For C, use cleared recordings for those same layers and the same automation. A single speed loop is cheap but fails the skid test. A large library alone won't fix it either. Defer per-grain synthesis until the simpler pass fails a listening test.

**Capture list.** Record synchronized perspectives close to the binding, at chest height behind wind protection, and stationary beside the line. Slate each pass with surface, temperature if known, rider direction and perspective. Capture several long constant glides, six short stops per direction, turn transitions, push-offs, flat and tail-first impacts, and a minute of room tone at each location. Record wind independently. Include the lift cycling, a jacket cuff, binding buckle and delayed branch dumps. Get permission and keep a source ledger. Avoid music and identifiable conversations.

**Runtime.** Start with three continuous layers for the local board and air, plus brief pooled impacts. Blend over a few frames as the board crosses a seam. The trailing edge should still be in powder after the nose reaches packed snow. Vary the source offsets, listen for audible loops and leave headroom for a close crash. Reduce distant voices before sacrificing player feedback. Preserve the existing effects slider and mute. Check mono and headphones. Keep the visual cues equally legible when silent.

**Proposed acceptance test.** Shuffle ten constant-speed pairs and ask which turn slid out. Aim for eight or more correct per listener before widening the pass. Then ask which surface sounded tiring after ten minutes. Reverse the recommendation if listeners only distinguish the louder take. Target under 0.2 ms of additional p95 main-thread work, no additional GPU passes, no new per-frame allocations and a capped decoded sample budget. Twelve seconds of 48 kHz mono float audio costs about 2.2 MiB per layer. Test on the same 1080p line with the mix enabled and disabled. These are proposed gates, not measured audio results.

## Thirty changes worth trying

Each row describes a candidate. Some build on systems already present. Start with 1–5 and compare the same turns before adding more ambience.

| # | Change | What a rider should notice |
|---|---|---|
| 1 | Let sideways travel drive edge scrape | You hear the instant a fast clean arc starts washing out. |
| 2 | Crossfade contact along the board length | The nose hisses on crust while the tail still pushes powder. |
| 3 | Carry snow from the canopy to the trail | See exposed needles, hear separate clumps arrive, then cut the mound on a second pass. |
| 4 | Give ridge wind a world direction | Traversing across wind changes the loud ear. A lee pocket goes quiet mid-turn. |
| 5 | Let a second run find the first groove | A packed line carries speed. A loose berm pushes back when crossed. |
| 6 | Simulate a thin crust above soft snow | The crust holds a light board and breaks under a loaded turn. |
| 7 | Separate depth, density and wetness | Two equally deep patches can feel buoyant or sticky. |
| 8 | Track how much snow a turn displaces | A hard stop builds one asymmetric pile with a feathered edge. |
| 9 | Send loose sluff down the fall line | Spray settles, then a thin fan overtakes a rider who stops below a steep pitch. |
| 10 | Fill old tracks from the windward side | The sheltered lip softens first during a storm. |
| 11 | Model shallow shelter beneath pines | A dusting on dark needles and uneven wells interrupt the uniform forest floor. |
| 12 | Make snow cling to boots, pants and the nose | A bail leaves a white shoulder that sheds over the next few turns. |
| 13 | Let branch loads break in sequence | A heavy lower bough unloads first. A second branch springs up a beat later. |
| 14 | Drive chatter through sound, camera and grip together | A short vibration warns of an edge skipping on a scraped bank. |
| 15 | Separate tail, base and body landings | You can identify a tail-heavy landing with your eyes closed. |
| 16 | Let takeoff remove the contact layer immediately | Air suddenly feels open. Wind and cloth remain until touchdown. |
| 17 | Place machinery at real sources | A return wheel, cable roller and chair squeak pass at different distances. |
| 18 | Give the creek a sound below the ice | Moving water announces the fork before the bridge comes into view. |
| 19 | Use timber and open snow as acoustic landmarks | A short reflection off the mill wall vanishes in the clearing. |
| 20 | Let nearby riders announce themselves naturally | A hard edge approaches from behind and crosses beside you without an alert tone. |
| 21 | Keep one visible lift route operating | Chairs take riders somewhere recognizable. You can see the route you rode below. |
| 22 | Leave a grooming crew's turn marks | Cat tracks overlap on the turnaround and stop at a believable access road. |
| 23 | Connect buildings with evidence of use | Boot prints lead from a staff door to a shovel and a half-cleared stair. |
| 24 | Add small groups with destinations | Two riders wait above a drop, take turns, then regroup below it. |
| 25 | Give one patch of woods an animal crossing | A line of prints ducks under a fallen trunk and disappears into cover. |
| 26 | Move fog through low ground | A bank briefly reveals the mill tower as you rise out of the channel. |
| 27 | Make night light catch airborne grains locally | A crossing rider briefly draws the lamp beam in spray, then it disappears. |
| 28 | Let a familiar route age over a day | Morning corduroy becomes a polished entry and a pushed-up exit by afternoon. |
| 29 | Offer fixed race conditions and a separate evolving practice session | Ranked retries remain comparable. Free rides preserve experiments in the snow. |
| 30 | Make the season leave local history | A crew photo of your clean bank transfer hangs in the mill workshop next time. |

**Where to stop.** A quiet stretch between trees is valuable. Put signs of human activity near a reason for them to exist. Keep the open bowl empty enough to hear the board. Judge the next route by whether someone can describe its turns and predict the sound just beyond the bend.
