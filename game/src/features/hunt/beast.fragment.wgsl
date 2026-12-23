// The Drifthound, lit like everything else on the hill: sun with cascaded
// shadows, sky, the night light pool, and the same haze as the snow.
//
// surf.z says what a triangle is; the rest depends on it:
//   0      hide: x wet (gums, tongue, raw edges), y bare bone or tooth, w along a tooth
//   0.25..0.33 hair (long..short): x 1 with ice, y root to tip, w its own number
//   0.5    an eye: w how far it faces ahead
//   0.75   a claw: w root to tip
//   1      ice: x frosted over, w from the hide to the point
// color.a is how readily blood takes to the place; `stain` how much there is.

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vLocal: vec3f;
varying vNormal: vec3f;
varying vTangent: vec3f;
varying vColor: vec4f;
varying vViewDist: f32;
varying vUV: vec2f;
varying vSurf: vec4f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
var skinTex: texture_2d<f32>;
var skinTexSampler: sampler;
var furTex: texture_2d<f32>;
var furTexSampler: sampler;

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
uniform glow: f32;
uniform glowColor: vec3f;
uniform eyeColor: vec3f;
uniform stain: f32;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Value noise pulled out to fill 0..1.
fn n01(p: vec3f) -> f32 {
    return clamp(noise3(p) * 0.9 + 0.5, 0.0, 1.0);
}

/// A strand's highlight: bright where the half vector is square to it.
fn strand(T: vec3f, H: vec3f, power: f32) -> f32 {
    let d = dot(T, H);
    return pow(max(1e-4, 1.0 - d * d), power * 0.5) * smoothstep(-1.0, 0.0, d);
}

const EYE_AT: vec3f = vec3f(0.135, 1.655, 1.83);

/// Its own light on its own hide: from the ice along the spine, the horns' feet
/// and the crusted shoulder, by distance on the body as modeled.
fn iceLight(p: vec3f) -> f32 {
    let q = vec3f(abs(p.x), p.yz);
    let spine = distance(p, vec3f(0.0, 2.13 - 0.35 * smoothstep(0.35, -0.3, p.z), clamp(p.z, -0.4, 1.0)));
    return exp(-spine * 5.5) + 1.2 * exp(-distance(q, vec3f(0.16, 1.80, 1.56)) * 8.0) + 0.9 * exp(-distance(p, vec3f(0.42, 1.66, 0.44)) * 7.0);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let code = input.vSurf.z;
    let hair = code > 0.12 && code < 0.37;
    let eye = code > 0.37 && code < 0.62;
    let claw = code > 0.62 && code < 0.87;
    let ice = code > 0.87;
    let p = input.vLocal;

    // Everything that needs derivatives, before anything is thrown away.
    let map = textureSample(skinTex, skinTexSampler, input.vUV);
    let lock = textureSample(furTex, furTexSampler, input.vUV);
    let dpx = dpdx(world);
    let dpy = dpdy(world);
    let dux = dpdx(input.vUV);
    let duy = dpdy(input.vUV);

    var N = normalize(input.vNormal);
    var albedo = input.vColor.rgb;
    var rough = 0.55;
    var f0 = 0.035;
    var wet = 0.0;
    var ao = 1.0;
    var wrap = 0.12;
    var T = vec3f(0.0);
    var spec = 1.0;
    // How much of a shard is cloud, and stops what is behind it.
    var milk = 1.0;

    let n = n01(p * 7.0);
    let n2 = n01(p * vec3f(31.0, 17.0, 31.0) + 5.0);
    let soak = 0.10 + 1.05 * (n * 0.6 + n2 * 0.4);
    let blood = input.vColor.a * uniforms.stain * 1.15;
    // A thin film lets what is under it through; where it is thick it is nearly black.
    let thick = clamp((blood - soak) * 1.5 + 0.15 + (n01(p * vec3f(19.0, 7.0, 19.0) + 11.0) - 0.5) * 0.7, 0.0, 1.0);

    if (hair) {
        let undercoat = clamp((code - 0.25) * 12.5, 0.0, 1.0);
        // Farther off the picture is an average: ask for less of it, so the coat keeps its fullness.
        let texels = max(length(dux), length(duy)) * 1024.0;
        let far = clamp(log2(max(texels, 1.0)) * 0.11, 0.0, 0.26);
        let cut = 0.40 - far + (ign(input.position.xy) - 0.5) * 0.22;
        if (lock.r < cut) { discard; }
        let t = input.vSurf.y;
        let root = smoothstep(0.0, 0.55, t);
        T = normalize(input.vTangent);
        let across = normalize(cross(N, T));
        N = normalize(N + across * (lock.b - 0.5) * mix(0.7, 0.5, undercoat));
        if (dot(N, V) < 0.0) { N = normalize(N - V * dot(N, V) * 1.4); }
        ao = (0.38 + 0.62 * root) * (0.30 + 0.85 * lock.g);
        albedo *= (0.72 + 0.46 * t) * (0.35 + 0.95 * lock.g);
        // Frost on the tips, ice where it is matted with it.
        let rime = smoothstep(0.62, 1.0, t) * smoothstep(0.30, 0.8, n) * 0.50 * clamp(input.vNormal.y * 0.5 + 0.7, 0.0, 1.0);
        albedo = mix(albedo, vec3f(0.52, 0.58, 0.64), rime);
        let frozen = input.vSurf.x * smoothstep(0.35, 0.7, t);
        albedo = mix(albedo, vec3f(0.30, 0.42, 0.48), frozen * 0.6 * smoothstep(0.6, 0.9, lock.g));
        rough = mix(0.62, 0.25, frozen);
        wrap = 0.42;
        // Wet through at the tips first.
        wet = smoothstep(soak - 0.16, soak + 0.10, blood * (0.80 + 0.35 * t)) * step(0.001, blood);
        albedo = mix(albedo, mix(albedo * vec3f(0.95, 0.10, 0.09) + vec3f(0.050, 0.001, 0.002), vec3f(0.062, 0.002, 0.004), thick) * (0.4 + 0.8 * lock.g), wet * 0.95);
        rough = mix(rough, 0.32, wet);
        spec = mix(1.0, 2.0, wet) + frozen * 1.5;
    } else {
        if (ice) { N = normalize(cross(dpx, dpy)); }
        if (dot(N, V) < 0.0) { N = -N; }
        if (!eye && !ice && !claw) {
            // The baked relief, in a frame made from the picture's own slope.
            let r1 = cross(dpy, N);
            let r2 = cross(N, dpx);
            let tu = r1 * dux.x + r2 * duy.x;
            let tv = r1 * dux.y + r2 * duy.y;
            let k = 1.0 / sqrt(max(max(dot(tu, tu), dot(tv, tv)), 1e-20));
            let xy = map.rg * 2.0 - 1.0;
            let z = sqrt(max(0.05, 1.0 - dot(xy, xy)));
            if (dot(xy, xy) > 1e-4) { N = normalize(tu * k * xy.x + tv * k * xy.y + N * z); }
            ao = map.b;
        }
        let bone = input.vSurf.y;
        let gum = input.vSurf.x * f32(!ice);
        // Deep places keep their dirt.
        albedo *= mix(0.35, 1.0, ao);
        if (!eye && !ice) {
            let grain = n01(p * 95.0);
            albedo *= 0.78 + 0.44 * grain;
            N = normalize(N + (vec3f(grain, n01(p.zxy * 95.0 + 9.0), n01(p.yzx * 95.0 + 4.0)) - 0.5) * 0.22 * (1.0 - bone * 0.6));
        }
        rough = mix(mix(0.50, 0.16, gum), 0.30, bone);
        f0 = mix(mix(0.04, 0.045, gum), 0.05, bone);
        wrap = mix(mix(0.12, 0.35, gum), 0.30, bone);
        wet = smoothstep(soak - 0.10, soak + 0.06, blood * mix(1.0, 0.75, bone)) * step(0.001, blood) * mix(1.0, 0.8, bone) * f32(!eye);
        if (ice) { wet *= 0.55 * (1.0 - smoothstep(0.05, 0.5, input.vSurf.w)); }
        albedo = mix(albedo, mix(albedo * vec3f(0.95, 0.09, 0.08) + vec3f(0.055, 0.001, 0.002), vec3f(0.060, 0.002, 0.004), thick), wet * 0.96);
        rough = mix(rough, 0.17, wet);
        f0 = mix(f0, 0.05, wet);
        if (claw) { rough = mix(0.28, 0.2, wet); f0 = 0.05; }
        if (ice) {
            // Clear inside, white where it is crazed, furred with rime at the foot.
            // A break in ice is a shallow shell, not a plane: it carries a curved glint.
            N = normalize(N + (vec3f(noise3(p * 27.0), noise3(p.zxy * 27.0 + 9.0), noise3(p.yzx * 27.0 + 4.0))) * 0.16);
            let R = refract(-V, N, 0.76);
            let q = p + R * 0.035;
            // Hairline fractures at two depths, and cloud drawn out along the shard.
            let crack = 0.8 * pow(1.0 - abs(noise3(q * vec3f(38.0, 11.0, 38.0))), 34.0) + 0.5 * pow(1.0 - abs(noise3((p + R * 0.08) * vec3f(23.0, 31.0, 17.0) + 3.0)), 40.0)
                + 0.45 * smoothstep(0.45, 0.95, n01((p + R * 0.05) * vec3f(44.0, 6.0, 44.0)));
            let rime = max(input.vSurf.x, 1.0 - smoothstep(0.0, 0.16, input.vSurf.w + (n2 - 0.5) * 0.12));
            milk = clamp(crack * 0.55 + 0.75 * rime + 0.04, 0.0, 1.0);
            albedo = mix(albedo, vec3f(0.72, 0.82, 0.88) * milk, 1.0 - wet * 0.96);
            ao = 1.0;
            rough = mix(0.08, 0.5, rime);
            f0 = 0.045;
            wrap = 0.5;
        }
    }

    let geoN = select(normalize(input.vNormal), N, ice);
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-3, 1.0);
    let rot = ign(input.position.xy) * 6.28318530718;
    var shadow = 1.0;
    if (NdotL > -0.45) { shadow = sunShadow(world, geoN, input.vViewDist, rot); }

    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;
    let H = normalize(V + L);
    let rim = pow(1.0 - NdotV, 3.0);
    let through = clamp(dot(-V, L) * 0.5 + 0.5, 0.0, 1.0);
    let light = select(mix(0.55, 1.0, ao), ao, hair);
    var col = albedo * INV_PI * sun * wrapDiffuse(NdotL, wrap) * shadow * light;
    if (hair) {
        // Two highlights along the strand, the second one deeper and in the hair's own color.
        let lit = shadow * clamp(NdotL * 0.8 + 0.35, 0.0, 1.0) * ao * spec;
        let shift = (lock.g - 0.6) * 0.35;
        col += sun * lit * (strand(normalize(T + N * (0.08 + shift)), H, mix(48.0, 90.0, wet)) * 0.030 * vec3f(0.85, 0.93, 1.0)
            + strand(normalize(T - N * (0.12 - shift)), H, 14.0) * 0.14 * albedo);
        // The sun behind it: every edge of the coat burns.
        col += (albedo * 0.9 + 0.012) * sun * pow(through, 5.0) * (0.25 + rim) * 0.85 * mix(0.25, 1.0, shadow) * (0.4 + 0.6 * ao);
    } else if (NdotL > 0.0) {
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, rough);
        col += sun * D * Vis * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), vec3f(f0)) * NdotL * shadow * mix(0.4, 1.0, ao);
    }
    if (ice) {
        col += vec3f(0.35, 0.80, 0.95) * sun * INV_PI * pow(through, 3.0) * 0.45 * mix(0.35, 1.0, shadow);
        // Ice has next to no color of its own: it shows the sky and the snow behind it,
        // bent, less the red its thickness takes. Painted teal instead it was plastic.
        let bent = normalize(refract(-V, N, 0.76) * 1.7 + V * 0.7);
        let deep = (0.35 + 1.25 * (1.0 - input.vSurf.w)) * (0.45 + 0.75 * NdotV);
        let behind = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(bent), 2.5).rgb * uniforms.ambientIntensity;
        col += behind * exp(-deep * vec3f(2.3, 0.72, 0.38)) * (1.0 - milk) * (1.0 - rim) * (1.0 - wet * 0.9);
    }

    var irr = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    // Snow all round throws light up at it.
    let up = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irr += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 0.35 * up;
    col += albedo * INV_PI * irr * ao;
    let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(reflect(-V, N)), sqrt(rough) * 6.0).rgb;
    let shine = select(select(0.55, 1.0, ice || eye), 0.10, hair);
    col += sky * fresnelSchlickRough(NdotV, vec3f(f0), rough) * uniforms.ambientIntensity * mix(shine, 0.8, wet) * mix(0.3, 1.0, ao);

    // The sky behind it catches in every edge.
    let edge = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(normalize(N * 0.6 - V * 0.7 + vec3f(0.0, 0.5, 0.0))), 5.0).rgb;
    col += edge * uniforms.ambientIntensity * pow(1.0 - NdotV, 2.5) * select(0.10, 0.22, hair) * mix(0.4, 1.0, ao);

    if (uniforms.spellLightCount > 0.5) {
        var glint = spellLightingSurface(
            world, N, V, albedo * mix(0.5, 1.0, ao), vec3f(f0), max(rough, 0.26), wrap,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        ) * select(1.0, 0.45 + 0.75 * ao, hair);
        // A lamp inches from wet hair would flash white and bloom: hold the peaks down.
        glint /= 1.0 + max(0.0, max(glint.r, max(glint.g, glint.b)) - 0.5) / 0.9;
        col += glint;
        if (hair) {
            // Lamps and neon behind it light the edge of the coat through.
            for (var i = 0; i < min(i32(uniforms.spellLightCount), 8); i++) {
                let d = uniforms.spellLightPos[i].xyz - world;
                let l = normalize(d);
                let back = pow(clamp(dot(-V, l) * 0.5 + 0.5, 0.0, 1.0), 4.0);
                col += (albedo + 0.03) * spellRadiance(uniforms.spellLightCol[i], l) * spellAttenuation(dot(d, d), uniforms.spellLightPos[i].w) * back * (0.12 + rim) * 0.5 * ao;
            }
        }
    }

    col = applyAerial(
        col, uniforms.cameraPos, world, -V, L, skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength
    );

    if (!ice && !eye) {
        // By night: a cold edge from above and behind, and enough fill to tell a shape from a hole.
        let night = 1.0 - smoothstep(0.6, 6.0, max(sun.r, sun.g));
        let above = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        col += night * uniforms.glow * ao * vec3f(0.34, 0.56, 0.86) * (albedo * 0.55 * (0.35 + above) + pow(1.0 - NdotV, 2.2) * above * above * select(0.10, 0.17, hair));
        col += (albedo + 0.012) * ao * uniforms.glow * (uniforms.glowColor * iceLight(p) * mix(3.2, 9.0, night)
            + uniforms.eyeColor * exp(-distance(vec3f(abs(p.x), p.yz), EYE_AT) * 17.0) * 5.0);
    }
    if (ice) {
        // Lit from where it roots, up through the cracks, and along its edges.
        let foot = 1.0 - input.vSurf.w;
        let deep = pow(1.0 - abs(noise3((p - V * 0.05) * vec3f(21.0, 6.0, 21.0))), 14.0);
        col += uniforms.glowColor * uniforms.glow * (0.07 + 0.55 * foot * foot * (0.35 + 0.65 * deep) + 0.30 * deep * (0.3 + foot) + 0.32 * rim) * (1.0 - 0.6 * wet);
    } else if (eye) {
        let c = clamp(NdotV, 0.0, 1.0);
        col = uniforms.eyeColor * uniforms.glow * (2.0 + 6.0 * pow(c, 1.5)) + vec3f(1.0, 0.75, 0.85) * uniforms.glow * 3.5 * pow(c, 7.0);
    }
    fragmentOutputs.color = vec4f(col, 1.0);
}
