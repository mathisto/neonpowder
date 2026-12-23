# Desktop rendering polish

This implementation targets the RTX 5070 Ti desktop at 1920 by 1080. It preserves mountain placement, gameplay collision, scoring and the Blood option. The approved work covers weather, riding clarity, streaming cost, snow, nearby silhouettes and character motion, plus a spatial storm boundary and contact-driven tree shedding.

## Implemented approach

| Area | Change | Basis and limits |
|---|---|---|
| Weather | A seed-dependent spatial field drives a resolved cloud ceiling, direct sun, sky illumination, fog, snowfall and wind. Setting snowfall to zero disables the spatial storm. | Reuses the existing atmosphere; informed by [Patry, 2021](https://advances.realtimerendering.com/s2021/jpatry_advances2021/index.html). Storm changes resolve the sky without rebaking or reading back its spherical harmonics. Explicit sun and night changes retain their existing asynchronous solve. |
| Clarity | Lower radial smear, default gameplay depth of field off, signed previous-depth rejection in temporal history. | [Karis, 2014](https://de45xmedrsdbp.cloudfront.net/Resources/files/TemporalAA_small-59732822.pdf) informs temporal rejection. This is moving-coverage rejection, not a new complete per-object velocity system. Replay lenses remain available. |
| Streaming | Cache deterministic night windows and tower LOD kits, reserve instance storage during loading, upload changed intervals, count transitions and uploads. Warm actual native pipeline variants behind loading. | Selective lessons from [Haar and Aaltonen, 2015](https://advances.realtimerendering.com/s2015/aaltonenhaar_siggraph2015_combined_final_footer_220dpi.pdf), adapted to the existing renderer. No replacement GPU-driven engine. |
| Snow | Neutral highlights, blue deep shade, filtered fine berm detail, consistent wake lighting, sparse GPU clods. | Keeps existing compression, ice, glints and subsurface response. Clods use 24 event anchors with 12 chunks each; no CPU per-chunk simulation. |
| Trees and creature | Closed snow pillows on nearby branches, smooth distance collapse to existing cards, restrained short-fur motion on the Drifthound. | Original assets and existing procedural pipeline. No new creature anatomy or copied character. |
| Motion | Bounded waist and torso recovery, stable garment springs, paired spectator clap/cheer poses with matching depth and shadow deformation. | Analytic motion and prebuilt pose deltas. Spectator motion streams share an interleaved buffer to respect the device's eight-buffer limit. |
| Contact | Brushing a loaded bough releases falling powder and clods from the branch point; sustained scraping is gated and the available burst recovers. | Reuses existing branch collision and cap displacement. Visual depletion and emission recovery are separate approximations, not exact snow-mass conservation. |
| Loading | Deterministic gzip model envelopes decode behind loading without requantization. | All twelve decoded model payloads remain byte-identical. Geometry tests continue to exercise decoded data. |

## Measurements

Measurements use real CPU work and asynchronous GPU timestamps, not scripted `ride()` FPS. GPU values are rolling averages, not per-frame percentiles. The hidden browser shares the owner's desktop hardware; host interference remains possible.

- A dense close-tree A–B–B–A comparison measured **+0.096 ms GPU**, with unchanged draw count, below the proposed +0.2 ms gate.
- A frozen maximum-occupancy clod A–B–B–A comparison measured approximately **+0.014 ms GPU**, within roughly 0.02 ms measurement variation, and three additional draws. This isolates drawing 288 chunks; it does not include all event generation and streaming costs.
- In the final fixed-trajectory night A–B–B–A run, cumulative `_raise` work fell from 881.3 to 26.8 ms across two routes per version. `_place` fell from 1,061.7 to 84.6 ms and includes `_raise`; these totals must not be added. Dynamic vertex-upload calls fell from 30,674 to 14,649 per route and requested bytes from about 69.63 to 61.04 MB. Those byte counts exclude textures, indices, uniforms and initial allocation. This does not establish an overall CPU percentage improvement.
- Models and their maps fell from **9,177,900 to 6,180,572 bytes** on disk. No network or first-load latency improvement has been measured.
- A strict seed-7 full-resolution native-pipeline check observed no startup/runtime GPU errors and zero new pipelines in its 120 measured frames after movement warmup. This establishes that check's coverage, not every possible future route.

The final comparison used seed 7, Ultra, night, 1920 by 1080, a forced trajectory and no NPC riders, with 480 measured frames per run. All per-frame rider and camera X/Z coordinates matched exactly; maximum camera-height difference was 0.0000033 meters.

| Run | CPU median / p95 / p99 / maximum, ms | GPU rolling median, ms | New native pipelines |
|---|---|---:|---:|
| Master A1 | 6.8 / 9.5 / 12.6 / 263.1 | 3.693 | 3 |
| Candidate B1 | 6.8 / 9.2 / 10.2 / 19.2 | 3.729 | 0 |
| Candidate B2 | 6.8 / 8.9 / 10.9 / 21.2 | 3.752 | 0 |
| Master A2 | 7.2 / 10.7 / 13.3 / 326.7 | 3.679 | 3 |

Mean candidate GPU medians exceed master by 0.055 ms on this route. Median draws are 235 in every run. The candidate avoids the three observed native pipeline creations and their large submission stalls; this is not a guarantee of hitch-free riding on all routes. The workload isolates rendering and streaming rather than ordinary controller and collision throughput. Raw reports are retained under `.scratch/quality/final-{A1,B1,B2,A2}.json` in the integration checkout.

The menu also ships a 1,977,740-byte pinned Deliverator asset subset, mainly fonts, with exact-byte hashes and licenses. Font faces load when used. Model-file savings are not a claim that the entire shipped product shrank by the same amount.

The probe captures early device errors and native validation warnings as failures. A valid simulation report alone is insufficient: a quality check also verifies that scene depth reaches temporal output, catching an otherwise blank canvas after a rejected GPU command buffer. Loading renders use `beginFrame` and `endFrame` before yielding, so a submitted frame does not retain an expired swap texture.

## Deferred effects

Full volumetric clouds, a general froxel fog system, additional contact-shadow passes, a new temporal upscaler and a renderer replacement were not required to solve the observed defects. Existing atmosphere, PCSS and temporal AA provide a smaller foundation. They remain candidates only when a matched visual experiment establishes a useful gain within the cost budget. There is no weaker-GPU or laptop qualification, and no claim that an unbuilt expensive prototype passed a gate.

## Reproduction

Run `npm test`, `npx eslint src tools`, `node --test tools/gpu-errors.test.mjs`, then the hidden probe. `bash tools/all.sh <log-folder>` exercises the complete integration suite; `npm run build` verifies production bundling. The quality check covers weather transitions and spectator streams; clips checks cover replay restoration, including clods. Motion and tree-shedding tests compare 30, 60 and 144 Hz.

For comparisons, run `tools/benchmark.mjs` through `tools/probe.mjs` alone, using `--full --size 1920x1080 --url '?seed=7'` and alternating master/candidate/candidate/master. `MODE=forced` fixes the trajectory; ordinary riding is a separate workload. Compare per-frame coordinates before interpreting timings. Never sum nested CPU markers.

## Integration validation

The combined branch passed 134 source unit tests, three probe-tool tests, ESLint and the production build. Every one of the 29 categories in `tools/all.sh` has a passing result, including mode switching, multiplayer, 30/60/144 Hz motion, deterministic mountains, Blood off and replay restoration. Initial suite logs are preserved under `.scratch/quality/all-final/`.

Three checks required targeted reruns: Controls used an environment report name that collided with the suite's output-directory variable on Windows; the replay probe pressed a key repeatedly without releasing it; and the daily probe selected the new Progress records instead of the results dialog. The replay integration also exposed a real shortcut regression in native results/replay dialogs. Those shortcuts were restored while remaining inactive in the pause menu and during capture. The focused reruns passed in `controls-release.log`, `clips-rerun.log` and `daily-rerun.log` under `.scratch/quality/`.

The final 1080p review verified fresh Records and History factories, lesson selection, exactly one selected menu tab, and a visible, clickable Pause recovery button after both keyboard pause bindings were cleared. A CSS specificity conflict that misplaced that button was fixed and its bounds are now asserted. The final review also ran the real smoke check successfully. Screenshots are retained in `.scratch/quality/review/` and `.scratch/quality/controls/`; they are local review evidence, not shipped assets.

All 15 vendored asset hashes match the manifest in both the source tree and production output. Vite still reports its large JavaScript chunk warning. No laptop, weaker GPU, physical-controller, touch or human screen-reader acceptance is claimed. Human judgment of riding feel and the final artwork remains separate from these automated checks.
