// -----------------------------------------------------------------------------
// Everyone's clothes: the player (character/character.js) and the other riders
// (npc/crowd.js, with NPC defined).
//
// One material program with sixteen slots. The model carries a slot per vertex
// (borders are cut into the mesh, so they stay sharp at any distance), a normal
// map with the folds and seams, and an occlusion map. What a slot is made of
// comes from two rows: albedo and roughness in `matAlbedo`, and in `matParams`
//
//   x  sheen: light caught at the edge by fibers. A little on a shell, more on knits.
//   y  specular strength, 1 for a plain dielectric. Woven cloth scatters most of it: a third.
//   z  how much light comes through thin cloth.
//   w  the close-up surface: 0 smooth, 1 ripstop nylon, 2 knit, 3 grained leather and rubber.
//
// A sponsored jacket carries its brand's marks (character/worn.wgsl).
//
// Two slots are special. 8 is the goggle lens, a mirror with the sky, the snow
// and a line of peaks in it, going from its own color to the next one round
// the wheel as it curves away. 11 is reflective tape: silver by day, and at
// night it throws the lamps' light back whatever way it faces.
//
// Shadows, aerial perspective and the light pool are the snow's own code from
// shared includes, so a rider sits in the same light as the field.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>
#include<wornMark>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;         // (slot, how much of it is sleeve; the crowd: pattern + 0.9 of that)
varying vBind: vec3f;        // place on the clothes, bind pose, meters
varying vViewDist: f32;
#ifdef NPC
varying vMark: f32;          // brand on the jacket + 1, and 16 times what only gear.js reads
#endif

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;

/// Normal x and y in red and green, occlusion in blue (core/model.js).
var detailTex: texture_2d<f32>;
var detailTexSampler: sampler;
/// The brands' marks (brands/brands.js), or one clear texel.
var brandTex: texture_2d<f32>;
var brandTexSampler: sampler;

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

const LENS: i32 = 8;
const TAPE: i32 = 11;
/// Per slot: rgb = albedo, a = roughness.
#ifdef NPC
/// As many riders as the crowd has slots (npc/crowd.js).
const SLOTS: i32 = 27;
/// Their first eight slots, rider after rider, then their other eight, so one draw dresses them all.
uniform matAlbedo: array<vec4f, 432>;
#else
uniform matAlbedo: array<vec4f, 16>;
/// Whose name is on the jacket, -1 for nobody's.
uniform jacketBrand: f32;
uniform jacketCut: f32;
uniform snowZones: array<vec4f, 2>;
uniform snowDust: f32;
#endif
uniform matParams: array<vec4f, 16>;

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform sssStrength: f32;
uniform screenSize: vec2f;

uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Charlie sheen distribution. `roughness` here is the fibre roughness, and it
/// wants to be high — 0.3 or below turns the rim into a hard line.
fn dCharlie(NdotH: f32, roughness: f32) -> f32 {
    let invR = 1.0 / max(0.05, roughness);
    let cos2h = NdotH * NdotH;
    let sin2h = max(1.0 - cos2h, 1e-4);
    return (2.0 + invR) * pow(sin2h, invR * 0.5) / (2.0 * PI);
}

/// Ashikhmin's visibility term — cheap, and the only one that keeps sheen
/// energy sane at grazing angles where the whole lobe lives.
fn vAshikhmin(NdotV: f32, NdotL: f32) -> f32 {
    return 1.0 / max(1e-4, 4.0 * (NdotL + NdotV - NdotL * NdotV));
}

/// The surface close up: a normal in xy and a cavity in z, `uv` in meters.
fn micro(kind: f32, uv: vec2f) -> vec3f {
    if (kind < 1.5) {
        // Ripstop: a fine weave with a heavier thread every 5 mm.
        let g = uv * 200.0;
        let d = abs(fract(g) - 0.5) - 0.5;
        let line = exp(-d * d * 90.0);
        let s = sign(fract(g) - 0.5);
        let t = uv * 6.28318530718 * 900.0;
        return vec3f(s * line * 0.55 + 0.10 * cos(t), 1.0 - 0.10 * max(line.x, line.y));
    }
    if (kind < 2.5) {
        // Knit: columns of leaning loops.
        let p = uv * vec2f(330.0, 210.0);
        let side = sign(fract(p.x) - 0.5);
        let row = fract(p.y + abs(fract(p.x) - 0.5) * 1.3);
        let a = sin(fract(p.x * 2.0) * 3.14159265);
        return vec3f(cos(fract(p.x * 2.0) * 3.14159265) * 0.9, (row - 0.5) * 0.8 * side, 0.62 + 0.38 * a);
    }
    let q = noise2(uv * 420.0);
    return vec3f(q * 0.55, noise2(uv * 420.0 + 17.0) * 0.55, 1.0 - 0.12 * abs(q));
}

/// Karis' analytic split-sum environment BRDF.
///
/// Not an optimisation — a correction. Multiplying prefiltered sky radiance by
/// `fresnelSchlickRough` alone overestimates badly at grazing angles on a rough
/// surface: the roughness clamp makes the reflectance run to `1 - roughness`
/// there, which for wool is 0.2 of the *whole sky* on every silhouette pixel.
/// The result was a navy robe rendering as pale grey whenever the camera looked
/// across it, with a dark albedo that had nothing to do with the outcome.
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
        case 10: { return select(0, 5, abs(p.y - 1.14 - 0.65 * abs(p.x)) < 0.053); }
        case 11: { return select(0, 5, (!body && p.y < 1.16) || (body && p.y < 1.015)); }
        case 12: { return select(0, 1, p.y < 1.17); }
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

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // Hems, tails and the hood show both sides. Mirrored toward the viewer, the normal stays
    // smooth where cloth turns away, as in an armpit folded in on itself.
    var N = normalize(input.vNormal);
    N -= V * 2.0 * min(dot(N, V), 0.0);
    let dp1 = dpdx(world);
    let dp2 = dpdy(world);
    let geoN = N;
    let dbx = dpdx(input.vBind);
    let dby = dpdy(input.vBind);

    let slotAll = i32(input.vAux.x + 0.5);
    let slot = slotAll % 16;
#ifdef NPC
    let kind = i32(floor(input.vAux.y + 0.02));
    let sleeve = (input.vAux.y - f32(kind)) / 0.9;
    let brand = (i32(input.vMark + 0.5) & 15) - 1;
    let wears = jacketSlot(slot, kind, sleeve, input.vBind);
    var alb4 = uniforms.matAlbedo[(slotAll / 16) * 8 + wears + select(SLOTS * 8 - 8, 0, wears < 8)];
    if (kind == 8 && slot < 2) {
        // Plaid: bands both ways, darker where they cross.
        let q = abs(fract(input.vBind.xy * vec2f(9.0, 9.0) + vec2f(input.vBind.z * 9.0, 0.0)) - 0.5);
        alb4 = vec4f(alb4.rgb * select(1.0, 0.32, q.x < 0.16) * select(1.0, 0.32, q.y < 0.16), alb4.a);
    }
#else
    let sleeve = input.vAux.y;
    let brand = i32(round(uniforms.jacketBrand));
    // A sponsor has our three stripes off the back before its own name goes on.
    let stripes = brand >= 0 && brand != BRAND_HOUSE && slot == 5 && sleeve < 0.5 && input.vBind.z < -0.05 && input.vBind.y < 1.24;
    let wears = jacketSlot(select(slot, 0, stripes), i32(round(uniforms.jacketCut)), sleeve, input.vBind);
    var alb4 = uniforms.matAlbedo[wears];
#endif
    if (brand >= 0 && (slot < 2 || slot == 5)) {
        if (brand == WORN_PRINTED && wears == 1 && textureDimensions(brandTex).x > 1u) {
            alb4 = vec4f(wornPrint(brandTex, brandTexSampler, brand, input.vBind, sleeve, dbx, dby), alb4.a);
        }
        let m = wornMark(brandTex, brandTexSampler, brand, input.vBind, sleeve, dbx, dby);
        alb4 = vec4f(mix(alb4.rgb, m.rgb, m.a), alb4.a);
    }
    let par = uniforms.matParams[slot];
    var albedo = alb4.rgb;
    var roughness = alb4.a;
    // Cloth, whatever roughness its outfit asks for, is matte: no thread lies flat enough to shine.
    let cloth = par.w > 0.5 && par.w < 2.5;
    if (cloth) { roughness = max(roughness, 0.80); }
    let sheenAmt = par.x;
    let transmit = par.z;
    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;

    // -------------------------------------------------- folds, seams, surface
    let map = textureSample(detailTex, detailTexSampler, input.vUV).rgb;
    let duv1 = dpdx(input.vUV);
    let duv2 = dpdy(input.vUV);
    let TB = uvFrame(N, dp1, dp2, duv1, duv2);
    var nxy = map.xy * 2.0 - 1.0;
    // With no shine to draw them, folds are told by shade alone.
    if (cloth) { nxy *= 1.35; }
    let nz = sqrt(max(1.0 - dot(nxy, nxy), 0.04));
    N = normalize(N * nz + TB[0] * nxy.x + TB[1] * nxy.y);
    var ao = map.b;

    // The weave, only where a thread is wider than a pixel. The UVs' own scale
    // differs from piece to piece, so meters come from the derivatives.
    if (par.w > 0.5 && input.vViewDist < 12.0) {
        let mPerUv = sqrt(length(cross(dp1, dp2)) / max(abs(duv1.x * duv2.y - duv2.x * duv1.y), 1e-14));
        let scale = exp2(round(log2(clamp(mPerUv, 0.25, 8.0)) * 2.0) * 0.5);
        let foot = max(length(dp1), length(dp2));
        if (cloth) {
            // Creases a hand wide and the mottle of the dye, which outlast the thread as the rider moves off.
            let q = input.vUV * scale;
            let soft = 1.0 - smoothstep(0.004, 0.014, foot);
            let c = vec2f(noise2(q * 46.0), noise2(q * 46.0 + 31.0)) + 0.6 * vec2f(noise2(q * 118.0 + 7.0), noise2(q * 118.0 + 53.0)) * (1.0 - smoothstep(0.002, 0.006, foot));
            N = normalize(N + (TB[0] * c.x + TB[1] * c.y) * 0.075 * soft);
            albedo *= 1.0 + 0.10 * soft * noise2(q * 82.0 + 91.0);
            // The heavier thread of the ripstop as a grid of darker lines, 6 mm apart.
            let line = abs(fract(q * 166.0) - 0.5);
            let grid = smoothstep(0.36, 0.47, max(line.x, line.y));
            albedo *= 1.0 - select(0.0, 0.10, par.w < 1.5) * grid * (1.0 - smoothstep(0.0012, 0.0032, foot));
        }
        let fade = 1.0 - smoothstep(0.0006, 0.0018, foot);
        if (fade > 0.001) {
            let m = micro(par.w, input.vUV * scale);
            N = normalize(N + (TB[0] * m.x + TB[1] * m.y) * 0.16 * fade);
            ao *= mix(1.0, m.z, fade * 0.7);
        }
    }

#ifndef NPC
    // Cuffs catch spray, the high points collect falling snow. All masks
    // live on the garment so a turn or flip cannot slide the powder around.
    if (slot == 0 || slot == 1 || slot == 7 || slot == 12 || slot == 15 || slot == 5 || (slot == 3 && input.vBind.y < 1.25)) {
        let p = input.vBind;
        let limbs = uniforms.snowZones[0];
        let body = uniforms.snowZones[1];
        let side = smoothstep(-0.055, 0.055, p.x);
        let shin = mix(limbs.x, limbs.y, side) * (1.0 - smoothstep(0.27, 0.76, p.y) * 0.85);
        let torso = mix(body.y, body.x, smoothstep(-0.06, 0.06, p.z));
        let pants = mix(shin, body.z, smoothstep(0.50, 0.88, p.y));
        let coat = mix(body.z, torso, smoothstep(0.88, 1.18, p.y));
        let arm = mix(limbs.z, limbs.w, side);
        let contact = mix(mix(pants, coat, smoothstep(0.72, 0.90, p.y)), arm, smoothstep(0.18, 0.75, sleeve));
        let high = smoothstep(1.29, 1.46, p.y) * (1.0 - smoothstep(1.47, 1.55, p.y)) + smoothstep(1.62, 1.74, p.y);
        let deposit = mix(contact, body.w, smoothstep(1.49, 1.60, p.y)) + uniforms.snowDust * high;
        if (deposit > 0.02) {
            // Coarse clumps with a granular edge, softening at grazing angles.
            let q = p.xy + p.z * vec2f(0.71, -0.83);
            let pixel = max(length(dbx), length(dby));
            let ridge = noise2(q * 16.0) + 0.55 * noise2(q * 63.0 + 3.0) * (1.0 - smoothstep(0.008, 0.024, pixel));
            let width = 0.10 + min(0.25, pixel * 9.0);
            let caught = 0.53 * deposit + 0.42 * (1.0 - ao) + ridge * 0.70;
            let cover = smoothstep(0.54 - width, 0.54 + width, caught) * smoothstep(0.02, 0.33, deposit);
            albedo = mix(albedo, vec3f(0.73, 0.79, 0.86), cover * 0.94);
            roughness = mix(roughness, 0.92, cover);
        }
    }
#endif

    // ------------------------------------------------------------- lighting
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let noiseRot = ign(input.position.xy) * 6.28318530718;

    var shadow = 1.0;
    if (NdotL > -0.4) {
        // The shadow maps hold flat faces under this smooth shading, and where the light
        // grazes them a face would shade itself: look from a little off the cloth there.
#ifdef NPC
        let off = 0.016;
#else
        let off = 0.008;
#endif
        shadow = sunShadow(world + geoN * off * (1.0 - clamp(dot(geoN, L), 0.0, 1.0)), geoN, input.vViewDist, noiseRot);
        // The last of the sun along a surface is where the filter's grain shows: let it fade out.
        shadow *= smoothstep(-0.05, 0.16, dot(geoN, L));
    }

    var color = vec3f(0.0);
    if (slot == LENS) {
        // A mirrored lens. Its color turns to the next one round the wheel
        // toward the edge and the top, as a coating does with the angle.
        let R = reflect(-V, N);
        let at = input.vBind.xy;
        let turn = smoothstep(0.15, 0.95, (1.0 - NdotV) * 0.9 + 0.38 * at.y + 0.22 * abs(at.x));
        let tint = mix(albedo, albedo.gbr, turn);
        let fres = 0.62 + 0.38 * pow(1.0 - NdotV, 4.0);
        color = hillMirror(R, 0.5) * tint * fres;
        // Dark glass behind the coating.
        color += tint * 0.02 * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * INV_PI;
        // The sun in it, as a small hard star.
        let H = normalize(V + L);
        let spec = distributionGGX(clamp(dot(N, H), 0.0, 1.0), 0.16);
        color += sun * min(spec, 60.0) * 0.05 * mix(tint, vec3f(1.0), 0.6) * max(NdotL, 0.0) * shadow;
        // The frame's shade round the rim.
        let r = max(abs(at.x), abs(at.y));
        color *= 1.0 - 0.45 * smoothstep(0.80, 1.0, r);
        if (uniforms.spellLightCount > 0.5) {
            color += spellLightingSurface(
                world, N, V, vec3f(0.0), mix(tint, vec3f(1.0), 0.35) * 0.7, 0.13, 0.0,
                uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
            );
            // A mirror shows a lamp however far off it is: a point and the glow around it.
            for (var i = 0; i < i32(uniforms.spellLightCount); i++) {
                let to = normalize(uniforms.spellLightPos[i].xyz - world);
                let c = uniforms.spellLightCol[i].rgb;
                let near = max(dot(R, to), 0.0);
                let glint = 1.6 * pow(near, 1800.0) + 0.10 * pow(near, 90.0);
                color += c / max(max(c.r, max(c.g, c.b)), 1e-3) * min(max(c.r, max(c.g, c.b)), 1.0) * mix(tint, vec3f(1.0), 0.5) * glint;
            }
        }
    } else {
        // Fabric is not opaque at the scale of a fiber, so its shadow edge is soft.
        let diff = wrapDiffuse(NdotL, 0.12);
        color = albedo * INV_PI * sun * diff * shadow * mix(1.0, ao, select(0.35, 0.6, cloth));

        if (transmit > 0.001) {
            let back = backScatter(N, L, V, 0.4, 4.0, 1.0);
            color += sun * albedo * back * transmit * uniforms.sssStrength * mix(0.35, 1.0, shadow);
        }

        let f0 = vec3f(0.04 * par.y);
        if (NdotL > 0.0) {
            let H = normalize(V + L);
            let NdotH = clamp(dot(N, H), 0.0, 1.0);
            let VdotH = clamp(dot(V, H), 0.0, 1.0);
            let D = distributionGGX(NdotH, roughness);
            let Vis = visSmithGGXCorrelated(NdotV, max(NdotL, 1e-4), roughness);
            color += sun * D * Vis * fresnelSchlick(VdotH, f0) * NdotL * shadow * ao;

            // Sheen, gated to the edge: Charlie's lobe is near its peak almost
            // everywhere, and unguarded it is a veil over the whole garment.
            let sheenTint = mix(vec3f(1.0), normalize(albedo + 1e-4), 0.5);
            let ds = dCharlie(NdotH, 0.55);
            let graze = 0.16 + 0.84 * pow(1.0 - NdotV, 1.6);
            let lobe = min(ds * vAshikhmin(NdotV, max(NdotL, 1e-4)) * NdotL, 0.25);
            color += sun * sheenTint * lobe * graze * sheenAmt * shadow;
        }

        // Sky, and the bounce off the snow, which lights a rider from below
        // almost as much as the sky does from above.
        var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
        let up = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
        irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 0.40 * up;
        color += albedo * INV_PI * irradiance * ao;

        let rim = pow(1.0 - NdotV, 4.0);
        color += shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * INV_PI * rim * sheenAmt * 0.5 * ao;

        color += moonRim(N, NdotV, sun, uniforms.shR) * uniforms.ambientIntensity * ao;

        let R = reflect(-V, N);
        let mip = sqrt(roughness) * 6.0;
        let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), mip).rgb;
        color += skyRefl * envBRDFApprox(f0, roughness, NdotV) * uniforms.ambientIntensity * ao * ao;

        if (uniforms.spellLightCount > 0.5) {
            // Wrapped harder than the sun: a lamp ten meters off is a broad source.
            color += spellLightingSurface(
                world, N, V, albedo, f0, roughness, 0.35,
                uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
            ) * ao;
            if (slot == TAPE) {
                // Glass beads send light back where it came from, and the lamps stand behind every camera.
                for (var i = 0; i < min(8, i32(uniforms.spellLightCount)); i++) {
                    let d = uniforms.spellLightPos[i].xyz - world;
                    let att = spellAttenuation(dot(d, d), uniforms.spellLightPos[i].w);
                    color += spellRadiance(uniforms.spellLightCol[i], normalize(d)) * att * albedo * (0.35 + 0.65 * NdotV) * 1.6;
                }
            }
        }
    }

    // ------------------------------------------------------- aerial perspective
    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    fragmentOutputs.color = vec4f(color, 1.0);
}
