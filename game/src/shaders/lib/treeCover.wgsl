// -----------------------------------------------------------------------------
// treeCover — which pixels of a tree exist. Every pass that draws one asks here,
// so the depth, the shadow and the color agree.
// -----------------------------------------------------------------------------

/// Screen-door noise that moves every frame, for the temporal resolve to average.
fn treeDither(fragCoord: vec2f, frame: f32) -> f32 {
    let q = fragCoord + 5.588238 * frame;
    return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715))));
}

/// The cover read from a map, held up against distance. Averaging needles with
/// the gaps between them drops thin parts under the threshold, so a tree would
/// go bald as it recedes: raise the value with the mip level, then sharpen it to
/// about a pixel of edge. `foot` is the pixel's footprint in texels.
fn treeCoverage(a: f32, foot: f32) -> f32 {
    let lift = 1.0 + 0.20 * max(0.0, log2(max(foot, 1.0)));
    return clamp((a * lift - 0.5) / (0.55 * clamp(foot, 0.06, 1.0)) + 0.5, 0.0, 1.0);
}
