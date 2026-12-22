varying vUV: vec2f;
varying vDist: f32;

uniform strength: f32;
uniform tint: vec3f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let x = abs(input.vUV.x);
    let core = exp(-x * x * 9.0) + 0.5 * exp(-x * x * 90.0);
    let up = pow(1.0 - input.vUV.y, 1.6) * smoothstep(0.0, 0.02, input.vUV.y);
    // Fades as the rider comes under it, so it never washes out the in-run.
    let near = smoothstep(30.0, 140.0, input.vDist);
    let a = core * (1.0 - x) * up * near * uniforms.strength;
    fragmentOutputs.color = vec4f(uniforms.tint * a, 1.0);
}
