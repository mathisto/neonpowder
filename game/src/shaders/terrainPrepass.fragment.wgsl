// The snow's depth prepass: `prepass`, less the bore through a tunnel whale.

varying vViewZ: f32;
varying vMask: f32;
varying vWorld: vec3f;

uniform tunnelBore: vec4f;
TUNNEL_WGSL_SOURCE

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    if (tunnelCut(input.vWorld, uniforms.tunnelBore)) { discard; }
    fragmentOutputs.color = vec4f(input.vViewZ, input.vMask, 0.0, 1.0);
}
