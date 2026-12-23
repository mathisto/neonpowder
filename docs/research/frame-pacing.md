# Tracking the terrain hitch at 1080p Ultra

The largest repeatable pause came when the CPU received a fresh copy of the terrain. On the original build, the game timer reported 8.2 ms of CPU work during a 109.5 ms test step at z=800.5. Sampling the time between frames exposed work that finished outside the timer. The next scene update also refreshed lifts, slalom poles and lighting together.

## Capture

Local Windows WebGPU, hidden Chromium, 1920×1080, Ultra, seed 7, night, eight NPCs, field effects decoded and running, music disabled. Baseline ce12fda and candidate used the same instrumented benchmark. No new pipelines were recorded during any measured interval. Rolling GPU medians ranged from 5.54 to 8.79 ms in the browser runs. They cannot resolve individual stalls.

The target is 16.67 ms between presented frames. [Rendering performance](https://web.dev/articles/rendering-performance) explains why application work needs headroom for the browser. The normal engine loop lets us observe the spacing between end-of-frame callbacks. [Browser scheduling and display refresh](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) can differ, especially offscreen. These results establish a reduction in hitches. A physical 60 Hz lock remains unverified.

### Browser loop, 15 seconds per pass in A-B-B-A order

| Build | Callbacks | CPU p95 ms | CPU max ms | Interval p99 ms | Max ms | >16.67 ms | >25 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original 1 | 1,598 | 10.7 | 19.4 | 16.2 | 125.4 | 14 | 4 |
| Candidate 1 | 1,784 | 8.3 | 18.9 | 12.8 | 21.7 | 2 | 0 |
| Candidate 2 | 1,787 | 8.3 | 13.0 | 12.3 | 16.0 | 0 | 0 |
| Original 2 | 1,698 | 9.9 | 25.2 | 13.2 | 127.5 | 5 | 2 |

All four original terrain publications took 112.8–127.5 ms between callbacks. All six candidate publications took 12.7–16.0 ms. The same driven path started at z=340. Wall-clock runs finished at z=784.9–790.0 because long steps are clamped. Treat these as hitch observations over the common stretch. Use the fixed samples below for matched workloads.

The two remaining long intervals were at z=758.1 (20.6 ms, including 15.9 ms in scene submission) and z=778.7 (21.7 ms, 12.4 ms measured CPU). Neither coincided with terrain publication. Before further changes, trace a longer foreground ride across that stretch, including browser scheduling, GPU queue waits and garbage collection. The current counters cannot distinguish those causes.

### Fixed trajectory, 1,020 scripted steps each, z=340 to 850

| Build | CPU p95 ms | CPU max ms | CPU >16.67 ms | Longest step ms |
| --- | ---: | ---: | ---: | ---: |
| Original 1 | 10.3 | 19.9 | 2 | 109.5 |
| Strips alone | 10.2 | 20.2 | 4 | 32.5 |
| Plus cache and rope packing | 9.0 | 20.2 | 3 | 40.9 |
| Delay version checks only | 8.9 | 21.7 | 1 | 38.1 |
| Candidate 1 | 8.3 | 14.2 | 0 | 35.2 |
| Candidate 2 | 8.4 | 12.2 | 0 | 34.8 |
| Original 2 | 10.6 | 22.3 | 4 | 118.9 |

The scripted harness yields on a timer. Step times include that yield and asynchronous work. The two longest candidate steps had 4.9 and 5.8 ms of measured CPU work. Do not convert these step times to FPS. NPC behavior and readback completion vary across runs.

## What changed

- Babylon stages the requested texture rectangle and copies mapped data. [GPUBuffer.mapAsync](https://developer.mozilla.org/en-US/docs/Web/API/GPUBuffer/mapAsync) makes the mapping available asynchronously. The subsequent copy and JavaScript filtering still cost time. A 2048² RG32F window is 32 MiB. During riding, read 64 rows at a time and yield to the next terrain update between reads, following the principle of [breaking up long tasks](https://web.dev/articles/optimize-long-tasks). Filter into a spare 4 MiB grid and publish origin, heights and relief together. Reuse the previous grid on the next cycle.
- Keep the previous complete ground available during that work. Startup and requests with less than 240 m of coverage use a full read. A distant relocation during an existing read may wait for the pending cycle. The measured riding budget excludes initial loading and teleports.
- Reuse pipe calculations across each row. Bound immutable kicker candidates by cell and keep built ramps live. Prepare upcoming sponsor gate cells incrementally. Pack lift geometry directly into typed arrays and reuse unchanged meshes.
- Discovering newly exposed sites also incurred work even when the version check was postponed. Separate existing slalom and light placement refreshes by one and two terrain ticks respectively. Collision still uses the published grid. This can briefly leave existing scenery on its previous placement. No resolution, detail level, effect count, shader or draw distance cuts.
- A [worker](https://web.dev/articles/off-main-thread) would need the correct world seed, course and feature data and would still leave GPU staging to solve. [Transferring buffers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects) also gives up ownership. The smaller reads addressed the measured bottleneck without a second world simulation.

## Follow-up on landing coverage

The first streaming implementation failed the 200 m ground preview during a tucked 270 m flight in the accelerated test. It rendered only every sixth step, leaving the GPU fewer opportunities to return data. Keep 64 rows per update with at least 300 m of coverage, increase to 512 below that, and finish the remaining rows below 260 m. This trades a potential catch-up cost under heavy load for landing safety. The unchanged flight check then passed twice at both rates. The 30 Hz jump traveled 186 m and the tucked 60 Hz jump traveled 270 m. The mixed-size read test verifies atomic publication and exact grid and relief hashes.

A 60 s trace after that correction, before the full gameplay pass, covered 1,800 m. All 12 terrain publications fit within 15.2 ms. Across 7,185 callbacks, CPU p95 was 7.2 ms and max was 14.9 ms. Six intervals exceeded the target, one above 25 ms. The longest took 36.3 ms with 4.5 ms inside the game timer. None of the six overlapped a main-thread V8 collection longer than 2 ms. Chromium tracing included blink.user_timing, v8 and disabled-by-default-v8.gc and used a performance mark to align callback samples. This does not establish the cause of the remaining delays.

## Reproduce

From game/ in PowerShell, use an absolute output path per capture. Run one benchmark at a time. For fixed runs use MODE=forced and SECONDS=17. Use the candidate benchmark script in both worktrees.

```powershell
$env:DETAIL='1'
$env:EFFECTS='1'
$env:NPCS='8'
$env:NIGHT='1'
$env:MODE='loop'
$env:SECONDS='15'
$env:OUT=Join-Path $env:TEMP 'corduroy-loop.json'
node tools/probe.mjs tools/benchmark.mjs --full --size 1920x1080 --url '?seed=7' --timeout 600
```

Check the entire CPU grid and relief against the original fixtures with `node --test src/terrain/mirror.test.mjs`. Run `node tools/probe.mjs tools/checks/streaming.mjs --size 1920x1080 --timeout 500` for live GPU readback and rope geometry parity.
