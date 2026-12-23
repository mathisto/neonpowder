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
