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
    var torso = 0.0;
    var thigh = 0.0;
    for (var i = 0; i < 4; i++) {
        let w = wt[i];
        if (w < 0.004) { continue; }
        let b = i32(idx[i] + 0.5);
        if (b <= 2) { torso += w; }
        if (b == 12 || b == 15) { thigh += w; }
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
    // A coat hem follows the thighs enough to clear a crouch, but cannot grow
    // into a pointed wing when a Method folds them behind the pelvis. Bound
    // only mixed waist vertices, in the pelvis frame: sleeves, hands, boots
    // and the solid lower legs keep their exact skinning. The soft shoulder
    // of the bound avoids a hard ring and follows uniformly scaled NPCs too.
    if (torso > 0.04 && thigh > 0.01 && p.y < 1.02 && p.y > 0.66) {
        let root = mat4x4f(textureLoad(tex, vec2i(0, row), 0), textureLoad(tex, vec2i(0, row + 1), 0), textureLoad(tex, vec2i(0, row + 2), 0), textureLoad(tex, vec2i(0, row + 3), 0));
        let up = normalize(root[1].xyz);
        let hip = (root * vec4f(0.0, 0.9, 0.0, 1.0)).xyz;
        let delta = out.pos - hip;
        let side = delta - up * dot(delta, up);
        let radius = length(side);
        let room = max(length(p.xz), 0.16) * scale + 0.045 * scale;
        let excess = max(0.0, radius - room);
        let give = 0.045 * scale;
        let correction = excess - give * (1.0 - exp(-excess / give));
        out.pos -= side * (correction / max(radius, 1e-4));
    }
    return out;
}

/// The cloth under a raised arm. A coat is cut with room there, and once the
/// arm goes over the shoulder that room has no arm in it and would stand out
/// from the elbow to the waist like a wing. It is drawn in to where the sleeve
/// lies on the arm, on the outside only, from an arm level with the shoulder up.
fn underArm(tex: texture_2d<f32>, row: i32, idx: vec4f, wt: vec4f, s: Skinned) -> Skinned {
    var out = s;
    var b = -1;
    var fore = 0.0;
    var upper = 0.0;
    for (var i = 0; i < 4; i++) {
        let k = i32(idx[i] + 0.5);
        if (wt[i] < 0.01) { continue; }
        if (k == 6 || k == 9) { b = k; upper = wt[i]; }
        if (k == 7 || k == 10) { fore = wt[i]; }
    }
    if (b < 0) { return out; }
    let side = select(-1.0, 1.0, b == 9);
    let m = mat4x4f(textureLoad(tex, vec2i(b, row), 0), textureLoad(tex, vec2i(b, row + 1), 0), textureLoad(tex, vec2i(b, row + 2), 0), textureLoad(tex, vec2i(b, row + 3), 0));
    let up = normalize(textureLoad(tex, vec2i(2, row + 1), 0).xyz);
    let right = normalize(textureLoad(tex, vec2i(2, row), 0).xyz) * side;
    let scale = length(m[0].xyz);
    let along = normalize((m * vec4f(side * 0.16, -0.987, 0.0, 0.0)).xyz);
    let k = smoothstep(0.0, 0.75, dot(along, up)) * smoothstep(0.0, 0.45, upper + fore) * (1.0 - smoothstep(0.05, 0.7, fore));
    if (k < 0.001) { return out; }
    let q = s.pos - (m * vec4f(side * 0.185, 1.4, 0.0, 1.0)).xyz;
    let down = right - up * 0.5;
    let away = normalize(down - along * dot(down, along));
    let room = 0.070 * scale;
    let o = dot(q, away) - room;
    if (o > 0.0) { out.pos -= away * (o - room * 0.35 * (1.0 - exp(-o / (room * 0.35)))) * k; }
    return out;
}

fn swing(v: vec2f, a: f32) -> vec2f {
    let c = cos(a);
    let s = sin(a);
    return vec2f(v.x * c + v.y * s, v.y * c - v.x * s);
}

fn turned(v: vec3f, axis: vec3f, a: f32) -> vec3f {
    let c = cos(a);
    return v * c + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - c);
}

/// A glove closing on what it holds, in the bind pose: `grip` is how far, 0 as
/// modeled (a loose hand) to 1, for the left and the right. The hand's frame is
/// +y out of the sleeve, +x the palm's side, +z the thumb's. Fingers bend at
/// their three joints from the tip back, so each carries what is beyond it, and
/// the thumb comes round the other way. What they close on is a bar 3 cm thick
/// along z through (0.0445, 0.090), where the poles and weapons are put.
fn closeHand(p: vec3f, n: vec3f, bone: f32, grip: vec2f) -> Skinned {
    var out = Skinned(p, n);
    let right = abs(bone - 11.0) < 0.5;
    if (!right && abs(bone - 8.0) > 0.5) { return out; }
    let g = clamp(select(grip.x, grip.y, right), 0.0, 1.0);
    if (g < 0.004) { return out; }
    let s = select(-1.0, 1.0, right);
    let frame = mat3x3f(vec3f(-s * 0.9998, -0.0202, 0.0), vec3f(s * 0.02, -0.9926, 0.1201), vec3f(-s * 0.0024, 0.12, 0.9928));
    let o = vec3f(s * 0.243, 0.866, 0.016);
    var q = (p - o) * frame;
    var m = n * frame;

    // How near the thumb's two bones.
    let t0 = vec3f(0.0134, 0.0224, 0.0448);
    let t1 = vec3f(0.0314, 0.0582, 0.0739);
    let t2 = vec3f(0.0403, 0.0986, 0.0784);
    let u0 = clamp(dot(q - t0, t1 - t0) / dot(t1 - t0, t1 - t0), 0.0, 1.0);
    let u1 = clamp(dot(q - t1, t2 - t1) / dot(t2 - t1, t2 - t1), 0.0, 1.0);
    let near = min(distance(q, t0 + (t1 - t0) * u0), distance(q, t1 + (t2 - t1) * u1));
    let thumb = (1.0 - smoothstep(0.0225, 0.0290, near)) * smoothstep(0.034, 0.052, q.z);
    if (thumb > 0.001) {
        let k2 = thumb * g * smoothstep(-0.008, 0.012, dot(q - t1, vec3f(0.33, 0.83, 0.42)));
        q = t1 + turned(q - t1, vec3f(0.2088, 0.0621, -0.976), 0.32 * k2);
        m = turned(m, vec3f(0.2088, 0.0621, -0.976), 0.32 * k2);
        let k1 = thumb * g * smoothstep(0.0, 0.7, u0);
        q = t0 + turned(q - t0, vec3f(-0.2144, 0.6783, -0.7028), 0.39 * k1);
        m = turned(m, vec3f(-0.2144, 0.6783, -0.7028), 0.39 * k1);
    }
    // The little finger starts lower down.
    let low = 0.011 * smoothstep(-0.018, -0.036, q.z);
    q.y += low;
    let j0 = vec2f(0.0045, 0.0963);
    let j1 = vec2f(0.0244, 0.1312);
    let j2 = vec2f(0.0531, 0.1443);
    let f = (1.0 - thumb) * g * smoothstep(-0.010, 0.012, dot(q.xy - j0, vec2f(0.30, 0.95)));
    if (f > 0.001) {
        let a2 = 0.75 * f * smoothstep(-0.007, 0.009, dot(q.xy - j2, vec2f(0.99, 0.16)));
        let a1 = 0.62 * f * smoothstep(-0.008, 0.010, dot(q.xy - j1, vec2f(0.74, 0.67)));
        let a0 = 0.22 * f;
        q = vec3f(j2 + swing(q.xy - j2, a2), q.z);
        q = vec3f(j1 + swing(q.xy - j1, a1), q.z);
        q = vec3f(j0 + swing(q.xy - j0, a0), q.z);
        m = vec3f(swing(m.xy, a0 + a1 + a2), m.z);
    }
    q.y -= low;
    out.pos = o + frame * q;
    out.nrm = frame * m;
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
