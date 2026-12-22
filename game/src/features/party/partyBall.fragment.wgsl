// Packed snow with something burning inside: lit like the snow outside, with
// cracks that widen and go from cyan through amber to red as the fuse runs.

#include<snowNoise>
#include<snowShading>

varying vWorld: vec3f;
varying vLocal: vec3f;
varying vNormal: vec3f;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
uniform heat: f32;
uniform beat: f32;
uniform power: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let P = input.vLocal;
    // Lumps: tilt the normal by the noise's slope.
    let e = 0.03;
    let n0 = noise3(P * 5.0);
    let g = vec3f(noise3(P * 5.0 + vec3f(e * 5.0, 0.0, 0.0)), noise3(P * 5.0 + vec3f(0.0, e * 5.0, 0.0)), noise3(P * 5.0 + vec3f(0.0, 0.0, e * 5.0))) - vec3f(n0);
    let N = normalize(input.vNormal - g * 2.2);
    let V = normalize(uniforms.cameraPos - input.vWorld);
    let albedo = vec3f(0.86, 0.89, 0.95) * (0.82 + 0.18 * n0);
    var col = albedo * 0.3183 * uniforms.sunRadiance * wrapDiffuse(dot(N, uniforms.sunDir), 0.3);
    col += albedo * 0.3183 * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    let h = uniforms.heat;
    let cold = vec3f(0.1, 0.85, 1.0);
    let warm = vec3f(1.0, 0.5, 0.08);
    let hot = vec3f(1.0, 0.09, 0.05);
    let glow = mix(mix(cold, warm, smoothstep(0.15, 0.55, h)), hot, smoothstep(0.55, 0.95, h));
    let c = abs(noise3(P * 3.1 + vec3f(7.3)) - noise3(P * 3.1 + vec3f(1.7, 9.1, 4.4)));
    let width = 0.05 + 0.16 * h;
    let crack = 1.0 - smoothstep(width * 0.35, width, c);
    let rim = pow(1.0 - max(dot(normalize(input.vNormal), V), 0.0), 2.5);
    let pulse = 0.55 + 0.75 * uniforms.beat;
    col = mix(col, glow * uniforms.power * 1.5 * pulse, crack);
    col += glow * uniforms.power * pulse * (rim * 0.7 + 0.08 + 0.35 * h * h * uniforms.beat);
    fragmentOutputs.color = vec4f(col, 1.0);
}
