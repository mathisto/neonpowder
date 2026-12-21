// The depth prepass for things that move on their own: chairs on the rope,
// other riders, swung weapons. Same as `prepass`, plus a flag in the blue
// channel.
//
// TAA reprojects history through depth and the camera alone (there is no
// motion-vector buffer), which is right for the mountain and wrong for a chair
// gliding past at a few metres a second: last frame's color is fetched from
// where the chair was not, the neighborhood clip half rejects it, and the
// chair shimmers as it passes. The flag tells TAA to keep less history there.

varying vViewZ: f32;
/// 0 matte snow, 1 mirror ice. Only the reflection pass reads it.
varying vMask: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    fragmentOutputs.color = vec4f(input.vViewZ, input.vMask, 1.0, 1.0);
}
