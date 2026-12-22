// The snow's shadow depth: `terrainDepth`, less the bore through a tunnel
// whale, so daylight falls in at its mouths.

varying vWorld: vec3f;

uniform tunnelBore: vec4f;
TUNNEL_WGSL_SOURCE

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    if (tunnelCut(input.vWorld, uniforms.tunnelBore)) { discard; }
    fragmentOutputs.color = vec4f(input.position.z, 0.0, 0.0, 1.0);
}
