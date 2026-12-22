// Turning blades as the eye sees them: each one smeared over the angle it
// covers in a frame, thick at the root and thin at the tip, with its painted
// tip a ring that glows at night.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vUp: vec3f;
varying vAt: vec2f;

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
uniform beaconColor: vec3f;
// Radius, where the drawn root ends, chord, blades.
uniform blade: vec4f;
// Angle now, angle covered in a frame.
uniform turn: vec2f;

const TAU: f32 = 6.28318530718;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let r = length(input.vAt);
    let R = uniforms.blade.x;
    if (r > R || r < uniforms.blade.y) { discard; }
    let gap = TAU / uniforms.blade.w;
    let smear = min(uniforms.turn.y, gap);
    // How long ago a blade was here.
    let behind = fract((atan2(input.vAt.y, input.vAt.x) + uniforms.turn.x) / gap + 4.0) * gap;
    let edge = uniforms.blade.z / r;
    let there = smoothstep(0.0, edge, behind) * (1.0 - smoothstep(smear, smear + edge, behind))
        + select(0.0, 1.0, smear >= gap);
    let cover = clamp(edge / smear, 0.0, 1.0);
    let ends = smoothstep(uniforms.blade.y, uniforms.blade.y + 0.25, r) * (1.0 - smoothstep(R - 0.03, R, r));
    let a = clamp((cover * 2.2 * clamp(there, 0.0, 1.0) + 0.04) * ends, 0.0, 0.92);

    let V = normalize(uniforms.cameraPos - input.vWorld);
    var N = normalize(input.vUp);
    if (dot(N, V) < 0.0) { N = -N; }
    let L = uniforms.sunDir;
    let tip = smoothstep(R * 0.905, R * 0.915, r) * (1.0 - smoothstep(R * 0.965, R * 0.975, r));
    let albedo = mix(vec3f(0.022, 0.021, 0.028), vec3f(0.56, 0.012, 0.25), tip);
    const INV_PI: f32 = 0.31830988618;
    var col = albedo * INV_PI * uniforms.sunRadiance * max(dot(N, L), 0.0);
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    // The flat of the blades flashing.
    let H = normalize(V + L);
    col += uniforms.sunRadiance * 0.05 * pow(clamp(dot(N, H), 0.0, 1.0), 60.0);
    col = applyAerial(
        col, uniforms.cameraPos, input.vWorld, -V, L, skyLUT, skyLUTSampler, uniforms.sunRadiance,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength
    );
    let lit = uniforms.beaconColor * uniforms.glow * tip * (0.35 + 1.4 * clamp(there, 0.0, 1.0));
    fragmentOutputs.color = vec4f(col * a + lit * ends, a);
}
