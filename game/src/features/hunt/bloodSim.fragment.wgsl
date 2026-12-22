// Blood in snow, one step of it, over a fixed square of the hill.
//
// Snow is a sponge with a grain: loose crystals the blood runs between, packed
// clumps it has to go around. So this is flow through a porous medium. The
// flow rate rises with how much liquid is there, which gives the stain a hard,
// ragged front that crawls outward and stops when it has thinned to what the
// crystals can hold. Some of it clings to every crystal it passes, and the
// clear part of it runs on ahead as a thin pink fringe.
//
//   R  liquid still free to move       G  blood held by the snow
//   B  how dry that is, 0..1           A  how far it has melted in, 0..1

#include<snowNoise>

varying vUV: vec2f;

var prevTex: texture_2d<f32>;
var prevTexSampler: sampler;
/// row 0: (x, z, radius, amount), row 1: (cos yaw, sin yaw, long axis, seed), row 2: (raggedness, melt, -, -)
var splatTex: texture_2d<f32>;
var splatTexSampler: sampler;

uniform center: vec2f;
uniform size: f32;
uniform res: f32;
uniform dt: f32;
uniform splats: f32;
/// Texels to the neighbor this step. It alternates, so no grid shows.
uniform stride: f32;
/// Downhill, m/s of drift at full depth, xz.
uniform fall: vec2f;
uniform wipe: f32;

/// How easily blood runs through the snow here: thin channels between clumps.
fn grain(p: vec2f) -> f32 {
    let q = p + vec2f(noise2(p * 3.1), noise2(p * 3.1 + 17.0)) * 0.16;
    let vein = 1.0 - abs(noise2(q * 9.0) * 1.7);
    let clump = noise2(q * 2.3 + 5.0) * 0.5 + 0.5;
    let fine = noise2(q * 27.0) * 0.5 + 0.5;
    return clamp(0.06 + 0.95 * pow(clamp(vein, 0.0, 1.0), 3.0) * (0.35 + 0.9 * clump) + 0.22 * fine, 0.03, 1.25);
}

fn flow(a: f32, b: f32, ka: f32, kb: f32, k: f32) -> f32 {
    const HOLD: f32 = 0.035;
    let m = max(max(a, b) - HOLD, 0.0);
    return min(k * m * min(ka, kb), 0.2) * (b - a);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV;
    let world = uniforms.center + (uv - 0.5) * uniforms.size;
    var s = vec4f(0.0);
    if (uniforms.wipe < 0.5) {
        s = textureSampleLevel(prevTex, prevTexSampler, uv, 0.0);
        let dx = uniforms.size / uniforms.res;
        let h = uniforms.stride * dx;
        let e = uniforms.stride / uniforms.res;
        let xa = textureSampleLevel(prevTex, prevTexSampler, uv - vec2f(e, 0.0), 0.0);
        let xb = textureSampleLevel(prevTex, prevTexSampler, uv + vec2f(e, 0.0), 0.0);
        let za = textureSampleLevel(prevTex, prevTexSampler, uv - vec2f(0.0, e), 0.0);
        let zb = textureSampleLevel(prevTex, prevTexSampler, uv + vec2f(0.0, e), 0.0);
        let near = s.r + xa.r + xb.r + za.r + zb.r;
        let held = s.g + xa.g + xb.g + za.g + zb.g;
        if (near + held > 1e-5) {
            var w = s.r;
            if (near > 1e-5) {
                let k = grain(world);
                let D = 0.055 * uniforms.dt / (h * h);
                w += flow(s.r, xa.r, k, grain(world - vec2f(h, 0.0)), D);
                w += flow(s.r, xb.r, k, grain(world + vec2f(h, 0.0)), D);
                w += flow(s.r, za.r, k, grain(world - vec2f(0.0, h)), D);
                w += flow(s.r, zb.r, k, grain(world + vec2f(0.0, h)), D);
                // It runs downhill while there is enough of it.
                let v = uniforms.fall * uniforms.dt / h;
                let up = vec2f(select(xb.r, xa.r, v.x > 0.0), select(zb.r, za.r, v.y > 0.0));
                w += (abs(v.x) * (up.x * up.x - s.r * s.r) + abs(v.y) * (up.y * up.y - s.r * s.r)) * k * 0.6;
                w = max(w, 0.0);
            }
            // Clinging: quick at first, slower once the crystals are coated.
            let take = min(w, w * uniforms.dt * 0.22 / (1.0 + s.g * 0.9));
            w -= take;
            // The clear part wicks on ahead of the rest.
            let halo = min(0.006 * uniforms.dt / (h * h), 0.2);
            let fringe = min(s.g, 0.1) * 4.0 - min(xa.g, 0.1) - min(xb.g, 0.1) - min(za.g, 0.1) - min(zb.g, 0.1);
            let g = max(0.0, s.g + take - fringe * halo * 0.25 * (0.35 + grain(world * 1.7)));
            let fresh = clamp(take / max(g, 1e-3) * 6.0, 0.0, 1.0);
            let dry = clamp(s.b + uniforms.dt * (0.02 / (1.0 + w * 14.0)) - fresh * s.b, 0.0, 1.0);
            let melt = clamp(s.a + uniforms.dt * w * 0.55 * (1.0 - s.a), 0.0, 1.0);
            s = vec4f(w, g, dry, melt);
        }
    }

    let n = i32(uniforms.splats);
    for (var i = 0; i < n; i++) {
        let a = textureLoad(splatTex, vec2i(i, 0), 0);
        let d = world - a.xy;
        let R = a.z;
        let b = textureLoad(splatTex, vec2i(i, 1), 0);
        if (dot(d, d) > R * R * b.z * b.z * 4.0) { continue; }
        let c = textureLoad(splatTex, vec2i(i, 2), 0);
        let q = vec2f((d.x * b.x + d.y * b.y) / b.z, -d.x * b.y + d.y * b.x) / R;
        let ang = atan2(q.y, q.x);
        let spikes = noise2(vec2f(ang * 1.9 + b.w, b.w * 3.7)) * 0.7 + noise2(vec2f(ang * 4.7 + b.w * 1.3, b.w)) * 0.55;
        let r = length(q) * (1.0 - c.x * spikes * 0.75) + c.x * noise2(world * 23.0 + b.w) * 0.22;
        let k = 1.0 - smoothstep(0.45, 1.0, r);
        s.r += a.w * k;
        s.g += a.w * k * 0.25;
        s.b *= 1.0 - k;
        s.a = clamp(s.a + c.y * k, 0.0, 1.0);
    }
    // Nothing touches the border, so sampling past it reads clean snow.
    let edge = step(0.004, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
    fragmentOutputs.color = min(s, vec4f(6.0, 6.0, 1.0, 1.0)) * edge;
}
