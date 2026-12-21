// Christmas decorations: glass string-light bulbs, glossy baubles and a gold
// star. By day they are colored glass and metal in the same sun, sky and
// shadow as the tree they hang on. At night the bulbs and the star light up:
// emission is added after the haze, as on the lift cables, so a lit tree still
// reads through fog, and the bloom picks it up.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAux: vec4f;
varying vViewDist: f32;
varying vFade: f32;
varying vFrame: f32;
varying vTwinkle: f32;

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

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
/// Bulb emission at full night, scaled like the rail glow. 0 by day.
uniform decorGlow: f32;

#include<snowShadowLookup>

fn treeFadeDiscard(fragCoord: vec2f, fade: f32, frame: f32) -> bool {
    if (fade >= 0.999) { return false; }
    let q = fragCoord + 5.588238 * frame;
    let n = fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715))));
    return n >= fade;
}

/// Bulb colors: warm white, red, green, blue, amber.
fn bulbColor(i: f32) -> vec3f {
    if (i < 0.5) { return vec3f(1.0, 0.72, 0.38); }
    if (i < 1.5) { return vec3f(1.0, 0.04, 0.03); }
    if (i < 2.5) { return vec3f(0.06, 0.85, 0.12); }
    if (i < 3.5) { return vec3f(0.08, 0.22, 1.0); }
    return vec3f(1.0, 0.42, 0.03);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    if (treeFadeDiscard(input.position.xy, input.vFade, input.vFrame)) { discard; }
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    var N = normalize(input.vNormal);
    if (dot(N, V) < 0.0) { N = -N; }
    let part = input.vAux.x;
    let ci = input.vAux.y;

    var albedo = vec3f(0.0);
    var f0 = vec3f(0.04);
    var gloss = 180.0;
    var emissive = vec3f(0.0);
    let far = 1.0 / (1.0 + input.vViewDist * 0.004);
    if (part < 4.5) {
        // Bulb: tinted glass. Lit, it glows and blooms; unlit, a colored gem.
        let c = bulbColor(ci);
        albedo = c * 0.7;
        f0 = vec3f(0.06);
        emissive = c * uniforms.decorGlow * 8.0 * input.vTwinkle * (0.6 + 0.4 * far);
    } else if (part < 5.5) {
        // Bauble: red lacquered glass, or gold and silver mirror.
        if (ci < 0.5) {
            albedo = vec3f(0.42, 0.012, 0.02);
            f0 = vec3f(0.05);
            gloss = 260.0;
        } else if (ci < 1.5) {
            albedo = vec3f(0.06, 0.04, 0.01);
            f0 = vec3f(0.95, 0.66, 0.25);
            gloss = 140.0;
        } else {
            albedo = vec3f(0.05);
            f0 = vec3f(0.9, 0.91, 0.94);
            gloss = 160.0;
        }
        // At night they catch the string lights round them.
        emissive = (albedo + f0 * 0.6) * uniforms.decorGlow * 0.25 * (0.5 + 0.5 * pow(1.0 - max(dot(N, V), 0.0), 2.0));
    } else {
        // The star: polished gold, lit from inside at night.
        albedo = vec3f(0.2, 0.13, 0.03);
        f0 = vec3f(1.0, 0.74, 0.3);
        gloss = 90.0;
        emissive = vec3f(1.0, 0.7, 0.22) * uniforms.decorGlow * 5.0 * (0.5 + 0.5 * far);
    }

    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let noiseRot = ign(input.position.xy) * 6.28318530718;
    var shadow = 1.0;
    if (NdotL > 0.0) {
        shadow = sunShadow(world, N, input.vViewDist, noiseRot);
    }
    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;
    var color = albedo * INV_PI * sun * max(NdotL, 0.0) * shadow;
    color += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // A tight sun highlight, and the sky in the glass.
    let H = normalize(L + V);
    let F = f0 + (vec3f(1.0) - f0) * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
    let spec = pow(max(dot(N, H), 0.0), gloss) * (gloss + 8.0) / 25.13;
    color += sun * F * spec * max(NdotL, 0.0) * shadow;
    let R = reflect(-V, N);
    let Fe = f0 + (vec3f(1.0) - f0) * pow(1.0 - NdotV, 5.0);
    color += Fe * shIrradiance(R, uniforms.shR) * uniforms.ambientIntensity * INV_PI * mix(0.5, 1.0, shadow);

    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );
    color += emissive;

    fragmentOutputs.color = vec4f(color, 1.0);
}
