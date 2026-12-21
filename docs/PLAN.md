# Corduroy: high-level plan

Working title. Draft 1, 2026-12-20. Status: for discussion; nothing is built yet.

**Summary.** We can build this in the browser on WebGPU. The recommended design keeps snow as a 2.5D
snowpack (a depth-and-state field on top of the ground) for the carving, because every shipped game with
deformable snow does that and an open-source WebGPU demo already runs it in 3.2 ms. We use Mike Turitzin's
SDF technique for the snow that is truly 3D: cornices, overhanging wake lips, tunnels, kickers that players
build. Saving tracks across sessions is new ground: none of the games we researched does it, so it becomes
the hook of the game.

The first milestone, at your call, is a local fork of SNOWFLOW where the walker becomes a rider on a
snowboard that can jump (about 2 hours of Claude's working time, P90 6 h). The one after it answers the riskiest question:
ride, reload the page, and the tracks are still there.

## What the video shows

Mike Turitzin, "I'm making a game engine based on dynamic signed distance fields (SDFs)", January 2026,
19 minutes, 627k views. Our transcript and frames of it stay on the working machine (`research/video/`,
untracked): they are the video author's material, so they are not in the public repository.

His pipeline, in the order he explains it:

1. **The scene is an ordered list of SDF edits** (a term from Media Molecule's Dreams): a shape with a
   transform, applied by union, subtraction or intersection, sharp or smooth.
2. **Distances are cached on a grid.** Evaluating the full edit list per pixel per ray step is too slow, so
   he evaluates it once per grid point and reads it back with one trilinear texture fetch. Corners wobble
   when the grid is coarse; finer grids fix it.
3. **The cache is sparse.** Only cells that contain the surface are stored, in 8x8x8 bricks of 1-byte
   distances. Bricks live in a 3D texture atlas; a dense "brick map" grid holds pointers to them.
4. **LOD uses geometry clipmaps.** Nested brick maps centered on the player, each twice the size of the
   last. At a 2.5 km draw distance this needs 20 million brick-map cells instead of 200 trillion.
5. **Updates are incremental.** Edits live in an AABB tree shared by CPU and GPU. Changing an edit
   regenerates only the bricks it touches (frame `p850`: a sphere rolling through terrain re-bakes only the
   purple bricks along its path).
6. **Rendering ray-marches the bricks, not a mesh.** A mesh is cheaper to draw but slower to regenerate;
   he optimizes for regeneration.
7. **Physics is Jolt**, fed a coarse marching-cubes collision mesh built on CPU threads in chunks.
8. **Terrain is an SDF too**, built from octaves of noise following Inigo Quilez's fbm SDF article.

His engine is native and closed. The description links (Quilez, the 2022 NVIDIA paper on ray tracing SDF
grids, Valve's 2007 distance-field paper, the geometry clipmaps paper, Jolt) are summarized with numbers in
`research/01-description-links.md`. The two findings that change our design: Quilez's per-octave noise
terrain breaks the distance bound unless each octave is blended with smooth max and min, and the NVIDIA
paper finds 8x8x8 sparse bricks the most memory-efficient layout, with the fastest traversal relying on
hardware ray tracing that WebGPU does not have.

## The game

**Which game is most loved.** SSX 3 (2003) scores highest with critics (Metacritic 93 on PS2); SSX Tricky
(2001) has the stronger fan signal (Metacritic 92, user score 8.8). 1080° Snowboarding is the nostalgia
pick. No official remake exists as of December 2026; EA owns SSX. Details: `research/04-beloved-game.md`.

**What we build.** An original game in that genre, not a remake. SSX's names, characters, mountains,
trick names and music stay out. Its design pillars are fair game, and we keep them:

- a trick meter that pays out boost and unlocks bigger signature tricks;
- race and freestyle events on one connected mountain, with shortcuts and several lines down;
- rivals on the course with you;
- big presentation: soundtrack, announcer energy, camera.

The common complaint about SSX is hard controls, so the board should be easy to start and deep to master.

**Our hook: the mountain remembers.** Every run leaves its carve, spray, landing craters and crash holes,
and they are still there on the next run and the next session. That changes play:

- your own fastest line packs down and gets faster each run, while fresh powder is floaty but slow;
- old ruts can catch an edge;
- a storm refills the mountain with fresh powder, and an overnight groomer lays corduroy stripes (hence the
  working title);
- in the park, players stack snow to build their own kickers, and those persist too.

## The core decision: how snow is represented

| | A. Heightfield snowpack | B. Full SDF world (Turitzin) | C. Hybrid (recommended) |
|---|---|---|---|
| Carved trench, berms, craters | Yes | Yes | Yes, in the snowpack |
| Overhangs, tunnels, curling lips | No | Yes | Yes, in the SDF layer |
| Proven in a browser | Yes: SNOWFLOW, 3.2 ms at 1440p on an RTX 5070 Ti | No WebGPU prior art found | Snowpack half is proven |
| Memory per m² at 4 cm detail | about 2.5 KB | about 10 KB (surface crosses about 2 bricks per column) | 2.5 KB, plus SDF only where features are |
| Collision | Sample height on CPU | Needs a mesh or a CPU SDF sampler | Height samples plus exact analytic SDF from the edit tree |
| Render cost | Rasterized clipmap, cheap | Ray march through bricks, unmeasured in browser | Cheap, plus features meshed when they change |

Storage for persistence, at 4 cm detail and 4 bytes per texel (depth, displaced mass, compression, ice):

- one run carves a line about 1.5 m wide; over 3 km that is 4,500 m², about 11 MB raw, a few MB after
  deflate;
- a fully tracked-out slope 3 km by 60 m is about 450 MB raw at worst. That is the ceiling, and storms reset
  it.

**Why C.** Snow on a mountain is a surface that almost never overhangs, so a full 3D distance field spends
4x the memory and an unmeasured ray-march cost on shapes a heightfield already draws. Where snow does go
3D, the SDF layer handles it with Turitzin's own machinery (edit list, AABB tree, sparse bricks), scoped to
small regions. For those features we mesh the bricks with GPU surface nets when they change and rasterize
the mesh, so shadows, TAA and the rest of the frame need no second renderer. Turitzin rejected meshing
because his whole world changes constantly; ours changes in a few places.

**What would change this.** Milestone M3 includes a brick ray-march benchmark. If it costs only a few
milliseconds on your GPU and stays playable on a laptop iGPU, we can promote the whole snowpack to SDF later
without changing the game.

Shipped-game evidence (Batman: Arkham Origins, Rise of the Tomb Raider, MudRunner, Claybook, Shredders) and
the snow-physics literature are in `research/02-snow-and-riding.md`. Real snow simulation (Disney's MPM) runs
100-300k particles in a browser, enough for a few meters of spray, so we use it at most for local powder
bursts.

## Architecture

```
            ┌──────────────── frame ────────────────┐
 input ──►  rider controller ──► brushes ──► snowpack sim (GPU, near rider)
              │   ▲                              │
              │   └── height samples (CPU mirror, 1-2 frames late)
              ▼                                  ▼
          SDF feature layer  ◄── edits ──  persistence (OPFS tiles)
              │ surface nets on change           ▲
              ▼                                  │ dirty tiles, every few s
          render: ground clipmap + snowpack displacement + feature meshes
                  + rider, spray, sky, shadows, post
```

1. **Ground.** A static heightfield per mountain, generated from noise with ridges and authored track
   features, plus rock as SDF edits where cliffs overhang.
2. **Snowpack.** A world-scale sparse grid of 16 m tiles, about 4 cm per texel near the course and
   coarser elsewhere. Channels: depression depth, displaced mass (berms), compression, ice. Near the rider a
   GPU pass splats brushes, relaxes berms into trenches, and drifts snow downwind (SNOWFLOW's model).
   Tiles out of range freeze.
3. **SDF feature layer.** Turitzin's design at small scale: an ordered edit list, an AABB tree, 8x8x8
   1-byte bricks in a 3D atlas, regenerated incrementally. Feature edits are cornices, wake lips that
   freeze into overhangs, tunnels, landing pits, player-built kickers.
4. **Rider.** A custom board controller (see "Riding model"). Collision reads the snowpack from a CPU mirror of
   nearby tiles and evaluates the feature SDF exactly on CPU through the same edit tree.
5. **Render.** SNOWFLOW's pipeline as the base: one-draw geometry clipmap displaced in the vertex shader,
   snow BRDF with subsurface and glints, cascaded PCSS shadows, TAA, bloom.
6. **Persistence.** Dirty snowpack tiles and the feature edit list are written to the Origin Private File
   System, deflate-compressed, every few seconds and at run end. Run inputs are logged too, so ghosts and
   replays cost little.

## Riding model

Arcade first, informed by physics. Steep's team started from a full simulation and dialed realism down for
fun; we start from the geometry and tune up.

- **Carve.** The board's sidecut (about 7 m) sets turn radius from edge angle: r ≈ R_sidecut · cos(edge
  angle). Grip depends on edge angle, speed and the snow's compression channel.
- **Skid.** When the turn asks for more grip than the snow gives, the board blends into a sideways skid
  that scrapes wide and throws spray.
- **Powder.** Sink depth comes from load over board area against snow density; speed adds planing lift.
  Slow in deep powder means sinking.
- **Brushes write the snow.** A carve cuts a narrow deep groove with a berm on the outside of the turn; a
  skid scrapes a wide shallow fan; a landing leaves a crater; a crash leaves a body print.
- **Tricks.** Grabs, spins and flips feed the meter; a full meter unlocks boost and a signature trick. The
  trick set is ours, not SSX's.

References (ideal-carving equation, Komissarov's carving papers, Yoshida 2018 sidecut tests) are in
`research/02-snow-and-riding.md`.

## Tech stack

| Choice | Pick | Why |
|---|---|---|
| GPU API | WebGPU only | Compute shaders and storage textures are required; WebGL2 has neither. Ships in Chrome/Edge 113+, Safari 26, Firefox 141+ on Windows. |
| Language | TypeScript + hand-written WGSL, Vite | Shader and code hot reload in seconds keeps the edit-and-look loop tight. |
| Host engine | Babylon.js 9.40.0 | SNOWFLOW (MIT) already runs custom WGSL terrain, deformation, cascades and post on it. We start from its code. |
| Board physics | Custom controller | General physics engines handle neither snowpack sampling nor carving. |
| Props, ragdoll | Later: Rapier 0.21 or JoltPhysics.js 1.1.2 | Only if needed; JoltPhysics.js multithreading needs cross-origin isolation headers. |
| Persistence | OPFS + CompressionStream (deflate) | Large quotas; call `navigator.storage.persist()`. Safari evicts script-written data after 7 days without a visit. |
| Input | Gamepad API, keyboard, pointer lock | Gamepad first; the genre lives on a controller. |
| Hosting | A mattkelly.io subdomain on quartz, like pixelsim | Only when you say so. |

No security advisories are published for Babylon.js 9.40.0, three.js r187 or JoltPhysics.js 1.1.2 (GitHub,
checked 2026-12-20).

**Rejected, with reasons:**

- three.js r187 + TSL (used in `fields`): good, but SNOWFLOW's solved problems are in Babylon, and porting
  them costs more than learning Babylon.
- Rust + Bevy to wasm: glyphcell hit Safari shader failures and broken web touch input; the compile loop is
  slower than Vite's.
- Godot web: the official export has no WebGPU. Unity 6 web: no read-write RGBA8 or half-float storage
  textures, which the snowpack needs.
- MPM snow for the world, and Turitzin's full-world SDF as the starting point: reasons under "The core decision".

**Prior art we lean on:** SNOWFLOW (github.com/Noniv/snowflow_demo, MIT, July 2026, 637 stars) has the
clipmap terrain, an 80 m toroidal deformation window, snow shading, a procedural rider with cloth, and a
"snow-surf" carve with a swept-mesh wake and spray. It loads and renders on this PC. It does not save
anything, and its window decays (about 71% of trail depth survives a minute), so world-scale persistence is
the part we add. No WebGPU sparse-brick SDF engine turned up; that layer we write.

## Feasibility and risks

Feasible. The snow look and per-frame cost are proven in a browser on your hardware. Persistence is
straightforward engineering (tiles, compression, OPFS). The SDF layer is a scaled-down copy of a design
that is fully described.

| Risk | How we handle it |
|---|---|
| Brick ray-marching too slow in a browser | We mesh features instead of ray-marching them; M3 benchmarks the ray march before we depend on it. |
| Carve feel takes many tuning rounds | Live sliders for every constant; playtests with you early (M1). |
| Feature gaps outside Chrome (subgroups, f16, texture tiers) | Chrome is the reference; Safari 26 checked via Playwright WebKit on hopper, as glyphcell did. |
| GPU-to-CPU readback latency for collision | Rider samples a CPU mirror 1-2 frames old; its own carve does not support it that same frame anyway. |
| Saved tracks lost on Safari | `storage.persist()`, and an export-to-file button. |
| Phones and integrated GPUs | Unknown until measured; the tile resolution and SDF budget are the knobs. |

## Milestones and effort

**Owner direction, 2026-12-20.** Keep SNOWFLOW's look and flow. Strip the spells; keep only jump and double
jump. Put the character on a snowboard on a constant downhill with no world boundaries: the world is
generated (or persisted) ahead of you as you ride. Electronic music comes in later. An endless world still
supports persistence: the slope is generated from a seed, so a saved tile keyed by world position lands on
the same snow next time.

Estimated in Claude's working time (P50 / P90), excluding your playtests. Vite rebuilds take seconds, so
machine time is small.

| | Milestone | Done means | P50 | P90 |
|---|---|---|---|---|
| M0 | Endless downhill with board and jumps (your brief, 2026-12-20) | SNOWFLOW forked locally; spells removed; the rider stands on a snowboard; the slope runs downhill forever with no world edge, generated ahead of you; carving cuts the snow; jump and double jump are the only "magic" | 3 h | 9 h |
| M1 | Harness + persistence spike | GPU timing readout, fixed test cameras; ride, reload, tracks still there | 3 h | 9 h |
| M2 | Board feel | Carve/skid/powder model, gamepad, chase camera, carve, skid and landing brushes; you ride and judge it | 6 h | 18 h |
| M3 | Whole-slope snowpack | Sparse tiles over a full run, streaming, saved per tile, storm refill, groomer stripes | 6 h | 20 h |
| M4 | SDF feature layer | Edit list, AABB tree, bricks, surface nets, exact collision; cornices, wake lips, tunnels, kickers; ray-march benchmark | 10 h | 35 h |
| M5 | First mountain | Generated peak with 2-3 lines down, jumps, rails, start and finish | 8 h | 25 h |
| M6 | Game layer | Tricks, meter and boost, signature tricks, race and freestyle events, rivals, HUD, audio | 15 h | 45 h |
| M7 | Performance pass and ship | Laptop and phone measurements, Safari check, deploy (with your OK) | 5 h | 15 h |

The vertical slice (M0-M3: ride a real slope, carve, jump, come back tomorrow, tracks still there) is about
17 h P50, 53 h P90. The whole plan is about 55 h P50, 173 h P90. The P90 tail is M4 (novel engine work) and
the feel tuning loops in M2 and M6. Waits on you: a ride test after M0, 2-3 feel playtests in M2, more in M6,
and the answers below.

## Open questions

1. **Target hardware.** Your desktop only (RTX 5070 Ti, 32:9), or laptops and phones too? This sets the
   snowpack resolution and whether full-SDF snow is ever affordable.
2. **Whose tracks persist.** Per player on their own device, or one shared mountain where everyone's tracks
   build up? Shared needs a small server and authoritative stamp logs.
3. **Content.** All generated from code (like SNOWFLOW and `fields`), or hand-shaped courses on generated
   mountains?
4. **Rider.** SNOWFLOW's procedural rider (no rig files), or CC0 character assets?

## Sources

All claims above carry URLs in the research notes:

- `research/01-description-links.md`: the video's description links, Dreams, Jolt.
- `research/02-snow-and-riding.md`: snow in shipped games, rendering, MPM, carving physics, persistence.
- `research/03-browser-stack.md`: WebGPU availability and limits, engines, physics, OPFS, input.
- `research/04-beloved-game.md`: scores, rankings, design pillars, IP status.
- `research/video/` (local only, untracked): transcript, 28 frames and a contact sheet.
