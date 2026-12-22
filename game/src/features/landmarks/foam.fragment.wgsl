#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vUV: vec2f;
varying vUV2: vec2f;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let x = input.vUV.x;
    let age = input.vUV.y;
    let w = input.vWorld;
    let n = noise2(w.xz * 5.5) * 0.5 + 0.5;
    let m = noise2(w.xz * 17.0 + age) * 0.5 + 0.5;
    // Churned water down the middle, breaking into flecks; a crest on each side.
    // The older, the more of it the noise eats away.
    let k = clamp(age / 2.6, 0.0, 1.0);
    let lace = n * 0.45 + m * 0.25 + (noise2(w.xz * 1.6) * 0.5 + 0.5) * 0.45;
    let bend = x + 0.16 * noise2(w.xz * 1.9 + 4.0) * (0.3 + k);
    let churn = exp(-bend * bend * mix(16.0, 5.0, k)) * (1.0 - k * 0.55);
    let crest = exp(-pow((abs(bend) - 0.80) * 6.5, 2.0)) * (1.0 - k) * 0.52;
    let eaten = mix(0.36, 0.80, sqrt(k));
    var a = smoothstep(eaten - 0.18, eaten + 0.30, max(churn, crest) * (0.55 + 0.75 * lace)) * (1.0 - k * k) * (0.45 + 0.55 * m);
    a = clamp(a, 0.0, 1.0) * input.vUV2.y;
    const INV_PI: f32 = 0.31830988618;
    let up = vec3f(0.0, 1.0, 0.0);
    let albedo = vec3f(0.80, 0.87, 0.93);
    var c = albedo * INV_PI * (uniforms.sunRadiance * wrapDiffuse(uniforms.sunDir.y, 0.6) + shIrradiance(up, uniforms.shR) * uniforms.ambientIntensity);
    if (uniforms.spellLightCount > 0.5) {
        c += spellLightingSurface(w, up, normalize(uniforms.cameraPos - w), albedo, vec3f(0.02), 0.6, 0.6,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount);
    }
    fragmentOutputs.color = vec4f(c, a);
}
