// treeFarCell — which part of the far-tree maps a pixel reads.

/// `cell` is (u, v, kind, side). Between two baked sides the dither picks one, in
/// proportion, so a tree turns without a jump.
fn farUV(cell: vec4f, noise: f32) -> vec2f {
    let side = floor(cell.w + fract(noise * 7.13)) % 8.0;
    let c = clamp(cell.xy, vec2f(0.004), vec2f(0.996));
    return (vec2f(side, cell.z) + c) / vec2f(8.0, 6.0);
}

fn farCover(a: f32) -> f32 { return clamp((a - 0.12) * 1.9, 0.0, 1.0); }
