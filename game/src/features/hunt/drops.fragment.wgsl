// A drop of blood: thin at the rim, where light comes through it bright red,
// near black in the middle, with one wet highlight. Mist is only the red.

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vData: vec4f;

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
    let q = input.vData.xy;
    let kind = input.vData.z;
    let r2 = dot(q, q);
    if (r2 > 1.0) { discard; }
    let V = normalize(uniforms.cameraPos - input.vWorld);
    let r = sqrt(r2);
    let mist = select(0.0, 1.0, kind > 0.5 && kind < 1.5);
    var a = input.vData.w * mix(1.0 - smoothstep(0.72, 1.0, r), pow(1.0 - r, 1.6) * (0.6 + 0.8 * (noise2(input.vWorld.xy * 9.0 + input.vWorld.z * 7.0) * 0.5 + 0.5)), mist);
    let thick = sqrt(1.0 - r2);
    var albedo = mix(vec3f(0.34, 0.006, 0.010), vec3f(0.075, 0.002, 0.004), thick);
    albedo = mix(albedo, vec3f(0.36, 0.016, 0.02), mist);
    let N = normalize(V * (0.35 + thick) + vec3f(q.x * 0.5, q.y * 0.9, 0.0));
    let L = uniforms.sunDir;
    let back = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0);
    var col = albedo * 0.3183 * uniforms.sunRadiance * (0.35 + 0.65 * wrapDiffuse(dot(N, L), 0.6));
    col += vec3f(0.6, 0.012, 0.015) * uniforms.sunRadiance * back * (1.0 - thick * 0.7) * 0.2;
    col += albedo * 0.3183 * shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity;
    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingParticle(input.vWorld, N, albedo, uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount) * 1.4;
    }
    let H = normalize(V + L);
    col += uniforms.sunRadiance * pow(clamp(dot(N, H), 0.0, 1.0), 60.0) * 0.25 * (1.0 - mist);
    fragmentOutputs.color = vec4f(col, a);
}
