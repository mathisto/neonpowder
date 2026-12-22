// Painted metal, bare metal, rubber, glass and lamps, for the machines and the
// lifts: the sun with shadows, the sky's light and its mirror image, the night
// light pool, haze. The maps hold what a panel is made of; `mat` says how it
// answers light. With HARD_GLASS the same surface is a pane: what it mirrors,
// over what is behind it.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec4f;
varying vViewDist: f32;
#ifdef HARD_NUMBER
varying vPlace: vec4f;
varying vFacing: vec3f;
var numerals: texture_2d<f32>;
var numeralsSampler: sampler;
/// On walls facing x, then z: along, up, height of a figure, how far out the wall is.
uniform plates: array<vec4f, 2>;
#endif

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
#ifndef HARD_GLASS
// Normal x, y and occlusion; color.
var formMap: texture_2d<f32>;
var formMapSampler: sampler;
var paintMap: texture_2d<f32>;
var paintMapSampler: sampler;
#endif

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
// Night glow, scaled like the rails' (see world/night.js glowMats).
uniform glow: f32;
uniform glowColor: vec3f;
uniform beaconColor: vec3f;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Beyond this a machine does not look up shadows: they are a texel or two.
const SHADOW_FAR: f32 = 110.0;
/// The lamp inside a cab.
const CAB_LAMP: vec3f = vec3f(1.0, 0.72, 0.42);
/// What the light bars give off by day, against the sun.
const DAY_LED: f32 = 0.10;

#ifdef HARD_NUMBER
/// How much of this point a two-figure number covers. `foot` is a pixel, meters.
fn numberAt(p: vec3f, n: vec3f, number: f32, foot: f32) -> f32 {
    let side = abs(n.x) > abs(n.z);
    let plate = uniforms.plates[select(1, 0, side)];
    let wall = select(p.z, p.x, side);
    if (plate.z <= 0.0 || abs(wall) < plate.w || abs(select(n.z, n.x, side)) < 0.6) { return 0.0; }
    // To the right of someone looking at it from outside.
    let u = select(-p.x, p.z, side) * sign(wall) - plate.x * sign(select(1.0, wall, side));
    let k = plate.z / 6.0;
    // Units: a figure is 3 wide and 6 high, the next one starts 4.4 on.
    let at = vec2f(u / k + 3.7, (p.y - plate.y) / k + 3.0);
    let first = at.x < 3.7;
    let x = at.x - select(4.4, 0.0, first);
    if (x < -0.7 || x > 3.7 || at.y < -0.7 || at.y > 6.7) { return 0.0; }
    let digit = select(i32(number + 0.5) % 10, i32(number + 0.5) / 10, first);
    let lod = log2(max(foot / k * 16.0, 1.0));
    return textureSampleLevel(numerals, numeralsSampler, vec2f((f32(digit) * 5.0 + 1.0 + x) / 50.0, (1.0 + at.y) / 8.0), lod).r;
}
#endif

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    var geoN = normalize(input.vNormal);
    var N = geoN;
    var rough = max(input.vMat.x, 0.05);
    let metal = input.vMat.y;
    let kind = input.vMat.z;
    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;

#ifdef HARD_GLASS
    // Both faces of a pane are seen: turn it to the eye.
    if (dot(N, V) < 0.0) { N = -N; geoN = -geoN; }
    let NdV = clamp(dot(N, V), 1e-3, 1.0);
    let R = reflect(-V, N);
    let F = 0.075 + 0.925 * pow(1.0 - NdV, 4.0);
    var mirror = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), 0.6).rgb * uniforms.ambientIntensity;
    // The hill across the way: a darker band under the sky.
    mirror *= mix(0.55, 1.0, smoothstep(-0.05, 0.10, R.y));
    var col = mirror * F;
    let H = normalize(V + L);
    let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), 0.09);
    col += sun * min(D * visSmithGGXCorrelated(NdV, max(dot(N, L), 1e-3), 0.09), 60.0) * F * max(dot(N, L), 0.0);
    // Frost creeping in from the frame would hide the inside: only a tint.
    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(world, N, V, vec3f(0.0), vec3f(0.05), 0.12, 0.0,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount);
    }
    let cover = clamp(F + (1.0 - F) * 0.22, 0.0, 1.0);
    fragmentOutputs.color = vec4f(col, cover);
#else
    let dp1 = dpdx(world); let dp2 = dpdy(world);
    let form = textureSample(formMap, formMapSampler, input.vUV);
    let paint = textureSample(paintMap, paintMapSampler, input.vUV).rgb;
    var albedo = pow(paint, vec3f(2.2));
    let ao = form.b * input.vMat.w;
    // On a glossy panel, what is painted near black is a grille and what is near white is frost: neither shines.
    let lo = min(albedo.r, min(albedo.g, albedo.b));
    let hi = max(albedo.r, max(albedo.g, albedo.b));
    rough = max(rough, 0.85 * max(smoothstep(0.30, 0.50, lo) * (1.0 - input.vMat.y), (1.0 - smoothstep(0.035, 0.075, hi)) * 0.75));

#ifdef HARD_NUMBER
    if (kind < 0.5 && input.vViewDist < 90.0) {
        // Under the frost, over the paint.
        let on = numberAt(input.vPlace.xyz, input.vFacing, input.vPlace.w, max(length(dp1), length(dp2))) * (1.0 - smoothstep(0.30, 0.50, lo));
        albedo = mix(albedo, vec3f(0.66, 0.68, 0.75), on);
        rough = mix(rough, 0.45, on);
    }
#endif
    // Black trim shows only what it mirrors, and a low sun is orange: keep it black.
    let ink = (1.0 - metal) * (1.0 - smoothstep(0.030, 0.075, max(albedo.r, max(albedo.g, albedo.b))));
    let sunOn = mix(sun, dot(sun, vec3f(0.2126, 0.7152, 0.0722)) * vec3f(0.88, 0.90, 1.12), ink * 0.85);

    // The maps' frame, from how the texture runs over the screen.
    let du1 = dpdx(input.vUV); let du2 = dpdy(input.vUV);
    let n2 = (form.rg * 2.0 - 1.0);
    let c2 = cross(dp2, N); let c1 = cross(N, dp1);
    let T = c2 * du1.x + c1 * du2.x;
    let B = c2 * du1.y + c1 * du2.y;
    let m = max(dot(T, T), dot(B, B));
    if (m > 1e-16 && dot(n2, n2) > 4e-4) {
        let s = sign(dot(dp1, c2)) * inverseSqrt(m);
        N = normalize(T * (n2.x * s) + B * (n2.y * s) + N * sqrt(max(0.04, 1.0 - dot(n2, n2))));
    }

    let NdL = dot(N, L);
    let NdV = clamp(dot(N, V), 1e-3, 1.0);
    var shadow = 1.0;
    if (input.vViewDist < SHADOW_FAR && dot(geoN, L) > -0.2) {
        let rot = ign(input.position.xy) * 6.28318530718;
        shadow = mix(sunShadow(world, geoN, input.vViewDist, rot), 1.0, smoothstep(SHADOW_FAR * 0.8, SHADOW_FAR, input.vViewDist));
    }

    let f0 = mix(vec3f(0.045 - 0.020 * ink), albedo, metal);
    let base = albedo * (1.0 - metal);
    var col = base * INV_PI * sunOn * wrapDiffuse(NdL, 0.08) * shadow;
    if (NdL > 0.0) {
        let H = normalize(V + L);
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
        let Vis = visSmithGGXCorrelated(NdV, NdL, rough);
        col += sunOn * min(D * Vis, 30.0) * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), f0) * NdL * shadow;
    }

    // The sky's light, and snow's from below.
    let up = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    let irr = shIrradiance(N, uniforms.shR) + shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * 0.35 * up;
    col += base * INV_PI * irr * uniforms.ambientIntensity * ao;
    col += moonRim(N, NdV, sun, uniforms.shR) * uniforms.ambientIntensity * ao * 0.6;
    let R = reflect(-V, N);
    let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), rough * 6.0).rgb;
    // Split-sum by Karis' fit, so rough paint does not turn silver at the edges.
    let r4 = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
    let a4 = min(r4.x * r4.x, exp2(-9.28 * NdV)) * r4.x + r4.y;
    let env = f0 * (-1.04 * a4 + r4.z) + vec3f(1.04 * a4 + r4.w);
    // Something stands in the way of the mirror image wherever it stands in the way of the light.
    let open = clamp(pow(NdV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
    col += sky * env * uniforms.ambientIntensity * open;

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(
            world, N, V, base, f0, rough, 0.1,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        ) * mix(1.0, ao, 0.6);
    }
    if (kind > 3.5 && kind < 4.5) {
        // Inside a cab: its own lamp, brightest near the roof.
        col += base * CAB_LAMP * uniforms.glow * (0.35 + 0.9 * ao) * (0.75 + 0.5 * N.y) * 10.0;
    }
    // At night a machine's own light bars spill over its paint.
    col += base * (uniforms.glowColor * 0.5 + uniforms.beaconColor * 0.4) * uniforms.glow * ao * (0.6 - 0.3 * N.y);

    col = applyAerial(
        col, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // Lamps go on after the haze: a lit line still reads through fog.
    if (kind > 0.5 && (kind < 3.5 || kind > 4.5)) {
        let far = 1.0 / (1.0 + input.vViewDist * 0.004);
        let day = dot(sun, vec3f(0.2126, 0.7152, 0.0722)) * DAY_LED;
        let core = 0.35 + 0.65 * NdV;
        if (kind < 1.5) {
            col += uniforms.glowColor * (uniforms.glow * 1.3 + day) * core * (0.6 + 0.4 * far);
        } else if (kind < 2.5) {
            col += uniforms.beaconColor * (uniforms.glow * 6.0 + day * 1.2) * core * (0.5 + 0.5 * far);
        } else if (kind < 3.5) {
            col += uniforms.beaconColor * (uniforms.glow * 1.6 + day) * core * (0.6 + 0.4 * far);
        } else if (kind < 5.5) {
            col += vec3f(1.0, 0.89, 0.76) * (uniforms.glow * 7.0 + day * 0.6) * core;
        } else {
            col += albedo * (uniforms.glow * 7.0 + day * 1.5);
        }
    }
    fragmentOutputs.color = vec4f(col, 1.0);
#endif
}
