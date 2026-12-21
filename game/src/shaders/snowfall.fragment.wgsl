// -----------------------------------------------------------------------------
// Ambient snowfall: shading.
//
// A flake is a few pixels across, so it is shaded as a tiny tumbling crystal
// rather than as a sphere: a diffuse term averaged over orientations, the
// strong forward scatter that makes snow glitter when it falls between the eye
// and the sun, the sky's ambient, and the floodlights. Outside a lamp's cone
// at night a flake is lit only by the moon, so the lit-snow-in-the-beam look
// comes out of the same light pool the spray reads, with no special case.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vCorner: vec2f;
varying vAlpha: f32;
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

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;

uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let r2 = dot(input.vCorner, input.vCorner);
    if (r2 > 1.0) { discard; }
    // Soft round falloff. At 1.5 px this is a blob, which is what a flake is.
    let alpha = input.vAlpha * (1.0 - r2) * (1.0 - r2) * 0.9;
    if (alpha < 0.003) { discard; }

    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, V, input.vViewDist, noiseRot);

    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;
    let albedo = vec3f(0.93, 0.95, 0.99);

    // Diffuse, averaged over a tumbling plate: brighter on the lit side, never black.
    let mu = dot(-V, L);
    var color = albedo * INV_PI * sun * shadow * (0.5 - 0.3 * mu);
    // Forward scatter, the glitter looking toward the sun. Same caution as the
    // spray: a phase function is not a radiance multiplier, so the scale is small.
    color += sun * albedo * phaseMie(mu, 0.6) * 0.5 * shadow;
    // Sky light, which keeps a flake in shadow blue rather than grey.
    color += albedo * INV_PI * shIrradiance(V, uniforms.shR) * uniforms.ambientIntensity;

    // The floodlights. A flake inside a beam is the brightest thing in it.
    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingParticle(
            world, V, albedo,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    fragmentOutputs.color = vec4f(color, alpha);
}
