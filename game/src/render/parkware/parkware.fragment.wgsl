// The park's hardware (render/parkware/parkware.js): painted and bare steel,
// cloth, plastic, light tubes, lamps, and the packed snow of a ramp's edges.
//
// The metal follows render/hardware/hardware.fragment.wgsl, the machines' and
// lifts' material; the snow follows snow.fragment.wgsl, so that a ramp's cut
// edge and the hill it stands on are one stuff.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>
#include<brandMark>
#include<parkwareSoft>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec4f;
varying vTint: vec4f;
varying vViewDist: f32;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
// Normal x, y, and occlusion of a piece or bareness of a trim; color.
var formMap: texture_2d<f32>;
var formMapSampler: sampler;
var paintMap: texture_2d<f32>;
var paintMapSampler: sampler;
// The hill's snow grain: normal x, y, and cavity.
var detailTex: texture_2d<f32>;
var detailTexSampler: sampler;
// The sponsors' marks, or one empty texel until they are loaded.
var brandTex: texture_2d<f32>;
var brandTexSampler: sampler;

uniform cameraPos: vec3f;
uniform breeze: vec3f;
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
uniform sssStrength: f32;
uniform sssRadius: f32;
// Night glow, scaled like the rails' (see world/night.js glowMats).
uniform glow: f32;
uniform glowColor: vec3f;
uniform beaconColor: vec3f;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Beyond this no shadow is looked up: it is a texel or two.
const SHADOW_FAR: f32 = 130.0;
/// What the tubes give off by day, against the sun.
const DAY_LED: f32 = 0.10;

fn grain(p: vec2f, k: f32, dx: vec2f, dy: vec2f) -> vec3f {
    let d = textureSampleGrad(detailTex, detailTexSampler, p * k, dx * k, dy * k).xy * 2.0 - 1.0;
    return vec3f(d, sqrt(max(0.0, 1.0 - dot(d, d))));
}

/// The hill's grain at one scale, laid on from above and, where it is steep, from the sides.
fn snowDetail(world: vec3f, N: vec3f, k: f32, steep: f32, dx: vec3f, dy: vec3f) -> vec3f {
    let top = grain(world.xz, k, dx.xz, dy.xz);
    if (steep < 0.01) { return top; }
    let w = abs(N);
    let all = grain(world.xy, k, dx.xy, dy.xy) * w.z + grain(world.zy, k, dx.zy, dy.zy) * w.x + top * w.y;
    return normalize(mix(top, all / (w.x + w.y + w.z), steep));
}

/// Packed snow, lit as the terrain is (see snow.fragment.wgsl).
fn snowLight(world: vec3f, N: vec3f, V: vec3f, L: vec3f, albedo: vec3f, ao: f32, shadow: f32, NdL: f32, NdV: f32) -> vec3f {
    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;
    var c = albedo * INV_PI * sun * wrapDiffuse(NdL, 0.62) * shadow;
    c += snowSubsurface(N, L, V, sun, 0.8, uniforms.sssStrength, uniforms.sssRadius) * albedo * mix(0.42, 1.0, shadow);
    let bounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    let irr = shIrradiance(N, uniforms.shR) + shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * 0.28 * bounce * albedo;
    c += albedo * INV_PI * irr * uniforms.ambientIntensity;
    let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(reflect(-V, N)), 4.7).rgb;
    c += sky * fresnelSchlickRough(NdV, vec3f(0.028), 0.62) * uniforms.ambientIntensity;
    if (uniforms.spellLightCount > 0.5) {
        c += spellLighting(world, N, V, albedo, 0.8, uniforms.sssStrength, uniforms.sssRadius,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount);
    }
    return c * ao * mix(vec3f(1.0), vec3f(0.55, 0.72, 1.0), (1.0 - ao) * 0.95);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    if (softGone(input.vMat.z, world - uniforms.cameraPos, input.position.xy, uniforms.breeze.z)) { discard; }
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let geoN = normalize(input.vNormal);
    var N = geoN;
    let code = round(input.vMat.z * 31.875);
    let trim = code > 15.5;
    let kind = select(code, code - 16.0, trim);
    let snow = kind > 6.5;
    let cloth = kind > 3.5 && kind < 4.5;
    let sponsor = kind > 5.5 && kind < 6.5;
    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;
    let far = smoothstep(4.0, 28.0, input.vViewDist);

    let form = textureSample(formMap, formMapSampler, input.vUV);
    let paint = textureSample(paintMap, paintMapSampler, input.vUV).rgb;
    var albedo = pow(paint, vec3f(2.2));
    var ao = input.vMat.w;
    var rough = max(input.vMat.x, 0.05);
    var metal = input.vMat.y;
    let du1 = dpdx(input.vUV); let du2 = dpdy(input.vUV);
    var n2 = (form.rg * 2.0 - 1.0);
    var feather = false;
    if (sponsor) {
        // Its number and which of its marks: Kit.brand.
        let word = i32(round(input.vMat.y * 255.0));
        let brand = word & 15;
        let piece = (word >> 4u) & 7;
        metal = 0.0;
        rough = input.vMat.x;
        albedo = brandCloth(brand);
        if (piece == 5) {
            // One sheet, read from both sides: whether its uv come out mirrored on
            // the screen says which side this is. The name runs up it, the badge is above.
            feather = true;
            n2 = vec2f(0.0);
            ao = 1.0;
            let side = select(1.0, -1.0, du1.x * du2.y - du1.y * du2.x < 0.0);
            var p = vec2f(input.vUV.y, 0.5 - side * input.vUV.x);
            var px = vec2f(du1.y, -side * du1.x);
            var py = vec2f(du2.y, -side * du2.x);
            var mark = BRAND_WORDMARK;
            if (input.vUV.y > 1.02) {
                const SIZE = 1.3;
                mark = BRAND_BADGE;
                p = vec2f(side * input.vUV.x / SIZE + 0.5, (input.vUV.y - 1.05) * 6.0 / SIZE);
                px = vec2f(side * du1.x, du1.y * 6.0) / SIZE;
                py = vec2f(side * du2.x, du2.y * 6.0) / SIZE;
            }
            if (textureDimensions(brandTex).x > 1u) { albedo = brandPrint(brandTex, brandTexSampler, brand, mark, p, px, py); }
        } else if (piece > 3) {
            // No mark: the trims' own cloth, dyed. Its tones are hem and folds below the middle, eyelets above.
            albedo = mix(albedo * mix(0.45, 1.0, clamp(paint.r * 2.0, 0.0, 1.0)), vec3f(0.80, 0.80, 0.84), clamp(paint.r * 2.0 - 1.0, 0.0, 1.0));
        } else {
            n2 = vec2f(0.0);
            if (textureDimensions(brandTex).x > 1u) {
                if (piece == BRAND_PATTERN) { albedo = brandPattern(brandTex, brandTexSampler, brand, input.vUV, du1, du2); }
                else { albedo = brandPrint(brandTex, brandTexSampler, brand, piece, input.vUV, du1, du2); }
            }
        }
        // Ink on vinyl is never as white as snow, nor as bright as a lamp.
        albedo *= 0.86;
    } else if (trim) {
        // From far off a worn rail has to read as its color: the wear closes over,
        // and so do the marks on teal and violet paint. White is a print: leave it.
        let bare = form.b * (1.0 - 0.9 * far * step(0.001, input.vTint.a));
        albedo = mix(mix(albedo, vec3f(0.94), far * max(form.b, 0.6 * step(0.001, input.vTint.a) * step(input.vTint.r, 0.5))) * input.vTint.rgb, albedo, bare);
        metal = mix(metal, 0.9, bare);
        rough = mix(rough, 0.34, bare);
        // Nor may the sky's shine along it wash the color out.
        rough = mix(rough, 0.8, far * step(0.001, input.vTint.a));
    } else {
        ao *= form.b;
        albedo *= input.vTint.rgb;
    }
    // The maps' snow, as bright as the hill's where it is groomed.
    if (snow) { albedo *= vec3f(1.042, 1.021, 1.007); }
    if (cloth) {
        // Printed: the map has tones, from ink over the cloth's own dye to white.
        let ink = mix(vec3f(0.030, 0.016, 0.060), vec3f(0.92, 0.030, 0.40), input.vMat.y);
        // Dyed cloth is deeper than a tube of its color, the pale dyes most: white has to read on it.
        let dye = input.vTint.rgb * (0.62 - 0.35 * dot(input.vTint.rgb, vec3f(0.2126, 0.7152, 0.0722)));
        albedo = mix(mix(ink, dye, clamp(paint.r * 2.0, 0.0, 1.0)), vec3f(0.80, 0.80, 0.84), clamp(paint.r * 2.0 - 1.0, 0.0, 1.0));
        metal = 0.0;
        rough = input.vMat.x;
    }
    // What is near white on a coated thing is frost: it does not shine.
    let lo = min(albedo.r, min(albedo.g, albedo.b));
    if (kind < 0.5) { rough = max(rough, 0.8 * smoothstep(0.30, 0.50, lo) * (1.0 - metal)); }

    // The maps' frame, from how the texture runs over the screen.
    let dp1 = dpdx(world); let dp2 = dpdy(world);
    let c2 = cross(dp2, N); let c1 = cross(N, dp1);
    let T = c2 * du1.x + c1 * du2.x;
    let B = c2 * du1.y + c1 * du2.y;
    let m = max(dot(T, T), dot(B, B));
    if (m > 1e-16 && dot(n2, n2) > 4e-4) {
        let s = sign(dot(dp1, c2)) * inverseSqrt(m);
        // A strip is squeezed across: on snow, whose combed ridges run along it, give that back.
        let k = select(1.0, min(sqrt(m / max(dot(B, B), 1e-16)), 4.0), snow && trim);
        N = normalize(T * (n2.x * s) + B * (n2.y * s * k) + N * sqrt(max(0.04, 1.0 - dot(n2, n2))));
    }

    if (snow) {
        // The hill's grain over it, as snow.fragment.wgsl lays it on.
        let px = max(length(vec2f(length(dp1.xz), length(dp2.xz))), 1e-4);
        let steep = smoothstep(0.25, 0.6, 1.0 - geoN.y);
        var d = vec3f(0.0, 0.0, 1.0);
        let up = vec3f(0.0, 0.0, 1.0);
        let f0 = 1.0 - smoothstep(0.004, 0.02, px);
        if (f0 > 0.001) { d = blendNormalRNM(d, mix(up, snowDetail(world, geoN, 7.5, steep, dp1, dp2), f0)); }
        let f1 = 1.0 - smoothstep(0.02, 0.12, px);
        if (f1 > 0.001) { d = blendNormalRNM(d, mix(up, snowDetail(world, geoN, 1.7, steep, dp1, dp2), f1 * 0.85)); }
        let f2 = 1.0 - smoothstep(0.1, 0.7, px);
        if (f2 > 0.001) { d = blendNormalRNM(d, mix(up, snowDetail(world, geoN, 0.31, steep, dp1, dp2), f2 * 0.6)); }
        let side = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(N.y) > 0.99), N));
        N = normalize(N + side * d.x + cross(N, side) * d.y);
        let cavity = textureSampleGrad(detailTex, detailTexSampler, world.xz * 1.7, dp1.xz * 1.7, dp2.xz * 1.7).z;
        ao *= mix(1.0, cavity, 0.35 * (1.0 - smoothstep(0.02, 0.25, px)));
    }

    // A flag has its light side toward whoever looks.
    if (feather && dot(N, V) < 0.0) { N = -N; }
    let NdL = dot(N, L);
    let NdV = clamp(dot(N, V), 1e-3, 1.0);
    var shadow = 1.0;
    if (input.vViewDist < SHADOW_FAR && (feather || dot(geoN, L) > -0.2)) {
        let rot = ign(input.position.xy) * 6.28318530718;
        // A flag's shadow does not wave with it: look past where it would fall on itself.
        shadow = mix(sunShadow(world + L * select(0.0, 0.4, feather), geoN, input.vViewDist, rot), 1.0, smoothstep(SHADOW_FAR * 0.8, SHADOW_FAR, input.vViewDist));
    }

    var col = vec3f(0.0);
    if (snow) {
        if (NdL > 0.0) {
            let H = normalize(V + L);
            col = sun * distributionGGX(clamp(dot(N, H), 0.0, 1.0), 0.58) * visSmithGGXCorrelated(NdV, NdL, 0.58)
                * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), vec3f(0.028)) * NdL * shadow * ao;
        }
        col += snowLight(world, N, V, L, albedo, ao, shadow, NdL, NdV);
    } else {
        let f0 = mix(vec3f(0.045), albedo, metal);
        let base = albedo * (1.0 - metal);
        // The sun shines through thin cloth.
        col = base * INV_PI * sun * max(wrapDiffuse(NdL, 0.08), select(0.0, -0.45 * NdL, feather)) * shadow;
        if (NdL > 0.0) {
            let H = normalize(V + L);
            let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
            let Vis = visSmithGGXCorrelated(NdV, NdL, rough);
            col += sun * min(D * Vis, 30.0) * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), f0) * NdL * shadow;
        }

        // The sky's light, and snow's from below.
        let up = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
        let irr = shIrradiance(N, uniforms.shR) + shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * 0.35 * up;
        col += base * INV_PI * irr * uniforms.ambientIntensity * ao;
        let R = reflect(-V, N);
        let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), rough * 6.0).rgb;
        // Split-sum by Karis' fit, so rough paint does not turn silver at the edges.
        let r4 = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
        let a4 = min(r4.x * r4.x, exp2(-9.28 * NdV)) * r4.x + r4.y;
        let env = f0 * (-1.04 * a4 + r4.z) + vec3f(1.04 * a4 + r4.w);
        // Something stands in the way of the mirror image wherever it stands in the way of the light.
        let open = clamp(pow(NdV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
        col += sky * env * uniforms.ambientIntensity * open * (1.0 - 0.9 * far * step(0.001, input.vTint.a));

        if (uniforms.spellLightCount > 0.5) {
            col += spellLightingSurface(
                world, N, V, base, f0, rough, 0.1,
                uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
            ) * mix(1.0, ao, 0.6);
        }
    }
    // A tube beside it throws its light on the paint. From far off, where a tube
    // is thinner than a pixel, more of it does, and by day too: a rail in the
    // shade has to be seen from 60 m.
    let day = dot(sun, vec3f(0.2126, 0.7152, 0.0722)) * DAY_LED;
    col += albedo * mix(vec3f(0.35), input.vTint.rgb, 0.8) * input.vTint.a
        * (uniforms.glow * (0.7 + 1.5 * far) + day * (0.1 + 1.4 * far));

    col = applyAerial(
        col, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // Light goes on after the haze: a lit line still reads through fog.
    if (kind > 0.5 && !snow && !cloth && !sponsor) {
        let dim = 1.0 / (1.0 + input.vViewDist * 0.004);
        // Glass: brightest where it is looked at square, and clips are dark.
        let core = (0.45 + 0.55 * NdV) * select(1.0, clamp(albedo.g * 1.4 + albedo.r * 0.6, 0.0, 1.0), trim);
        if (kind < 1.5) {
            col += mix(uniforms.glowColor, vec3f(0.7), 0.35) * (uniforms.glow * 0.72 + day * 0.22) * core * (0.6 + 0.4 * dim);
        } else if (kind < 2.5) {
            col += uniforms.beaconColor * (uniforms.glow * 6.0 + day * 1.2) * core * (0.5 + 0.5 * dim);
        } else if (kind < 3.5) {
            col += mix(uniforms.beaconColor, vec3f(0.7), 0.35) * (uniforms.glow * 0.82 + day * 0.22) * core * (0.6 + 0.4 * dim);
        } else {
            col += vec3f(1.0, 0.89, 0.76) * albedo * (uniforms.glow * 30.0 + day * 0.4);
        }
    }
    fragmentOutputs.color = vec4f(col, 1.0);
}
