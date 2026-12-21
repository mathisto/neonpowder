# Browser tech stack for a WebGPU sparse-SDF snow game (research as of 2026-12-20)

Method: web search plus page fetches. Status tags: VERIFIED (read on the cited page this session), SECONDARY (search-summary only), UNVERIFIED (inferred or not found). No downloads or installs were done.

## 1. WebGPU availability

| Browser | Ships by default | Source |
|---|---|---|
| Chrome/Edge desktop | 113 on Windows (D3D12), macOS, ChromeOS. Linux Intel Gen12+ in 144, NVIDIA/Wayland in 147, other Linux behind a flag. | https://github.com/gpuweb/gpuweb/wiki/Implementation-Status (VERIFIED, page edit note Oct 2, 2026) |
| Chrome Android | 121 on Android 12+ (ARM/Qualcomm/Intel). Imagination GPUs from 139 (Android 16+). Samsung Xclipse and others TBD. | same wiki (VERIFIED) |
| Safari | 26 on macOS, iOS, iPadOS, visionOS, on by default | same wiki (VERIFIED); https://web.dev/blog/webgpu-supported-major-browsers (Nov 25, 2025, VERIFIED) |
| Firefox | Windows 141. Apple Silicon macOS 26+ in 145, all macOS in 147. Linux is Nightly only (Mozilla expects 2026). Android behind a flag. Windows ARM64 behind a flag. | wiki (VERIFIED) |

Feature and limit notes:
- Subgroups: shipped in Chrome 134 (Feb 26, 2025). Chrome 144 added `subgroup_id`, 145 `subgroup_uniformity`, 151-152 subgroup size control. https://developer.chrome.com/blog/new-in-webgpu-157-160.md.txt (dated Dec 15, 2026, VERIFIED, version list). Firefox and Safari: no evidence of shipping (https://bugzilla.mozilla.org/show_bug.cgi?id=1955417, SECONDARY). Treat subgroups as an optional fast path, not a baseline.
- `shader-f16`: Chrome 120. Chrome 155-156 added f16 on Linux NVIDIA (same Chrome list, VERIFIED). Cross-browser availability not verified.
- Timestamp queries in compute and render passes: Chrome 121 (VERIFIED, same list). They are quantized and optional. Use them for in-game GPU profiling.
- Storage textures: read-only and read-write storage textures Chrome 124 (VERIFIED, same list). Core read-write is limited to a few 32-bit formats (r32float/r32uint/r32sint per the spec; UNVERIFIED here, check https://www.w3.org/TR/webgpu/). Chrome 142 shipped `texture-formats-tier1` (adds write-only and read-only storage access for more formats, 16-bit norm formats, r8snorm as render target and blendable) and `texture-formats-tier2` (adds read-write for more formats; enabling tier2 also enables tier1). https://developer.chrome.com/blog/new-in-webgpu-142.md.txt (VERIFIED). Chrome's sample code uses "texture-format-tier1" in code but the prose says "texture-formats-tier1"; check the exact string. Firefox lacks tier1 (https://bugzilla.mozilla.org/show_bug.cgi?id=1982451, SECONDARY). Safari support unknown. r16float and rg11b10ufloat storage status: not found (UNVERIFIED).
- Limits: defaults are maxTextureDimension3D 2048 and maxStorageBufferBindingSize 128 MiB. A device gets only the defaults unless it requests higher limits from the adapter. https://developer.mozilla.org/en-US/docs/Web/API/GPUSupportedLimits (SECONDARY). Per-GPU maximums: not found; webgpureport.org rendered no data to the fetcher. Action: collect adapter.limits from real devices.
- Chrome 146 added WebGPU compatibility mode on OpenGL ES 3.1 (opt-in), which widens reach to older devices but with stricter limits (e.g. no read-write storage textures, per the Unity doc for its compat mode, SECONDARY). It is not a substitute for compute-heavy SDF work on weak hardware.
- Other Chrome features: 64-bit atomic min/max on `atomic<vec2u>` (157-160), immediates (149-150), transient attachments (146), faster writeBuffer/writeTexture (144). All from the Chrome list above.
- Per-feature caveat: the wiki gives no per-feature table, so Safari and Firefox support for f16, subgroups, tier1/2 is the biggest unknown.

WebGL2 fallback realism: the SDF brick-map pipeline needs compute shaders, storage buffers, and 3D storage writes. WebGL2 has none of these. A WebGL2 path would be a different, much lower-fidelity game (heightmap snow). Recommendation: require WebGPU; offer a "your browser is unsupported" page, plus an optional baked-heightfield mode later. Browser coverage in Dec 2026: Chrome/Edge desktop, Safari 26, Firefox Windows/macOS cover the large majority of desktop users (no market-share number verified).

## 2. Engines and frameworks

Custom-pass and depth composition is the key criterion: we need (a) our own compute dispatches over our own buffers/3D textures and (b) a full-screen ray-march pass that writes `frag_depth` (or a depth texture) so triangle meshes depth-test correctly against the snow.

| Option | Status Dec 2026 | Custom compute | Ray-march pass writing depth | Verdict |
|---|---|---|---|---|
| three.js WebGPURenderer + TSL | r187 released Oct 30, 2026. r185 added `storageTexture3D`, `.store()` on storage textures, TSL compute fixes; r186 added `compileComputeAsync`, `updateBefore/After` on compute, swappable lighting; r187 added depth-only render targets. https://github.com/mrdoob/three.js/releases (VERIFIED, partial page read) | Yes: TSL compute, storage buffers, 3D storage textures. Raw WGSL is possible via wgslFn/nodes (https://discourse.threejs.org/t/how-do-i-need-to-modify-my-wgsl-compute-shader-to-use-it-with-the-node-system/55079, SECONDARY). | Possible: a fullscreen quad with a node material that writes depth, or a post pass reading the depth target. Not shown in a ready example (UNVERIFIED). | Strong candidate: biggest ecosystem, glTF/animation/UI. Risk: abstraction fights hand-tuned WGSL; forum report (r183) of WebGPURenderer being about 2x slower on CPU for many-mesh scenes than WebGLRenderer (https://discourse.threejs.org/t/..., SECONDARY from search summary). |
| Babylon.js | 9.x current (a 9.21.0 entry dated Aug 2026 on gamedev.net, SECONDARY). 8.0 shipped Mar 27, 2025 with native WGSL. https://blogs.windows.com/windowsdeveloper/2025/03/27/announcing-babylon-js-8-0/ | `ComputeShader` class, raw WGSL, storage buffers, storage textures (write-only in compute; read-write on ShaderMaterial reported unsupported; 3D storage textures a forum question). https://documentation-8jdwu8ka4-babylonjs.vercel.app/advanced_topics/webGPU/computeShader (SECONDARY) | Yes in principle (ShaderMaterial/post process with raw WGSL, custom depth). A forum thread discusses SDF isosurface inside a Babylon scene with depth sorting: https://forum.babylonjs.com/t/webgpu-only-view-sdf-isosurface-within-babylon-scene/56800 (SECONDARY). | Strong alternative: most game-engine-like (physics plugins, GUI, inspector, WGSL-first). Heavier bundle. Not verified: 3D storage texture support in current 9.x. |
| PlayCanvas | Engine 2.19 (June 2026) added a compute-based WebGPU Gaussian-splat renderer; API reference at v2.24.x; manual still labels WebGPU "Beta". https://developer.playcanvas.com/user-manual/graphics/shaders/compute-shaders/ , https://blog.playcanvas.com/ (SECONDARY) | Yes: `Compute` class, WGSL, WebGPU only. | Likely via custom shader/layer; not verified. | Viable, smaller community for this exact use. Editor workflow is a plus or minus depending on taste. |
| Bevy (Rust to WASM) | 0.18 released Jan 13, 2026 (https://bevy.org/news/bevy-0-18/); 0.19 RC exists (docs.rs rc.2). Web: `webgpu` cargo feature; WebGL2 default historically, a newer feature doc says WebGPU is used if `webgl2` is not enabled (https://github.com/rlidwka/bevy/blob/main/docs/cargo_features.md, SECONDARY, conflicting with the 2023 post https://bevy.org/news/bevy-webgpu/). Wasm sizes were about 12-22 MB in 2023 reports (SECONDARY, dated). | Full: render graph, custom compute nodes, wgpu directly. | Yes, custom render node with depth. Best fidelity to the native design. | Best if we want the same code native and web. Costs: multi-minute release compile, large wasm, shared-memory threading needs COOP/COEP. No 2026 measurements found (UNVERIFIED). |
| Godot 4.x web | Official 4.5/4.6 web export is WebGL2 only (2023 Godot statement that its abstraction does not fit WebGPU; nothing newer found, SECONDARY). Community fork "Godot WebGPU" (4.6.2, MIT, public beta May 10, 2026, compute supported, Forward Mobile, Windows/Linux listed TODO). https://github.com/dwalter/godotwebgpu (VERIFIED) | Fork: yes. Official: no WebGPU. | Fork only. | Reject for this project. |
| Unity 6 | 6.7 (6000.7) web docs list WebGPU with limits: compute works, but no wave intrinsics, no sync readback, read-write storage textures exclude RGBA8 and RHalf (RFloat OK), no async compute. https://docs.unity.com/en-us/engine/current/manual/platform-specific/webgl/develop/graphics/web-gpu/limitations (VERIFIED). Status labelled by Unity not stated on that page. | Yes, restricted. | Via SRP custom pass, heavy. | Reject: large build, licensing, limits above. |
| Raw WebGPU + TypeScript | Always available. Dawn/Chrome API is stable; spec features above. | Total control | Total control | Best for the SDF core (see recommendation). Needs our own glTF loader, skinning, particles, UI. |

## 3. Existing open-source and reference work (reusable ideas)

No project was found combining WebGPU + sparse brick SDF + clipmaps + persistence. Closest:
- Kiln: WebGPU out-of-core volume renderer with a brick indirection texture (logical brick to cache slot). https://dev.to/mpanknin/kiln-webgpu-native-out-of-core-volume-rendering-for-multi-gb-datasets-2alb (SECONDARY). Scalar density, not SDF, but the same brick-cache pattern.
- AMD FidelityFX Brixelizer: sparse SDF brick design with cascades (HLSL). https://gpuopen.com/manuals/fidelityfx_sdk/techniques/brixelizer/ (SECONDARY). License to be checked before porting (UNVERIFIED); use as design reference.
- Babylon SDF editor and isosurface threads (links above); Cinevva terrain-sculpting series (WebGPU compute, 129x129 heightmap buffers, brush cycle P95 under 4 ms on M1, April 2026): https://app.cinevva.com/blog/2026-04-13-open-world-browser-part-13-terrain-sculpting (SECONDARY; blog claim).
- snowflow_demo (Babylon + WebGPU WGSL, clipmap terrain geometry; not SDF): https://github.com/Noniv/snowflow_demo (SECONDARY). Worth reading for snow-in-browser conventions.
- Other: Scthe/nanite-webgpu, Twinklebear/webgpu-experiments (good WGSL compute scaffolding), WebGPU-Ray-Marching. Licenses not checked.
- Clayxels and MudBun are Unity assets, closed or non-web; no web ports found. Treat both as concept references only.

## 4. Physics in the browser

- Rapier: official JS builds `rapier3d-compat`, `-simd-compat`, `-deterministic-compat`. 0.17.3 (May 30, 2025) fixed simd-compat builds not emitting SIMD (SECONDARY, search summary). The Rust crate is at 0.32 to 0.35 in 2026; npm version tracking not verified. Heightfield colliders exist in Rapier core; JS-side update-in-place of a sub-region was not verified (UNVERIFIED). Heightfields would be rebuilt as a whole or in tiles anyway.
- JoltPhysics.js (`jolt-physics` on npm): 1.x line; `jolt-physics/wasm-compat-multithread` entry exists and needs SharedArrayBuffer, so COOP `same-origin` + COEP `require-corp` headers (https://github.com/jrouwe/JoltPhysics.js/discussions/110, https://npmjs.com/package/jolt-physics, SECONDARY). Manual memory management required.
- Recommendation: do not feed the snow to a physics engine. A snowboard is one character: use a custom kinematic controller that samples the SDF directly (distance and gradient give ground height, normal, slope). Use Rapier only for props (rocks, trees, ramps) if needed, and as a static broadphase for those.
- SDF query options: (a) CPU mirror of the SDF near the board (sparse bricks kept in a CPU-side copy, modified by the same brush ops replayed on CPU, deterministic and zero latency); (b) GPU readback. `mapAsync` is asynchronous with at least one frame of latency; use a ring of 2-3 MAP_READ staging buffers and read small results (a few probes), never await between dispatches. Sources: https://developer.chrome.com/docs/capabilities/web-apis/gpu-compute (SECONDARY); WebKit bug that mapAsync waits for unrelated command buffers: https://bugs.webkit.org/show_bug.cgi?id=272804. No measured latency numbers found (UNVERIFIED; measure). Recommendation: GPU samples probe points (board corners, a lookahead fan) into a small buffer read back one or two frames late, with the controller extrapolating, OR a CPU brick mirror for the local region around the player. Pick the CPU mirror if determinism or multiplayer sharing matters.

## 5. Persistence

- OPFS is subject to the same per-origin quota as IndexedDB and Cache. Chromium: up to 60% of disk per origin; Firefox: best-effort min(10% of disk, 10 GiB), persistent up to 50% of disk; Safari (macOS 14 / iOS 17+): about 60% of disk for browser apps, about 15% for embedded WebViews, with a 7-day no-interaction eviction of script-written data (cookie-free tracking prevention case). https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria (VERIFIED). Call `navigator.storage.persist()`; Firefox prompts, Chromium and Safari decide silently.
- Plan: store changed bricks (8x8x8 distance bricks plus a pointer-grid delta) in OPFS using `FileSystemSyncAccessHandle` from a worker; keep a small IndexedDB or JSON manifest. Track a "dirty brick" set and write on idle. Size estimate (our own math, UNVERIFIED): an 8^3 brick at 1 byte per cell is 512 B, so 1 million modified bricks is about 512 MB raw. Quantized and compressed deltas should be far smaller.
- Compression: `CompressionStream` supports gzip, deflate, deflate-raw (and brotli per MDN notes). zstd is supported for HTTP Content-Encoding (Chrome 123, Firefox 126) but not found as a CompressionStream format (https://caniuse.com/mdn-api_compressionstream_compressionstream_zstd , https://bugzilla.mozilla.org/show_bug.cgi?id=1947431, SECONDARY; one unverified claim says Firefox 147 added it). For snow deltas, use delta + quantization + `deflate-raw`; if more is needed, a WASM zstd in a worker.
- Sharing tracks: later. A small server storing per-track delta logs (sparse brick lists) keyed by track and version; merge by timestamp or "last write wins" per brick. No specific stack researched; any object store plus a thin API suffices.

## 6. Performance reality

- No published benchmark for sparse-SDF ray marching on WebGPU on laptops or phones was found. WebSplatter (arXiv 2602.03207, https://arxiv.org/html/2602.03207) documents cross-device WebGPU variance, including synchronization failures on some mobile SoCs, but is splatting, not ray marching (SECONDARY).
- A hashing benchmark on iPhone 12 / Safari showed smaller WebGPU gains than on desktop (SECONDARY, https://unpkg.com/nano-pow@5.1.4/docs/benchmarks.md), so do not extrapolate desktop wins to phones.
- Plan to measure with timestamp queries (Chrome 121) on a test matrix: an Apple M-series, an Intel Xe/Arc iGPU, an AMD iGPU, a mid Android (Adreno/Mali), an iPhone. Budget guess to validate, not a fact: ray march at half or quarter resolution with temporal upscaling; target 4-6 ms for the snow pass on iGPUs.
- Mitigations that do not need data: early-out via the pointer grid (empty bricks skipped), cone-march with a coarse pre-pass at 1/4 resolution, step-count caps, per-frame cap on regenerated bricks, and an adaptive resolution scaler.

## 7. Input

- Gamepad API: Baseline "widely available" since March 2017 for core features; haptics (`vibrationActuator`) is experimental. https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API (VERIFIED). Poll `navigator.getGamepads()` per frame.
- Pointer Lock: limited availability (not Baseline). Use `requestPointerLock({unadjustedMovement:true})` from a click handler and fall back to a plain lock on `NotSupportedError`; ESC unlocks and needs a new click gesture to relock. https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API (VERIFIED). iOS has no mouse in practice; use touch plus gamepad there.

## Security advisories (brief)

- three.js: only advisory found is CVE-2020-28496 (DoS, fixed 0.125.0). A scan page lists three 0.187.0 scanned Oct 30, 2026 with no issues (https://www.ox.security/ox-radar/npm/three/, SECONDARY). Check https://github.com/mrdoob/three.js/security/advisories before pinning (not fetched).
- Rapier, jolt-physics, Babylon.js, PlayCanvas: not checked in detail. Run `npm audit` and check GitHub security advisories and OSV.dev before pinning (UNVERIFIED).
- Browser-side: WebGPU shader compilers (Tint/Naga) are in the sandbox; the main practical risk is untrusted shared tracks. Validate and bound-check any downloaded brick data (size caps, brick-coordinate range checks, decompression-bomb limit).

## Recommended stack (summary)

- Core: raw WebGPU in TypeScript (own device init, brick atlas, pointer grid, clipmap, compute regeneration, ray-march pass writing depth). Reason: the SDF design is dominated by custom compute and a custom depth-writing pass; frameworks add friction there.
- Host for characters, particles, UI, input: three.js WebGPURenderer (r187 or newer), sharing the same GPUDevice if possible (three.js can accept an external device; UNVERIFIED, test early). Fallback host: Babylon.js 9.x. Spike both for one day on "ray-march pass + depth-tested mesh".
- Physics: custom board controller on SDF (CPU brick mirror or delayed GPU probe readback); Rapier (rapier3d-simd-compat) only for props.
- Persistence: OPFS in a worker with delta-quantized bricks and `deflate-raw`; `navigator.storage.persist()`.
- Gate: require WebGPU; request `texture-formats-tier1/2`, `shader-f16`, `subgroups`, `timestamp-query` as optional features with feature-detected shader variants.

## Main risks

1. Cross-browser feature gaps (tier1/tier2 storage formats, subgroups, f16 on Safari and Firefox) and unknown per-device 3D texture and storage-buffer limits. Mitigate: design the atlas around the WebGPU default limits (2048 per 3D texture dimension, 128 MiB buffers) or use a 2D-array or buffer-based atlas.
2. Mobile and iGPU frame time is unmeasured. Build a benchmark scene first.
3. Mixing a framework's renderer with a raw device (shared device, depth format, reversed-Z conventions).
4. mapAsync latency and browser quirks (WebKit bug 272804).
5. Safari 7-day eviction and quota behavior for persistence, and unknown OPFS sync-handle behavior on iOS (UNVERIFIED).
6. Bevy and Godot paths carry large wasm and immature web targets; Unity has hard limits.
