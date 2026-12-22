// The tree decorations' depth prepass: the shared `prepass` stage plus the near-camera
// fade, so a string of lights the beauty pass drops is gone from the depth the fog, depth
// of field and ambient occlusion read too.

varying vViewZ: f32;
varying vMask: f32;
varying vFade: f32;
varying vFrame: f32;

/// Screen-door test for the vertex stage's `treeNearFade`: interleaved
/// gradient noise, offset per frame so the temporal resolve averages it.
fn treeFadeDiscard(fragCoord: vec2f, fade: f32, frame: f32) -> bool {
    if (fade >= 0.999) { return false; }
    let q = fragCoord + 5.588238 * frame;
    let n = fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715))));
    return n >= fade;
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    if (treeFadeDiscard(input.position.xy, input.vFade, input.vFrame)) { discard; }
    fragmentOutputs.color = vec4f(input.vViewZ, input.vMask, 0.0, 1.0);
}
