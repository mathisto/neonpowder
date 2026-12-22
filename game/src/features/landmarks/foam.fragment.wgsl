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
    let churn = exp(-x * x * 14.0) * exp(-age * 0.95);
    let crest = exp(-pow((abs(x) - 0.86) * 9.0, 2.0)) * exp(-age * 1.35);
    let cut = 0.12 + age * 0.34;
    var a = smoothstep(cut, cut + 0.35, churn * (0.6 + n) + 0.0) * (0.45 + 0.55 * m) + crest * (0.35 + 0.65 * n) * 0.8;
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
