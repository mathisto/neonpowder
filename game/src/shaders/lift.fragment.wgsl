// Chairlift steel, chairs and their riders: painted metal lit by the sun, the
// SH sky and the night light pool, faded into the haze with the same aerial
// perspective the snow uses, so a lift line half a kilometre off sits in the
// air instead of on top of it. At night the haul ropes glow as cyan LED lines
// (the rails' color: cyan marks what can be ridden) and each tower top carries
// a magenta beacon.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vColor: vec4f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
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

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let N = normalize(input.vNormal);
    let V = normalize(uniforms.cameraPos - input.vWorld);
    let L = uniforms.sunDir;
    let albedo = input.vColor.rgb;
    let mask = input.vColor.a;
    let rough = 0.42;

    const INV_PI: f32 = 0.31830988618;
    let ndl = max(dot(N, L), 0.0);
    var col = albedo * INV_PI * uniforms.sunRadiance * wrapDiffuse(dot(N, L), 0.15);
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Painted steel: a soft Blinn lobe.
    let H = normalize(L + V);
    let gloss = 2.0 / (rough * rough) - 2.0;
    let spec = pow(max(dot(N, H), 0.0), gloss) * (gloss + 8.0) / 25.13 * 0.04;
    col += uniforms.sunRadiance * spec * ndl;

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(
            input.vWorld, N, V, albedo, vec3f(0.04), rough, 0.2,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    col = applyAerial(
        col, uniforms.cameraPos, input.vWorld, -V, L,
        skyLUT, skyLUTSampler, uniforms.sunRadiance,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // Emission goes on after the haze: a lit line still reads through fog,
    // only a little dimmer with distance.
    if (uniforms.glow > 0.0 && mask > 0.5) {
        let far = 1.0 / (1.0 + distance(uniforms.cameraPos, input.vWorld) * 0.004);
        if (mask < 1.5) {
            col += uniforms.glowColor * uniforms.glow * (0.6 + 0.4 * far);
        } else if (mask > 2.5) {
            // Edges of a ramp that goes over something: magenta, at the ropes' strength.
            col += uniforms.beaconColor * uniforms.glow * 1.6 * (0.6 + 0.4 * far);
        } else {
            col += uniforms.beaconColor * uniforms.glow * 6.0 * (0.5 + 0.5 * far);
        }
    }

    fragmentOutputs.color = vec4f(col, 1.0);
}
