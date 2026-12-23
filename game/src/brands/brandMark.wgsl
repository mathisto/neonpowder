// The sponsors' marks, from the sheet in public/brands/marks.webp (brands.js,
// art/brands/WIRING.md). Included by the name brandMark; never write the include
// line itself in this file, not even in a comment: it would include itself for ever.
//
// The sheet's color is linear when sampled (an sRGB texture): no pow after it.
// In every function uv01 runs 0..1 over the piece, (0, 0) at its bottom left,
// and ddx, ddy are the screen derivatives of uv01, so all of it may be called
// from inside a branch.

const BRAND_HOUSE: i32 = 12;
const BRAND_WORDMARK: i32 = 0; // 6 : 1
const BRAND_LOCKUP: i32 = 1;   // 3 : 1
const BRAND_PATTERN: i32 = 2;  // 2 : 1
const BRAND_BADGE: i32 = 3;    // 1 : 1

// Written by art/brands/atlas.mjs.
// <atlas>
const BRAND_CLOTH = array<vec3f, 13>(
    vec3f(0.00857, 0.03560, 0.02732), // North Cut
    vec3f(0.16203, 0.02843, 0.01521), // Bench Nine
    vec3f(0.02956, 0.04519, 0.06480), // Headwall Press
    vec3f(0.02956, 0.01370, 0.03310), // Late Glass
    vec3f(0.01521, 0.02315, 0.03434), // Third Cable
    vec3f(0.00972, 0.05781, 0.10462), // Tarn Works
    vec3f(0.09306, 0.04374, 0.02029), // Selvedge Snow
    vec3f(0.03955, 0.02315, 0.01521), // Palm Seam
    vec3f(0.00802, 0.02217, 0.05951), // Storm Hem
    vec3f(0.01764, 0.02217, 0.02956), // Rime Room
    vec3f(0.00700, 0.01764, 0.05448), // Blue Hour Editions
    vec3f(0.02956, 0.02843, 0.02624), // Heel House
    vec3f(0.05448, 0.01938, 0.14996), // Neon Powder
);
/// Left edge and width of a wordmark, a lockup, a pattern and a badge, texels.
const BRAND_MARK_X = array<vec2f, 4>(vec2f(40.0, 888.0), vec2f(992.0, 444.0), vec2f(1500.0, 296.0), vec2f(1860.0, 148.0));
const BRAND_MARK_Y = vec3f(12.0, 156.0, 148.0); // first row, from row to row, height
// </atlas>

/// The ground a brand's marks are made for, linear.
fn brandCloth(brand: i32) -> vec3f {
    return BRAND_CLOTH[clamp(brand, 0, 12)];
}

/// One texel of the sheet: r is left, top, width, height in texels. Color as printed on the cloth, alpha the mark's.
fn brandTexel(tex: texture_2d<f32>, samp: sampler, r: vec4f, uv01: vec2f, ddx: vec2f, ddy: vec2f) -> vec4f {
    let gx = ddx * r.zw;
    let gy = ddy * r.zw;
    let a = length(gx);
    let b = length(gy);
    // Texels to a pixel, as the filter will take them: 8 is the sheet's anisotropy.
    let f = max(max(min(a, b), max(a, b) / 8.0), 1e-6);
    // A mark smaller than this on screen would reach into its neighbors: stop at
    // the mip whose texel is 16 wide, and keep off the edges the rows share by as
    // much as that mip reaches past the gutter.
    let k = min(1.0, 16.0 / f) / 2048.0;
    let m = max(min(f, 16.0) * 1.5 - 4.0, 0.0);
    // The sheet is stored bottom row first.
    let p = vec2f(r.x + uv01.x * r.z, 2048.0 - r.y - r.w + clamp(uv01.y * r.w, m, r.w - m)) / 2048.0;
    return textureSampleGrad(tex, samp, p, gx * k, gy * k);
}

fn brandRect(brand: i32, kind: i32) -> vec4f {
    let x = BRAND_MARK_X[clamp(kind, 0, 3)];
    return vec4f(x.x, BRAND_MARK_Y.x + BRAND_MARK_Y.y * f32(clamp(brand, 0, 12)), x.y, BRAND_MARK_Y.z);
}

/// A mark by itself: linear color, not multiplied, and coverage. Nothing outside 0..1.
/// Lay it on the cloth: mix(brandCloth(brand), m.rgb, m.a).
fn brandMark(tex: texture_2d<f32>, samp: sampler, brand: i32, kind: i32, uv01: vec2f, ddx: vec2f, ddy: vec2f) -> vec4f {
    if (any(uv01 != clamp(uv01, vec2f(0.0), vec2f(1.0)))) { return vec4f(0.0); }
    let t = brandTexel(tex, samp, brandRect(brand, kind), uv01, ddx, ddy);
    let ink = t.rgb - (1.0 - t.a) * brandCloth(brand);
    return vec4f(clamp(ink / max(t.a, 0.004), vec3f(0.0), vec3f(1.0)), t.a);
}

/// A mark printed on its cloth, which goes on past the mark's edges: what most surfaces want.
fn brandPrint(tex: texture_2d<f32>, samp: sampler, brand: i32, kind: i32, uv01: vec2f, ddx: vec2f, ddy: vec2f) -> vec3f {
    if (any(uv01 != clamp(uv01, vec2f(0.0), vec2f(1.0)))) { return brandCloth(brand); }
    return brandTexel(tex, samp, brandRect(brand, kind), uv01, ddx, ddy).rgb;
}

/// The brand's cloth, repeated: uv counts tiles, each twice as wide as it is tall.
fn brandPattern(tex: texture_2d<f32>, samp: sampler, brand: i32, uv: vec2f, ddx: vec2f, ddy: vec2f) -> vec3f {
    return brandTexel(tex, samp, brandRect(brand, BRAND_PATTERN), fract(uv), ddx, ddy).rgb;
}
