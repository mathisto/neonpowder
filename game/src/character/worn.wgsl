// A sponsor on somebody's jacket: a badge on the chest, one on each shoulder,
// a print across the back. The player, the crowd and the people aboard the
// machines all include this (character/worn.js), so a brand signs its clothes
// the same way on everyone.
//
// Places are in the bind pose, meters: +x is the wearer's right, y up, +z the
// front. They belong to the cloth, so a print moves with it and never swims.
// Whoever looks at the back has +x on their right, and at the front on their
// left; the arms hang down, so a sleeve faces along x.

#include<brandMark>

/// Per brand: how wide the chest badge and the shoulder badges are, what is on
/// the back (a BRAND_ kind, or -1 for nothing) and how wide that is. The loud
/// ones shout, and the quiet ones sign once.
const WORN = array<vec4f, 13>(
    vec4f(0.0, 0.085, -1.0, 0.0),   // Halflight
    vec4f(0.0, 0.0, 1.0, 0.285),    // Wrongfoot
    vec4f(0.070, 0.0, -1.0, 0.0),   // Obergrat
    vec4f(0.060, 0.0, -1.0, 0.0),   // Whom
    vec4f(0.0, 0.090, 1.0, 0.285),  // Kachunk
    vec4f(0.0, 0.0, 3.0, 0.270),    // Big Lump
    vec4f(0.075, 0.0, 3.0, 0.270),  // Sunday Racket
    vec4f(0.0, 0.095, 3.0, 0.285),  // Yowl
    vec4f(0.070, 0.0, 1.0, 0.240),  // Spare Mug
    vec4f(0.0, 0.085, 3.0, 0.215),  // Uncle Slick's
    vec4f(0.070, 0.095, -1.0, 0.0), // Longabout
    vec4f(0.070, 0.0, 1.0, 0.270),  // Last Run Mutual
    vec4f(0.070, 0.0, -1.0, 0.0),   // Neon Powder
);
/// Sunday Racket's second cloth is its own print, all over.
const WORN_PRINTED: i32 = 6;
/// Last Run Mutual's name is dark blue and disappears on half of its coats: it is sewn on, on a patch.
const WORN_PATCHED: i32 = 11;
/// A sheet is brighter than cloth here is allowed to be (npc/sponsored.js, `dye`).
const WORN_DYE: f32 = 0.62;

/// The mark at a point of a jacket: linear color, and how much of it there is.
/// `sleeve` is 0 on the body and 1 on an arm; `dx` and `dy` are the screen derivatives of `p`.
fn wornMark(tex: texture_2d<f32>, samp: sampler, brand: i32, p: vec3f, sleeve: f32, dx: vec3f, dy: vec3f) -> vec4f {
    let w = WORN[clamp(brand, 0, 12)];
    var kind = BRAND_BADGE;
    var at = vec2f(-9.0);          // from the middle of the mark, to the right and up, meters
    var turn = mat3x2f();          // how that moves with p
    var size = vec2f(1.0);
    if (sleeve > 0.5) {
        let s = sign(p.x);
        if (w.y > 0.0 && abs(p.x) > 0.225) {
            at = vec2f(s * (p.z + 0.004), p.y - 1.285);
            turn = mat3x2f(vec2f(0.0), vec2f(0.0, 1.0), vec2f(s, 0.0));
            size = vec2f(w.y);
        }
    } else if (p.z > 0.06) {
        if (w.x > 0.0) {
            // Over the heart, above the slanted pocket.
            at = vec2f(-0.105 - p.x, p.y - 1.352);
            turn = mat3x2f(vec2f(-1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0));
            size = vec2f(w.x);
        }
    } else if (p.z < -0.02 && w.z > -0.5) {
        kind = i32(w.z + 0.5);
        size = vec2f(w.w, w.w / select(1.0, 3.0, kind == BRAND_LOCKUP));
        // Hung from just under the hood.
        at = vec2f(p.x, p.y - 1.225 + size.y * 0.5 + select(0.0, 0.03, kind == BRAND_LOCKUP));
        turn = mat3x2f(vec2f(1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0));
    }
    let uv = at / size + 0.5;
    let edge = abs(at) - size * 0.5;
    if (max(edge.x, edge.y) > 0.016) { return vec4f(0.0); }
    let m = brandMark(tex, samp, brand, kind, uv, turn * dx / size, turn * dy / size);
    if (brand == WORN_PATCHED && kind == BRAND_LOCKUP && textureDimensions(tex).x > 1u) {
        let r = length(max(edge + 0.004, vec2f(0.0))) - 0.016;
        return vec4f(mix(brandCloth(brand), m.rgb, m.a) * WORN_DYE, smoothstep(0.001, -0.001, r));
    }
    return vec4f(m.rgb * WORN_DYE, m.a);
}

/// A brand's all-over print at a point of a jacket, wrapped round the body or the
/// arm like the cloth it is cut from. Once round a sleeve is one tile, twice round the body two.
fn wornPrint(tex: texture_2d<f32>, samp: sampler, brand: i32, p: vec3f, sleeve: f32, dx: vec3f, dy: vec3f) -> vec3f {
    let arm = sleeve > 0.5;
    let round = select(2.0, 1.0, arm);
    let tall = select(0.225, 0.19, arm);
    let axis = select(0.0, sign(p.x) * (0.205 + 0.1 * (1.4 - p.y)), arm);
    let q = vec2f(p.x - axis, p.z);
    let k = -round / (6.28318530718 * max(dot(q, q), 1e-4));
    let uv = vec2f(-atan2(q.x, q.y) / 6.28318530718 * round, p.y / tall);
    return brandPattern(tex, samp, brand, uv,
        vec2f((q.y * dx.x - q.x * dx.z) * k, dx.y / tall), vec2f((q.y * dy.x - q.x * dy.z) * k, dy.y / tall)) * WORN_DYE;
}
