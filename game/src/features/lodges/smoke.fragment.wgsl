#include<snowNoise>
#include<snowShading>

varying vWorld: vec3f;
varying vAt: vec2f;
varying vLife: vec2f;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
uniform glow: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let r = length(input.vAt);
    let age = input.vLife.x;
    let n = noise2(input.vAt * 1.7 + vec2f(input.vLife.y * 31.0, -age * 3.0)) * 0.6 + noise2(input.vAt * 4.1 + vec2f(age * 2.0, input.vLife.y * 17.0)) * 0.3;
    var a = smoothstep(1.0, 0.15, r + n * 0.55);
    a *= smoothstep(0.0, 0.06, age) * (1.0 - age) * (1.0 - age) * 0.30;
    let V = normalize(uniforms.cameraPos - input.vWorld);
    let through = pow(clamp(dot(V, -uniforms.sunDir), 0.0, 1.0), 4.0);
    let sky = shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity;
    var c = vec3f(0.62, 0.62, 0.64) * 0.31830988618 * (uniforms.sunRadiance * (0.45 + 1.2 * through) + sky);
    // The fire below shows on the first of it.
    c += vec3f(1.0, 0.45, 0.15) * uniforms.glow * 0.25 * exp(-age * 14.0);
    fragmentOutputs.color = vec4f(c * a, a);
}
