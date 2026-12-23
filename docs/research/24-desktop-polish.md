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
- In an earlier fixed-trajectory night A–B–B–A run, cumulative `_raise` work fell from 747.9 to 32.8 ms across two routes per version. `_place` fell from 982.2 to 99.3 ms and includes `_raise`; these totals must not be added. Dynamic vertex-upload calls fell 52.38% and requested bytes 12.35%. Those byte counts exclude textures, indices, uniforms and initial allocation. Overall CPU timing varied too much to support an overall percentage improvement.
- Models and their maps fell from **9,177,900 to 6,180,572 bytes** on disk. No network or first-load latency improvement has been measured.
- A strict seed-7 full-resolution native-pipeline check observed no startup/runtime GPU errors and zero new pipelines in its 120 measured frames after movement warmup. This establishes that check's coverage, not every possible future route.

The probe captures early device errors and native validation warnings as failures. A valid simulation report alone is insufficient: a quality check also verifies that scene depth reaches temporal output, catching an otherwise blank canvas after a rejected GPU command buffer. Loading renders use `beginFrame` and `endFrame` before yielding, so a submitted frame does not retain an expired swap texture.

## Deferred effects

Full volumetric clouds, a general froxel fog system, additional contact-shadow passes, a new temporal upscaler and a renderer replacement were not required to solve the observed defects. Existing atmosphere, PCSS and temporal AA provide a smaller foundation. They remain candidates only when a matched visual experiment establishes a useful gain within the cost budget. There is no weaker-GPU or laptop qualification, and no claim that an unbuilt expensive prototype passed a gate.

## Reproduction

Run `npm test`, `npx eslint src tools`, `node --test tools/gpu-errors.test.mjs`, then the hidden probe. `bash tools/all.sh <log-folder>` exercises the complete integration suite; `npm run build` verifies production bundling. The quality check covers weather transitions and spectator streams; clips checks cover replay restoration, including clods. Motion and tree-shedding tests compare 30, 60 and 144 Hz.

For comparisons, run `tools/benchmark.mjs` through `tools/probe.mjs` alone, using `--full --size 1920x1080 --url '?seed=7'` and alternating master/candidate/candidate/master. `MODE=forced` fixes the trajectory; ordinary riding is a separate workload. Compare per-frame coordinates before interpreting timings. Never sum nested CPU markers.
