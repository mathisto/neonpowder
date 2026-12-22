// Painted metal, bare metal, rubber, glass and lamps, for the machines and the
// lifts: the sun with shadows, the sky's light and its mirror image, the night
// light pool, haze. The maps hold what a panel is made of; `mat` says how it
// answers light. With HARD_GLASS the same surface is a pane: what it mirrors,
// over what is behind it.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>
#ifdef HARD_MARKED
#include<brandMark>
#endif

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec4f;
varying vViewDist: f32;
#ifdef HARD_MARKED
varying vPlace: vec4f;
varying vFacing: vec4f;
varying vBrand: f32;
var brandTex: texture_2d<f32>;
var brandTexSampler: sampler;
var numerals: texture_2d<f32>;
var numeralsSampler: sampler;
/// On walls facing x, then z: along, up, height of a figure, how far out the wall is.
uniform plates: array<vec4f, 2>;
/// Three to a decal, in the order `packDecals` in hardware.js puts them.
uniform decals: array<vec4f, 24>;
/// What the fleet's magenta and violet become under a sponsor. w: 0 it stays, 1 this color, 2 the brand's cloth.
uniform repaint: array<vec4f, 2>;
/// 1 once the sponsors' sheet is here.
uniform branded: f32;
#endif

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
#ifndef HARD_GLASS
// Normal x, y and occlusion; color.
var formMap: texture_2d<f32>;
var formMapSampler: sampler;
var paintMap: texture_2d<f32>;
var paintMapSampler: sampler;
#endif

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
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
// Night glow, scaled like the rails' (see world/night.js glowMats).
uniform glow: f32;
uniform glowColor: vec3f;
uniform beaconColor: vec3f;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Beyond this a machine does not look up shadows: they are a texel or two.
const SHADOW_FAR: f32 = 110.0;
/// The lamp inside a cab.
const CAB_LAMP: vec3f = vec3f(1.0, 0.72, 0.42);
/// `violet` and `magenta` in art/machines/hard.py.
const FLEET_VIOLET: vec3f = vec3f(0.050, 0.018, 0.140);
const FLEET_MAGENTA: vec3f = vec3f(0.560, 0.012, 0.250);
/// What the light bars give off by day, against the sun.
const DAY_LED: f32 = 0.10;

#ifdef HARD_MARKED
/// How much of this point a two-figure number covers. `foot` is a pixel, meters.
fn numberAt(p: vec3f, n: vec3f, number: f32, foot: f32) -> f32 {
    let side = abs(n.x) > abs(n.z);
    let plate = uniforms.plates[select(1, 0, side)];
    let wall = select(p.z, p.x, side);
    if (plate.z <= 0.0 || abs(wall) < plate.w || abs(select(n.z, n.x, side)) < 0.6) { return 0.0; }
    // To the right of someone looking at it from outside.
    let u = select(-p.x, p.z, side) * sign(wall) - plate.x * sign(select(1.0, wall, side));
    let k = plate.z / 6.0;
    // Units: a figure is 3 wide and 6 high, the next one starts 4.4 on.
    let at = vec2f(u / k + 3.7, (p.y - plate.y) / k + 3.0);
    let first = at.x < 3.7;
    let x = at.x - select(4.4, 0.0, first);
    if (x < -0.7 || x > 3.7 || at.y < -0.7 || at.y > 6.7) { return 0.0; }
    let digit = select(i32(number + 0.5) % 10, i32(number + 0.5) / 10, first);
    let lod = log2(max(foot / k * 16.0, 1.0));
    return textureSampleLevel(numerals, numeralsSampler, vec2f((f32(digit) * 5.0 + 1.0 + x) / 50.0, (1.0 + at.y) / 8.0), lod).r;
}

/// A sponsor's paint: its color, how much of the point it covers, and how pale what is under it must be to be frost on top of it.
struct Decal { color: vec3f, cover: f32, frost: f32 }

/// The sponsor's paint on this point.
/// `p` and `n` are on the model, `px` and `py` how p runs over the screen, and
/// `hand` is -1 on a mirrored copy, whose lettering has to be turned back.
fn decalAt(p: vec3f, n: vec3f, px: vec3f, py: vec3f, hand: f32, brand: i32, style: i32) -> Decal {
    let foot = max(length(px), length(py));
    for (var i = 0; i < 24; i += 3) {
        let how = uniforms.decals[i + 2];
        let mode = i32(how.x);
        if (mode == 0) { break; }
        if (i32(how.z) != style) { continue; }
        let at = uniforms.decals[i];
        let ground = uniforms.decals[i + 1];
        // Meters from the mark's middle, to the right and up as someone reads it, and the way each runs.
        var q = vec2f(0.0);
        var right = vec3f(0.0);
        var above = vec3f(0.0, 1.0, 0.0);
        if (mode == 1) {        // walls facing x
            let s = sign(p.x);
            if (n.x * s < 0.6 || abs(p.x) < at.w) { continue; }
            right = vec3f(0.0, 0.0, s);
            q = vec2f((p.z - at.x) * s, p.y - at.y);
        } else if (mode == 2 || mode == 3) { // walls facing z, or -z alone
            let s = sign(p.z);
            if (n.z * s < 0.6 || abs(p.z) < at.w || (mode == 3 && s > 0.0)) { continue; }
            right = vec3f(-s, 0.0, 0.0);
            q = vec2f((at.x - p.x) * s, p.y - at.y);
        } else if (mode == 4) { // round a post, read from +z and from -z
            let s = select(-1.0, 1.0, p.z >= 0.0);
            let r = length(p.xz);
            if (r < at.w || abs(n.y) > 0.7) { continue; }
            right = vec3f(-p.z, 0.0, p.x) / r;
            q = vec2f(-atan2(p.x * s, abs(p.z)) * how.w, p.y - at.y);
        } else if (mode == 5) { // a deck at each end, read by whoever comes up it
            let s = sign(p.z);
            if (n.y < 0.5 || abs(p.z) < at.w) { continue; }
            right = vec3f(-s, 0.0, 0.0);
            above = vec3f(0.0, 0.0, -s * how.w);
            q = vec2f(-p.x * s, (at.y - abs(p.z)) * how.w);
        } else {                // all round a box: `how.w` from the middle of one wall to the next
            if (abs(n.y) > 0.8) { continue; }
            let side = abs(n.x) > abs(n.z);
            let s = select(sign(p.z), sign(p.x), side);
            right = select(vec3f(-s, 0.0, 0.0), vec3f(0.0, 0.0, s), side);
            q = vec2f(dot(p, right) + how.w * (select(1.0, 0.0, side) + select(2.0, 0.0, s > 0.0)), p.y - at.y);
        }
        let g = abs(vec2f(select(q.x, 0.0, mode == 6), q.y - ground.w)) - ground.xy + ground.z;
        let edge = length(max(g, vec2f(0.0))) + min(max(g.x, g.y), 0.0) - ground.z;
        if (edge > 0.5 * foot && ground.x > 0.0) { continue; }
        let cover = clamp(0.5 - edge / max(foot, 1e-5), 0.0, 1.0);
        // Decks, cabins and seats have pale paint of their own, which the sponsor's goes over.
        let frost = select(select(0.30, 0.56, mode == 2 || mode >= 5), 2.0, mode == 3);
        let kind = i32(how.y);
        let turn = vec2f(hand, 1.0);
        q *= turn;
        let dx = vec2f(dot(px, right), dot(px, above)) * turn;
        let dy = vec2f(dot(py, right), dot(py, above)) * turn;
        if (kind < 0) { return Decal(brandCloth(brand), cover, frost); }
        if (kind == BRAND_PATTERN) {
            // Halflight's is a view and does not repeat upward: one of it from top to bottom.
            let tall = at.z * select(1.0, 2.0, brand == 0);
            let tile = vec2f(2.0 * tall, tall);
            return Decal(brandPattern(brandTex, brandTexSampler, brand, vec2f(q.x, q.y - ground.w + ground.y) / tile, dx / tile, dy / tile), cover, frost);
        }
        let size = at.z * vec2f(select(select(1.0, 3.0, kind == BRAND_LOCKUP), 6.0, kind == BRAND_WORDMARK), 1.0);
        if (ground.x <= 0.0) {
            let m = brandMark(brandTex, brandTexSampler, brand, kind, q / size + 0.5, dx / size, dy / size);
            return Decal(m.rgb, m.a, frost);
        }
        return Decal(brandPrint(brandTex, brandTexSampler, brand, kind, q / size + 0.5, dx / size, dy / size), cover, frost);
    }
    return Decal(vec3f(0.0), 0.0, 2.0);
}
#endif

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    var geoN = normalize(input.vNormal);
    var N = geoN;
    var rough = max(input.vMat.x, 0.05);
    var metal = input.vMat.y;
    let kind = input.vMat.z;
    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;

#ifdef HARD_GLASS
    // Both faces of a pane are seen: turn it to the eye.
    if (dot(N, V) < 0.0) { N = -N; geoN = -geoN; }
    let NdV = clamp(dot(N, V), 1e-3, 1.0);
    let R = reflect(-V, N);
    let F = 0.075 + 0.925 * pow(1.0 - NdV, 4.0);
    var mirror = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), 0.6).rgb * uniforms.ambientIntensity;
    // The hill across the way: a darker band under the sky.
    mirror *= mix(0.55, 1.0, smoothstep(-0.05, 0.10, R.y));
    var col = mirror * F;
    let H = normalize(V + L);
    let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), 0.09);
    col += sun * min(D * visSmithGGXCorrelated(NdV, max(dot(N, L), 1e-3), 0.09), 60.0) * F * max(dot(N, L), 0.0);
    // Frost creeping in from the frame would hide the inside: only a tint.
    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(world, N, V, vec3f(0.0), vec3f(0.05), 0.12, 0.0,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount);
    }
    let cover = clamp(F + (1.0 - F) * 0.22, 0.0, 1.0);
    fragmentOutputs.color = vec4f(col, cover);
#else
    let dp1 = dpdx(world); let dp2 = dpdy(world);
    let form = textureSample(formMap, formMapSampler, input.vUV);
    let paint = textureSample(paintMap, paintMapSampler, input.vUV).rgb;
    var albedo = pow(paint, vec3f(2.2));
    let ao = form.b * input.vMat.w;
    // On a glossy panel, what is painted near black is a grille and what is near white is frost: neither shines.
    let lo = min(albedo.r, min(albedo.g, albedo.b));
    let hi = max(albedo.r, max(albedo.g, albedo.b));
    rough = max(rough, 0.85 * max(smoothstep(0.30, 0.50, lo) * (1.0 - input.vMat.y), (1.0 - smoothstep(0.035, 0.075, hi)) * 0.75));

#ifdef HARD_MARKED
    let onx = dpdx(input.vPlace.xyz);
    let ony = dpdy(input.vPlace.xyz);
    if (kind < 0.5) {
        // Under the frost, over the paint.
        let bare = 1.0 - smoothstep(0.30, 0.50, lo);
        var pale = false;
        let tag = i32(floor(input.vBrand + 0.5));
        if (tag >= 0 && uniforms.branded > 0.5 && metal < 0.7) {
            let brand = tag % 16;
            let cloth = brandCloth(brand);
            // The fleet's two colors, unmixed from the wear, the frost and the white lines over them.
            for (var i = 0; i < 2; i++) {
                let to = uniforms.repaint[i];
                if (to.w < 0.5) { continue; }
                let k = clamp(select((albedo.b - 1.125 * albedo.g) / 0.120, (albedo.r - albedo.b) / 0.310, i == 0), 0.0, 1.0);
                albedo = max(albedo + (select(to.rgb, cloth, to.w > 1.5) - select(FLEET_VIOLET, FLEET_MAGENTA, i == 0)) * k, vec3f(0.0));
                pale = pale || (to.w > 1.5 && k > 0.5);
            }
            let d = decalAt(input.vPlace.xyz, input.vFacing.xyz, onx, ony, input.vFacing.w, brand, tag / 16);
            // Not over rubber and grilles.
            let on = d.cover * smoothstep(0.035, 0.075, hi) * (1.0 - smoothstep(d.frost, d.frost + 0.15, lo));
            albedo = mix(albedo, d.color, on);
            rough = mix(rough, 0.55, on);
            metal *= 1.0 - on;
            // On a pale cloth a pale number would be lost.
            pale = (pale || on > 0.5) && dot(cloth, vec3f(0.2126, 0.7152, 0.0722)) > 0.2;
        }
        if (input.vViewDist < 90.0) {
            let on = numberAt(input.vPlace.xyz, input.vFacing.xyz, input.vPlace.w, max(length(dp1), length(dp2))) * bare;
            albedo = mix(albedo, select(vec3f(0.66, 0.68, 0.75), vec3f(0.012, 0.011, 0.017), pale), on);
            rough = mix(rough, 0.45, on);
        }
    }
#endif
    // Black trim shows only what it mirrors, and a low sun is orange: keep it black.
    let ink = (1.0 - metal) * (1.0 - smoothstep(0.030, 0.075, max(albedo.r, max(albedo.g, albedo.b))));
    let sunOn = mix(sun, dot(sun, vec3f(0.2126, 0.7152, 0.0722)) * vec3f(0.88, 0.90, 1.12), ink * 0.85);

    // The maps' frame, from how the texture runs over the screen.
    let du1 = dpdx(input.vUV); let du2 = dpdy(input.vUV);
    let n2 = (form.rg * 2.0 - 1.0);
    let c2 = cross(dp2, N); let c1 = cross(N, dp1);
    let T = c2 * du1.x + c1 * du2.x;
    let B = c2 * du1.y + c1 * du2.y;
    let m = max(dot(T, T), dot(B, B));
    if (m > 1e-16 && dot(n2, n2) > 4e-4) {
        let s = sign(dot(dp1, c2)) * inverseSqrt(m);
        N = normalize(T * (n2.x * s) + B * (n2.y * s) + N * sqrt(max(0.04, 1.0 - dot(n2, n2))));
    }

    let NdL = dot(N, L);
    let NdV = clamp(dot(N, V), 1e-3, 1.0);
    var shadow = 1.0;
    if (input.vViewDist < SHADOW_FAR && dot(geoN, L) > -0.2) {
        let rot = ign(input.position.xy) * 6.28318530718;
        shadow = mix(sunShadow(world, geoN, input.vViewDist, rot), 1.0, smoothstep(SHADOW_FAR * 0.8, SHADOW_FAR, input.vViewDist));
    }

    let f0 = mix(vec3f(0.045 - 0.020 * ink), albedo, metal);
    let base = albedo * (1.0 - metal);
    var col = base * INV_PI * sunOn * wrapDiffuse(NdL, 0.08) * shadow;
    if (NdL > 0.0) {
        let H = normalize(V + L);
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
        let Vis = visSmithGGXCorrelated(NdV, NdL, rough);
        col += sunOn * min(D * Vis, 30.0) * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), f0) * NdL * shadow;
    }

    // The sky's light, and snow's from below.
    let up = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    let irr = shIrradiance(N, uniforms.shR) + shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * 0.35 * up;
    col += base * INV_PI * irr * uniforms.ambientIntensity * ao;
    col += moonRim(N, NdV, sun, uniforms.shR) * uniforms.ambientIntensity * ao * 0.6;
    let R = reflect(-V, N);
    let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), rough * 6.0).rgb;
    // Split-sum by Karis' fit, so rough paint does not turn silver at the edges.
    let r4 = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04);
    let a4 = min(r4.x * r4.x, exp2(-9.28 * NdV)) * r4.x + r4.y;
    let env = f0 * (-1.04 * a4 + r4.z) + vec3f(1.04 * a4 + r4.w);
    // Something stands in the way of the mirror image wherever it stands in the way of the light.
    let open = clamp(pow(NdV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
    col += sky * env * uniforms.ambientIntensity * open;

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(
            world, N, V, base, f0, rough, 0.1,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        ) * mix(1.0, ao, 0.6);
    }
    if (kind > 3.5 && kind < 4.5) {
        // Inside a cab: its own lamp, brightest near the roof.
        col += base * CAB_LAMP * uniforms.glow * (0.35 + 0.9 * ao) * (0.75 + 0.5 * N.y) * 10.0;
    }
    // At night a machine's own light bars spill over its paint.
    col += base * (uniforms.glowColor * 0.5 + uniforms.beaconColor * 0.4) * uniforms.glow * ao * (0.6 - 0.3 * N.y);

    col = applyAerial(
        col, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // Lamps go on after the haze: a lit line still reads through fog.
    if (kind > 0.5 && (kind < 3.5 || kind > 4.5)) {
        let far = 1.0 / (1.0 + input.vViewDist * 0.004);
        let day = dot(sun, vec3f(0.2126, 0.7152, 0.0722)) * DAY_LED;
        let core = 0.35 + 0.65 * NdV;
        if (kind < 1.5) {
            col += uniforms.glowColor * (uniforms.glow * 1.3 + day) * core * (0.6 + 0.4 * far);
        } else if (kind < 2.5) {
            col += uniforms.beaconColor * (uniforms.glow * 6.0 + day * 1.2) * core * (0.5 + 0.5 * far);
        } else if (kind < 3.5) {
            col += uniforms.beaconColor * (uniforms.glow * 1.6 + day) * core * (0.6 + 0.4 * far);
        } else if (kind < 5.5) {
            col += vec3f(1.0, 0.89, 0.76) * (uniforms.glow * 7.0 + day * 0.6) * core;
        } else {
            col += albedo * (uniforms.glow * 7.0 + day * 1.5);
        }
    }
    fragmentOutputs.color = vec4f(col, 1.0);
#endif
}
