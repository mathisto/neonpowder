// Fur, cloth, bone and raw meat, lit like everything else on the hill: sun with
// cascaded shadows, sky, the night light pool, and the same haze as the snow.
// Blood soaks in from where the vertex mask says, with a ragged edge, and is
// wet: it turns the surface dark red and glossy.

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vLocal: vec3f;
varying vNormal: vec3f;
varying vColor: vec4f;
varying vViewDist: f32;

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
uniform glow: f32;
uniform glowColor: vec3f;
uniform eyeColor: vec3f;
/// How much blood it has on it, 0..1, and how furry it is, 0..1.
uniform stain: f32;
uniform fuzz: f32;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Value noise pulled out to fill 0..1.
fn n01(p: vec3f) -> f32 {
    return clamp(noise3(p) * 0.9 + 0.5, 0.0, 1.0);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    var N = normalize(input.vNormal);
    if (dot(N, V) < 0.0) { N = mix(-N, N, uniforms.fuzz * 0.5); N = normalize(N + V * 0.02); }
    let geoN = N;
    let mask = input.vColor.a;
    var albedo = input.vColor.rgb;
    var rough = mix(0.72, 0.85, uniforms.fuzz);
    var f0 = 0.035;
    var wet = 0.0;
    let p = input.vLocal;

    if (mask < 0.96) {
        let n = n01(p * 7.0);
        let n2 = n01(p * vec3f(31.0, 17.0, 31.0) + 5.0);
        let t = 0.12 + 0.88 * (n * 0.6 + n2 * 0.4);
        let k = mask * uniforms.stain * 1.35;
        wet = smoothstep(t - 0.1, t + 0.06, k) * step(0.001, k);
        albedo = mix(albedo, vec3f(0.17, 0.003, 0.006) * (0.65 + 0.7 * n2), wet * 0.94);
    } else if (mask > 2.5 && mask < 3.5) {
        // Muscle: long fibres, fat between them, wet all over.
        let fib = n01(p * vec3f(60.0, 9.0, 60.0));
        let fat = smoothstep(0.62, 0.8, n01(p * 23.0));
        albedo = mix(vec3f(0.20, 0.004, 0.008), vec3f(0.42, 0.020, 0.022), fib);
        albedo = mix(albedo, vec3f(0.60, 0.30, 0.17), fat * 0.5);
        wet = 1.0;
        N = normalize(N + (vec3f(fib) - 0.5) * 0.35);
    } else if (mask > 3.5) {
        let n = n01(p * 19.0);
        wet = smoothstep(n - 0.12, n + 0.12, uniforms.stain * 0.8) * 0.85;
        albedo = mix(albedo, vec3f(0.24, 0.006, 0.008), wet);
        rough = 0.4;
    } else if (mask < 1.5) {
        rough = 0.15;
        f0 = 0.05;
    }
    rough = mix(rough, mix(0.2, 0.42, uniforms.fuzz), wet);
    f0 = mix(f0, 0.05, wet);

    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-3, 1.0);
    let rot = ign(input.position.xy) * 6.28318530718;
    var shadow = 1.0;
    if (NdotL > -0.4) { shadow = sunShadow(world, geoN, input.vViewDist, rot); }

    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;
    let furry = uniforms.fuzz * (1.0 - wet);
    var col = albedo * INV_PI * sun * wrapDiffuse(NdotL, mix(0.12, 0.4, furry)) * shadow;
    // Fur lit from behind: the edge glows.
    let rim = pow(1.0 - NdotV, 3.0);
    col += albedo * sun * rim * furry * 0.35 * clamp(dot(-V, L) * 0.5 + 0.5, 0.0, 1.0) * mix(0.3, 1.0, shadow);

    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, rough);
        col += sun * D * Vis * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), vec3f(f0)) * NdotL * shadow;
    }

    var irr = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let up = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irr += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 0.35 * up;
    col += albedo * INV_PI * irr;
    let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(reflect(-V, N)), sqrt(rough) * 6.0).rgb;
    col += sky * fresnelSchlickRough(NdotV, vec3f(f0), rough) * uniforms.ambientIntensity * mix(0.12, 0.8, wet);

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(
            world, N, V, albedo, vec3f(f0), rough, mix(0.2, 0.4, furry),
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    col = applyAerial(
        col, uniforms.cameraPos, world, -V, L, skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength
    );

    if (mask > 0.96 && mask < 1.5) {
        col += uniforms.glowColor * uniforms.glow * (0.35 + 0.65 * rim);
    } else if (mask > 1.5 && mask < 2.5) {
        col += uniforms.eyeColor * uniforms.glow * 7.0;
    }
    fragmentOutputs.color = vec4f(col, 1.0);
}
