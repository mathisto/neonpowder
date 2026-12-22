// Painted steel and neon tube, lit like the lifts (lift.fragment.wgsl). Glow
// mask: 0 none, 1 cyan, 2 magenta, 3 acid lime, 4 white; the uv's x is a phase
// in turns that runs with time, its y how strongly the tube pulses with it.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vColor: vec4f;
varying vPhase: vec2f;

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
uniform glow: f32;
// Strength of the tubes by day, and seconds for the running lights.
uniform dayGlow: f32;
uniform clock: f32;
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

    const INV_PI: f32 = 0.31830988618;
    var col = albedo * INV_PI * uniforms.sunRadiance * wrapDiffuse(dot(N, L), 0.15);
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let H = normalize(L + V);
    col += uniforms.sunRadiance * pow(max(dot(N, H), 0.0), 9.3) * 0.028 * max(dot(N, L), 0.0);

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(
            input.vWorld, N, V, albedo, vec3f(0.04), 0.42, 0.2,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    col = applyAerial(
        col, uniforms.cameraPos, input.vWorld, -V, L,
        skyLUT, skyLUTSampler, uniforms.sunRadiance,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    if (mask > 0.5) {
        var tint = vec3f(0.05, 0.85, 1.0);
        if (mask > 3.5) { tint = vec3f(0.9, 0.92, 1.0); }
        else if (mask > 2.5) { tint = vec3f(0.62, 1.0, 0.06); }
        else if (mask > 1.5) { tint = vec3f(1.0, 0.06, 0.6); }
        // A bright head with a tail behind it, running toward higher phase.
        let run = fract(input.vPhase.x - uniforms.clock);
        // A pulse of 2 or more marks a fitting in the dark: brighter by day too.
        let hot = step(1.5, input.vPhase.y);
        let pulse = mix(1.0, 0.22 + 2.4 * run * run * run, input.vPhase.y - 2.0 * hot);
        let far = 1.0 / (1.0 + distance(uniforms.cameraPos, input.vWorld) * 0.0022);
        // Tubes are hot in the middle, where they face the eye.
        let face = pow(max(dot(N, V), 0.0), 2.0);
        let power = uniforms.glow * 2.6 * (1.0 + 1.3 * hot) + uniforms.dayGlow * (1.0 + 2.2 * hot);
        col += (tint * (0.65 + 0.6 * face) + 0.22 * face * face) * power * pulse * (0.55 + 0.45 * far);
    }

    fragmentOutputs.color = vec4f(col, 1.0);
}
