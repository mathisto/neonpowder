// -----------------------------------------------------------------------------
// treeInstance — where one instance of a conifer lands in the world.
//
// Shared by the beauty pass, the shadow cascades, the depth prepass and the
// bake of the far trees, so the tree in the shadow map is the tree on screen.
// Every shader that includes it declares:
//
//   uniform worldOrigin: vec2f, worldSize: f32, heightRes: f32
//   uniform treeWind: vec4f          (dir x, dir z, sway amplitude, time)
//   uniform treeBrush: array<vec4f, 4>   (x, z, seconds since, strength)
//   var heightTex: texture_2d<f32>   + heightTexSampler
//   var treeData: texture_2d<f32>    every kind of tree, bough by bough
//
// and includes <snowClipmap> first, for the bicubic height lookup.
//
// The meshes hold no tree: they are ninety flat cards and a trunk. This file
// bends card `i` into bough `i` of the instance's kind, read from `treeData`
// (built in treeMesh.js, two texels a bough):
//   row 2k    (height on the trunk, turn, length, width / length)
//   row 2k+1  (rise at the trunk, bend to the tip, cup, card in the atlas)
// Column BOUGH_MAX holds the trunk: (girth, top, crown radius, boughs) and,
// in row 2k+1, (how light its foot is, -, -, -).
//
// The foot of the tree is read from the same baked height texture the snow is
// displaced from, so a tree stands on the drawn surface wherever it is, out to
// the edge of the 2 km bake and well past the CPU mirror.
//
// Per-instance data rides in three instanced vec4 attributes (see trees.js;
// Babylon's own thin-instance matrix only carries the instance count):
//   treeA = (x, z, yaw, height m)
//   treeB = (width scale, lean x, lean z, seed 0..1)
//   treeC = (tint -1..1, snow load 0..1, ribbon 0/1/2, decorated 0/1 + 2 * kind)
// -----------------------------------------------------------------------------

const BOUGH_MAX: i32 = 96;
/// What a cell of the bough maps shows, in bough lengths (art/trees/build.py).
const CARD_HALF: f32 = 0.36;
const CARD_Z0: f32 = -0.04;
const CARD_Z1: f32 = 1.04;
/// The baked far trees: sides of each kind, kinds, and the frame around one.
const FAR_VIEWS: f32 = 8.0;
const FAR_KINDS: f32 = 6.0;
const FAR_HALF: f32 = 0.27;
const FAR_Y0: f32 = -0.04;
const FAR_Y1: f32 = 1.06;

struct TreePoint {
    world: vec3f,
    normal: vec3f,
};

/// A point on the unit tree before it is scaled, turned and stood up.
struct TreeLocal {
    p: vec3f,
    /// The card's own normal (its snowy side), and the way along the bough.
    n: vec3f,
    along: vec3f,
    uv: vec2f,
    /// How open to the sky, 0..1: dark by the trunk, light at the tips.
    ao: f32,
};

fn treeGround(xz: vec2f) -> f32 {
    let uv = worldToHeightUV(xz, uniforms.worldOrigin, uniforms.worldSize);
    // Outside the bake: sink it out of sight rather than stand it on a clamp.
    if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) { return -1.0e5; }
    return sampleHeightBicubic(heightTex, heightTexSampler, uv, uniforms.heightRes);
}

fn treeKind(c: vec4f) -> i32 { return i32(floor(c.w * 0.5 + 0.01)); }

/// How much of this tree to draw for a camera at `cam`: 0 when the camera is
/// inside the crown (at the camera's own height), 1 once it is 2.5 m clear.
/// The fragment stages dither against it, so a chase camera that swings into
/// a spruce sees through it instead of filling the screen with needles. The
/// dither moves every frame and the temporal resolve blends it into a fade.
/// Mirrors `crownRadius` in treeMesh.js; ignores lean and wind sway.
fn treeNearFade(i0: vec4f, i1: vec4f, cam: vec3f) -> f32 {
    let h = i0.w;
    let w = i1.x;
    let d = distance(cam.xz, i0.xy);
    // Most trees are nowhere near the camera: skip the height fetch.
    if (d > (0.235 * w + 0.02) * h + 2.5) { return 1.0; }
    let t = (cam.y - treeGround(i0.xy)) / h;
    var r = 0.0;
    if (t > 0.07 && t < 1.0) {
        r = (0.215 * pow(max(0.0, 1.0 - max(t, 0.13)), 0.9) + 0.02) * h * w;
    }
    return smoothstep(r + 0.5, r + 2.5, d);
}

fn treeHash(a: f32, b: f32) -> f32 { return fract(sin(a * 127.1 + b * 311.7) * 43758.547); }

/// The point (u -1..1 across, v 0..1 out) of bough `i` of a tree of kind `k`.
/// `keep` 0..1 is the share of the boughs drawn: far off, the last ones in the
/// list shrink away and the rest widen to cover for them, so nothing pops.
/// `move` adds sway: x along the bough's swing, y up and down.
fn treeBough(u: f32, v: f32, i: i32, k: i32, seed: f32, load: f32, keep: f32, shake: vec2f) -> TreeLocal {
    let a = textureLoad(treeData, vec2i(i, k * 2), 0);
    let b = textureLoad(treeData, vec2i(i, k * 2 + 1), 0);
    let trunk = textureLoad(treeData, vec2i(BOUGH_MAX, k * 2), 0);
    let fi = f32(i);
    let live = clamp(keep * trunk.w - fi, 0.0, 1.0);
    // Each tree has its own boughs: turned, longer or shorter, hung lower.
    let j1 = treeHash(seed, fi) - 0.5;
    let j2 = treeHash(seed + 3.7, fi) - 0.5;
    let j3 = treeHash(seed + 9.1, fi) - 0.5;
    let len = a.z * (1.0 + 0.34 * j1) * live;
    let half = len * a.w * CARD_HALF / sqrt(max(keep, 0.2));
    let turn = a.y + 0.7 * j2 + shake.x * v;
    let rise = b.x + 0.3 * j3 - 0.22 * (load - 0.5) + shake.y;
    let bend = max(0.02, b.y * (1.0 + 0.5 * j2) + 0.25 * (load - 0.5) - shake.y * 0.6);

    let z = mix(CARD_Z0, CARD_Z1, v);
    let th = rise - bend * z;
    // The bough is an arc: out and down, more the farther out.
    let r = (sin(rise) - sin(th)) / bend * len;
    let y = (cos(th) - cos(rise)) / bend * len;
    let out = vec3f(cos(turn), 0.0, sin(turn));
    let across = vec3f(-out.z, 0.0, out.x);
    let along = out * cos(th) + vec3f(0.0, sin(th), 0.0);
    let up = -out * sin(th) + vec3f(0.0, cos(th), 0.0);
    // Cupped over: the sides hang, so a bough seen end on still has a body.
    let cup = b.z;
    var o: TreeLocal;
    o.p = vec3f(0.0, a.x + 0.018 * j1, 0.0) + out * r + vec3f(0.0, y, 0.0)
        + across * (u * half * (1.0 - 0.22 * cup * u * u)) - up * (cup * half * u * u);
    o.n = normalize(up + across * (2.0 * cup * u));
    o.along = along;
    let card = b.w;
    // A bough and its neighbor are not twins: every other one is turned over.
    let flip = select(1.0, -1.0, (i & 1) == 1);
    o.uv = vec2f((card + 0.5 + 0.5 * u * flip) * 0.25, v * 0.5);
    let open = clamp(r / max(trunk.z * pow(max(1.02 - o.p.y, 0.02), 0.9), 0.01), 0.0, 1.0);
    o.ao = mix(0.22, 1.0, smoothstep(0.05, 0.85, open)) * mix(0.78, 1.0, clamp(o.p.y * 1.6, 0.0, 1.0));
    return o;
}

/// Closed near-field snow. Uses the card's own branch arc, wind and shedding;
/// both camera depth and proxy shadows call this exact placement. The belly
/// crosses the old card, so its lower rim never hovers over the needles.
// Snow outline of the authored loaded bough, sampled from trees-stuff's snow
// channel at 33 rows. Its unequal lobes, not a generic oval, meet the needle
// card. The lighter branch maps have broken dustings and stay as cards.
// Regenerate after changing the tree art: python art/trees/profile.py.
const PILLOW_EDGE = array<vec2f, 33>(
    vec2f(0.0), vec2f(-0.1016, 0.0938), vec2f(-0.2422, 0.2227), vec2f(-0.3398, 0.3203),
    vec2f(-0.4219, 0.3984), vec2f(-0.4727, 0.4570), vec2f(-0.5039, 0.4844), vec2f(-0.5312, 0.4961),
    vec2f(-0.6016, 0.4883), vec2f(-0.6641, 0.5312), vec2f(-0.7109, 0.5977), vec2f(-0.7148, 0.6445),
    vec2f(-0.5039, 0.6719), vec2f(-0.5469, 0.6953), vec2f(-0.5898, 0.7148), vec2f(-0.6172, 0.7344),
    vec2f(-0.6367, 0.7578), vec2f(-0.6016, 0.7734), vec2f(-0.5781, 0.4961), vec2f(-0.4180, 0.3945),
    vec2f(-0.4453, 0.4375), vec2f(-0.4609, 0.4570), vec2f(-0.4570, 0.4219), vec2f(-0.3594, 0.4648),
    vec2f(-0.3438, 0.5000), vec2f(-0.3164, 0.5156), vec2f(-0.3555, 0.3633), vec2f(-0.3750, 0.3672),
    vec2f(-0.3398, 0.3516), vec2f(-0.2578, 0.3008), vec2f(0.0), vec2f(0.0), vec2f(0.0));

fn treePillow(p: vec3f, part: f32, i0: vec4f, i1: vec4f, k: i32, load: f32, away: f32) -> TreeLocal {
    // The extra vertices become one point outside the small close-up zone;
    // avoid the branch arc, wind and brush work for the rest of the forest.
    if (away >= 15.0) { return TreeLocal(vec3f(0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), vec2f(0.0), 1.0); }
    let i = i32(p.z);
    let a = textureLoad(treeData, vec2i(i, k * 2), 0);
    let b = textureLoad(treeData, vec2i(i, k * 2 + 1), 0);
    if (b.w > 0.5) { return TreeLocal(vec3f(0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), vec2f(0.0), 1.0); }
    let shed = treeShed(i0, i1.w, i, k);
    let close = 1.0 - smoothstep(7.0, 15.0, away);
    let snow = (1.0 - smoothstep(1.0, 2.0, b.w)) * (1.0 - shed) * smoothstep(-0.15, 0.2, load);
    let amount = close * snow;
    let row = min(p.y * 32.0, 31.999);
    let edge = mix(PILLOW_EDGE[i32(row)], PILLOW_EDGE[i32(row) + 1], fract(row));
    let flip = select(1.0, -1.0, (i & 1) == 1);
    let u = mix(edge.x, edge.y, p.x * 0.5 + 0.5) * flip * 0.97;
    var o = treeBough(u * amount, p.y, i, k, i1.w, load * (1.0 - shed), treeKeep(away), treeShake(i, i0, i1.w));
    let len = a.z * (1.0 + 0.34 * (treeHash(i1.w, f32(i)) - 0.5));
    let swell = min(1.0, (edge.y - edge.x) * 1.3);
    o.p += o.n * ((part - 2.0) * len * amount * swell);
    let across = normalize(cross(o.along, o.n));
    o.n = normalize(o.n * ((part - 2.0) / 0.057) + across * (p.x * flip * 0.38)
        - o.along * cos(p.y * 3.14159265) * 0.18);
    return o;
}

/// The trunk and what hangs on it: `p` is on a unit trunk (radius 1 at y 0).
fn treeTrunk(p: vec3f, k: i32) -> TreeLocal {
    let t = textureLoad(treeData, vec2i(BOUGH_MAX, k * 2), 0);
    let y = min(p.y, t.y);
    let up = 1.0 - max(y, 0.0) / max(t.y, 0.5);
    let r = (0.019 * mix(up, up * up, 0.45) + 0.0016) * t.x;
    var o: TreeLocal;
    o.p = vec3f(p.x * r, y, p.z * r);
    o.n = normalize(vec3f(p.x, 0.05, p.z));
    o.along = vec3f(0.0, 1.0, 0.0);
    o.uv = vec2f(0.0);
    o.ao = textureLoad(treeData, vec2i(BOUGH_MAX, k * 2 + 1), 0).x;
    return o;
}

/// Stand a point of the unit tree up in the world. `base` is its foot.
fn treeStand(lp: vec3f, i0: vec4f, i1: vec4f) -> vec3f {
    let h = i0.w;
    let w = i1.x;
    let c = cos(i0.z);
    let s = sin(i0.z);
    let q = vec3f(lp.x * h * w, lp.y * h, lp.z * h * w);
    var r = vec3f(c * q.x + s * q.z, q.y, -s * q.x + c * q.z);
    // Lean is a shear that grows with height; the sway is a slow rock in the
    // wind, nothing at the foot and most at the tip.
    let t = max(lp.y, 0.0);
    let seed = i1.w;
    let wind = uniforms.treeWind;
    let ph = wind.w * (0.55 + 0.35 * seed) + seed * 37.0;
    let sway = (sin(ph) + 0.35 * sin(ph * 2.3 + 1.7)) * wind.z * t * t * h;
    r.x += i1.y * r.y + wind.x * sway;
    r.z += i1.z * r.y + wind.y * sway;
    return r;
}

fn treeTurn(n: vec3f, yaw: f32) -> vec3f {
    let c = cos(yaw);
    let s = sin(yaw);
    return vec3f(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
}

/// How this bough moves now: a slow breath in the wind, and the rebound after
/// a rider went through (`treeBrush`, set in trees.js).
fn treeShake(i: i32, i0: vec4f, seed: f32) -> vec2f {
    let wind = uniforms.treeWind;
    let ph = f32(i) * 2.4 + seed * 50.0;
    let g = wind.z * 9.0;
    var m = vec2f(sin(wind.w * 0.9 + ph) * g * 0.6, sin(wind.w * 1.35 + ph * 1.7) * g);
    for (var j = 0; j < 4; j++) {
        let q = uniforms.treeBrush[j];
        if (q.w <= 0.0 || abs(q.x - i0.x) + abs(q.y - i0.y) > 0.05) { continue; }
        let e = q.w * exp(-2.6 * q.z);
        m += vec2f(0.22 * sin(q.z * 15.0 + ph), 0.42 * sin(q.z * 19.0 + ph * 0.3)) * e;
    }
    return m;
}

/// Snow lost to a rider. The CPU replaces it only with fresh snowfall.
fn treeShed(i0: vec4f, seed: f32, i: i32, k: i32) -> f32 {
    var s = 0.0;
    for (var j = 0; j < 4; j++) {
        let q = uniforms.treeBrush[j];
        if (q.w <= 0.0 || abs(q.x - i0.x) + abs(q.y - i0.y) > 0.05) { continue; }
        // Bucket by the resting direction of each bough, keeping the far
        // side loaded. Higher tiers break loose just after the skirt.
        let a = textureLoad(treeData, vec2i(i, k * 2), 0);
        let turn = a.y + 0.7 * (treeHash(seed + 3.7, f32(i)) - 0.5) - i0.z;
        let facing = cos(turn - uniforms.treeFace[j]);
        let side = smoothstep(-0.64, 0.30, facing);
        let low = 1.0 - smoothstep(0.30, 0.68, a.x);
        let delay = a.x * 0.32;
        s = max(s, min(1.0, q.w * 1.25) * side * low * smoothstep(delay, delay + 0.10, q.z));
    }
    return s;
}

/// The share of its boughs a tree draws at `d` meters.
fn treeKeep(d: f32) -> f32 {
    return mix(1.0, 0.66, smoothstep(18.0, 40.0, d)) * mix(1.0, 0.70, smoothstep(60.0, 170.0, d));
}
