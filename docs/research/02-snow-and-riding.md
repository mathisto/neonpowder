# Snow deformation, snow rendering and snowboard riding physics: prior art

Compiled 2026-12-20. Tags: [V] read in the source this session, [S] from a search snippet or secondary write-up only, [U] unverified or inferred.
Several primary sources (GPU Pro 7 chapter, SIGGRAPH 2015 TR PDF, RDR2, Guerrilla, Shredders) were not readable or do not exist publicly. Gaps are listed in section 9.

## 1. Shipped games

| Game | Representation | Persistence / recovery | Source |
|---|---|---|---|
| Assassin's Creed III | Render-to-vertex-buffer tessellation trick on last-gen consoles. No trail-edge elevation, no fill-in over time. [V, as characterized by the TR talk] | none | https://www.slideshare.net/EidosMontreal/labs-siggraph15trxno-videos (slides 94-97) |
| Batman: Arkham Origins (GDC 2014, Barre-Brisebois) | Per-surface heightmap render target. Ankle-high orthographic frustum under the surface looks up at snow-affecting actors. Clear to black, draw actors white, 4-tap bilinear Poisson blur, accumulate into a ping-pong texture. DX11 path adds tessellation (normal-map displacement) and a 2-channel min-height plus projected-displacement capture that allows snow banks. Flat rectangular surfaces only. | Accumulates additively. A small amount is subtracted per frame so snow refills. Rate not given. | https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins , https://www.gdcvault.com/play/1020177/Deformable-Snow-Rendering-in-Batman |
| Rise of the Tomb Raider (SIGGRAPH 2015 Labs; GPU Pro 7 ch. "Deferred Snow Deformation", Michels and Sikachev, pp. 3-16) | "Deferred deformation": the terrain mesh renders into a terrain heightmap, the snow mesh into a snow heightmap, and dynamic objects (feet) into a deformation heightmap. The snow pass samples the deformation map, clamps it, displaces its own vertices and reorients normals. Agnostic of the snow mesh, uses compute shaders. Handles slopes, forests, NPCs and animals. | Fills in during blizzards (motivation slide). Details of the fill model are not in the slides I could read. | https://www.slideshare.net/EidosMontreal/labs-siggraph15trxno-videos [V partial], https://history.siggraph.org/learning/labs-rd-rendering-techniques-in-rise-of-the-tomb-raider , https://www.taylorfrancis.com/books/9780429160035/chapters/10.1201/b21261-5 [S] |
| Spintires / MudRunner (Saber) | World split into 16 m x 16 m blocks. Block texture 1 is 25x25 (base terrain plus mud mask). Texture 2 is 128x128, allocated only for blocks that contain mud, with mud height relative to base in R, mud-offset in G/B and a blend factor in A. Flat 2D vertex grid displaced in the vertex shader. CPU physics uses a separate, coarser dataset and runs only in "active" blocks near the truck. | Persistence not stated in the source. | https://80.lv/articles/breakdown-mud-and-water-of-spintires/ [V] |
| SnowRunner (Swarm engine) | Reported as dynamic height maps on a high-resolution mesh plus a particle solver for mud and snow. Ruts persist until erosion or added weight recomputes them. No numbers. | Ruts persist. | https://foro3d.com/en/2026/mayo/swarm-engine-y-el-arte-de-deformar-terreno-en-snowrunner.html [S, weak secondary source] |
| Red Dead Redemption 2 | No official Rockstar talk found. Community reconstructions use an orthographic depth capture from below the terrain, a blur, and tessellated terrain. Forum speculation about decals, meshes and particles is [U]. | n/a | https://pappaniels.github.io/posts/2025/01/23/Snow-Deformation.html [V, a reimplementation, not RDR2 internals] |
| Horizon: Zero Dawn / Frozen Wilds | Guerrilla's own snow-deformation tech, introduced in the Frozen Wilds DLC and extended to the whole map in the Remaster. No technical talk found. | unknown | https://dsogaming.com/news/horizon-zero-dawn-pc-no-snow-deformation-ps4-aloy-hair-bug [S] |
| God of War (2018), Uncharted 4, Death Stranding (Decima) | No technical source found. An indie devlog says a level-wide deformation map with "brushes" at the feet is the common approach and names Death Stranding as an example, which is outside observation only. | unknown | https://drenindoku.itch.io/deep-snow-delivery/devlog/827353/update-043 [S] |
| Shredders (FoamPunch, 2022) | No technical write-up found. Reviews describe edge-carved grooves and corduroy groomer stripes with micro-shadows. One review says trails from earlier attempts remain when you reset a mission. | Trails survive a reset within a session [S] | https://gearjunkie.com/winter/snowboarding/virtual-snowboard-shredders-video-game (403 to my fetch, snippet only), https://windowscentral.com/shredders-xbox-review [S] |
| Steep, Riders Republic (Ubisoft Annecy, AnvilNext) | No deformation write-up found. An interview says Steep's physics started from a water simulation (snow as water in another state) and was then made less realistic to be fun. High g-forces trigger ragdoll. | unknown | https://whitelines.com/?p=137840 [S] |
| Alto's | Not researched; 2D, so not relevant to the deformation question. | | |
| Claybook (Aaltonen) | A real shipped SDF world. Fully deformable GPU SDF terrain and clay/fluid sim at 60 fps on consoles. This is the best precedent for the SDF idea. | Unknown | https://gdcvault.com/play/1025030/Advanced-Graphics-Techniques-Tutorial-GPU [S, talk not watched] |

The pattern across shipped games is a camera- or player-centered heightfield "deformation" texture, not a volumetric representation. Only Claybook is truly SDF.

### Open-source and demo reference points (closest to our plan)
- SNOWFLOW (WebGPU, Babylon.js, WGSL). The deformation state is two ping-ponged 2048^2 RGBA16F targets covering 80 m, about 3.9 cm per texel. Channels store depression depth, displaced mass, compression and ice. The window is toroidal, so it follows the player without copying. One pass per frame scrolls, relaxes and splats. Refill uses anisotropic diffusion, wind infill and slow exponential decay (about 71% of trail depth survives a minute). Terrain is an 8-ring geometry clipmap with about 8.5 cm inner spacing and about 870 m radius, baked into a 4096^2 heightfield. Measured on Chrome, Windows 11, RTX 5070 Ti at 1440p: 3.22 ms total GPU, 15-19 draw calls, about 353k triangles, about 350 MB VRAM. Self-reported. https://github.com/Noniv/snowflow_demo [V]
- Godot large-terrain snow system. The trail map is 1024^2 at 12.5 cm per texel, a 128 m tile that wraps over the world, with each texel recording its tile id. Dirty 256^2 chunks upload at most 30 times a second. Shaded trails reach about 40 m. Real 3D snow mesh rings run 0-10 m at 10 cm, 10-20 m at 20 cm and 20-30 m at 40 cm, stepping by 40 cm. Recovery is computed in the shader from a per-texel timestamp (fill-in over about 2 minutes, much faster in storms), so old texels never need updating. No saving to disk. https://80.lv/articles/creating-snow-deformation-system-for-large-terrains-in-godot [V]
- Batman memory budget: about 2 MB on consoles and 2-4 MB on PC, GPU cost under 1.0 ms on PS3/360, with a minimum of 512 or 1/4 of the surface size per axis. Low resolution was judged to look better. [V, Batman slides above]

## 2. Heightfield versus volumetric

- Everything shipped that I could verify is 2.5D. A heightfield fails at overhangs, tunnels, powder walls, cornices and deep side-wall cuts, where there is no single height per xy cell.
- The Batman and Tomb Raider talks both note that relief mapping or vertex displacement cannot match real tessellated geometry for depth, and that geometry under the snow can poke through when the snow is displaced. [V, Batman deck]
- Hybrid plan supported by prior art: a base terrain (mesh or heightfield) plus a "snow depth/deformation" texture on top, as in SNOWFLOW and the Godot system. Use SDF or 3D voxels only for features that need it (jump landings with pits, a few hand-authored cornices, rider crashes). This keeps the per-frame cost near SNOWFLOW's 3 ms rather than a full ray-marched volume. [U: this is our inference, not a shipped recipe]
- A real SDF has to be sparse. A 256^3 SDF at 8 bits is 16 MB dense, and about 100-500 KB per chunk after RLE or sparse storage (informal estimate). https://app.cinevva.com/guides/landscape-generation-browser [S, informal guide]
- Sparse brick plus clipmap precedent: the Rust "nightshade" engine uses 8^3 bricks, a clipmap that updates incrementally around the camera, and dirty-brick tracking. https://docs.rs/crate/nightshade/0.8.2/source/src/ecs/sdf/clipmap.rs [S]
- Aokana (SVDAG open-world voxels) is aimed at static content and explicitly less suited to frequently edited worlds. https://arxiv.org/html/2505.02017v1 [S]

## 3. Snow rendering

- Batman used a diffuse tinted by sky color at the transition between snow and flattened snow to fake subsurface scattering, lerped diffuse and specular, and blended normals with Reoriented Normal Mapping because normals cannot be lerped. [V] https://www.slideshare.net/colinbb/gdc2014-deformable-snow-rendering-in-batman-arkham-origins
- Sparkle and glints:
  - Wang and Bowles, "Practical real-time sparkle for snow" (EGSR/SRE 2016), a fast jittered-grid method: https://diglib.eg.org/bitstream/handle/10.2312/sre20161209/049-054.pdf [S]
  - Zirr and Kaplanyan 2016, multiscale procedural glints with an anti-aliased grid: https://research.nvidia.com/sites/default/files/pubs/2016-02_Real-time-Rendering-of/ZirrKaplanyan_MultiscaleI3D2016.pdf [S]
  - Chermain et al. 2020 physically based glint BRDF, and a 2023 anisotropic-grid method (arXiv 2306.05051, "still costly" versus smooth PBR): https://arxiv.org/pdf/2306.05051 [S]
- Practical cheap snow shader recipe in UE5 write-up: base normal plus detail normal, Fresnel-based edge translucency, per-flake sparkle. https://80.lv/articles/setting-up-a-detailed-snow-shader-in-unreal-engine-5 [S]
- SNOWFLOW shading: multi-scale normals, wrapped diffuse, SSS term, GGX specular, 3 PCSS shadow cascades, compression and ice channels from the deformation buffer. [V] https://github.com/Noniv/snowflow_demo
- Track normal detail: all heightfield systems derive normals from the deformation buffer by central differences after a blur. The pappaniels write-up reports roughly a 50% shader-time cut using groupshared memory in the normal pass. [V] https://pappaniels.github.io/posts/2025/01/23/Snow-Deformation.html
- Compression darkening: SNOWFLOW stores compression in a channel and the Godot system uses a darker, bluer tint in trails. [V] (links above). Whether darkening is physically grounded was not researched [U].
- No dedicated snow-SSS or spray/powder-particle paper was found in this pass. [gap]

## 4. Snow physics in research

- Disney MPM: Stomakhin, Schroeder, Chai, Teran, Selle, "A Material Point Method for Snow Simulation", ACM TOG 32(4), 2013, an elasto-plastic hybrid Eulerian/Lagrangian model. Critical compression and stretch parameters control when snow yields. Larger values give chunkier snow, smaller values give powder (from the Disney patent). https://www.math.ucdavis.edu/~jteran/papers/SSCTS13.pdf , https://disneyanimation.com/publications/a-material-point-method-for-snow-simulation , https://patents.google.com/patent/US10019827 [S]
- Real-time GPU MPM: a 2021 ACM TOG paper reports a snow scenario of 1.33M particles and a fountain of 143K particles in real time on native GPU (arXiv 2111.00699). My fetch failed (file over 10 MB) so the numbers are [S]. https://arxiv.org/pdf/2111.00699.pdf
- Browser MPM demos: WebGPU MLS-MPM at about 100k particles on an iGPU and about 300k on mid-range GPUs (Codrops, secondary). https://tympanus.net/codrops/2025/02/26/webgpu-fluid-simulations-high-performance-real-time-rendering/ [S]. A WebGPU MPM project with 200k particles and snow, fluid and jelly materials: https://github.com/chetan-parthiban/WebGPUMPM [S]. A WebGPU snow accumulation project: https://github.com/Cryszzz/CIS-5650-WebGPU-SNOW [S].
- Feasibility judgement [U, our inference]: MPM particle counts of 100-300k cover a few meters of snow, not a run-length slope. A track tens to hundreds of meters long cannot be MPM. MPM is plausible only for a small active volume around the rider (spray, a local powder burst), not for persisted world state.
- Cheap approximation used by shipped systems: depth reduced by load, density or compression raised in the footprint, displaced mass pushed to a rim (Batman banks, Godot rims, SNOWFLOW "displaced mass" channel). [V]

## 5. Snowboard riding physics

- Ideal-carving equation (Jentschura and Fahrbach): closed-form relation among speed, slope angle and trajectory curvature radius, with snowboard sidecut radii of roughly 6-8 m at 150-160 cm chord. https://arxiv.org/abs/physics/0310086 [S]
- Komissarov, "Modelling of carving turns in alpine skiing" (arXiv 1812.02539) and "Balanced carving turns" (White Rose): pure carving is possible only on gentle slopes, critical slope about 8-20 degrees. https://www.arxiv.org/abs/1812.02539 , https://eprints.whiterose.ac.uk/168379/1/carving.pdf [S]
- Yoshida, Hojo, Kuratani 2018, DEM snow particles with a 6-DOF rigid board. Sidecut tested at straight, R15, R10 and R5 (1.5 m x 0.3 m, 3.3 kg board, 60 kg rider, 10 degree slope). Lateral force rises as sidecut radius drops, and R5 breaks into a skid turn at maximum attack angle. Edge angle is not analyzed. https://scitepress.org/PublishedPapers/2018/68964/pdf/index.html [V]
- Game practice, most defensible reading: an arcade model uses edge angle to set a turn radius from sidecut geometry (r ~ R_sidecut * cos(edge angle)), blends toward lateral skid friction as edge angle or slip angle exceeds a threshold, and uses a separate buoyancy term in deep powder. [U: the cos formula is the standard geometric sidecut relation from the physics literature but I did not find a game that publishes it.]
- Steep: water-sim-first, then realism reduced for fun; ragdoll above high g. [S] https://whitelines.com/?p=137840
- SSX (2012, EA Canada): previews say the physics reused code from the Fight Night Round 4 team and the world was built from NASA topography with an in-house "Mountain Man" tool and a Houdini-based content pipeline. No GDC talk found. https://gameinformer.com/games/ssx/b/xbox360/archive/2011/04/06/ea-carves-up-a-world-of-mountains-in-ssx.aspx , https://www.sidefx.com/community/electronic-arts-ssx/ [S]
- Shredders: developers reportedly based tricks and physics on real pro tricks; not a published model. https://kotaku.com/shredders-xbox-series-x-s-pc-snowboarding-game-pass-foa-1848733449 [S]

## 6. Persistence

- Prior art for persisted state in games: nearly all of the above are session-local rolling windows (Batman's heightmaps are reallocated by distance, Godot wraps a 128 m tile, SNOWFLOW scrolls a toroidal 80 m window). None of the verified sources saves state to disk across sessions. Shredders keeps trails across mission restarts only [S].
- Storage options for our case [U, design inference]:
  - Because every run follows the same course, persistence means a sparse tile store of deltas against the baseline snow depth. Tile keyed by (tile x, tile y), quantized depth (8 bits) plus compression (4-8 bits), RLE or zstd/deflate per tile. Untouched tiles cost zero.
  - A 2048^2 RGBA16F window is 32 MiB (computed: 2048*2048*8 bytes), so persist only dirty tiles, not the full window.
  - Persist as a time-stamped delta, like the Godot per-texel timestamp, so recovery is a pure function of age and snowfall and old state needs no stored updates.
  - Voxel-world precedent: RLE plus delta compression and serialized edit logs (https://www.github.com/jedjoud10/VoxelTerrainGenerator [S]).
- SDF edit-log alternative: store the brush stamps (position, orientation, radius, time) and replay them, which is tiny for carve tracks and avoids a dense field on disk. [U]

## 7. Decision-relevant takeaways
1. A heightfield-on-terrain deformation buffer is the shipped norm and fits 3 ms in WebGPU (SNOWFLOW measured). Start there.
2. Use an SDF or voxel layer only where a heightfield fails (overhangs, cornices, deep pits), and keep it sparse and local.
3. Persistence needs a delta tile store, not a bigger window. Nobody verified ships this, so it is genuine new work with a low technical risk.
4. MPM is good for local effects only, not world state.
5. Riding: a sidecut-geometry carve with slip-blended skid and a powder buoyancy term is the plan to prototype, validated against the Yoshida and Komissarov results.

## 8. Adopted and rejected (for the plan)
- Adopted: deformation heightmap with ping-pong accumulation (Batman, SNOWFLOW), toroidal or tiled windows, timestamp-based recovery (Godot), geometry clipmap terrain (SNOWFLOW), tessellation or clipmap vertex displacement near camera.
- Rejected for persistence: full MPM and dense full-volume SDF.
- Candidate only: sparse-brick SDF for features.

## 9. Gaps and caveats
- GPU Pro 7 chapter and the SIGGRAPH 2015 TR PDF text were unreadable (binary), and the slideshare deck is only partly summarized: resolution, area and ms numbers for Tomb Raider are not verified.
- RDR2, HZD, God of War 2018, Uncharted 4, Death Stranding, Steep, Riders Republic and Shredders have no verified technical sources. Do not state their methods as fact.
- Alto's was not researched.
- Disney MPM equations (the hardening law) were not read directly.
- SNOWFLOW numbers are self-reported by its author.
- No GDC talk on SSX 2012 technology found.
