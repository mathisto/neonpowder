# Aurora sky and snowfall for a fast camera

Status: research only, no game code changed. Date: 2026-12-21.
Verification key: [V] = confirmed in a source we fetched or searched this session; [M] = from memory of
well-known work, not re-checked here; [?] = unverified, test before trusting.

## Part 1: Aurora

### Physical description (what the shader should imitate)

- Green, 557.7 nm, atomic oxygen: the dominant color, peak near 110-115 km, thin sheet-like bottom edge
  that is sharp because atomic oxygen drops off fast below about 100 km [V: Wikipedia, Southampton camera study].
- Red, 630.0 nm, atomic oxygen: forms higher (roughly 200-300 km and up), is faint, and shows as a diffuse
  glow above the green or at the top of tall rays. The red state is quenched by collisions at low altitude
  [V: NASA, Wikipedia].
- Blue/violet, N2+ 427.8 nm: Wikipedia puts it at the lower edge of curtains in strong activity; the
  Southampton study finds blue peaks about 2 km above green on average. The sources disagree, so for art we
  use a pink/magenta-blue fringe at the very bottom edge (the look in most photos) and treat the physics as
  unsettled [V, conflict noted].
- Structure: a curtain is a sheet extended in altitude (vertical rays follow magnetic field lines, so they all
  converge toward one point on the sky, the magnetic zenith) and folded along a roughly east-west arc. Folds
  drift slowly (tens of seconds), rays flicker and sweep faster (about 0.1-3 s), and brightness pulses in
  patches [M].
- Bottom edge sharp and bright, top fading out smoothly over tens of km. This asymmetry is the most important
  single cue for "looks like an aurora" [V for sharp edge, M for the profile].

### Recommended technique

Raymarch a thin height band, nimitz style, in the sky fragment shader, and keep it analytic (no textures
needed, so no asset pipeline).

Prior art, in order of use:

1. nimitz, "Auroras" (Shadertoy XtGGRt, 2017) [V that it exists and is the common reference; the
   internal details below are from memory [M]]: marches about 50 steps along the view ray through a stack of
   horizontal planes (not a 3D volume). Each step samples a 2D "triangle noise" (sum of abs(fract(x)-0.5)
   triangle waves with a rotation per octave) at the plane hit position, and accumulates color weighted by
   that sample. Color shifts with step index, giving green low and violet/red high. A per-pixel jitter on the
   start offset hides banding, and the result is blended onto a star field with a horizon fade.
2. Godot and Unity ports of the same shader [V: a Godot port is on godotshaders.com "Aurora sky shader"]
   show it moves to a sky shader with little change, which is our case.
3. Wikipedia and NASA for color and altitude (above).

Why a plane stack and not full 3D noise: aurora is nearly a surface (a sheet) seen edge-on from below, and a
2D noise function pushed through a view-dependent plane position already gives the parallax of rays and folds.
Full 3D noise costs more and looks no better for this subject.

### How to get each visual feature

- Curtains: use a warped coordinate. Take the plane hit position p.xz, add a low-frequency displacement
  (sin of position along the arc plus slow time) so the curtain follows a long meandering arc, then take
  the noise value as `curtain = smoothstep(a, b, fbm_tri(p * 0.0X + warp))`. Squash the noise along one axis
  (anisotropic scaling) so structure is long along the arc and thin across it.
- Vertical rays: because we march planes at increasing altitude along a slanted ray, ray structure appears
  automatically when the noise depends only weakly on altitude. Make the noise phase barely shift per step
  (a small step-dependent offset) and the rays line up along the view direction near the magnetic zenith.
  Add a second, high-frequency noise multiplied in along the across-arc axis for fine ray striations.
- Altitude color ramp, per step t in [0,1] from bottom (about 100 km) to top (about 300 km):
  lower fringe magenta-blue (t < 0.08), main green (0.08-0.5, peak near 0.15), fading to red/violet at the top
  (> 0.55) with low weight. Intensity profile: sharp rise at the bottom, exponential decay upward, e.g.
  `w = smoothstep(0, 0.04, t) * exp(-t * 4)`. This one function sets the "aurora look".
- Folds: domain-warp the arc coordinate with two slow sine terms of different periods (about 40 s and 90 s).
  Do not warp with fast terms, which looks like water.
- Pulsing: multiply by a patch mask `0.5 + 0.5 * sin(noise_lowfreq * 6 + time * 0.4)` and a faster ray
  flicker `0.85 + 0.15 * triangle(rayCoord * 40 + time * 2)`. Keep the fast term to 15% depth or it reads as
  a strobe.
- Dominance of the lower edge: step weights decrease with altitude, so the first 8-10 steps carry most of
  the energy. That also lets us cut steps (below).

### Cost

- Reference version: about 40-50 steps, each step one fbm of about 3-5 triangle-noise octaves plus a few
  trig calls. Roughly 50 x (5 abs/fract + 1 rotation) in ALU terms, with no texture fetches. At full
  1080p that is real money for an integrated GPU, minor for a discrete one [M, order of magnitude, [?] for
  our target hardware; measure].
- Our budget guess: under 0.6 ms on a mid GPU at 1080p. Measure before keeping.

Cheapening, in order of payoff:

1. Render the aurora to a half- or quarter-resolution target and composite over the sky. The aurora is
   low-frequency and soft, so a bilinear upsample is invisible except at the star edges. Stars and the
   atmosphere stay full-res and the aurora is added (it is emissive, so additive blend is correct).
2. Skip pixels: early-out if view elevation is below the horizon fade, or if a cheap low-octave test says
   the curtain mask is below a threshold at the mid-altitude plane.
3. Cut steps to 16-24, and add per-pixel (blue-noise or interleaved-gradient) jitter of the start offset.
   Compensate by weighting the step sum by the step length so brightness stays constant.
4. Use 2-3 octaves for the march and add the fine ray striations once, after the loop, from the
   accumulated position (not per step).
5. Only run it when the sun is below about -6 degrees, and fade it in with twilight so it does not cost
   anything in daylight.

### Stability (no shimmer)

- Fixed-seed jitter dither shimmers when the camera moves. Use interleaved gradient noise or a blue-noise
  texture indexed by pixel only (not by frame) for an unmoving pattern, or by pixel plus frame for temporal
  accumulation, never random per frame without accumulation.
- Temporal blending: a half-res ping-pong target with `out = mix(prev_reprojected, current, 0.1)` with
  frame-varying jitter converges the dither to smooth. Because the aurora is far away, reprojection is only
  a rotation of the view direction (ignore translation); a rotation-only reprojection is cheap and exact.
  Clamp history to the neighborhood color min/max to avoid ghosting during fast head turns.
- Drive all noise from world-space direction and time, never from screen coordinates or camera position.
  The sky then does not swim when the board moves, and the aurora stays attached to the heavens.
- Avoid high-frequency terms in the noise with large time multipliers; they alias at 60 Hz.
- Smoothly fade by elevation (0 to about 4 degrees) to hide the long-step artifacts near the horizon where
  plane intersections are far apart.

### Blending with stars and the stylized palette

- Compose: `sky = atmosphere + stars * (1 - auroraLuma * k) + aurora`. Aurora is additive over the sky but
  attenuates stars a little (k about 0.5) where it is bright; do not fully hide them, real stars are
  visible through curtains.
- Tone map after the add, in the same pipeline as the rest of the sky, so highlights roll off and the
  bright cores bloom (if Babylon's bloom is on, the aurora cores will glow with no extra work).
- Cyberpunk palette that stays an aurora: keep green as the anchor at the bottom of every curtain (it is what
  the eye reads as aurora), push the upper half to cyan then magenta instead of red, and keep the lower
  fringe a hot pink. Use a 3-stop gradient parameter set (bottom, mid, top) uniforms so art can retune
  without code. Avoid putting magenta on the lowest, brightest edge in the main curtain, and avoid hue
  shifting across the curtain's length (along-arc), or it reads as a rainbow banner rather than aurora.
  Saturation high, value moderate, because pure neon on large areas fights the snow and the UI.
- Reflection: snow is very bright at night under aurora. Add a faint tint to the ambient/sky light on
  the snow from the same palette (a uniform, not a recomputation) so the riding scene feels lit by it.

### Compact sketch (original pseudocode, GLSL-like, for WGSL port)

```
// dir: normalized world view direction, t: seconds, jitter: IGN(pixel) in [0,1)
fn aurora(dir, t, jitter) -> vec3 {
  if (dir.y < 0.02) { return 0; }
  const STEPS = 20;                      // 16-24 after dithering
  var acc = vec3(0);
  for (i = 0; i < STEPS; i++) {
    let u = (i + jitter) / STEPS;        // altitude fraction, 0 = 100 km, 1 = 300 km
    let h = mix(100.0, 300.0, u*u);      // denser steps near the bright bottom
    let p = dir * (h / dir.y);           // ray hit with the plane at height h
    var q = p.xz * 0.004;                // km to noise units
    q.x += 0.6*sin(q.y*1.7 + t*0.07) + 0.3*sin(q.y*4.1 - t*0.11);  // arc meander (folds)
    q.y *= 2.5;                          // squash across the arc so curtains are thin
    let n = fbm_tri(q + vec2(0, t*0.02));            // 3 octaves
    let sheet = smoothstep(0.35, 0.8, n);            // curtain mask
    let rays = 0.85 + 0.15*tri(q.x*40 + t*2 + u*3);  // fast flicker, vertical streaks
    let w = smoothstep(0, 0.04, u) * exp(-u*4.0) * sheet * rays;
    acc += ramp(u) * w * (dh_i / dir.y_scale);       // ramp: pink -> green -> cyan -> magenta
  }
  return acc * intensity * patchPulse(dir, t);
}
// tri(x) = abs(fract(x) - 0.5); fbm_tri rotates the coordinate per octave and sums tri-based terms.
```

The structure follows nimitz's approach (plane stack plus triangle noise plus altitude-dependent color); the
formulas above are ours and the constants are guesses to tune [?].

### Aurora: adopt and reject

| Adopt | Reject |
|---|---|
| Plane-stack raymarch with 2D triangle noise (cheap, no textures). | Full 3D volumetric noise (cost, no visible gain). |
| Half-res render with additive composite and temporal accumulation. | Pre-baked video or a texture sequence (no stable parallax, assets, looks canned). |
| Altitude ramp: green anchor, red/violet top, pink bottom fringe. | Physically exact red/blue heights (art sources disagree, and the user wants cyberpunk). |
| World-direction driven noise. | Screen-space noise (swims). |

## Part 2: Snowfall at 15-35 m/s

### Why snow "warps like a starfield"

1. Camera-relative motion. If particles live in a box locked to the camera (or simulate in camera space), a
   board moving at 25 m/s makes every flake move at 25 m/s relative to the camera, in a straight line
   radiating from the vanishing point. That is exactly the warp-speed starfield, because the stars/flakes
   come from ahead and spread outward.
2. The flake's lifetime in the box becomes short at speed (a 20 m box clears in under a second), so
   respawns at the front edge look like "emitting from the screen center".
3. Velocity-aligned stretching and motion blur. Stretching a sprite along its screen-space velocity makes
   the flakes into long streaks that all point at the focus of expansion. At high speed the stretch length
   grows unboundedly, which is the "hyperspace" look.
4. Near-plane flakes are huge and fast, so they dominate the screen with giant streaks.
5. Real snow is nearly stationary in the world, falling slowly (about 0.5-1.5 m/s) with gusts. The camera
   moving through it should look like a lateral parallax field, not a radial burst. Speed read is conveyed by
   the ground and trees, not by the flakes.

### Techniques that fix it

- World-space wrapped volume: keep flake positions in world space, simulated only by gravity, flutter and
  wind (no camera velocity). Each flake's position is `wrap(seed + fall(t) , cameraPos, boxSize)`: take the
  flake's unwrapped position, subtract the camera position, apply a modulo into [-L/2, L/2) per axis, add
  the camera back. The box tiles the world and follows the camera without any flake being "camera
  attached". This is the standard "infinite rain box" trick, same family as the camera-following volume in
  the GPU rain paper and engine weather scripts [V: gpu-rain.pdf, PlayCanvas weather].
  No CPU respawn, one draw call of N instanced quads, with the position computed in the vertex shader from
  `instanceId` hash and time. Cost: one cheap vertex shader.
- Multiple tile layers (parallax layers): two or three boxes of different cell size and flake scale (for
  example 6 m near/large, 14 m mid, 30 m far/small), each wrapped independently. Near layer sparse and large,
  far layer dense and small. Gives depth cues without millions of flakes.
- Screen-space layers: a full-screen pass drawing 2-3 layers of tiled flake textures scrolled by the
  world-space camera delta projected into the screen, plus a downward drift. Very cheap, popular in 2D/2.5D
  games (Alto's-style foreground snow) [?: no primary dev source found on exact implementation]. In 3D
  the scrolling must come from camera rotation and translation, or flakes feel glued to the lens. Good as
  a supplement for the nearest layer only.
- Limit velocity-aligned stretching: use the flake's relative velocity in screen space but clamp the length
  to a small value (for example 1.5-2.5x the flake's width, or 6-10 px) and fade alpha with stretch to
  conserve energy. This gives a hint of motion (fast speed gives short dashes), not full streaks.
- Depth and size falloff: flake world size about 2-5 mm in reality but we render 1-3 cm billboards for
  visibility; scale with distance so far flakes stay at least about 1.5 px and fade alpha when under that
  size (avoids sparkle aliasing). Fade the near flakes: alpha ramps 0 to 1 between 0.4 m and 1.5 m from the
  camera, and cull inside 0.4 m so no huge flakes cross the lens.
- Density vs speed: drive the number of visible flakes (via a per-flake hash threshold) from a smoothed speed,
  for example `density = lerp(1.0, 0.55, saturate((speed-10)/25))`, so the field thins rather than blurs at
  speed. Keep a stable hash, so the thresholded flakes do not swap identities. Do not increase density to
  suggest speed; that reads as a blizzard, which is a separate (wind) effect.
- Wind gusts: a global wind vector with a low-frequency 1D noise in time (period about 8-20 s), plus a slow
  spatial phase along the wind axis so gusts visibly roll through the field. Apply a per-flake flutter
  (sin of hash-phase, amplitude 0.2-0.4 m, frequency 1-2 Hz) perpendicular to the fall. Flutter makes the
  flake read as snow instead of rain or stars.
- Optional: add camera-relative lateral drift only in a small amount (about 5-10 percent of the camera
  velocity) to avoid a completely static feel; this is a deliberate cheat, with all speed read left to the
  terrain.

### Recommended approach for the board (15-35 m/s)

World-space wrapped volume with three tiled depth layers, simulated analytically in the vertex shader (no
particle simulation state), as above. Concretely:

1. Three layers, boxes about 8 m, 18 m and 40 m wide and tall, 20-25 flakes per cubic meter near, fewer
   farther. Total about 15-25k instanced quads (WebGPU handles this easily).
2. Flake position: `base = hash3(id) * L; y = base.y - fall*t; x,z += wind*t + flutter;` then wrap around the
   camera. Do not add camera velocity.
3. Near fade from 0.4 to 1.5 m, far fade over the last 20 percent of the box (so wrap seams are never
   visible), min size 1.5 px.
4. Stretch: screen-space relative velocity, clamped to 2x width, alpha divided by stretch.
5. Speed thinning: density multiplier from smoothed speed; wind gusts layered on top.
6. Optional single full-screen "lens" layer for a few huge out-of-focus flakes at the camera plane
   (very low count, large blur), which gives depth of field and a sense of weather without the warp.

Test: at 35 m/s, check a 2-second capture; flakes should slide past in the camera's backwards direction with
small stretch, no obvious center of expansion, and no pop at the box edges.

### Games and talks

Our search found no primary developer talk (GDC, SIGGRAPH) with usable detail on snow in Ghost of Tsushima,
RDR2, Sea of Thieves, Alto's Odyssey, SSX, Steep or Riders Republic. Claims about those games' snowfall
internals are [?] and not used here. The techniques above follow well-documented general ones (camera-
centered wrapped volumes, Wang and Wade's cone texture mapping, hybrid particle plus texture layers).

### Snowfall: adopt and reject

| Adopt | Reject |
|---|---|
| World-space wrapped instanced volume with layered boxes. | Camera-locked emitter with camera-space velocity (the cause of the warp). |
| Clamped screen-space stretch, near fade, min pixel size. | Unbounded velocity-aligned streaks or heavy motion blur on flakes. |
| Speed-based density thinning, wind gusts, flutter. | Raising density with speed. |
| Optional lens layer for out-of-focus flakes. | Full-screen scrolling texture as the main snow (flat, glued to the lens). |

## Sources

- nimitz, Auroras, Shadertoy: https://www.shadertoy.com/view/XtGGRt [not fetched; existence and attribution
  confirmed via ports]
- Godot port crediting it: https://godotshaders.com/shader/aurora-sky-shader/
- Aurora (Wikipedia): https://en.wikipedia.org/wiki/Aurora
- NASA Earth Observatory, auroras: https://science.nasa.gov/earth/earth-observatory/auroras-dancing-in-the-night/
- Southampton study of auroral heights (green about 114.8 km, blue about 116.6 km):
  https://eprints.soton.ac.uk/472847/1/HeightGmB.pdf
- GPU rain (camera-following particle box): https://classes.cs.uchicago.edu/archive/2022/fall/23700-1/papers/gpu-rain.pdf
- PlayCanvas weather script (camera-centered volume):
  https://app.unpkg.com/playcanvas@2.21.1/files/scripts/esm/gsplat/gsplat-weather.mjs
- Spectral-particle hybrid snow (EGSR 2004): https://unpaywall.org/10.2312%2FEGWR%2FEGSR04%2F217-226
- Wang and Wade, Rendering Falling Rain and Snow (SIGGRAPH 2004): https://history.siggraph.org/?p=93028
- Inigo Quilez articles, general raymarching: https://iquilezles.org/articles/raymarchingdf
