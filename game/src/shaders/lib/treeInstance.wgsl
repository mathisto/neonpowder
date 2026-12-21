// -----------------------------------------------------------------------------
// treeInstance — where one instance of the unit conifer lands in the world.
//
// Shared by the beauty pass, the shadow cascades and the depth prepass, so the
// tree in the shadow map is the tree on screen. Every shader that includes it
// declares:
//
//   uniform worldOrigin: vec2f, worldSize: f32, heightRes: f32
//   uniform treeWind: vec4f          (dir x, dir z, sway amplitude, time)
//   var heightTex: texture_2d<f32>   + heightTexSampler
//
// and includes <snowClipmap> first, for the bicubic height lookup.
//
// The foot of the tree is read from the same baked height texture the snow is
// displaced from, so a tree stands on the drawn surface wherever it is, out to
// the edge of the 2 km bake and well past the CPU mirror.
//
// Per-instance data rides in three instanced vec4 attributes (see trees.js;
// Babylon's own thin-instance matrix only carries the instance count):
//   treeA = (x, z, yaw, height m)
//   treeB = (width scale, lean x, lean z, seed 0..1)
//   treeC = (tint -1..1, snow load 0..1, ribbon 0/1/2, unused)
// -----------------------------------------------------------------------------

struct TreePoint {
    world: vec3f,
    normal: vec3f,
};

fn treeGround(xz: vec2f) -> f32 {
    let uv = worldToHeightUV(xz, uniforms.worldOrigin, uniforms.worldSize);
    // Outside the bake: sink it out of sight rather than stand it on a clamp.
    if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) { return -1.0e5; }
    return sampleHeightBicubic(heightTex, heightTexSampler, uv, uniforms.heightRes);
}

/// `aux.w` is the tier index (negative for the trunk): each tree perturbs its
/// own tiers, so no two share a silhouette even though they share a mesh.
fn treePlace(p: vec3f, n: vec3f, aux: vec4f, i0: vec4f, i1: vec4f) -> TreePoint {
    let h = i0.w;
    let w = i1.x;
    let seed = i1.w;
    var lp = p;
    if (aux.x > 0.5 && aux.x < 2.5 && aux.w < 50.0) {
        let k = aux.w;
        let rs = 1.0 + 0.13 * sin(seed * 61.0 + k * 2.31) + 0.06 * sin(seed * 17.0 + k * 5.7);
        let lift = 0.012 * sin(seed * 29.0 + k * 3.9);
        lp = vec3f(p.x * rs, p.y + lift * aux.z, p.z * rs);
    }
    let base = vec3f(i0.x, treeGround(i0.xy), i0.y);
    let c = cos(i0.z);
    let s = sin(i0.z);
    let q = vec3f(lp.x * h * w, lp.y * h, lp.z * h * w);
    var r = vec3f(c * q.x + s * q.z, q.y, -s * q.x + c * q.z);

    // Lean is a shear that grows with height; the sway is a slow rock in the
    // wind, nothing at the foot and most at the tip.
    let t = max(lp.y, 0.0);
    let wind = uniforms.treeWind;
    let ph = wind.w * (0.55 + 0.35 * seed) + seed * 37.0;
    let sway = (sin(ph) + 0.35 * sin(ph * 2.3 + 1.7)) * wind.z * t * t * h;
    r.x += i1.y * r.y + wind.x * sway;
    r.z += i1.z * r.y + wind.y * sway;

    var nn = vec3f(n.x / w, n.y, n.z / w);
    nn = vec3f(c * nn.x + s * nn.z, nn.y, -s * nn.x + c * nn.z);
    return TreePoint(base + r, normalize(nn));
}
