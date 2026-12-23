// -----------------------------------------------------------------------------
// Ambient snowfall.
//
// Every flake is a pure function of its index and the time: no per-flake state
// exists anywhere, on the CPU or the GPU. The mesh is a static grid of quads
// whose `position` is (flake index, cornerX, cornerY), exactly like the spray.
//
// The flakes live in world space. Each one falls, drifts with the wind and
// flutters, and the result is wrapped into a box that tiles the world around
// the camera (see docs/research/11-aurora-sky-snowfall.md, part 2). The box
// follows the camera, but no flake moves with it: riding forward slides the
// flakes past at the rider's own speed, the way real snow does, rather than
// streaming them out of the vanishing point like a starfield.
//
// Three boxes of different size give depth: a small near box, a mid box and a
// large far box. Each one's camera-relative origin arrives precomputed in f64
// on the CPU (`layerCam`), so the wrap keeps its precision however far down
// the endless slope the rider is.
//
// Motion is shown as a short dash, never a streak: the screen-space trail over
// one exposure is clamped to twice the flake's width, and the flake's opacity
// is divided by the stretch so a fast flake carries the same energy as a slow
// one.
// -----------------------------------------------------------------------------

attribute position: vec3f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform camRight: vec3f;
uniform camUp: vec3f;
uniform camFwd: vec3f;
/** Smoothed camera velocity, m/s, world space. */
uniform camVel: vec3f;
/** Seconds, wrapped on the CPU so it stays well inside f32 precision. */
uniform snowTime: f32;
/** Per layer: xyz = camera position modulo the box, w = box size. */
uniform layerCam: array<vec4f, 3>;
/** xz = mean wind drift, m/s; y = gust amplitude, m. */
uniform snowDrift: vec3f;
uniform windVec: vec3f;
/** x = visible fraction 0..1, y = flake size scale, z = pixels per radian, w = exposure s. */
uniform snowParams: vec4f;

varying vWorld: vec3f;
varying vCorner: vec2f;
varying vAlpha: f32;
varying vViewDist: f32;

const N0: f32 = SNOWFALL_N0;
const N1: f32 = SNOWFALL_N1;
/** Most a flake is ever stretched along its motion, as a multiple of its width. */
const MAX_STRETCH: f32 = 2.0;
/** Half the smallest on-screen flake, pixels: 1.5 px across. */
const MIN_RADIUS_PX: f32 = 0.75;

fn pcg(v: u32) -> u32 {
    let s = v * 747796405u + 2891336453u;
    let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
    return (w >> 22u) ^ w;
}

fn u01(v: u32) -> f32 {
    return f32(v >> 8u) * (1.0 / 16777216.0);
}

/** A collapsed vertex: all four corners land here and the quad rasterizes to nothing. */
fn culled() -> vec4f {
    return vec4f(0.0, 0.0, -1.0, 1.0);
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let fi = vertexInputs.position.x;
    let corner = vertexInputs.position.yz;

    vertexOutputs.vCorner = corner;
    vertexOutputs.vAlpha = 0.0;
    vertexOutputs.vWorld = uniforms.cameraPos;
    vertexOutputs.vViewDist = 0.0;
    vertexOutputs.position = culled();

    var layer = 0;
    if (fi >= N0) { layer = 1; }
    if (fi >= N0 + N1) { layer = 2; }
    let lc = uniforms.layerCam[layer];
    let L = lc.w;

    // Seven independent values per flake, chained off its index.
    var s = pcg(u32(fi) * 2654435761u + 977u);
    let hKeep = u01(s); s = pcg(s);
    let hx = u01(s); s = pcg(s);
    let hy = u01(s); s = pcg(s);
    let hz = u01(s); s = pcg(s);
    let hFall = u01(s); s = pcg(s);
    let hFlut = u01(s); s = pcg(s);
    let hSize = u01(s);

    // Density is a stable threshold on a per-flake hash, so thinning the field
    // never makes flakes trade identities.
    if (hKeep >= uniforms.snowParams.x) { return vertexOutputs; }

    let t = uniforms.snowTime;
    let p0 = vec3f(hx, hy, hz) * L;

    // Fall: 0.55 to 1.15 m/s, the range of real dry snowflakes.
    let vf = 0.55 + 0.6 * hFall;

    // Wind: a steady drift plus two slow gusts whose phase rolls along the wind
    // axis, so a gust visibly travels through the field instead of shoving every
    // flake at once. Integrated analytically: displacement and velocity both.
    let wv = vec2f(uniforms.windVec.x, uniforms.windVec.z);
    let wl = length(wv);
    let wd = select(vec2f(0.0, 1.0), wv / max(wl, 1e-4), wl > 1e-4);
    let gA = uniforms.windVec.y;
    let ph = 0.045 * dot(p0.xz, wd) + hFlut * 0.8;
    let g1 = 0.55 * t - ph;
    let g2 = 0.23 * t - 0.7 * ph + 1.3;
    let gust = gA * (sin(g1) + 0.6 * sin(g2));
    let gustV = gA * (0.55 * cos(g1) + 0.6 * 0.23 * cos(g2));

    // Flutter: a small, per-flake tumble. This is what reads as snow rather
    // than rain or dust.
    let fr = 0.06 + 0.16 * hFlut;
    let fw = 1.4 + 2.2 * hSize;
    let fa = hx * 6.2831853;
    let fb = hz * 6.2831853;
    let flut = fr * vec3f(sin(fw * t + fa), 0.35 * sin(1.7 * fw * t + fb), cos(0.83 * fw * t + fa));
    let flutV = fr * fw * vec3f(cos(fw * t + fa), 0.35 * 1.7 * cos(1.7 * fw * t + fb), -0.83 * sin(0.83 * fw * t + fa));

    let drift = uniforms.snowDrift.xz + wd * gust;
    let p = p0 + vec3f(drift.x, -vf * t, drift.y) + flut;
    let vFlake = vec3f(wv.x + wd.x * gustV, -vf, wv.y + wd.y * gustV) + flutV;

    // Wrap around a box centered a little ahead of the camera: flakes behind
    // the lens are wasted. `lc.xyz` is the camera position modulo L.
    let shift = vec3f(uniforms.camFwd.x, 0.0, uniforms.camFwd.z) * (0.3 * L);
    var rel = p - lc.xyz - shift;
    rel = rel - L * floor(rel / L + 0.5);
    let edge = max(max(abs(rel.x), abs(rel.y)), abs(rel.z)) / (0.5 * L);
    rel = rel + shift;

    // Fade toward the box faces, or a flake pops in and out as it wraps.
    var alpha = 1.0 - smoothstep(0.72, 1.0, edge);

    let z = dot(rel, uniforms.camFwd);
    let d = length(rel);
    // Cull inside 0.4 m and fade in to 1.5 m: nothing large ever crosses the lens.
    if (z < 0.12 || d < 0.4) { return vertexOutputs; }
    alpha *= smoothstep(0.4, 1.5, d);

    // Size in the world, then held to at least 1.5 px. A flake below that
    // keeps its pixel and loses opacity instead, so distant snow reads as a
    // fine haze, not as sparkle.
    let pxPerRad = uniforms.snowParams.z;
    var r = uniforms.snowParams.y * (0.008 + 0.012 * hSize) * (1.0 + 0.25 * f32(layer));
    let rpx = r * pxPerRad / z;
    if (rpx < MIN_RADIUS_PX) {
        let k = rpx / MIN_RADIUS_PX;
        alpha *= k * k;
        r = MIN_RADIUS_PX * z / pxPerRad;
    }
    let rPix = max(rpx, MIN_RADIUS_PX);

    // Screen-space motion over one exposure, relative to the camera. Clamped
    // hard: a dash at most twice the flake's width, never a streak.
    let R = uniforms.camRight;
    let U = uniforms.camUp;
    let F = uniforms.camFwd;
    let rel1 = rel - (vFlake - uniforms.camVel) * uniforms.snowParams.w;
    let z1 = max(dot(rel1, F), 0.05);
    let s0 = vec2f(dot(rel, R), dot(rel, U)) / z;
    let s1 = vec2f(dot(rel1, R), dot(rel1, U)) / z1;
    let pix = (s0 - s1) * pxPerRad;
    let lp = length(pix);
    let dir = select(vec2f(0.0, 1.0), pix / max(lp, 1e-5), lp > 1e-3);
    let stretch = clamp(1.0 + lp / (2.0 * rPix), 1.0, MAX_STRETCH);
    alpha /= stretch;

    if (alpha < 0.003) { return vertexOutputs; }

    let A = R * dir.x + U * dir.y;
    let B = U * dir.x - R * dir.y;
    let world = uniforms.cameraPos + rel + (A * (corner.x * stretch) + B * corner.y) * r;

    vertexOutputs.vWorld = world;
    vertexOutputs.vAlpha = alpha;
    vertexOutputs.vViewDist = d;
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
    // No explicit return here: Babylon appends its own, after the render-target
    // y flip. The early returns above only ever emit a collapsed flake, which
    // the flip would not change.
}
