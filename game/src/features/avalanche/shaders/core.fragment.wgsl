// The core in the depth prepass: view depth, moving (blue), and a zero alpha
// that tells the cloud's own march it has reached solid snow.

varying vViewZ: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    fragmentOutputs.color = vec4f(input.vViewZ, 0.0, 1.0, 0.0);
}
