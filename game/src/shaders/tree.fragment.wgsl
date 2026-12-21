// The conifers' surface: dark needles, bark, and the snow lying on the tiers.
//
// Lit by the same sun radiance, SH sky, cascaded shadows, floodlight pool and
// aerial perspective as the snow and the rider, from the shared includes, so a
// forest sits in the same light as the field it stands in.
//
// Snow is decided per pixel, not painted into the mesh: upward-facing needles
// carry it, broken up by noise and scaled by the tree's snow load; tips that
// droop past vertical shed it; the underside of a tier never has any. The snow
// pads (part 2) are always white. A tier seen from below is the dark, snow-lit
// underside, which is what makes a stand of spruce read as layered.

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAux: vec4f;
varying vLocal: vec3f;
varying vInst: vec4f;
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
/// LED tape on tree-run gates at night, scaled like the rail glow. 0 by day.
uniform ribbonGlow: f32;

uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

const SNOW: vec3f = vec3f(0.80, 0.84, 0.90);
const MAGENTA: vec3f = vec3f(0.82, 0.03, 0.50);
const CYAN: vec3f = vec3f(0.02, 0.62, 0.86);

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let part = input.vAux.x;
    let s = input.vAux.z;
    var ao = input.vAux.y;
    let tint = input.vInst.x;
    let load = input.vInst.y;
    let seed = input.vInst.w;

    // The true face, turned to the viewer, says which side of a tier this is:
    // robust to winding and to interpolated normals at grazing angles.
    var face = normalize(cross(dpdx(world), dpdy(world)));
    if (dot(face, V) < 0.0) { face = -face; }
    var N = normalize(input.vNormal);
    var under = false;
    if (part > 0.5 && part < 2.5 && dot(N, face) < 0.0) {
        N = -N;
        under = true;
    }

    // ------------------------------------------------------------- material
    // Needles: near-black green, nudged per tree toward blue spruce or a
    // yellower fir. Linear albedo; real conifer canopies sit at 3-8%.
    var albedo = mix(vec3f(0.030, 0.055, 0.036), vec3f(0.026, 0.050, 0.052), clamp(tint, 0.0, 1.0));
    albedo = mix(albedo, vec3f(0.045, 0.060, 0.030), clamp(-tint, 0.0, 1.0));
    var rough = 0.85;
    var wrap = 0.35;
    var trans = 0.0;
    var snow = 0.0;
    var emissive = vec3f(0.0);

    let wp = world.xz;
    if (part < 0.5) {
        // Bark: dark grey-brown, with vertical streaks.
        let streak = noise2(vec2f(atan2(input.vLocal.z, input.vLocal.x) * 6.0, input.vLocal.y * 40.0 + seed * 9.0));
        albedo = vec3f(0.055, 0.042, 0.034) * (0.75 + 0.35 * streak);
        wrap = 0.1;
        // Snow caught on the uphill side of the trunk foot.
        snow = smoothstep(0.03, 0.0, input.vLocal.y) * 0.8;
    } else if (part > 2.5) {
        // Ribbon tape on a tree-run gate.
        var c = MAGENTA;
        if (input.vInst.z > 1.5) { c = CYAN; }
        albedo = c;
        rough = 0.4;
        wrap = 0.2;
        emissive = c * uniforms.ribbonGlow;
    } else if (part > 1.5) {
        // Snow pads: white, a little lumpy, thinning at the edge.
        snow = 1.0;
        let edge = smoothstep(0.55, 0.95, s);
        let n = noise2(wp * 2.7 + seed * 13.0) * 0.5 + 0.5;
        snow = 1.0 - edge * (0.6 - 0.5 * load) * n;
    } else {
        // Needles. Upward faces hold snow; the drooping tips shed it.
        trans = 0.35;
        if (!under) {
            let n1 = noise2(wp * 1.9 + vec2f(seed * 31.0, input.vLocal.y * 17.0));
            let n2 = noise2(wp * 6.3 + seed * 7.0);
            let lift = N.y + 0.32 * n1 + 0.12 * n2 + (load - 0.5) * 0.6;
            snow = smoothstep(0.42, 0.72, lift) * (1.0 - 0.55 * smoothstep(0.8, 1.0, s));
        }
        // Needle clumps: break the green up so a tier is not a flat sheet.
        let tuft = noise2(wp * 4.1 + input.vLocal.y * 23.0) * 0.5 + 0.5;
        albedo *= 0.7 + 0.6 * tuft;
        if (under) {
            ao *= 0.55;
        }
    }
    snow = clamp(snow, 0.0, 1.0);
    albedo = mix(albedo, SNOW, snow);
    rough = mix(rough, 0.6, snow);
    wrap = mix(wrap, 0.25, snow);
    trans = mix(trans, 0.6, snow);
    // Snow is much less occluded than the needles under it.
    ao = mix(ao, max(ao, 0.75), snow);

    // ------------------------------------------------------------- lighting
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let noiseRot = ign(input.position.xy) * 6.28318530718;
    var shadow = 1.0;
    if (NdotL > -0.5 || trans > 0.0) {
        shadow = sunShadow(world, N, input.vViewDist, noiseRot);
    }

    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;
    var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, wrap) * shadow;

    // Light through the needles and the edge of the snow, when the sun is
    // behind the tree: a thin bright rim on a dark stand.
    if (trans > 0.0) {
        let back = backScatter(N, L, V, 0.5, 3.0, 1.0);
        color += sun * mix(albedo * 2.0, SNOW, snow) * back * trans * 0.35 * shadow;
    }

    // A soft sheen lobe on the snow.
    if (snow > 0.0 && NdotL > 0.0) {
        let H = normalize(L + V);
        let spec = pow(max(dot(N, H), 0.0), 24.0) * 0.06;
        color += sun * spec * snow * shadow * NdotL;
    }

    // Sky ambient, and the snowfield's bounce from below, which is what keeps
    // the undersides from going to pure black.
    var irr = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let down = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irr += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 0.35 * down;
    color += albedo * INV_PI * irr * ao;

    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(
            world, N, V, albedo, vec3f(0.03), rough, wrap + 0.15,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        ) * mix(ao, 1.0, 0.4);
    }

    color += emissive;

    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    fragmentOutputs.color = vec4f(color, 1.0);
}
