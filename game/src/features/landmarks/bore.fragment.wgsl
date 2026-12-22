// Carved ice from the inside. Three lights: day falling in at the mouths and
// the slot, day soaking blue through the snow overhead, and a strip along the
// foot of each wall.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vPart: vec2f;
varying vViewZ: f32;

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
uniform ambientIntensity: f32;
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;
// Strength of the strips, and seconds for the pulse running down them.
uniform strip: f32;
uniform clock: f32;

#include<snowShadowLookup>
TUNNEL_CUT_SOURCE

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let w = input.vWorld;
    let part = input.vPart.x;
    let cover = boreCover(w);
    if (boreGone(w, part, cover)) { discard; }

    let to = uniforms.cameraPos - w;
    let dist = length(to);
    let V = to / dist;
    let L = uniforms.sunDir;
    let b = uniforms.tunnelBore;
    let u = w.z - b.y;
    let v = w.x - b.x;
    let base = b.z + b.w * u;
    let px = max(length(vec2f(length(dpdx(w)), length(dpdy(w)))), 1e-4);
    const INV_PI: f32 = 0.31830988618;
    let onFloor = part > 0.5 && part < 1.5;

    // ---- surface: the wall is scalloped where the cutter bit, the floor packed
    let geoN = normalize(input.vNormal);
    var N = geoN;
    let q = select(vec2f(u, input.vPart.y), w.xz, onFloor);
    let fade = 1.0 - smoothstep(0.05, 0.5, px);
    var bump = vec2f(0.0);
    var tone = 0.0;
    if (onFloor) {
        let a = noised(q * 1.9);
        let c = noised(q * 8.0);
        bump = a.yz * 0.03 + c.yz * 0.016 * fade;
        tone = a.x * 0.5 + c.x * 0.2;
        N = normalize(N + vec3f(-bump.x, 0.0, -bump.y));
    } else {
        let ring = sin(u * 5.2 + 1.3 * noise2(q * 0.8));
        let a = noised(q * vec2f(1.1, 1.7));
        let c = noised(q * 6.5);
        bump = vec2f(cos(u * 5.2) * 0.10 * fade + a.y * 0.16 + c.y * 0.05 * fade, a.z * 0.16 + c.z * 0.05 * fade);
        tone = a.x * 0.6 + ring * 0.12 + c.x * 0.15;
        let along = vec3f(0.0, b.w, 1.0) / sqrt(1.0 + b.w * b.w);
        let round = normalize(cross(N, along));
        N = normalize(N - along * bump.x - round * bump.y);
    }
    let ice = select(0.75, 0.12, onFloor);
    var albedo = mix(vec3f(0.80, 0.855, 0.94), vec3f(0.36, 0.60, 0.80), clamp(ice + tone * 0.25, 0.0, 1.0));
    let rough = mix(0.55, 0.22, ice);

    // ---- daylight from outside
    let sky = shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * INV_PI;
    let sunL = uniforms.sunRadiance * INV_PI;
    let mouth = exp(-max(0.0, 33.0 - abs(u)) / 6.5);
    let sl = tunnelSlot(u, v);
    let roof = exp(-max(0.0, sl - 1.0) * 1.7) * select(0.8, 1.0, onFloor);
    // Outside, before the roof begins, the floor is open to the whole sky.
    let open = clamp(max(mouth, select(0.0, 1.0, abs(u) > 35.0)), 0.0, 1.0);
    var day = clamp(open * 0.95 + roof * 0.55, 0.0, 1.0);
    let shadow = sunShadow(w, geoN, dist, ign(input.position.xy) * 6.28318530718);
    var col = albedo * (sky * day * mix(1.0, 0.8, ice) + uniforms.sunRadiance * INV_PI * wrapDiffuse(dot(N, L), 0.3) * shadow);
    // Sun lying on the snow outside the mouths throws light up the walls.
    col += albedo * sunL * vec3f(0.75, 0.85, 1.0) * 0.10 * (open * open + roof * 0.6);

    // ---- daylight through the snow: what is left of it is blue
    let thick = max(cover, 0.0) + 0.35;
    let soak = (sky + sunL * 0.35) * exp(-vec3f(2.4, 0.78, 0.30) * thick);
    col += soak * (0.75 + 0.35 * tone) * select(1.0, 0.25, onFloor);
    // And what bounces around in there.
    col += (sky + sunL * 0.25) * vec3f(0.010, 0.055, 0.125) * (0.8 + 0.3 * tone);

    // ---- the strips
    let glow = vec3f(0.035, 0.42, 1.0) * uniforms.strip;
    for (var i = 0; i < 2; i++) {
        let side = f32(i) * 2.0 - 1.0;
        let p = vec3f(b.x + side * 3.28, base + 0.75, w.z);
        let d = p - w;
        let d2 = dot(d, d);
        let l = d / sqrt(max(d2, 1e-4));
        let run = 0.7 + 0.3 * sin(u * 0.42 - uniforms.clock * 5.0);
        let e = run / (d2 + 0.35);
        col += albedo * glow * e * wrapDiffuse(dot(N, l), 0.45) * select(1.0, 2.6, onFloor);
        // Its reflection, stretched along the wall as a line light's is.
        let R = reflect(-V, N);
        let away = R - vec3f(0.0, 0.0, R.z);
        let hit = max(dot(normalize(away + 1e-4), normalize(vec3f(d.xy, 0.0) + 1e-4)), 0.0);
        let F = 0.03 + 0.5 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
        col += glow * F * pow(hit, mix(14.0, 60.0, ice)) * 2.2 * run / (1.0 + 0.4 * sqrt(d2));
    }
    // Light sinks into the ice around each strip.
    if (!onFloor) {
        let hh = w.y - base - 0.75;
        col += glow * exp(-hh * hh * 1.6) * 0.16 * step(abs(v), 3.9) * smoothstep(2.4, 3.3, abs(v));
    }

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(w, N, V, albedo, vec3f(0.03), rough, 0.35,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount) * mix(1.0, 0.35, 1.0 - open);
    }
    col = applyAerial(
        col, uniforms.cameraPos, w, -V, L, skyLUT, skyLUTSampler, uniforms.sunRadiance,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength
    );
    fragmentOutputs.color = vec4f(col, 1.0);
}
