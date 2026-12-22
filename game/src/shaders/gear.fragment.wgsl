// Gear: hard, made things. Lacquer over a print, steel, molded plastic, rubber
// and packed snow, in the light everything else on the hill stands in.
//
//   GEAR_DECK    the player's board: its two pictures, neon edge, snow and wear
//   GEAR_CROWD   everyone else's: a sponsor's art, or two colors and a design from the atlas
//   GEAR_MAP     a baked normal (red, green) and occlusion (blue)
//
// `slot` is the material (art/gear/planks.py): 0 top, 1 base, 2 sidewall,
// 3 steel edge, 4 chassis, 5 pad, 6 metal, 7 accent, 8 strap, 9 ladder,
// 10 snow, 11 light, 12 orange paint, 13 magenta plastic.

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vSlot: f32;
varying vExtra: f32;
varying vViewDist: f32;
#ifdef GEAR_CROWD
varying vA: vec4f;
varying vB: vec4f;
#endif

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
#ifdef GEAR_DECK
/// Topsheet on the left half, base on the right, nose up.
var graphicTex: texture_2d<f32>;
var graphicTexSampler: sampler;
#endif
#ifdef GEAR_CROWD
/// How much of the second color, a light one and a dark one each design has.
var designTex: texture_2d<f32>;
var designTexSampler: sampler;
/// The brands' top sheets (brands/brands.js), or one clear texel.
var decksTex: texture_2d<f32>;
var decksTexSampler: sampler;
#endif
#ifdef GEAR_MAP
var gearTex: texture_2d<f32>;
var gearTexSampler: sampler;
#endif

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
/// The board's neon edge.
uniform edgeColor: vec3f;
uniform edgeGlow: f32;
/// The light strips on weapons, lit at night (world/night.js glowMats).
uniform glow: f32;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

const DECK_W: f32 = 0.304;
const DECK_L: f32 = 1.56;

/// Karis' analytic split-sum environment BRDF, as in char.fragment.
fn envBRDF(f0: vec3f, roughness: f32, NdotV: f32) -> vec3f {
    let r = roughness * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
    let a = min(r.x * r.x, exp2(-9.28 * NdotV)) * r.x + r.y;
    return f0 * (-1.04 * a + r.z) + (1.04 * a + r.w);
}

#ifdef GEAR_CROWD
/// The deck sheet (brands/layout.js): eleven cells across, a picture 128 x 656 with 8 texels to spare round it.
const DECKS_SIZE = vec2f(1584.0, 1344.0);
const DECKS_CELL = vec2f(144.0, 672.0);
const DECKS_ART = vec2f(128.0, 656.0);
const DECKS_ACROSS: i32 = 11;

/// A sponsor's art at `q`, 0..1 across and down from the nose, with its screen derivatives.
fn deckArt(cell: i32, q: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
    let gx = dx * DECKS_ART;
    let gy = dy * DECKS_ART;
    // Texels to a pixel; past the spare ones, the next board's colors would come in at the sides.
    let k = min(1.0, 8.0 / max(max(length(gx), length(gy)) * 0.5, 1e-3));
    let p = vec2f(f32(cell % DECKS_ACROSS), f32(cell / DECKS_ACROSS)) * DECKS_CELL + 8.0 + clamp(q, vec2f(0.004), vec2f(0.996)) * DECKS_ART;
    // The sheet is stored bottom row first.
    return textureSampleGrad(decksTex, decksTexSampler, vec2f(p.x, DECKS_SIZE.y - p.y) / DECKS_SIZE,
        vec2f(gx.x, -gx.y) * k / DECKS_SIZE, vec2f(gy.x, -gy.y) * k / DECKS_SIZE).rgb;
}
#endif

struct Look { albedo: vec3f, rough: f32, metal: f32, coat: f32, emit: vec3f }

fn plain(albedo: vec3f, rough: f32, metal: f32, coat: f32) -> Look {
    return Look(albedo, rough, metal, coat, vec3f(0.0));
}

fn box2(p: vec2f, h: vec2f, r: f32) -> f32 {
    let q = abs(p) - h + r;
    return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

/// Distance to a binding's footprint on the deck (character/stance.js).
fn footprint(p: vec2f) -> f32 {
    let s = select(-1.0, 1.0, p.y > 0.0);
    let q = p - vec2f(0.0, 0.25 * s);
    let c = cos(0.21);
    let n = sin(0.21) * s;
    return box2(vec2f(q.x * c + q.y * n, q.y * c - q.x * n), vec2f(0.135, 0.082), 0.03);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let slot = i32(input.vSlot + 0.5);
    // A sliver can have no normal of its own: face the camera then.
    var N = select(V, input.vNormal, dot(input.vNormal, input.vNormal) > 1e-6);
    N = normalize(N);
    let geoN = N;
    var ao = 1.0;

    // Everything that needs screen derivatives, before anything branches.
    let dp1 = dpdx(world);
    let dp2 = dpdy(world);
    let duv1 = dpdx(input.vUV);
    let duv2 = dpdy(input.vUV);
    let foot = max(length(dp1), length(dp2));
    // Tangent and bitangent: how the world runs along u and v.
    let flip = select(-1.0, 1.0, dot(dp1, cross(dp2, N)) > 0.0);
    let p2 = cross(dp2, N) * flip;
    let p1 = cross(N, dp1) * flip;
    var T = p2 * duv1.x + p1 * duv2.x;
    var B = p2 * duv1.y + p1 * duv2.y;
    let size = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-14));
    T *= size;
    B *= size;
#ifdef GEAR_MAP
    let map = textureSample(gearTex, gearTexSampler, input.vUV).rgb;
    if (slot > 3) {
        let m = map.rg * 2.0 - 1.0;
        N = normalize(N * sqrt(max(0.05, 1.0 - dot(m, m))) + T * m.x + B * m.y);
        ao = map.b * map.b;
    }
#endif

    var s = plain(vec3f(0.02), 0.5, 0.0, 0.0);
#ifdef GEAR_DECK
    let accent = uniforms.edgeColor * uniforms.edgeColor * 0.42 + 0.006;
#else
#ifdef GEAR_CROWD
    let accent = input.vB.rgb;
#else
    let accent = vec3f(0.02);
#endif
#endif
    // Grain and scuffs, shared by the plastics.
    // 0 under the moon, 1 in sun: how far the board's own light is drowned.
    let day = smoothstep(0.8, 5.0, max(uniforms.sunRadiance.r, max(uniforms.sunRadiance.g, uniforms.sunRadiance.b)));
    let grain = noise2(input.vUV * 900.0) * smoothstep(0.004, 0.001, foot);

    switch slot {
        case 4: { s = plain(vec3f(0.088, 0.076, 0.135) * (1.0 + 0.4 * grain), 0.42, 0.0, 0.0); }
        case 5: { s = plain(vec3f(0.100, 0.084, 0.165), 0.86, 0.0, 0.0); }
        case 6: { s = plain(vec3f(0.62, 0.63, 0.68), 0.30 + 0.06 * grain, 1.0, 0.0); }
        case 7: { s = plain(accent, 0.34, 0.0, 0.35); }
        case 8: { s = plain(vec3f(0.235, 0.200, 0.370) * (1.0 + 0.3 * grain), 0.62, 0.0, 0.0); }
        case 9: { s = plain(vec3f(0.62, 0.60, 0.70), 0.38, 0.0, 0.0); }
        case 10: { s = plain(vec3f(0.80, 0.84, 0.92), 0.75, 0.0, 0.0); }
        case 11: { s = plain(vec3f(0.03, 0.55, 0.66), 0.3, 0.0, 0.3); s.emit = vec3f(0.10, 0.90, 1.0) * (uniforms.glow * 1.2 + 0.25); }
        case 12: { s = plain(vec3f(0.78, 0.17, 0.012), 0.36, 0.0, 0.3); }
        case 13: { s = plain(vec3f(0.60, 0.014, 0.30), 0.32, 0.0, 0.3); }
        default: {}
    }

#ifdef GEAR_DECK
    if (slot < 4) {
        let p = input.vUV;                 // meters: across, along
        let inset = input.vExtra;          // meters in from the outline
        let tint = uniforms.edgeColor * uniforms.edgeGlow;
        if (slot < 2) {
            let v = 0.5 - p.y / DECK_L;
            let u = select(0.75 - p.x / DECK_W * 0.5, 0.25 + p.x / DECK_W * 0.5, slot == 0);
            // Both faces meet the seam between the two pictures only at the board's own edge.
            let g = textureSampleGrad(graphicTex, graphicTexSampler, vec2f(u, v),
                vec2f(duv1.x * 0.5 / DECK_W, -duv1.y / DECK_L), vec2f(duv2.x * 0.5 / DECK_W, -duv2.y / DECK_L));
            let art = pow(g.rgb, vec3f(2.2));
            s = plain(art * 0.92, 0.30, 0.0, 1.0);
            let near = smoothstep(0.0035, 0.0008, foot);
            var line = 0.0;
            if (slot == 0) {
                let d = footprint(p);
                ao = mix(0.30, 1.0, smoothstep(-0.01, 0.055, d));
                // Stomp pad: molded rubber by the back foot, a grid of studs.
                let q = p - vec2f(0.0, -0.095);
                let pad = box2(q, vec2f(0.060, 0.044), 0.012);
                let cellp = (fract(q / 0.0092) - 0.5) * 0.0092;
                let stud = smoothstep(0.0034, 0.0022, length(cellp)) * step(pad, -0.007);
                let on = smoothstep(0.0006, -0.0006, pad);
                let bevel = smoothstep(-0.0045, -0.0005, pad) * on;
                s.albedo = mix(s.albedo, vec3f(0.016, 0.013, 0.026) * (1.0 + 1.6 * stud), on);
                s.rough = mix(s.rough, 0.58, on);
                s.coat = mix(s.coat, 0.0, on);
                s.albedo = mix(s.albedo, accent * 0.8, on * smoothstep(0.0011, 0.0004, abs(pad + 0.0052)));
                let away = q / max(length(q), 1e-4);
                N = normalize(N + (away.x * T + away.y * B) * bevel * 0.5 + (cellp.x * T + cellp.y * B) * 160.0 * stud * near);
                ao *= 1.0 - 0.45 * smoothstep(0.006, 0.0, abs(pad)) * (1.0 - on);
                // Inserts: two rows of brass-sleeved threads either side of each disc.
                let iz = abs(p.y) - 0.25;
                let ring = length(vec2f(abs(p.x) - 0.02, abs(abs(iz) - 0.115)));
                let ins = smoothstep(0.0058, 0.0050, ring);
                s.albedo = mix(s.albedo, mix(vec3f(0.55, 0.53, 0.52), vec3f(0.01), smoothstep(0.0032, 0.0026, ring)), ins);
                s.metal = max(s.metal, ins); s.coat *= 1.0 - ins;
                line = smoothstep(0.0032, 0.0042, inset) * smoothstep(0.0115, 0.0095, inset);
            } else {
                // Ground into the base by the hill: long fine scratches, and wax worn thin along the edges.
                let scr = noise2(vec2f(p.x * 950.0, p.y * 7.0)) * 0.6 + noise2(vec2f(p.x * 2600.0, p.y * 19.0)) * 0.4;
                let worn = smoothstep(0.36, 0.62, scr) * near;
                s.albedo = mix(s.albedo, s.albedo * 0.5 + 0.10, worn * 0.45);
                s.rough = 0.34 + 0.2 * worn;
                s.coat = 0.7 - 0.5 * worn;
                N = normalize(N + T * (scr - 0.0) * 0.05 * near);
                line = smoothstep(0.0030, 0.0040, inset) * smoothstep(0.0105, 0.0085, inset);
            }
            // Neon ink gives off a little of its own light, so it reads at night.
            s.emit = art * select(0.46, 0.60, slot == 0) * s.coat * mix(1.0, ao, 0.8);
            // Chips along the outline show what is under the print.
            let chip = noise2(p * 210.0) * 0.6 + noise2(p * 640.0) * 0.4 - 0.10 - inset * 150.0;
            let c = smoothstep(0.0, 0.12, chip) * near;
            s.albedo = mix(s.albedo, vec3f(0.42, 0.40, 0.42), c * 0.8);
            s.emit *= 1.0 - c;
            s.coat *= 1.0 - c;
            // The light set into the sheet along the outline: a bright line and what it spills.
            let spill = exp(-max(inset - 0.007, 0.0) * 105.0);
            s.emit += tint * (line * (1.0 - c) * mix(1.0, 0.55, day) + mix(0.16, 0.05, day) * spill);
        } else if (slot == 2) {
            // Sidewall: a core of light between two skins of glass, and a lip of topsheet.
            let h = p.y;
            // By day a thin line, so the steel under it is what catches the eye.
            let core = smoothstep(0.0, 0.07, h - mix(0.20, 0.42, day)) * smoothstep(0.0, 0.07, mix(0.80, 0.70, day) - h);
            s = plain(mix(vec3f(0.014, 0.011, 0.024), accent, core), 0.32, 0.0, 0.6);
            let nick = smoothstep(0.52, 0.70, noise2(vec2f(p.x * 60.0, h * 2.0)) * 0.5 + noise2(vec2f(p.x * 210.0, h * 3.0)) * 0.5);
            s.emit = tint * core * (1.0 - 0.75 * nick) * mix(1.0, 0.16, day);
        } else {
            // Steel, tuned and a little used.
            let hone = noise2(vec2f(p.y * 420.0, p.x * 30.0)) * 0.5 + 0.5;
            s = plain(vec3f(0.78, 0.79, 0.82) * (0.84 + 0.16 * hone), 0.24 + 0.16 * hone, 1.0, 0.0);
            s.emit = tint * mix(0.05, 0.0, day);
        }
    }
    // Snow that rode up with the rider: packed round the bindings, dusted on the
    // sheet, blown to the tail, on anything that faces up.
    if (slot == 0) {
        let p = input.vUV;
        let d = max(footprint(p), 0.0);
        let bank = exp(-d * 22.0) * 0.56 + 0.26 * smoothstep(0.35, 0.78, abs(p.y)) + 0.13;
        let n1 = noise2(p * vec2f(34.0, 24.0));
        let n2 = noise2(p * 118.0 + 7.0);
        let n3 = noise2(p * 420.0);
        let h = bank + n1 * 0.34 + n2 * 0.17 + n3 * 0.07 * smoothstep(0.004, 0.0015, foot);
        let cover = smoothstep(0.50, 0.58, h) * smoothstep(0.004, 0.02, input.vExtra);
        let grad = vec2f(noise2((p + vec2f(0.002, 0.0)) * 118.0 + 7.0) - n2, noise2((p + vec2f(0.0, 0.002)) * 118.0 + 7.0) - n2);
        N = normalize(N - (T * grad.x + B * grad.y) * 1.5 * cover);
        s.albedo = mix(s.albedo, vec3f(0.80, 0.84, 0.92), cover);
        s.rough = mix(s.rough, 0.8, cover);
        s.metal *= 1.0 - cover;
        s.coat *= 1.0 - cover;
        s.emit *= 1.0 - cover;
        ao = mix(ao, sqrt(ao), cover);
    }
#endif

#ifdef GEAR_CROWD
    if (slot < 4) {
        let a = input.vA.rgb;
        let b = input.vB.rgb;
        let light = max(max(a.r, a.g), a.b) > 0.30;
        let third = select(vec3f(0.62, 0.63, 0.68), vec3f(0.018, 0.015, 0.03), light);
        let kind = floor(input.vB.a + 0.1);
        let ski = kind > 0.5;
        let span = select(vec2f(DECK_W, DECK_L), vec2f(0.128, 1.72), ski);
        let q = vec2f(input.vUV.x / span.x + 0.5, 0.5 - input.vUV.y / span.y);
        let code = i32(input.vA.a + 0.5);
        let u = (clamp(q.x, 0.02, 0.98) + f32(code % 8)) / 8.0;
        let d = textureSampleGrad(designTex, designTexSampler, vec2f(u, q.y),
            vec2f(duv1.x / span.x / 8.0, -duv1.y / span.y), vec2f(duv2.x / span.x / 8.0, -duv2.y / span.y)).rgb;
        var c = a;
        c = mix(c, b, d.r);
        c = mix(c, third, d.g);
        c = mix(c, vec3f(0.012, 0.010, 0.02), d.b);
        if (code > 7 && textureDimensions(decksTex).x > 1u) {
            // The left ski is mirrored and a base is seen from below: either turns the picture round.
            let s = select(1.0, -1.0, (slot == 1) != (fract(input.vB.a + 0.1) > 0.2));
            let r = s / span.x;
            c = deckArt(select((code - 8) % 64, (code - 8) / 64, slot == 1), vec2f(input.vUV.x * r + 0.5, q.y),
                vec2f(duv1.x * r, -duv1.y / span.y), vec2f(duv2.x * r, -duv2.y / span.y)) * 0.80;
        }
        if (slot == 2) {
            c = b * 0.8;
            if (kind > 1.5) { c = mix(vec3f(0.30, 0.31, 0.34), a, step(fract(input.vUV.y * 3.0), 0.55)); }
        }
        s = plain(c, 0.32, 0.0, 0.8);
        if (slot == 0 && !ski) { ao = mix(0.35, 1.0, smoothstep(-0.01, 0.06, footprint(input.vUV))); }
        if (slot == 0) {
            let dust = noise2(input.vUV * vec2f(30.0, 20.0)) * 0.4 + noise2(input.vUV * 110.0) * 0.2 + 0.34 * exp(-max(footprint(input.vUV), 0.0) * 26.0) * select(1.0, 0.4, ski);
            let k = smoothstep(0.40, 0.50, dust);
            s.albedo = mix(s.albedo, vec3f(0.80, 0.84, 0.92), k);
            s.rough = mix(s.rough, 0.8, k);
            s.coat *= 1.0 - k;
        }
    }
#endif

    // --------------------------------------------------------------- lighting
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-3, 1.0);
    let f0 = mix(vec3f(0.04), s.albedo, s.metal);
    let diffuse = s.albedo * (1.0 - s.metal);
    let shadow = sunShadow(world, geoN, input.vViewDist, ign(input.position.xy) * 6.28318530718);
    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;
    let wrap = select(0.10, 0.32, slot == 10);
    var col = diffuse * INV_PI * sun * wrapDiffuse(NdotL, wrap) * shadow;
    let Hv = normalize(V + L);
    let NdotH = clamp(dot(N, Hv), 0.0, 1.0);
    let F = fresnelSchlick(clamp(dot(V, Hv), 0.0, 1.0), f0);
    if (NdotL > 0.0) {
        col += sun * distributionGGX(NdotH, s.rough) * visSmithGGXCorrelated(NdotV, NdotL, s.rough) * F * NdotL * shadow;
        // Lacquer over the print.
        if (s.coat > 0.01) {
            col += sun * distributionGGX(NdotH, 0.13) * visSmithGGXCorrelated(NdotV, NdotL, 0.13) * 0.045 * s.coat * NdotL * shadow;
        }
    }
    // Sky, and the snow's bounce from below.
    let up = shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR);
    let irradiance = (shIrradiance(N, uniforms.shR) + up * 0.40 * clamp(0.5 - 0.5 * N.y, 0.0, 1.0)) * uniforms.ambientIntensity;
    col += diffuse * INV_PI * irradiance * ao;
    col += moonRim(N, NdotV, sun, uniforms.shR) * uniforms.ambientIntensity * ao;
    let R = reflect(-V, N);
    // A print seen nearly edge on, as from the chase camera, would mirror the sky and nothing else.
    let facing = select(NdotV, max(NdotV, 0.42), slot < 2);
    // Below the horizon it mirrors snow, not the sky's dark underside.
    let floor = up * INV_PI * 0.75 * smoothstep(0.05, -0.25, R.y);
    let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(vec3f(R.x, max(R.y, 0.02), R.z)), sqrt(s.rough) * 6.0).rgb;
    col += (mix(sky, floor, smoothstep(0.05, -0.25, R.y))) * envBRDF(f0, s.rough, facing) * uniforms.ambientIntensity * ao;
    if (s.coat > 0.01) {
        let gloss = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(vec3f(R.x, max(R.y, 0.02), R.z)), 1.2).rgb;
        col += mix(gloss, floor, smoothstep(0.05, -0.25, R.y)) * envBRDF(vec3f(0.04), 0.12, facing) * s.coat * uniforms.ambientIntensity * ao;
    }
#ifdef GEAR_DECK
    // The bindings stand in the light of the board's own edge, and their outlines catch the sky.
    if (slot > 3) {
        let rim = pow(1.0 - NdotV, 3.0);
        col += diffuse * uniforms.edgeColor * uniforms.edgeGlow * (0.15 + 0.25 * rim) * mix(0.5, 1.0, ao);
        col += (0.25 + diffuse) * up * INV_PI * rim * 0.55 * ao * uniforms.ambientIntensity;
    }
#endif
    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(world, N, V, diffuse, f0, s.rough, 0.2,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount) * ao;
    }
    col = applyAerial(col, uniforms.cameraPos, world, -V, L, skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength);
    // Light it makes itself goes on after the haze, as on the lifts.
    fragmentOutputs.color = vec4f(col + s.emit, 1.0);
}
