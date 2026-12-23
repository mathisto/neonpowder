#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vViewDist: f32;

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
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;
var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;

#include<snowShadowLookup>

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let N = normalize(input.vNormal);
    let V = normalize(uniforms.cameraPos - input.vWorld);
    let sun = uniforms.sunRadiance;
    let albedo = vec3f(0.905, 0.925, 0.950);
    let shadow = sunShadow(input.vWorld, N, input.vViewDist, ign(input.position.xy) * 6.2831853);
    let diffuse = sun * wrapDiffuse(dot(N, uniforms.sunDir), 0.55) * shadow;
    let ambient = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    var color = albedo * 0.318309886 * (diffuse + ambient);
    color += snowSubsurface(N, uniforms.sunDir, V, sun, 0.32, 0.16, 1.5) * albedo * mix(0.2, 1.0, shadow);
    if (uniforms.spellLightCount > 0.5) {
        color += spellLighting(input.vWorld, N, V, albedo, 0.32, 0.16, 1.5,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount);
    }
    color = applyAerial(color, uniforms.cameraPos, input.vWorld, -V, uniforms.sunDir,
        skyLUT, skyLUTSampler, sun, uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength);
    fragmentOutputs.color = vec4f(color, 1.0);
}
