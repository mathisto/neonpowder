// Meltwater: near-black blue where it is deep, green over the shelf, slush and
// loose ice at the rim. Flat, so its shape is all in the normal: wind ripple,
// and rings from everything that lands in it.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vColor: vec4f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;
uniform ambientIntensity: f32;
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

// Middle x, z, and the seed of the shoreline.
uniform pond: vec4f;
uniform clock: f32;
// The northern lights on the water, and the light rope under the slush.
uniform nightGlow: vec2f;
// x, z, start time, height of each ring.
uniform rings: array<vec4f, 8>;

#include<snowShadowLookup>
RESERVE_POND_SOURCE

// Loose brash: cells of small ice, (cover, edge distance).
fn brash(p: vec2f) -> vec2f {
    let c = floor(p);
    var best = 9.0;
    var id = 0.0;
    for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) {
            let q = c + vec2f(f32(i), f32(j));
            let h = hash22(q);
            let r = 0.14 + 0.3 * hash21(q + 7.3);
            // A shard with five or six straight sides, each turned its own way.
            let e = p - q - 0.2 - 0.6 * h;
            let sides = 4.0 + floor(h.x * 3.0);
            let a = atan2(e.y, e.x) + h.y * 6.28 + 0.35 * sin(h.x * 40.0 + 2.0 * atan2(e.y, e.x));
            let seg = 6.2831853 / sides;
            let d = cos(a - seg * floor(a / seg + 0.5)) * length(e) - r;
            if (d < best) { best = d; id = hash21(q + 3.1); }
        }
    }
    return vec2f(best, id);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let w = input.vWorld;
    let to = uniforms.cameraPos - w;
    let dist = length(to);
    let V = to / dist;
    let L = uniforms.sunDir;
    let px = max(length(vec2f(length(dpdx(w.xz)), length(dpdy(w.xz)))), 1e-4);
    const INV_PI: f32 = 0.31830988618;
    let up = vec3f(0.0, 1.0, 0.0);
    var col = vec3f(0.0);

    if (input.vColor.a > 0.5) {
        // ---- a floe: snow-crusted on top, clear green-blue on its broken edge
        var N = normalize(input.vNormal);
        let g = noised(w.xz * 2.6);
        let top = smoothstep(0.5, 0.9, N.y);
        N = normalize(N - vec3f(g.y, 0.0, g.z) * 0.09 * top);
        let shadow = sunShadow(w, N, dist, ign(input.position.xy) * 6.28318530718);
        var albedo = mix(input.vColor.rgb, vec3f(0.80, 0.86, 0.94) * (0.9 + 0.1 * g.x), top);
        col = albedo * INV_PI * uniforms.sunRadiance * wrapDiffuse(dot(N, L), 0.5) * shadow;
        col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
        // Light from inside the ice, where the edge is thin.
        col += vec3f(0.05, 0.42, 0.55) * (1.0 - top) * INV_PI * shIrradiance(up, uniforms.shR) * uniforms.ambientIntensity * 0.5;
        if (uniforms.spellLightCount > 0.5) {
            col += spellLightingSurface(w, N, V, albedo, vec3f(0.03), 0.4, 0.5, uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount);
        }
    } else {
        let u = w.z - uniforms.pond.y;
        let v = w.x - uniforms.pond.x;
        let r = lmPondR(u, v, uniforms.pond.z);
        let t = uniforms.clock;
        let depth = POND_DEPTH * (1.0 - smoothstep(0.72, 1.0, r));

        // ---- the surface
        let calm = 1.0 - smoothstep(0.78, 0.98, r) * 0.7;
        let f1 = 1.0 - smoothstep(0.1, 0.9, px);
        let f2 = 1.0 - smoothstep(0.03, 0.25, px);
        var g = noised(w.xz * 0.45 + vec2f(t * 0.21, t * 0.33)).yz * 0.020;
        g += noised(w.xz * 1.7 + vec2f(-t * 0.6, t * 0.45)).yz * 0.026 * f1;
        g += noised(w.xz * 6.1 + vec2f(t * 1.1, -t * 1.4)).yz * 0.020 * f2;
        g *= calm;
        for (var i = 0; i < 8; i++) {
            let q = uniforms.rings[i];
            let age = t - q.z;
            if (q.w <= 0.0 || age < 0.0 || age > 4.0) { continue; }
            let d = w.xz - q.xy;
            let l = max(length(d), 0.05);
            let x = l - age * 3.1;
            let a = q.w * exp(-x * x * 0.7) * exp(-age * 1.1) * (1.0 - smoothstep(0.2, 1.2, px));
            g += d / l * sin(x * 5.0) * a;
        }
        let N = normalize(vec3f(-g.x, 1.0, -g.y));

        // ---- ice at the rim: a slush collar, and brash drifting off it
        let edge = noise2(w.xz * 0.7 + uniforms.pond.z * 40.0) * 0.06 + noise2(w.xz * 2.3) * 0.02;
        let slush = smoothstep(0.90, 0.97, r + edge);
        let drift = vec2f(sin(t * 0.13), cos(t * 0.11)) * 0.5;
        let b = brash(w.xz * 0.85 + drift);
        let field = smoothstep(0.62, 0.9, r + edge * 2.0) * 0.8 + 0.12 * smoothstep(0.55, 0.8, noise2(w.xz * 0.11 + 5.0) * 0.5 + 0.5);
        let soft = max(px * 0.85, 0.02);
        let chip = (1.0 - smoothstep(-soft, soft, b.x)) * step(b.y, field);
        let rim = chip * smoothstep(-0.14, -0.01, b.x);
        let ice = clamp(max(slush, chip), 0.0, 1.0);

        let shadow = sunShadow(w, up, dist, ign(input.position.xy) * 6.28318530718);
        let sky = shIrradiance(up, uniforms.shR) * uniforms.ambientIntensity * INV_PI;
        let sun = uniforms.sunRadiance * INV_PI * max(L.y, 0.0) * shadow;

        // ---- light back out of the water: absorbed red first, then green
        let body = exp(-vec3f(1.9, 0.62, 0.34) * depth * 1.35);
        let bed = vec3f(0.30, 0.52, 0.60);
        let water = (sky + sun) * (bed * body * 0.42 + vec3f(0.002, 0.020, 0.052) * (1.0 - body.b));

        // ---- sky on the surface
        var R = reflect(-V, N);
        R.y = abs(R.y);
        let NdotV = clamp(dot(N, V), 0.02, 1.0);
        let F = fresnelSchlick(NdotV, vec3f(0.021)).r;
        let refl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), 0.6).rgb * uniforms.ambientIntensity;
        var c = water * (1.0 - F) + refl * F;
        // At night the sky ahead is green: curtains stretched down the water.
        if (uniforms.nightGlow.x > 0.0) {
            let az = atan2(R.x, R.z);
            let fold = noise2(vec2f(az * 5.0 + t * 0.05, 3.0 + t * 0.03)) * 0.5 + noise2(vec2f(az * 17.0 - t * 0.08, 9.0)) * 0.25 + 0.5;
            let lift = smoothstep(0.02, 0.22, R.y) * (1.0 - smoothstep(0.45, 0.95, R.y));
            c += vec3f(0.06, 0.95, 0.42) * uniforms.nightGlow.x * fold * fold * lift * (0.10 + F) * smoothstep(-0.2, 0.5, R.z);
        }
        let H = normalize(V + L);
        let rough = 0.09 + 0.1 * smoothstep(0.05, 0.6, px);
        if (L.y > 0.0) {
            c += uniforms.sunRadiance * distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough)
                * visSmithGGXCorrelated(NdotV, max(dot(N, L), 1e-3), rough)
                * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), vec3f(0.021)) * max(dot(N, L), 0.0) * shadow;
        }

        // ---- slush and brash over it
        let gs = noised(w.xz * 5.0);
        let NI = normalize(vec3f(-gs.y * 0.12, 1.0, -gs.z * 0.12));
        var albedo = mix(vec3f(0.42, 0.56, 0.64), vec3f(0.78, 0.84, 0.92), clamp(slush * (0.55 + 0.45 * gs.x) + chip * 0.8, 0.0, 1.0));
        albedo = mix(albedo, vec3f(0.30, 0.55, 0.66), rim * 0.7);
        let solid = albedo * INV_PI * (uniforms.sunRadiance * wrapDiffuse(dot(NI, L), 0.45) * shadow
            + shIrradiance(NI, uniforms.shR) * uniforms.ambientIntensity);
        c = mix(c, solid, ice * mix(0.93, 0.8, slush));
        // A rope of light sunk along the shore shines up through the slush.
        let rope = r + edge * 0.4 - 0.945;
        c += vec3f(0.02, 0.50, 0.85) * uniforms.nightGlow.y * (exp(-rope * rope * 900.0) + 0.22 * exp(-abs(rope) * 11.0))
            * mix(1.0, 0.7 + 0.5 * gs.x, ice);

        if (uniforms.spellLightCount > 0.5) {
            c += spellLightingSurface(w, mix(N, NI, ice), V, mix(vec3f(0.01, 0.03, 0.05), albedo, ice), vec3f(0.021),
                mix(0.13, 0.5, ice), 0.3, uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount);
        }
        col = c;
    }

    col = applyAerial(
        col, uniforms.cameraPos, w, -V, L, skyLUT, skyLUTSampler, uniforms.sunRadiance,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength
    );
    fragmentOutputs.color = vec4f(col, 1.0);
}
