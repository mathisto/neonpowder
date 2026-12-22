// People aboard the machines (render/people/people.js). A shorter copy of
// shaders/char.fragment.wgsl as the crowd uses it: the same clothes, palettes,
// patterns and goggles, without the weave seen under a meter away. Added to it:
// designs on boards and skis, and the lamp inside a cab. A sponsor's name goes on
// a jacket as it does there (character/worn.wgsl), and along a board or a ski.

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>
#include<wornMark>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec3f;
varying vBind: vec3f;
varying vMark: vec2f;        // brand on the jacket, on the board or skis; -1 for none
varying vViewDist: f32;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
/// Normal x and y, occlusion: the crowd's clothes (crowd.webp).
var detailTex: texture_2d<f32>;
var detailTexSampler: sampler;
/// The brands' marks (brands/brands.js), or one clear texel.
var brandTex: texture_2d<f32>;
var brandTexSampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
/// Night, 0 by day (world/night.js glowMats).
uniform glow: f32;
/// Twenty outfits' first eight slots, then their other eight: rgb, roughness.
uniform matAlbedo: array<vec4f, 320>;
/// Sheen, specular, light through, close-up surface (character/palette.js).
uniform matParams: array<vec4f, 16>;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

const YOKE: i32 = 1;
const TRIM: i32 = 5;
const GEAR: i32 = 6;
const LENS: i32 = 8;
const TAPE: i32 = 11;
/// Beyond this no shadows are looked up: they are a texel or two.
const SHADOW_FAR: f32 = 110.0;
/// The lamp inside a cab, as in hardware.fragment.wgsl.
const CAB_LAMP: vec3f = vec3f(1.0, 0.72, 0.42);

fn envBRDFApprox(f0: vec3f, roughness: f32, NdotV: f32) -> vec3f {
    let c0 = vec4f(-1.0, -0.0275, -0.572, 0.022);
    let c1 = vec4f(1.0, 0.0425, 1.04, -0.04);
    let r = vec4f(roughness) * c0 + c1;
    let a004 = min(r.x * r.x, exp2(-9.28 * NdotV)) * r.x + r.y;
    return f0 * (-1.04 * a004 + r.z) + (1.04 * a004 + r.w);
}

/// Tangent and bitangent from the screen's derivatives, along +u and +v
/// whichever way the UVs are laid. Zero where a part has no UVs.
fn uvFrame(N: vec3f, dp1: vec3f, dp2: vec3f, duv1: vec2f, duv2: vec2f) -> mat2x3f {
    let det = duv1.x * duv2.y - duv2.x * duv1.y;
    if (abs(det) < 1e-14) { return mat2x3f(vec3f(0.0), vec3f(0.0)); }
    let k = sign(det);
    var T = (dp1 * duv2.y - dp2 * duv1.y) * k;
    var B = (dp2 * duv1.x - dp1 * duv2.x) * k;
    T -= N * dot(N, T);
    B -= N * dot(N, B);
    return mat2x3f(T * inverseSqrt(max(dot(T, T), 1e-20)), B * inverseSqrt(max(dot(B, B), 1e-20)));
}

/// The jacket's pattern: which slot a point of the shell takes its color from.
/// `kind` is an index into PATTERNS (npc/wardrobe.js), `sleeve` 0 to 1.
fn jacketSlot(slot: i32, kind: i32, sleeve: f32, p: vec3f) -> i32 {
    if (slot > 1) { return slot; }
    if (kind == 0) { return slot; }
    let body = sleeve < 0.5;
    switch (kind) {
        case 2: { return select(1, 5, p.y < 1.14 && body); }
        case 3: { return select(0, 1, !body); }
        case 4: { return select(0, 5, body && abs(p.y - 1.235) < 0.05); }
        case 5: { return select(0, 5, p.y + 0.7 * p.x < 1.15); }
        case 6: { return select(0, 1, fract(p.y * 7.0) < 0.5); }
        case 7: {
            let n = noise3(p * 9.0) + 0.35 * noise3(p * 23.0);
            return select(select(0, 1, n > 0.10), 5, n < -0.17);
        }
        case 9: { return select(select(0, 1, p.x > 0.0), select(1, 5, p.x > 0.0), p.y < 1.17); }
        default: { return 0; }
    }
}
/// What a mirror on this hill sees along R: the sky, a line of peaks with
/// forest under it, and snow lit by the sun and the sky.
fn hillMirror(R: vec3f, blur: f32) -> vec3f {
    let az = atan2(R.x, R.z);
    let ridge = 0.07 + 0.055 * noise2(vec2f(az * 2.3, 3.0)) + 0.02 * noise2(vec2f(az * 9.0, 7.0));
    let up = vec3f(0.0, 1.0, 0.0);
    let skyC = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(normalize(vec3f(R.x, max(R.y, 0.02), R.z))), blur).rgb * uniforms.ambientIntensity;
    let snow = vec3f(0.80, 0.86, 0.95) * 0.3183 * (uniforms.sunRadiance * max(uniforms.sunDir.y, 0.0) * 1.1 + shIrradiance(up, uniforms.shR) * uniforms.ambientIntensity);
    let peaks = mix(snow * vec3f(0.42, 0.50, 0.66), skyC, 0.35);
    let trees = snow * vec3f(0.10, 0.14, 0.17);
    let line = -0.03 + 0.016 * noise2(vec2f(az * 31.0, 1.0));
    var c = mix(peaks, skyC, smoothstep(ridge - 0.012, ridge + 0.012, R.y));
    c = mix(trees, c, smoothstep(line - 0.01, line + 0.014, R.y));
    return mix(snow * (0.75 + 0.25 * smoothstep(-0.9, -0.1, R.y)), c, smoothstep(-0.115, -0.085, R.y));
}

/// Where a board or a pair of skis shows its second color. `p` is across and along, meters.
fn design(kind: i32, p: vec2f) -> bool {
    switch (kind) {
        case 0: { return abs(p.y) > 0.42; }
        case 1: { return p.y + p.x * 1.6 > 0.12; }
        case 2: { return abs(p.x) < 0.022 || abs(p.y) > 0.62; }
        case 3: { return fract(p.y * 2.3 + abs(p.x) * 2.0) < 0.34; }
        default: { return p.y < -0.1; }
    }
}

/// A sponsor's board or ski at (across, along) from its middle, meters: the name along
/// the base and along a ski, the brand's cloth on top of a board.
fn sponsoredGear(brand: i32, ski: bool, base: bool, p: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
    // Whoever sees the base has the other hand on the right.
    let s = select(-1.0, 1.0, base);
    if (ski || base) {
        let size = select(vec2f(1.14, 0.19), vec2f(0.62, 0.075), ski);
        let k = vec2f(1.0, s) / size;
        return brandPrint(brandTex, brandTexSampler, brand, BRAND_WORDMARK, p.yx * k + 0.5, dx.yx * k, dy.yx * k) * WORN_DYE;
    }
    let k = vec2f(1.0, s) / vec2f(0.62, 0.31);
    return brandPattern(brandTex, brandTexSampler, brand, p.yx * k + 0.5, dx.yx * k, dy.yx * k) * WORN_DYE;
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    var N = normalize(input.vNormal);
    N -= V * 2.0 * min(dot(N, V), 0.0);
    let geoN = N;
    let dp1 = dpdx(world);
    let dp2 = dpdy(world);
    let dbx = dpdx(input.vBind);
    let dby = dpdy(input.vBind);

    let slotAll = i32(input.vAux.x + 0.5);
    let slot = slotAll % 16;
    let outfit = slotAll / 16;
    let gear = input.vAux.y < -0.5;
    let kind = i32(floor(input.vAux.y + 0.02));
    let sleeve = (input.vAux.y - f32(kind)) / 0.9;
    var wears = slot;
    if (gear) {
        if (slot == GEAR && design(outfit % 5, input.vBind.xz) != (input.vBind.y > 0.5)) { wears = TRIM; }
    } else {
        wears = jacketSlot(slot, kind, sleeve, input.vBind);
    }
    var alb4 = uniforms.matAlbedo[outfit * 8 + wears + select(152, 0, wears < 8)];
    if (kind == 8 && slot <= YOKE) {
        // Plaid: bands both ways, darker where they cross.
        let q = abs(fract(input.vBind.xy * 9.0 + vec2f(input.vBind.z * 9.0, 0.0)) - 0.5);
        alb4 = vec4f(alb4.rgb * select(1.0, 0.32, q.x < 0.16) * select(1.0, 0.32, q.y < 0.16), alb4.a);
    }
    let brand = i32(round(select(input.vMark.x, input.vMark.y, gear)));
    if (brand >= 0 && textureDimensions(brandTex).x > 1u) {
        if (gear) {
            let ski = input.vAux.y < -1.5;
            let base = input.vBind.y > 0.5;
            if (slot == GEAR) { alb4 = vec4f(sponsoredGear(brand, ski, base, input.vBind.xz, dbx.xz, dby.xz), alb4.a); }
        } else if (slot <= YOKE || slot == TRIM) {
            if (brand == WORN_PRINTED && wears == YOKE) {
                alb4 = vec4f(wornPrint(brandTex, brandTexSampler, brand, input.vBind, sleeve, dbx, dby), alb4.a);
            }
            let m = wornMark(brandTex, brandTexSampler, brand, input.vBind, sleeve, dbx, dby);
            alb4 = vec4f(mix(alb4.rgb, m.rgb, m.a), alb4.a);
        }
    }
    let albedo = alb4.rgb;
    // Cloth is matte, as in char.fragment.wgsl.
    let cloth = !gear && uniforms.matParams[slot].w > 0.5 && uniforms.matParams[slot].w < 2.5;
    let rough = select(select(alb4.a, max(alb4.a, 0.80), cloth), 0.34, gear);
    let par = uniforms.matParams[slot];
    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;

    // Folds and seams.
    let map = textureSample(detailTex, detailTexSampler, input.vUV).rgb;
    let TB = uvFrame(N, dp1, dp2, dpdx(input.vUV), dpdy(input.vUV));
    let nxy = (map.xy * 2.0 - 1.0) * select(1.0, 1.35, cloth);
    N = normalize(N * sqrt(max(1.0 - dot(nxy, nxy), 0.04)) + TB[0] * nxy.x + TB[1] * nxy.y);
    let ao = map.b;

    let NdL = dot(N, L);
    let NdV = clamp(dot(N, V), 1e-4, 1.0);
    var shadow = 1.0;
    if (NdL > -0.4 && input.vViewDist < SHADOW_FAR) {
        let rot = ign(input.position.xy) * 6.28318530718;
        shadow = sunShadow(world + geoN * 0.016 * (1.0 - clamp(dot(geoN, L), 0.0, 1.0)), geoN, input.vViewDist, rot);
        shadow = mix(shadow, 1.0, smoothstep(SHADOW_FAR * 0.8, SHADOW_FAR, input.vViewDist)) * smoothstep(-0.05, 0.16, dot(geoN, L));
    }

    let up = vec3f(0.0, 1.0, 0.0);
    let irr = (shIrradiance(N, uniforms.shR) + shIrradiance(up, uniforms.shR) * 0.40 * clamp(-N.y * 0.5 + 0.5, 0.0, 1.0)) * uniforms.ambientIntensity;
    var col = vec3f(0.0);
    if (slot == LENS) {
        let at = input.vBind.xy;
        let turn = smoothstep(0.15, 0.95, (1.0 - NdV) * 0.9 + 0.38 * at.y + 0.22 * abs(at.x));
        let tint = mix(albedo, albedo.gbr, turn);
        col = hillMirror(reflect(-V, N), 0.5) * tint * (0.62 + 0.38 * pow(1.0 - NdV, 4.0));
        let spec = distributionGGX(clamp(dot(N, normalize(V + L)), 0.0, 1.0), 0.16);
        col += sun * min(spec, 60.0) * 0.05 * mix(tint, vec3f(1.0), 0.6) * max(NdL, 0.0) * shadow;
        col *= 1.0 - 0.45 * smoothstep(0.80, 1.0, max(abs(at.x), abs(at.y)));
        if (uniforms.spellLightCount > 0.5) {
            col += spellLightingSurface(world, N, V, vec3f(0.0), mix(tint, vec3f(1.0), 0.35) * 0.7, 0.13, 0.0,
                uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount);
        }
    } else {
        col = albedo * INV_PI * sun * wrapDiffuse(NdL, 0.12) * shadow * mix(1.0, ao, select(0.35, 0.6, cloth));
        let f0 = vec3f(0.04 * par.y);
        if (NdL > 0.0) {
            let H = normalize(V + L);
            let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
            col += sun * D * visSmithGGXCorrelated(NdV, max(NdL, 1e-4), rough) * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), f0) * NdL * shadow * ao;
        }
        // Sheen: light caught by fibers at the edge.
        let rim = pow(1.0 - NdV, 4.0) * par.x;
        col += moonRim(N, NdV, sun, uniforms.shR) * uniforms.ambientIntensity * ao;
        col += (irr * 0.5 + sun * shadow * max(NdL, 0.0) * 0.6) * mix(vec3f(1.0), normalize(albedo + 1e-4), 0.5) * INV_PI * rim * ao;
        col += albedo * INV_PI * irr * ao;
        let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(reflect(-V, N)), sqrt(rough) * 6.0).rgb;
        col += sky * envBRDFApprox(f0, rough, NdV) * uniforms.ambientIntensity * ao * ao;
        if (uniforms.spellLightCount > 0.5) {
            col += spellLightingSurface(world, N, V, albedo, f0, rough, 0.35,
                uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount) * ao;
            if (slot == TAPE) {
                for (var i = 0; i < min(8, i32(uniforms.spellLightCount)); i++) {
                    let d = uniforms.spellLightPos[i].xyz - world;
                    let att = spellAttenuation(dot(d, d), uniforms.spellLightPos[i].w);
                    col += spellRadiance(uniforms.spellLightCol[i], normalize(d)) * att * albedo * (0.35 + 0.65 * NdV) * 1.6;
                }
            }
        }
        if (input.vAux.z > 0.5) {
            col += albedo * CAB_LAMP * uniforms.glow * (0.35 + 0.9 * ao) * (0.75 + 0.5 * N.y) * 10.0;
        }
    }
    col = applyAerial(
        col, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );
    fragmentOutputs.color = vec4f(col, 1.0);
}
