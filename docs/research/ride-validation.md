# Mill Creek and Infinite validation

All captures are local under .scratch/overnight in the main checkout. Browser probes use a fresh hidden Chromium instance, 1920 × 1080 Ultra and the real engine loop. One benchmark runs at a time. The day and night passes start with field effects enabled and decoded and music disabled. Performance timestamps measure the interval between end-of-frame callbacks. They include browser delays and provide no proof of what a particular monitor presented.

## Comparisons

The baseline before uses 2477dad. The first inf1 capture logged an audio renderer error. Keep its 4,788 intervals, 9.9/11.4/33.4 ms p95/p99/max and four misses for diagnosis. Use the clean before-repeat run for comparison. The intermediate after uses 430119b with the regraded terrain and the original slope assistance. The folder named final is an intermediate capture. It uses eeb1573 with Earth gravity on Mill Creek and the stationary timer fade.

On Infinite the engine carries the rider along a repeatable 30 m/s path on seed 7. This isolates streaming and rendering. The eight nearby riders add variable work. These 40 second captures cannot establish steering feel or an hours-long thermal result. On Mill Creek a pilot reads the main line and steers the actual controller from start to results without tucking. The new speed changes the arrival time and the number of frames, so compare distance, miss rate and raw counts together. No NPCs or pursuer on this timed course.

### Recorded intervals

Each row uses the real 1000/60 ms threshold on unrounded values. All rows had a median of 8.3 ms. The last column gives the number of heightfield publications and the worst interval at publication. No publication interval exceeded budget. No game CPU sample exceeded budget. Frame intervals include work outside that CPU timer.

| Course and capture | Frames | p95 ms | p99 ms | Worst ms | Misses | Publications / max ms |
|---|---:|---:|---:|---:|---:|---:|
| Mill day, before | 16,826 | 9.3 | 10.7 | 30.3 | 4 | 19 / 9.6 |
| Mill day, fair | 21,700 | 9.3 | 10.4 | 15.9 | 0 | 19 / 11.4 |
| Mill night, before | 16,815 | 9.4 | 10.7 | 34.7 | 4 | 19 / 9.4 |
| Mill night, fair | 21,700 | 9.3 | 10.4 | 15.2 | 0 | 19 / 9.2 |
| Infinite day, before | 4,792 | 9.9 | 11.4 | 33.8 | 3 | 8 / 14.8 |
| Infinite day, sliced | 4,799 | 9.8 | 10.9 | 14.7 | 0 | 8 / 14.7 |
| Infinite night, before-repeat | 4,795 | 10.1 | 11.4 | 29.5 | 1 | 8 / 15.9 |
| Infinite night, sliced | 4,791 | 10.0 | 11.1 | 70.0 | 1 | 8 / 14.3 |

The eeb1573 day run finished in 180.87 seconds with one 22.5 ms miss at 368.59 m. Night took 184.52 seconds and logged a tenth launch at 2449 m. Aurora Hour could turn gravity down to 60% during the timed event. Revision 12bdba7 uses the race fairness flag. Both revised captures in fair finished in 180.87 seconds with nine launches and no bails. The original day and night times were 140.27 and 140.22 seconds. Free riding keeps the event. The fixed-step 30 Hz live check also rode the alternate branches at night in 179.53 seconds with no bails.

### Infinite background work

The instrumented night run in fair/crowd.json.trace.json caught a 23.37 ms idle callback overlapping a 28.9 ms gap at 715 m. The game schedules one such callback to search ahead for buildings and signs. These checks can synchronously construct entire rival race routes and adjoining lodges. Revision 203218d yields between race candidates and inside nested dependencies. It checks a 1.5 ms local deadline and keeps the existing browser idle reserve. A single operation can still overrun. Immediate queries retain synchronous completion and a suspended search respects the cached result.

Run node tools/scout-study.mjs with hex seeds 7, 0 and 31. The longest single generator step after the first 340 m in this offline replay changed from 37.29 to 1.73, 40.88 to 1.94 and 57.58 to 2.36 ms respectively. Total search work on 7 increased from 1184 to 1278 ms. The first cold search still had a 13.51 ms step. Serialized placement and course hashes matched the unmodified revision, with 128, 117 and 134 sites. The repeat 24 second trace had no idle callback over 4 ms and no post-warmup miss. Traces are diagnostic. The untraced night test still had a 70 ms callback gap at 565 m with only 5 ms of measured game CPU.

### Longer Infinite rides and fixed obstacles

The 90 second soak on 203218d measured 10,798 intervals by day with p95/p99/max of 9.9/10.9/16.5 ms and zero misses. At night it measured 10,791 intervals at 9.9/11.1/64.7 ms, with misses of 21.0 and 64.7 ms at 2589 and 2971 m. Each ride crossed 17 updates. The longest night gap had 6.8 ms of measured game CPU and 3 ms of submission. The 98 second Chromium trace did not reproduce that gap. Its one post-warmup miss of 18.7 ms included 7 ms in the rail update at 992 m. It showed no idle callbacks over 4 ms. The 64.7 and 70 ms delays are unresolved, and neither can be attributed to a specific driver or CPU event from the available data.

In a separate pair of instrumented 45 second nights, evaluating the same static lights and lifts for multiple flags used up to 6 ms in one frame around 622 and 981 m. Revision 1cd9623 caches both empty and occupied cells and still checks moving obstacles separately. Peak flag obstacle testing fell to 0.7 ms and the worst interval in that pair went from 18.8 to 14.9 ms. The initial 18.8 ms gap occurred elsewhere. The sample files are soak/parts.json and soak/cached.json. The offline replay compared 181, 165 and 199 flag and banner clusters on hex seeds 0, 7 and 31. Hashes of all coordinates, placements and brands matched 12bdba7.

A new 90 second pair on 1cd9623 in confirm had one miss per ride. Day recorded 10,798 intervals with p95 10.0, p99 11.1 and worst 16.8 ms at 2894 m. This interval included 3.3 ms of lift work and 2.3 ms of snow gun work at a terrain publication. Night recorded 10,797 intervals with p95 10.1, p99 11.4 and worst 17.0 ms at 1763 m including 6.2 ms in feature simulation. Each crossed 17 terrain publications. The day miss is the first over-budget publication in this series. Snow guns now check both heights on every publication and reuse their ballistic solution only for exactly equal inputs. The live streaming test changes one endpoint at a time, compares to a cold solve and removes and restores coverage.

### When the browser has little idle time

The 2157da4 gun checks passed. The day run in guns finished 10,793 intervals at p95 9.9, p99 11.1 and worst 15.8 ms with zero misses. Night recorded 10,785 intervals at 10.3/11.6/82.9 ms with six misses. All 34 publication frames were under budget. The worst night interval included 73 ms in feature drawing at 1416 m, well away from publication.

A controlled diagnostic capped reported idle time at 0.5 ms. At 1415 m the original survey fell behind and forced 123.8 ms of placement into one lodge draw. Under that condition the browser cannot meet the survey's three-millisecond reserve. The fallback in 5ded010 starts after 38 ms without idle progress, takes up to 0.85 ms of work between yield points, and leaves the terrain publication and first follow-up frame alone. One candidate can still take longer. The original and revised 50 second rides in busy recorded 8 and 2 misses. Worst lodge draw fell from 123.8 to 2.4 ms. A separate 62.1 ms gap with 5.7 ms measured game work remained. The first test used a scratch wrapper. For a repeat use BUSY=1 with DETAIL=1 and MODE=loop.

### Nighttime collision and recovery

With X=0, Z=0, MODE=carve, NPCS=8 and SECONDS=45, a pilot steers through six-metre arcs around piste zero using the normal input channel. The reference and candidate each hit an obstacle at night near 721 m and both rode the day path without a bail. The baseline oldturns day/night recordings had 3/2 misses with p95 9.9/10.0, p99 11.3/11.1 and worst 30.6/66.7 ms. The first turns pair had 1/1 misses with p95 9.8/10.0, p99 10.8/11.2 and worst 17.2/66.5 ms. Rider paths can diverge after crossings and contact. These measurements include recovery after the collision.

The 36 second Chromium diagnostic in turns/crowd.json.trace.json recorded a 71.64 ms raster task overlapping a 67.3 ms interval during recovery. Hiding the red crash vignette cleared the task, with a worst interval of 14.8 ms. The selected fix bf3b67a keeps the full gradient and timing and lets the compositor own its opacity. That trace in turns/layer.json.trace.json had no long Dawn task and a worst interval of 15.7 ms. All three trials actually crashed. The browser can allocate an extra full-screen layer for this hint. Separate 90 second forced runs do not reliably exercise a player crash.

### Deep drift

On seed 7, the largest sampled half-metre lateral grade in the drift function was 0.470 near x 40.25, z 2614. The one-metre sampled full surface there had absolute grade 0.357. In tools/drift-crossing.mjs the live rider came within 5.3 cm, 2.4 cm and 0.9 cm of the sample at 30, 60 and 144 Hz respectively. Every sample stayed grounded without a bail. The snapshots and drift.json in fair document that short traverse. This checks the sampled patch only.

## Diagnosing the opening jump

The baseline missed at 309 m in both lighting conditions. A separate 30 second maximum trace from tools/trace-start.mjs recorded a 25.5 ms gap at 308.98 m, 0.350 s into the first flight. The game's CPU timer measured 2.1 ms and the longest overlapping renderer main task lasted 3.57 ms. A 29.63 ms Dawn worker task overlapped a GPU scheduler task of 29.41 ms. No new application rendering pipelines were counted in the full ride.

| Isolated trial | Result |
| --- | --- |
| Hide the air readout | No long Dawn task, no miss. Diagnostic only. |
| Request a persistent compositor layer | 26.98 ms worker and 22.7 ms gap |
| Prepaint behind the loading screen | 27.81 ms worker and 23.9 ms gap |
| Near-transparent preview during loading | 27.72 ms worker and 23.5 ms gap |
| Use the HUD text shadow on loading text | 28.15 ms worker and 28.4 ms gap |
| Disable movement and fade | No long Dawn task. Unrelated 17.3 ms interval at 278 m. |
| Fade in place | No long Dawn task or over-budget interval |

The short traces are trace-base, noair, layer, warm, overlay, shadow, static and fade JSON files. The preview and loading-text trials use the Earth glide model, putting the timer at about 307 m. The other diagnostic comparisons use the baseline code with a CSS override. The selected change retains the 200 ms opacity transition and removes the six-pixel vertical slide. This identifies a rendering trigger on this machine. Chromium did not expose the exact driver operation.

## Combined repeat

The second full Mill pair in confirm kept the race rules and timer fix. Infinite results in recovery and carve use 5ded010. The final two changes after that Mill capture affect the crash tint and the Infinite lodge survey. The timed Mill feature set excludes lodges and neither timed ride crashed. All tests use the same resolution and quality.

| Run | Intervals | p95 | p99 | Worst | Over budget | Terrain updates | Max CPU |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Mill day | 21,701 | 9.3 | 10.5 | 15.6 | 0 | 19 | 8.9 |
| Mill night | 21,702 | 9.5 | 10.4 | 15.7 | 0 | 19 | 9.2 |
| Infinite fixed day, 90 s | 10,797 | 9.8 | 10.7 | 19.3 | 1 | 17 | 10.1 |
| Infinite fixed night, 90 s | 10,797 | 10.0 | 11.1 | 17.2 | 1 | 17 | 11.9 |
| Infinite steering day, 45 s | 5,397 | 9.8 | 10.8 | 20.0 | 4 | 7 | 12.5 |
| Infinite steering night, 45 s | 5,398 | 9.9 | 11.0 | 17.4 | 1 | 6 | 10.0 |

At 2020 m the 19.3 ms interval included 6.2 ms of game CPU. At 2402 m the 17.2 ms interval included 9.4 ms of game CPU with 3.4 ms of rail work. The steering pair reached 1231 m by day and 1090 m at night. It included one night crash. The crash recovery hitch did not recur. One daytime steering miss coincided with a terrain update at 17.6 ms. The 50 second controlled BUSY repeat had 5,996 intervals, 10.0/11.1/15.4 ms p95/p99/max and no misses. Peak lodge draw was 1.9 ms. These are measured results from short runs. No physical display guarantee follows from them.

## Last verification on 5ded010

For the last Infinite rides, leave DETAIL=0. This removes the extra per-system timing wrappers. Engine CPU, real callback intervals, publication counters, field audio, eight NPCs, terrain quality and resolution remain enabled. The 90 second fixed route starts at the benchmark default. The 45 second carve route uses X=0 Z=0. Day and night run sequentially, each in a fresh hidden browser. A run with and a run without timing wrappers do not establish causality.

| Local capture | Frames | p95 ms | p99 ms | Worst ms | Misses | Max CPU ms | Terrain updates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| summit, Mill day | 21,701 | 9.3 | 10.5 | 16.0 | 0 | 8.7 | 19 |
| summit, Mill night | 21,698 | 9.3 | 10.4 | 16.5 | 0 | 9.9 | 19 |
| lean, day | 10,798 | 9.8 | 10.8 | 15.3 | 0 | 9.9 | 17 |
| lean, night | 10,798 | 10.0 | 11.0 | 16.3 | 0 | 11.6 | 17 |
| lean-turns, day | 5,398 | 9.9 | 10.8 | 16.0 | 0 | 12.6 | 7 |
| lean-turns, night | 5,397 | 10.0 | 11.0 | 15.9 | 0 | 10.8 | 6 |

Across all six rides the final-results.json report records 75,790 intervals and 85 terrain updates. Mill took 180.87 and 180.85 seconds on the course clock with nine launches and zero bails in each run. The night Infinite pilot crashed once and resumed riding. Both fixed paths reached 3 km. The day and night steering tests reached 1230 and 1091 m. These data establish a clean pair for each workload. They do not erase the instrumented misses above or prove an uninterrupted display lock.

### Test record

The main checkout's .scratch/recovery-qa/summary retains each failure and the outcome of the repeat. All 470 game tests and three tool tests passed. ESLint, the production build and smoke passed. Vite still warns about chunks over 500 kB. All 31 non-music checks passed either initially or on repeat. Avalanche and field probes initially failed at import with Chromium ERR_NETWORK_CHANGED on loopback. The expert Drifthound pair scored zero successful escapes on the first run and one on repeat with the same test. An earlier build recorded two. Treat difficulty as variable. Avoid tuning the hound solely on two trials. A previous controls load failure also recovered, and the final controls check passed on its first attempt.

Music rendering and musical cue checks were excluded. The non-musical Aurora rules were run separately from the soundtrack check with the score disabled. Day and fair-mode exclusion, gravity held through landing and restoration of scoring all passed. Perceptual balance, stick response, accessibility with actual devices and player preference remain open.

## Reproduce

Run in game with a fresh output folder. Use the same probe modules by absolute path when testing earlier game worktrees. Keep the diagnostic captures separate from measured rides. Repeat with NIGHT set to 1 and change both output names. Save each probe's exit code in the status file even when it fails.

```powershell
$d = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid()))
$env:MODE='loop'
$env:EFFECTS='1'
$env:NPCS='8'
$env:DETAIL='1'
$env:SECONDS='40'
$env:NIGHT='0'
$env:OUT="$d/inf0.json"
node tools/probe.mjs tools/benchmark.mjs --size 1920x1080 --full --url '?seed=7' --timeout 600
Add-Content "$d/status" "inf0 $LASTEXITCODE"
$env:OUT="$d/mill0.json"
node tools/probe.mjs tools/descent.mjs --size 1920x1080 --full --url '?track=mill' --timeout 600
Add-Content "$d/status" "mill0 $LASTEXITCODE"
node tools/ride-report.mjs $d
```

Use ALT=1 for the other four branches on a separate Mill Creek pass. Use tools/survey.mjs with OUT set to a folder for untimed pictures. The unit harness in src/terrain/mill.test.mjs samples all 16 combinations on two surface settings in two stances at 30, 60 and 144 Hz. It models the controller and surveyed bed without live draw calls, obstacles or crowd traffic. For the live snow history check run tools/checks/snowbed.mjs with --full. The [playtest guide](morning-ride.md) covers perception and real inputs.
