// The avalanche's shape, shared by the cloud's ray march and by the solid core
// that goes into the shadow cascades and the depth prepass. `avOffset` and
// `avBulk` mirror `offset` and the height in features/avalanche/front.js.
//
// A shader that includes this declares:
//   uniform avFront: vec4f   (middle x, toe z at the middle, height m, half width m)
//   uniform avArms: vec4f    (how far the arms lead m, lobe phase, body m, tail m)
//   uniform avRoll: vec4f    (churn time s, ...)
//   uniform avWorld: vec3f   (height bake origin x, z, and its size m)
//   var heightTex, noiseTex  + samplers
//
// Noise texture (cloud.js): r, g, b are cauliflower bumps 1/4, 1/8 and 1/16 of
// the tile wide; a is soft value noise. It tiles in all three directions.

fn avGround(xz: vec2f) -> f32 {
    return textureSampleLevel(heightTex, heightTexSampler, (xz - uniforms.avWorld.xy) / uniforms.avWorld.z, 0.0).r;
}

/// (toe offset m, its slope across the hill)
fn avOffset(x: f32) -> vec2f {
    let a = abs(x - uniforms.avFront.x);
    let ph = uniforms.avArms.y;
    let k = (a - 88.0) / 27.0;
    let arm = uniforms.avArms.x * exp(-k * k);
    let over = max(0.0, a - uniforms.avFront.w);
    let lobes = 3.2 * sin(x * 0.047 + ph) + 2.1 * sin(x * 0.113 - ph * 1.7 + 1.3);
    return vec2f(lobes + arm - 0.02 * over * over, abs(arm * 2.0 * k / 27.0) + 0.04 * over + 0.2);
}

/// Height of the cloud at x, m: lower toward the ends, uneven along the way.
fn avBulk(x: f32) -> f32 {
    let a = abs(x - uniforms.avFront.x);
    let w = uniforms.avFront.w;
    let uneven = 0.80 + 0.20 * sin(x * 0.021 + 1.7 + uniforms.avArms.y * 0.3) * cos(x * 0.0087);
    return uniforms.avFront.z * uneven * (1.0 - smoothstep(w * 0.8, w + 45.0, a));
}

struct AvPoint {
    d: f32,     // meters outside the smooth shape, negative inside
    s: f32,     // meters behind the toe
    h: f32,     // meters over the snow
    top: f32,   // height of the cloud here
};

/// How far the nose of the front leans back, m.
const AV_NOSE: f32 = 24.0;

fn avShape(p: vec3f, ground: f32) -> AvPoint {
    let o = avOffset(p.x);
    let s = uniforms.avFront.y + o.x - p.z;
    let h = p.y - ground;
    var top = avBulk(p.x);
    // Behind the body it sinks and thins out.
    top *= 1.0 - 0.75 * smoothstep(uniforms.avArms.z * 0.6, uniforms.avArms.z + uniforms.avArms.w, s);
    top = max(top, 0.05);
    let nose = min(AV_NOSE, 6.0 + top * 0.6);
    let q = vec2f(max(nose - s, 0.0) / nose, max(h, 0.0) / top);
    let r = min(nose, top);
    // The arms are steep across the hill: shorten the distance to match.
    let d = (length(q) - 1.0) * r / sqrt(1.0 + o.y * o.y);
    return AvPoint(d, s, h, top);
}

/// Where the churning is sampled: it rolls up the face and back over the top,
/// so the front keeps turning over as it comes. Along the hill it is measured
/// from the middle's toe: from the local toe it would shear on the arms.
fn avChurn(p: vec3f, h: f32) -> vec3f {
    let t = uniforms.avRoll.x;
    return vec3f(p.x + 2.0 * sin(p.z * 0.03 + t * 0.4), h - 7.0 * t, uniforms.avFront.y - p.z + 5.0 * t);
}

/// How the bumps scale with the cloud, so a small one is not all bumps.
fn avAmp(top: f32) -> f32 {
    return clamp(top / 30.0, 0.12, 1.15);
}
