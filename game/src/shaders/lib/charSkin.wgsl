// -----------------------------------------------------------------------------
// charSkin: how every person in the game is posed.
//
// Transforms come out of one small RGBA32F texture, uploaded once per frame.
// A person owns a block of rows starting at `row`: column b of rows row..row+3
// is bone b's `world * inverseBind`, one row per matrix column. The player has
// a texture of their own (character/character.js, row 0) and the crowd shares
// one, four rows a rider (npc/crowd.js).
//
// Skinning is a linear blend whose rotation is put back to a pure rotation and
// applied about the joint the vertex bends at (`center`, bind pose). Plain
// linear blending averages two rotations into something shorter than either,
// which is what flattens an elbow; here a bent sleeve stays as thick as a
// straight one. art/rider/pose.py runs the same math backward, to bring the
// model from the pose it was sculpted in to the bind pose.
//
// The beauty pass, the depth prepass and the shadow cascades all include this,
// so the surface they place is the same surface.
// -----------------------------------------------------------------------------

struct Skinned {
    pos: vec3f,
    nrm: vec3f,
};

fn skinBlend(tex: texture_2d<f32>, row: i32, idx: vec4f, wt: vec4f, center: vec3f, p: vec3f, n: vec3f) -> Skinned {
    var x = vec3f(0.0);
    var y = vec3f(0.0);
    var z = vec3f(0.0);
    var o = vec3f(0.0);
    var scale = 1.0;
    var sum = 0.0;
    for (var i = 0; i < 4; i++) {
        let w = wt[i];
        if (w < 0.004) { continue; }
        let b = i32(idx[i] + 0.5);
        let c0 = textureLoad(tex, vec2i(b, row), 0).xyz;
        let c1 = textureLoad(tex, vec2i(b, row + 1), 0).xyz;
        let c2 = textureLoad(tex, vec2i(b, row + 2), 0).xyz;
        let c3 = textureLoad(tex, vec2i(b, row + 3), 0).xyz;
        // A short or tall rider has a uniform scale in every bone.
        if (i == 0) { scale = length(c0); }
        sum += w;
        x += c0 * w;
        y += c1 * w;
        z += c2 * w;
        o += (c0 * center.x + c1 * center.y + c2 * center.z + c3) * w;
    }
    // Weights are bytes and add up to a little more or less than one, which far down the hill is meters.
    o /= max(sum, 1e-3);
    let k = 1.0 / max(scale * sum, 1e-4);
    x *= k;
    y *= k;
    z *= k;
    if (wt.x < 0.995) {
        // Newton's iteration for the nearest rotation. Three rounds cover a joint bent to 150 degrees.
        for (var j = 0; j < 3; j++) {
            let cx = cross(y, z);
            let cy = cross(z, x);
            let cz = cross(x, y);
            let d = 1.0 / max(dot(x, cx), 0.12);
            x = 0.5 * (x + cx * d);
            y = 0.5 * (y + cy * d);
            z = 0.5 * (z + cz * d);
        }
        // A knee folded further than that leaves next to nothing to divide by: square it up whatever came out.
        x = normalize(x);
        y = normalize(y - x * dot(x, y));
        z = cross(x, y);
    }
    let q = (p - center) * scale;
    var out: Skinned;
    out.pos = o + x * q.x + y * q.y + z * q.z;
    out.nrm = normalize(x * n.x + y * n.y + z * n.z);
    return out;
}

/// Cloth wrapped around a body billows where the wind pulls it away and lies
/// flat where it is pushed in.
fn clothSide(o: vec3f, nrm: vec3f) -> f32 {
    return mix(0.2, 1.0, smoothstep(-0.3, 0.7, dot(o, nrm) / max(length(o), 1e-4)));
}

/// Loose cloth. `sway` is (node, amount): the node's offset is a world-space
/// vector the CPU springs about (character/drape.js), nodes of a chain blend
/// into each other, and the last texel of the row carries the flutter's phase
/// and depth. `row` holds the nodes.
fn drapeOffset(tex: texture_2d<f32>, row: i32, sway: vec2f, bind: vec3f, nrm: vec3f) -> vec3f {
    if (sway.y < 0.003) { return vec3f(0.0); }
    let a = i32(floor(sway.x + 0.002));
    let f = clamp(sway.x - f32(a), 0.0, 1.0);
    var o = textureLoad(tex, vec2i(a, row), 0).xyz;
    if (f > 0.004) { o = mix(o, textureLoad(tex, vec2i(a + 1, row), 0).xyz, f); }
    // The first four nodes are garments around a body, the rest hang free.
    if (a < 4) { o *= clothSide(o, nrm); }
    let wind = textureLoad(tex, vec2i(13, row), 0).xy;
    let w = sin(dot(bind, vec3f(31.0, 23.0, 27.0)) + wind.x) + 0.6 * sin(dot(bind, vec3f(-19.0, 41.0, 13.0)) + wind.x * 1.37);
    return (o + nrm * w * wind.y) * sway.y;
}
