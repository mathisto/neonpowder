// A log cabin and the boards beside the runs. There is no texture for the
// building: logs, planks, stone and snow are worked out from the place on the
// model. The sponsors' pictures come from their shared sheet, and the menu, the
// departures and the other lettering from one the game draws (signs.js).
//
// After dark the windows are lit rooms, drawn behind the glass from the angle
// they are seen at, and the lamps are part of the shading: they need no place in
// the light pool.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec3f;
varying vLocal: vec3f;
varying vLocalN: vec3f;
varying vToEye: vec3f;
varying vTag: vec2f;
varying vViewDist: f32;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
var adTex: texture_2d<f32>;
var adTexSampler: sampler;
var signTex: texture_2d<f32>;
var signTexSampler: sampler;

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
uniform glow: f32;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

// Written by material.js from brands/layout.js: the ads' sheet.
// <sheet>

const LOG: i32 = 0;
const TIMBER: i32 = 1;
const PLANK: i32 = 2;
const STONE: i32 = 3;
const SNOW: i32 = 4;
const GLASS: i32 = 5;
const PAINT: i32 = 6;
const METAL: i32 = 7;
const AD: i32 = 8;
const SIGN: i32 = 9;
const BULB: i32 = 10;
const LAMP: i32 = 11;
const ICE: i32 = 12;
const AWNING: i32 = 13;

const INV_PI: f32 = 0.31830988618;
const SHADOW_FAR: f32 = 240.0;
/// The color of the lamps and of the rooms, linear.
const WARM: vec3f = vec3f(1.0, 0.56, 0.22);
/// The boards' own lamps are whiter, so the print keeps its colors.
const BOARD_LAMP: vec3f = vec3f(1.0, 0.86, 0.68);
const PAINTS = array<vec3f, 8>(
    vec3f(0.030, 0.085, 0.060), vec3f(0.012, 0.012, 0.015), vec3f(0.62, 0.55, 0.42), vec3f(0.36, 0.030, 0.022),
    vec3f(0.015, 0.20, 0.21), vec3f(0.62, 0.32, 0.03), vec3f(0.025, 0.075, 0.26), vec3f(0.60, 0.62, 0.66),
);
/// Window frames and bargeboards: one of these to a lodge.
const TRIMS = array<vec3f, 4>(vec3f(0.022, 0.085, 0.052), vec3f(0.24, 0.028, 0.018), vec3f(0.55, 0.50, 0.40), vec3f(0.028, 0.065, 0.14));
/// And its logs.
const STAINS = array<vec3f, 3>(vec3f(0.215, 0.098, 0.036), vec3f(0.110, 0.052, 0.026), vec3f(0.155, 0.062, 0.028));

struct Stuff { albedo: vec3f, rough: f32, f0: f32, normal: vec3f, snow: f32 }

/// Nearest and second nearest of the scattered points of a lattice, and the nearest one's number.
fn cells(p: vec2f) -> vec3f {
    let i = floor(p);
    let f = p - i;
    var a = 9.0;
    var b = 9.0;
    var id = 0.0;
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let g = vec2f(f32(x), f32(y));
            let d = g + 0.15 + 0.7 * hash22(i + g) - f;
            let q = dot(d, d);
            if (q < a) { b = a; a = q; id = hash21(i + g + 3.7); } else if (q < b) { b = q; }
        }
    }
    return vec3f(sqrt(a), sqrt(b), id);
}

/// Wood whose grain runs along `u`; `v` across it, m.
fn grain(u: f32, v: f32, foot: f32) -> f32 {
    let fine = 1.0 - smoothstep(0.004, 0.030, foot);
    let wide = 1.0 - smoothstep(0.03, 0.20, foot);
    return 0.5 + wide * 0.35 * noise2(vec2f(u * 0.9, v * 9.0)) + fine * 0.35 * noise2(vec2f(u * 2.2, v * 46.0));
}

/// A room behind a window: `at` is the place on the pane in meters from its middle, `d` the way the eye looks, z into the room.
fn room(at: vec2f, d: vec3f, id: f32, bright: bool) -> vec3f {
    let h = hash22(vec2f(id * 7.3 + 1.0, id * 3.1 + 2.0));
    let half = vec3f(1.5 + h.x, 1.25, 2.4 + 1.2 * h.y);
    let p = vec3f(at.x + (h.y - 0.5) * 0.8, at.y - 0.05, 0.0);
    let e = vec3f(select(d.x, 1e-4, abs(d.x) < 1e-4), select(d.y, 1e-4, abs(d.y) < 1e-4), max(d.z, 1e-3));
    let tx = (sign(e.x) * half.x - p.x) / e.x;
    let ty = (sign(e.y) * half.y - p.y) / e.y;
    let tz = half.z / e.z;
    let t = min(tz, min(tx, ty));
    let q = p + e * t;
    // Pine boards on the walls, beams overhead, a rug's worth of dark on the floor.
    var c = vec3f(0.42, 0.24, 0.11);
    var n = vec3f(0.0, 0.0, -1.0);
    if (t == ty) {
        n = vec3f(0.0, -sign(e.y), 0.0);
        c = select(vec3f(0.30, 0.17, 0.08), vec3f(0.16, 0.09, 0.05), e.y < 0.0);
        c *= 0.75 + 0.25 * step(0.3, fract(q.z * 1.4));
    } else if (t == tx) {
        n = vec3f(-sign(e.x), 0.0, 0.0);
        c *= 0.8 + 0.2 * step(0.08, fract(q.y * 5.0));
    } else {
        c *= 0.8 + 0.2 * step(0.06, fract(q.x * 4.0));
        // Shelves or a picture on the far wall.
        let s = abs(q.xy - vec2f(half.x * (h.x - 0.5), 0.25)) - vec2f(0.55, 0.32);
        if (max(s.x, s.y) < 0.0) {
            let jar = hash21(vec2f(floor(q.x * 9.0), floor(q.y * 3.2) + id));
            c = mix(vec3f(0.10, 0.05, 0.03), mix(vec3f(0.55, 0.25, 0.06), vec3f(0.12, 0.30, 0.28), step(0.55, jar)), step(0.25, jar) * step(fract(q.y * 3.2), 0.62));
        }
    }
    if (bright) { c = mix(c, vec3f(0.55, 0.50, 0.42), 0.6); }
    // A lamp hangs in the middle of the room.
    let lamp = vec3f(0.0, half.y - 0.45, half.z * 0.5);
    let l = lamp - q;
    var lit = c * (0.16 + 1.5 * max(dot(n, normalize(l)), 0.0) / (0.6 + dot(l, l)));
    let toLamp = lamp - p;
    let away = length(toLamp - e * dot(toLamp, e) / dot(e, e));
    lit += vec3f(1.0, 0.80, 0.52) * (1.4 * smoothstep(0.16, 0.10, away) + 0.10 / (0.12 + away * away)) * 0.5;
    // Whoever is in: a head and shoulders in front of the light.
    for (var i = 0; i < 2; i++) {
        let k = hash22(vec2f(id + f32(i) * 11.0, 5.0));
        if (k.x > select(0.55, 0.95, bright && i == 0)) { continue; }
        let z = half.z * (0.30 + 0.35 * k.y);
        let w = p.xy + e.xy * (z / e.z) - vec2f((k.x * 3.4 - 0.9) * half.x * 0.55, -0.02 - 0.18 * k.y);
        let body = min(length(w / vec2f(0.115, 0.145)) - 1.0, max(length((w - vec2f(0.0, -0.62)) / vec2f(0.27, 0.46)) - 1.0, -2.0));
        lit = mix(lit, vec3f(0.050, 0.026, 0.016) + 0.02 * k.x, smoothstep(0.08, -0.08, body));
    }
    return lit * vec3f(1.0, 0.72, 0.44);
}

/// What the lodge's own lamps give a point: the pair by the door, the strings over the deck, the windows' spill.
fn porch(p: vec3f, n: vec3f) -> f32 {
    var e = 0.0;
    for (var i = 0; i < 2; i++) {
        let l = vec3f(0.02 + 1.17 * (f32(i) * 2.0 - 1.0), 1.86, -4.50) - p;
        let d2 = dot(l, l);
        e += (0.25 + 0.75 * max(dot(n, l) / sqrt(d2 + 1e-4), 0.0)) / (0.35 + d2);
    }
    // The strings: a warm ceiling at 2.8 m over the deck.
    let q = max(abs(p.xz - vec2f(0.0, -6.8)) - vec2f(4.6, 2.0), vec2f(0.0));
    let under = smoothstep(3.6, 2.2, p.y) * exp(-dot(q, q) * 0.16);
    e += under * (0.13 + 0.17 * clamp(n.y * 0.6 - n.z * 0.7, 0.0, 1.0));
    return e * smoothstep(-3.0, 0.2, p.y);
}

/// The two lamps over the picture in the gable.
fn gable(p: vec3f, n: vec3f) -> f32 {
    var e = 0.0;
    for (var i = 0; i < 2; i++) {
        let l = vec3f(f32(i) * 2.0 - 1.0, 4.9, -4.95) - p;
        let d2 = dot(l, l);
        let u = l / sqrt(d2 + 1e-4);
        e += (0.15 + max(dot(n, u), 0.0)) * smoothstep(-0.05, 0.45, u.y) / (0.6 + d2);
    }
    return e * smoothstep(-3.9, -4.3, p.z);
}

/// The three lamps over a billboard.
fn overBoard(p: vec3f, n: vec3f) -> f32 {
    var e = 0.0;
    for (var i = -1; i <= 1; i++) {
        let l = vec3f(f32(i) * 2.0, 5.78, -0.95) - p;
        let d2 = dot(l, l);
        let u = l / sqrt(d2 + 1e-4);
        e += (0.12 + max(dot(n, u), 0.0)) * smoothstep(0.05, 0.55, u.y) / (0.55 + d2);
    }
    return e;
}

/// A picture from the sponsors' sheet, printed on paper. `piece`: 0 and 1 the billboards, 2 the poster.
fn ad(brand: i32, piece: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
    let r = adRect(brand, piece);
    let s = r.zw - r.xy;
    // Never nearer the edge than the pixel is wide, or the next picture comes through.
    let m = clamp(0.5 * vec2f(max(abs(dx.x), abs(dy.x)), max(abs(dx.y), abs(dy.y))), vec2f(0.002), vec2f(0.45));
    return textureSampleGrad(adTex, adTexSampler, r.xy + clamp(uv, m, 1.0 - m) * s, dx * s, dy * s).rgb;
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let p = input.vLocal;
    let kind = i32(input.vMat.x + 0.5);
    let par = i32(input.vMat.y + 0.5);
    let toEye = uniforms.cameraPos - world;
    let V = normalize(toEye);
    let L = uniforms.sunDir;
    var geoN = normalize(input.vNormal);
    var ln = normalize(input.vLocalN);
    let dp1 = dpdx(p);
    let dp2 = dpdy(p);
    let foot = max(length(dp1), length(dp2));
    let du1 = dpdx(input.vUV);
    let du2 = dpdy(input.vUV);
    let isBoard = input.vTag.y < -0.5;
    let look = fract(max(input.vTag.y, 0.0));
    let sun = uniforms.sunRadiance;
    let sunL = dot(sun, vec3f(0.2126, 0.7152, 0.0722));
    var ao = input.vMat.z;

    var s: Stuff;
    s.albedo = vec3f(0.2);
    s.rough = 0.8;
    s.f0 = 0.04;
    s.normal = ln;
    s.snow = 0.0;
    var emit = vec3f(0.0);

    let stain = STAINS[i32(look * 7.0) % 3];
    if (kind == LOG) {
        let along = select(p.x, p.z, abs(ln.x) > 0.5);
        let row = p.y / 0.28;
        let i = floor(row);
        let f = row - i - 0.5;
        let near = 1.0 - smoothstep(0.05, 0.22, foot);
        let g = grain(along + i * 3.7, p.y, foot);
        s.albedo = stain * (0.55 + 0.9 * g) * (0.86 + 0.28 * hash11(i + 3.0));
        // Round logs, dark where two meet.
        s.normal = normalize(ln + vec3f(0.0, f * 1.5 * near, 0.0));
        ao *= mix(0.86, 1.0 - 0.75 * smoothstep(0.34, 0.5, abs(f)), near);
        // Blown snow on the lower ones, and on their tops.
        let drift = noise2(vec2f(along * 1.6, p.y * 3.0 + look * 9.0));
        s.snow = smoothstep(0.35, 0.75, drift * 0.5 + 0.55 - p.y * 0.75 + max(f, 0.0) * 0.8 * near) * 0.85;
        s.rough = 0.72;
    } else if (kind == TIMBER) {
        if (par == 3 && abs(ln.x) > 0.7) {
            // The sawn end of a log.
            let c = vec2f(fract(p.z * 4.878 + 0.5) - 0.5, fract(p.y * 5.714 + 0.3) - 0.5);
            s.albedo = vec3f(0.40, 0.25, 0.12) * (0.78 + 0.2 * sin(length(c) * 60.0) * (1.0 - smoothstep(0.004, 0.02, foot)));
        } else {
            let u = select(select(p.z, p.y, par == 1), p.x, par == 0 || par == 3);
            let v = select(p.x + p.y, p.x + p.z, par == 1) + select(0.0, p.z, par == 0 || par == 3);
            let w = select(p.y + p.z * 0.35, v, par == 1);
            let g = grain(u, select(v, w, par == 0), foot);
            s.albedo = mix(stain, vec3f(0.095, 0.062, 0.042), 0.55) * (0.5 + g);
            // Broad faces are boards side by side.
            let b = fract(select(w, v, par == 1) / 0.19);
            s.albedo *= mix(1.0, smoothstep(0.0, 0.10, min(b, 1.0 - b)), 0.55 * (1.0 - smoothstep(0.02, 0.07, foot)));
        }
        s.snow = smoothstep(0.62, 0.9, ln.y) * smoothstep(-0.25, 0.35, noise2(p.xz * 2.3 + p.y)) * 0.9;
        s.rough = 0.75;
    } else if (kind == PLANK) {
        let row = p.z / 0.145;
        let i = floor(row);
        let f = row - i;
        let near = 1.0 - smoothstep(0.015, 0.06, foot);
        s.albedo = mix(vec3f(0.17, 0.115, 0.075), stain, 0.25) * (0.55 + 0.9 * grain(p.x + i * 5.1, p.z, foot)) * (0.82 + 0.36 * hash11(i + 9.0));
        ao *= mix(0.93, smoothstep(0.0, 0.08, min(f, 1.0 - f)), near);
        // Trodden clear from the steps to the door, drifted in along the rails.
        let path = smoothstep(2.6, 0.8, abs(p.x - 0.1 - 0.5 * sin(p.z * 0.9)));
        let n = noise2(p.xz * 0.9) * 0.6 + noise2(p.xz * 3.1) * 0.35;
        s.snow = clamp(smoothstep(-0.25, 0.30, n + 0.30 - path * 0.75 - smoothstep(-5.6, -4.4, p.z) * 0.45 + smoothstep(-7.6, -8.9, p.z) * 0.8), 0.0, 1.0);
        s.rough = 0.8;
    } else if (kind == STONE) {
        let u = select(p.x, p.z, abs(ln.x) > 0.5);
        let q = select(vec2f(u * 2.3, p.y * 3.4), p.xz * 2.5, abs(ln.y) > 0.7);
        let c = cells(q);
        let edge = c.y - c.x;
        let near = 1.0 - smoothstep(0.06, 0.25, foot);
        let tone = mix(vec3f(0.150, 0.145, 0.140), vec3f(0.30, 0.265, 0.225), c.z);
        s.albedo = mix(vec3f(0.17), mix(vec3f(0.085), tone * (0.8 + 0.3 * noise2(q * 5.0)), smoothstep(0.03, 0.13, edge)), 0.35 + 0.65 * near);
        ao *= mix(0.9, 0.55 + 0.45 * smoothstep(0.0, 0.22, edge), near);
        s.normal = normalize(ln + vec3f(0.0, 0.35, 0.0) * (smoothstep(0.0, 0.3, edge) - 0.5) * near * (1.0 - abs(ln.y)));
        s.snow = max(smoothstep(0.7, 0.9, ln.y), smoothstep(0.55, 0.85, noise2(q * 0.7) * 0.5 + 0.35 + 0.3 * (c.z - 0.5))) * 0.8;
        s.rough = 0.9;
    } else if (kind == SNOW) {
        s.snow = 1.0;
    } else if (kind == PAINT) {
        s.albedo = PAINTS[par & 7];
        if (par == 0) { s.albedo = TRIMS[i32(look * 13.0) & 3]; }
        s.albedo *= 0.88 + 0.24 * noise2(p.xy * 7.0 + p.z * 5.0);
        s.rough = select(0.55, 0.4, par > 2);
        s.snow = smoothstep(0.75, 0.95, ln.y) * smoothstep(-0.1, 0.4, noise2(p.xz * 3.3)) * select(0.8, 0.0, isBoard);
    } else if (kind == METAL) {
        s.albedo = vec3f(0.035);
        s.f0 = 0.25;
        s.rough = 0.45;
    } else if (kind == ICE) {
        s.albedo = vec3f(0.50, 0.66, 0.78);
        s.rough = 0.16;
        s.f0 = 0.05;
    } else if (kind == AWNING) {
        // The hatch's own colors: burnt orange and cream.
        let orange = vec3f(0.571, 0.074, 0.011);
        let f = fract(input.vUV.x / 0.36);
        let w = clamp(max(abs(du1.x), abs(du2.x)) / 0.36, 0.004, 0.5);
        let stripe = smoothstep(0.25 - w, 0.25 + w, abs(f - 0.5));
        s.albedo = select(mix(vec3f(0.98, 0.85, 0.61) * 0.85, orange, stripe), orange, par == 1);
        s.snow = smoothstep(0.35, 0.8, input.vUV.y + 0.25 * noise2(p.xz * 3.0)) * smoothstep(0.3, 0.6, ln.y) * 0.95;
    } else if (kind == AD) {
        var brand = i32(input.vTag.x + 0.5);
        var piece = 2;
        if (isBoard) {
            piece = brand / 16;
            brand = brand % 16;
        } else {
            // Number 5 is the big one in the gable: the front poster's sponsor again.
            if (par == 5) { piece = i32(look * 10.0) & 1; }
            brand = (brand >> u32(4 * (par % 5))) & 15;
        }
        s.albedo = ad(brand, piece, input.vUV, du1, du2) * 0.56;
        s.rough = 0.55;
        // Rime at the lower corners, never over the middle.
        let c = min(abs(input.vUV - vec2f(0.5)), vec2f(0.5));
        s.snow = smoothstep(0.62, 0.80, length(c * vec2f(1.0, 1.1)) + 0.10 * noise2(input.vUV * vec2f(18.0, 9.0) + look * 7.0 + input.vTag.x)) * smoothstep(0.25, 0.0, input.vUV.y) * 0.7;
    } else if (kind == SIGN) {
        var uv = input.vUV;
        if (par == 1) {
            let n = i32(max(input.vTag.y, 0.0));
            uv += vec2f(f32(n % 2) * RENTAL_STEP.x, -f32(n / 2) * RENTAL_STEP.y);
        }
        s.albedo = textureSampleGrad(signTex, signTexSampler, uv, du1, du2).rgb * 0.9;
        s.rough = 0.6;
    }

    // Snow lies over whatever is under it.
    let snow = clamp(s.snow, 0.0, 1.0);
    if (snow > 0.0) {
        let lump = vec3f(noise2(p.xz * 2.1 + p.y), 0.0, noise2(p.zx * 2.1 + 17.0 - p.y));
        let fine = vec3f(noise2(p.xz * 11.0 + p.y * 7.0), 0.0, noise2(p.zx * 11.0 + 5.0)) * (1.0 - smoothstep(0.02, 0.09, foot));
        s.normal = normalize(mix(s.normal, normalize(ln + lump * 0.16 + fine * 0.10), snow));
        s.albedo = mix(s.albedo, vec3f(0.80, 0.85, 0.92), snow);
        s.rough = mix(s.rough, 0.92, snow);
    }
    // Back to the world, with the turn the geometry has.
    let side = cross(ln, s.normal);
    var N = geoN;
    if (dot(side, side) > 1e-8) {
        // The model only turns about +y: read the turn off the two normals and the two views.
        let e = normalize(input.vToEye.xz);
        let w = normalize(toEye.xz);
        let k = 1.0 / max(dot(e, e), 1e-6);
        let c = dot(e, w) * k;
        let n = (e.x * w.y - e.y * w.x) * k;
        N = normalize(vec3f(c * s.normal.x - n * s.normal.z, s.normal.y, n * s.normal.x + c * s.normal.z));
    }

    let NdL = dot(N, L);
    let NdV = clamp(dot(N, V), 1e-3, 1.0);
    var shadow = 1.0;
    if (input.vViewDist < SHADOW_FAR && dot(geoN, L) > -0.3) {
        let rot = ign(input.position.xy) * 6.28318530718;
        shadow = mix(sunShadow(world, geoN, input.vViewDist, rot), 1.0, smoothstep(SHADOW_FAR * 0.8, SHADOW_FAR, input.vViewDist));
    }
    let f0 = vec3f(s.f0);
    let base = s.albedo;
    var col = base * INV_PI * sun * wrapDiffuse(NdL, mix(0.06, 0.32, snow)) * shadow;
    if (NdL > 0.0 && snow < 0.9) {
        let H = normalize(V + L);
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), s.rough);
        col += sun * min(D * visSmithGGXCorrelated(NdV, NdL, s.rough), 30.0) * fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), f0) * NdL * shadow;
    }
    // Light comes through a thin lip of snow and through ice.
    if (kind == SNOW || kind == ICE) { col += base * INV_PI * sun * 0.10 * pow(clamp(dot(V, -L), 0.0, 1.0), 3.0) * shadow; }

    // The sky's light, and the hill's from below.
    let up = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    let irr = shIrradiance(N, uniforms.shR) + shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * 0.35 * up;
    col += base * INV_PI * irr * uniforms.ambientIntensity * ao;
    col += moonRim(N, NdV, sun, uniforms.shR) * uniforms.ambientIntensity * ao * 0.5;
    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(world, N, V, base, f0, s.rough, 0.1,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount) * mix(1.0, ao, 0.6);
    }
    let R = reflect(-V, N);
    if (kind == GLASS || kind == ICE) {
        let F = 0.05 + 0.95 * pow(1.0 - NdV, 5.0);
        col = select(col, vec3f(0.0), kind == GLASS);
        let sky = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), 0.8).rgb * uniforms.ambientIntensity;
        // The hill across the way stands in the lower half of the sky.
        col += sky * mix(0.35, 1.0, smoothstep(-0.05, 0.12, R.y)) * F * (0.35 + 0.65 * ao);
    }

    // After dark: the lamps on what they stand over.
    if (uniforms.glow > 0.001) {
        if (isBoard) {
            col += base * BOARD_LAMP * overBoard(p, s.normal) * uniforms.glow * 3.9 * mix(1.0, ao, 0.4);
        } else {
            col += base * WARM * porch(p, s.normal) * uniforms.glow * 3.2 * mix(1.0, ao, 0.5);
            col += base * BOARD_LAMP * gable(p, s.normal) * uniforms.glow * 4.0;
        }
    }

    if (kind == GLASS) {
        // The pane's own frame: right and up for someone outside, then in.
        let right = vec3f(-ln.z, 0.0, ln.x);
        let e = normalize(-input.vToEye);
        let in_ = room(input.vUV, vec3f(dot(e, right), e.y, -dot(e, ln)), f32(par), par == 15);
        // Frost in the corners of the pane.
        let rime = smoothstep(0.55, 0.95, noise2(input.vUV * 6.0 + p.xz) * 0.35 + 0.55 - input.vUV.y * 0.35) * 0.35;
        emit = mix(in_, vec3f(0.42, 0.25, 0.13), rime) * (uniforms.glow * select(4.6, 6.0, par == 15) + sunL * 0.012 * ao);
    } else if (kind == BULB) {
        emit = vec3f(1.0, 0.62, 0.24) * (uniforms.glow * (9.0 + 4.0 * hash11(f32(par) + 1.0)) + sunL * 0.03);
    } else if (kind == LAMP) {
        emit = select(WARM * 1.1, BOARD_LAMP, isBoard || par == 1) * (uniforms.glow * 13.0 + sunL * 0.02);
    }

    col = applyAerial(
        col, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );
    // Lit things go on after the haze: a window still reads through a snowfall.
    col += emit / (1.0 + input.vViewDist * 0.0012);
    fragmentOutputs.color = vec4f(col, 1.0);
}
