# The SDF feature layer: prior art, fit, a measured benchmark and what to build

Date: 2026-12-21. Tags: [V] read in the primary source, [S] search snippet or secondary source, [U] our
inference or arithmetic, [M] measured by us this session. Builds on `01-description-links.md` (Turitzin's video
links, the 2022 NVIDIA paper, clipmaps, Jolt), `03-browser-stack.md` (WebGPU limits, readback, physics) and
`17-snow.md` (what our snow does today). Those findings are not repeated here.

**The short answer.** On the RTX 5070 Ti in Chrome 156, a sparse-brick SDF of a snow drift with a cornice and a
whale with a tunnel bakes in under 0.25 ms, meshes with GPU surface nets in under 1.2 ms, and then draws as a mesh
in 0.05 to 0.26 ms. Ray-marching the same bricks costs 1.0 to 1.9 ms at 5120x1440, which is a third to half of the
whole game's current 3.1 ms frame [M]. Collision against the analytic edit list on the CPU costs 2 to 4 µs a query
[M]. So the layer is cheap enough. The open question is payoff: only a few features need real overhangs. We
recommend a slim M4 after the snow guns land: meshed feature volumes that drop the ray marcher, the clipmap and
the GPU AABB tree, starting with a snow-gun whale you can ride through. About 4 h of our working time at P50, 12 h at P90.

## 1. What exists in our game

- **No SDF code.** Nothing in `game/src` builds bricks, evaluates an edit list or ray-marches [V, code search].
  `PLAN.md`'s M4 was never started.
- **The analytic-CPU-twin pattern already exists.** `terrain/park.js` draws kickers and halfpipes into the GPU
  height bake and adds their exact profile on the CPU in `heightAt`, so the board rides the true shape
  (`terrain/heightfield.js`, lines 200-245) [V]. An SDF edit list with a CPU twin is the same idea in 3D.
- **Placed snow meshes already exist.** The surf wake is a swept mesh with its own main, depth and prepass shaders
  (`shaders/wake*.wgsl`) [V]. A meshed SDF feature needs the same three variants to get shadows, TAA and the
  rest of the frame.
- **The rider assumes one height per (x, z).** `CharacterController` takes a terrain with `heightAt(x, z)` and
  `normalAt(x, z)` (`character/controller.js`, line 177) and uses it for grounding and the take-off lookahead
  (lines 452-472) [V]. There are 70 `heightAt` calls across 25 files [M, ripgrep]. An overhang or a tunnel
  breaks that assumption wherever the answer depends on height.
- **Snow guns now exist** in `world/snowGuns.js` (added by the main session today) [V, file present]. Their whales
  live in the base terrain, as `17-snow.md` recommended.

## 2. Prior art, 2024-2026

| System | Representation | Published cost | Source |
|---|---|---|---|
| Turitzin's engine (video, Jan 2026) | Ordered edit list, AABB tree on CPU and GPU, 8x8x8 1-byte bricks in a 3D atlas, brick-map clipmap (20 million cells instead of 200 trillion at 2.5 km), ray-marched; collision is a low-resolution marching-cubes mesh built on CPU threads and fed to Jolt in chunks | None published | Video transcript (local, `research/video/`) [V]; [80.lv, 8 Jan 2026](https://80.lv/articles/custom-dynamic-sdf-based-game-engine) [S] |
| Claybook (Aaltonen, 2018) | World SDF volume modified every frame with "thousands of small cuts"; GPU clay and fluid sim | Physics 25% of the GPU on a base Xbox One at a locked 60 fps; batching cuts raised performance 50%; fluid SDF grid cut from 256x256x128 to 192x192x96 for a 2.37x saving; fluid SDF generation 5 ms | [Author's thread](https://threadreaderapp.com/thread/1076765876148490240.html) [V]; world SDF "586MB" [S, [deck](https://speakerdeck.com/trishume/signed-distance-fields)] |
| Dreams (Media Molecule, 2015 talk) | Edit lists evaluated into bricks; shipped renderer moved to point splats | Not reachable: the slide host fails DNS | [Talk page](https://www.mediamolecule.com/blog/article/siggraph_2015) [V, no numbers]; reasons [S] |
| Söderlund, Evans, Akenine-Möller (JCGT 2022) | Sparse 8^3 brick set, DDA plus analytic cubic per voxel | 4-25 MB per scene; 18-35 ms path tracing on an RTX 3090; hardware-RT voxel sets faster but unavailable in WebGPU | `01-description-links.md` section 5 [V] |
| UE5 mesh distance fields and Lumen | Per-mesh SDF volumes built offline (default cap 256 voxels a side), composited into camera-centered clipmaps; only newly visible or changed regions update; Lumen traces mesh fields for the first 2 m, then the global field | No memory or ms figures on Epic's pages | [Mesh distance fields](https://dev.epicgames.com/documentation/en-us/unreal-engine/mesh-distance-fields-in-unreal-engine), [Lumen technical details](https://dev.epicgames.com/documentation/en-us/unreal-engine/lumen-technical-details-in-unreal-engine) [V] |
| AMD FidelityFX Brixelizer | Sparse SDF built in compute from triangles; R8 3D atlas; per-cascade AABB tree and brick map; a per-bake brick budget; static instances persist, dynamic ones last one frame; 64^3 voxels per cascade | Charts only, RX 7900 XTX | [Introduction](https://gpuopen.com/learn/introducing-amd-fidelityfx-brixelizer/), [manual](https://gpuopen.com/manuals/fidelityfx_sdk/techniques/brixelizer/) [V]; SDK is MIT ([repo](https://github.com/GPUOpen-LibrariesAndSDKs/FidelityFX-SDK)) [V] |
| Godot SDFGI and its successor | SDF cascades for lighting | Docs give no numbers; the HDDAGI rewrite claims 2.4 ms down to 0.9 ms on a GTX 1650 | [Docs](https://docs.godotengine.org/en/stable/tutorials/3d/global_illumination/using_sdfgi.html) [V]; [HDDAGI](https://gamefromscratch.com/godot-new-global-illumination-system-hddagi/) [S] |
| Avoyd | Voxel editor, up to 256k voxels a side, CPU and GPU path tracing | No structure or timings published | [avoyd.com](https://avoyd.com/) [V] |
| WebGPU | No sparse-brick SDF engine found in three sweeps (`01`, `03`, this note). A WebGPU SDF editor by Reinder Nijhoff with GPU marching cubes and surface nets is reported (Jan 2026), repository not found; the `mesh-gpu` Rust crate has a WGSL surface-nets pass (vertices only, release yanked) | No published GPU meshing throughput | [Cinevva guide](https://app.cinevva.com/guides/terrain-sculpting-brushes) [S]; [mesh-gpu](https://docs.rs/mesh-gpu/0.2.0/src/mesh_gpu/surface_nets.rs.html) [V] |

What carries over: engines that ship a large SDF cache it in sparse bricks with a per-update budget (Turitzin,
Brixelizer, UE5); engines that render triangles use the SDF beside the raster world, for lighting (UE5, Godot,
Brixelizer); and Turitzin, who ray-marches everything, still builds a mesh for physics. Nobody publishes a browser
number, so section 3 measures one.

## 3. Benchmark

`.scratch/sdf-bench/` (gitignored) holds a standalone raw-WebGPU page, no dependencies. The scene is an ordered
edit list of seven shapes and six smooth blends: a drift 32 m long with a cornice lip overhanging its lee side, a
scoop carved under the lip, a crash crater on top, and a whale 12 m across with a tunnel 2.7 m wide through it, all
smooth-blended into a flat ground. The pipeline is the one `PLAN.md` describes:

1. **Classify** (compute): one thread per brick-map cell evaluates the edit list at the cell center and allocates
   a brick when the surface is within a conservative band and the cell is near a feature.
2. **Bake** (compute): one workgroup per brick writes 8x8x8 samples as 1-byte snorm distances (7 cells per brick
   plus a shared border, the NVIDIA paper's layout), then a buffer-to-texture copy fills an r8snorm 3D atlas.
3. **Ray march** (full-screen fragment pass): DDA over the brick map, sphere tracing inside occupied bricks with
   hardware trilinear filtering, normals from six atlas taps, flat analytic ground behind it.
4. **Surface nets** (two compute passes): one vertex per surface-crossing cell, then one quad per crossing edge,
   looking up neighbor bricks through the brick map; drawn with vertex pulling and `drawIndirect`.

Hardware: RTX 5070 Ti (WebGPU reports `nvidia blackwell`), Windows 11, Chrome 156 in the Claude desktop browser
pane. GPU times come from timestamp queries around 20 back-to-back passes, median of 5 runs. Three runs at 5 cm and
one each at 4 and 10 cm; the ranges below span the runs [M].

| Voxel | Bricks | Triangles | Atlas | Classify | Bake all | Surface nets all |
|---|---|---|---|---|---|---|
| 10 cm | 4,843 | 185 k | 2.5 MB | 0.003 ms | 0.03 ms | 0.06 ms |
| 5 cm | 16,339 | 687 k | 8.4 MB | 0.003 ms | 0.09 ms | 0.28-0.30 ms |
| 4 cm | 24,422 | 1.06 M | 12.5 MB | 0.010 ms | 0.23 ms | 1.14 ms |

Re-baking 64 bricks, the size of a local edit such as a crater or a collapsing lip, costs 0.003 ms, and re-meshing
them 0.016-0.020 ms [M]. That is dispatch overhead; the work itself does not register.

Drawing, rider view (features fill about half the screen) and overview:

| Resolution | Ray march, rider | Ray march, overview | Mesh draw (5 cm) |
|---|---|---|---|
| 1920x1080 | 0.42-0.88 ms | 0.20 ms | 0.08-0.09 ms |
| 2560x1440 | 1.16-1.22 ms | 0.32-0.88 ms | 0.08-0.12 ms |
| 5120x1440 | 1.65-1.90 ms | 1.00-1.03 ms | 0.09-0.26 ms |

The step heatmap shows where the ray march spends its time: on silhouettes, where rays graze many bricks before
missing. The ray-march figures leave out what the game would add: writing depth, a second march for each shadow
cascade, and motion vectors for TAA. The mesh gets all three by drawing again with the depth and prepass shaders.

CPU, in the same page [M]:

- One evaluation of the seven-shape edit list in JavaScript: 360-575 ns.
- Height under a point plus a normal (sphere trace down, about 5 steps, then a 4-tap tetrahedron normal):
  1.9-4.1 µs.
- Baking 64 bricks on the CPU for a CPU brick mirror: 8.8-28 ms. Sampling a CPU brick trilinearly: 44-144 ns.
- GPU readback (tiny compute probe, copy, `mapAsync`): median 3.0-3.8 ms and p90 7.7-11.8 ms when idle; median
  3.8-8.2 ms and p90 13.3-15.9 ms behind three 5120x1440 ray-march frames.

**Memory.** At 5 cm the atlas is 8.4 MB and the brick map 1.0 MB, about 9.4 MB for a 40 x 34 m feature region
[M]. The non-indexed mesh at 16 bytes a vertex is 33 MB; indexed, it would be about a third of that [U]. The
meshing scratch (one slot per cell) is 90 MB in the benchmark, and a fixed-size scratch reused per feature removes
it [U].

**Caveats.** Runs at the same settings differed by up to 2x, so read the numbers as order of magnitude. The pane
was hidden, the page ran as a background tab, and the game's dev tab was open in the same browser; GPU clock
ramp-up and timer throttling are the likely causes [U]. Timer throttling affects the readback figures most. No
laptop or phone was measured; a typical integrated GPU has about a tenth to a twentieth of this card's compute, so
the 1080p ray march would land near 5-15 ms there and the mesh draw under 2 ms [U].

## 4. Which features need true 3D

Ranked by what the player gets out of it.

| Feature | Needs an overhang? | Best representation | Payoff |
|---|---|---|---|
| Tunnel through a snow-gun whale | Yes | SDF, meshed | High: seen head-on from 100 m, a line choice, a ride-through moment |
| Cornice on a ridge drift that breaks under you | Yes, and it changes | SDF, meshed; the collapse is an edit | High-medium: a launch with risk; a static cornice alone could be a placed mesh |
| Drifthound bursting through a wall or cornice | Only when it bursts through something | SDF edit plus spray, piggybacking on the two above | Medium |
| Snow caves and igloos | Yes, static | Placed mesh unless they are destructible | Medium |
| Snow-gun whales | No | Base heightfield (being built now) | High, without the SDF |
| Player-built kickers | No | Analytic shapes with a CPU twin, as `park.js` does; persistence is the hard part | Medium, without the SDF |
| Halfpipe lips | No | The analytic profile and `pipeRide.js` already; an overhung lip would break its unrolled-wall model | Low |
| Crash craters | No | The deformation window already | Low |
| Wake and spray lips freezing into overhangs | Barely | The swept wake mesh already | Low: gone behind the rider in under 2 s |

## 5. Collision

Three ways to give the CPU controller the SDF:

1. **Evaluate the edit list on the CPU** (the `park.js` pattern). 2-4 µs a height-and-normal query [M]; three
   queries a frame for the rider and a dozen for NPCs cost well under 0.1 ms, and a per-feature AABB test skips it
   everywhere else. Zero latency, exact, deterministic, so multiplayer stays reproducible. The GPU mesh comes from
   1-byte trilinear samples, so it can sit up to about half a voxel off the exact surface at sharp creases and far
   less on smooth snow [U]. At 5 cm that is up to 2.5 cm, the scale `heightfield.js` says makes a rider visibly
   float or sink, so the board should ride the exact CPU surface and the mesh should use 5 cm voxels or finer
   where the board touches it.
2. **A CPU brick mirror.** 8.8-28 ms to bake 64 bricks in JavaScript [M], so it needs a worker and only pays off
   if the edits stop being analytic (for example, accumulated carve stamps). Not needed now.
3. **GPU readback.** Median 3-4 ms and p90 up to 16 ms [M]: one frame late typically, two at the tail. Fine for
   reading a mesh's triangle count after a rebuild; wrong for per-frame ground contact.

Option 1 wins. The work is in the controller, not the evaluator: `heightAt(x, z, yHint)` returning the surface
below the rider's hips rather than the top of the column, a ceiling query inside tunnels, and the chase camera
pulled in so it does not clip through a tunnel wall (a sphere trace from rider to camera with the same evaluator).
Most of the 70 `heightAt` callers want the top surface and can stay as they are; the controller, `pipeRide.js`,
the rider's footfalls (`figure.js`) and the Drifthound need the height hint.

## 6. Recommendation

**Build a slim M4 now that the snow guns are in, with one feature: a snow-gun whale you can ride through.** Hold
the rest of the original M4.

The benchmark answers M4's cost question: baking and meshing are near free on this card, and meshed features
draw in a fraction of a millisecond. What made M4 a 10 h / 35 h estimate (clipmap LOD, a GPU AABB tree, a ray
marcher, a collision mesh) serves a whole-world SDF, and section 4 shows the game needs a few local features.

**Design.**

- `terrain/sdfFeatures.js`: each feature is an AABB, a short edit list (under 20 edits, linear, no tree), and a
  ground term sampled from the baked heightfield so the feature blends into the terrain. Classify, bake and surface
  nets run as Babylon `ComputeShader`s into storage buffers, meshing straight from the bake buffer, so no 3D
  texture and no ray marcher. Rebuild only when a feature enters range or changes; read the vertex count back
  once per rebuild, or use `drawIndirect` if Babylon's WebGPU engine exposes it for a `ShaderMaterial` (its
  render-pass code references `drawIndirect` [V, grep of `@babylonjs/core` 9.40]; usage unverified).
- Shaders: a feature mesh with vertex pulling, plus depth and prepass variants modeled on `wake*.wgsl`, including
  `lib/shading.wgsl` so it matches the snow. At the rim, drop quads within about 1 cm of the ground so the clipmap
  draws there instead of z-fighting.
- Placement: a share of the snow-gun whales get a tunnel. Those whales come out of the heightfield bake and the SDF
  supplies them, blended to the ground, so the main session's `snowGuns.js` needs a "tunnel" flag.
- Collision: the CPU twin of each edit list, as in section 5.
- Voxel size: 5 cm near the rider, 10 cm for features farther than about 150 m (a second bake, not a clipmap).

**Next, if the tunnel lands well:** cornices on ridge drifts that collapse when you land on them. The collapse is a
subtraction edit plus particles, re-baking about 64 bricks (0.02 ms measured).

**Risks.**

| Risk | How we handle it |
|---|---|
| Babylon compute and storage-buffer interop: 3D storage textures were unverified in `03` | The design uses buffers only |
| Rider carves do not show on the feature, since the deformation window draws on the clipmap only | Accept in v1; later, displace upward-facing feature vertices by the deformation depth |
| Camera inside a tunnel | Sphere-trace the camera boom against the same edit list |
| CPU and GPU surfaces disagree | The CPU twin is a few primitives and blends, so f64 and f32 agree to well under a millimeter [U], unlike the noise terrain `heightfield.js` reads back for that reason; the remaining gap is quantization, kept small with 5 cm voxels near the rider |
| Mesh memory | Index the mesh and reuse one meshing scratch |
| Integrated GPUs | Unmeasured; meshing makes the draw cost scale with triangles, not pixels, which is the safer side |
| Snow-gun code is changing in the main session | Start after it settles; agree the whale data shape first |

**Estimate** (time-estimation skill, our working time). The tunnel feature, done means rendered with snow shading
and shadows, a rider passes through with the camera inside, checked in rendered screenshots, and documented: P50 4 h,
P90 12 h, about 250-400 tool calls. Machine time is small: Vite reloads in seconds and ten or so rendered checks.
Waits on the owner: one ride-through playtest and a call on how many whales get tunnels. The tail is Babylon
interop for vertex pulling and the controller's single-height assumptions. The cornice collapse adds P50 2 h,
P90 6 h. The full original M4 is still 10 h / 35 h and is not recommended.

## Adopted and rejected

Adopted:

- **8x8x8 one-byte bricks with a shared border and a brick map** (Turitzin; JCGT 2022): 9.4 MB for the test scene.
- **GPU surface nets, then rasterize** (`PLAN.md`'s choice, now measured): the mesh joins shadows and TAA through
  the existing shader variants.
- **CPU evaluation of the edit list for collision** (the `park.js` pattern).
- **A per-update brick budget** (Brixelizer's `maxBricksPerBake`): cheap insurance once there are many features.

Rejected:

- **Ray-marching features in the frame.** 1.0-1.9 ms at 5120x1440 before shadows and depth, against under 0.3 ms
  for the mesh. Turitzin's whole world changes every frame; ours changes in a few places.
- **Clipmap LOD and a GPU AABB tree.** They solve a 2.5 km SDF world. Our features are tens of meters across with
  under 20 edits each.
- **GPU readback for ground contact and a CPU brick mirror** (section 5).
- **Jolt and a marching-cubes collision mesh** (Turitzin's route). The rider is a custom kinematic controller
  that wants heights and normals; analytic queries are cheaper and exact.
- **SDF for halfpipes, kickers, craters and wake lips.** No overhang, and they already work (section 4).

## Gaps

- No primary numbers for Claybook's world SDF, Dreams' brick renderer (slides unreachable), UE5's global distance
  field memory, or Brixelizer's timings. Turitzin has published no figures since the January video.
- No published GPU surface-nets throughput to compare against; ours is the only number.
- The benchmark ran once at 4 cm and 10 cm, in a background tab, with up to 2x run-to-run variance. Rerun it
  foregrounded before quoting a figure tighter than an order of magnitude.
- Laptops, phones, Safari and Firefox are unmeasured. The page needs WebGPU and `timestamp-query` for GPU
  times; without timestamps it falls back to wall time.

To rerun it: `python -m http.server 5291` in `.scratch/sdf-bench/`, open `http://localhost:5291/?v=0.05` in
Chrome (`?v=` is the voxel size in meters) and press "Run benchmark"; the numbers land in `window.benchResults`.
