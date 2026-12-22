// A rotor's disc: a shallow cone on the machine's pose.
attribute position: vec3f;

uniform viewProjection: mat4x4f;
uniform pose: mat4x4f;

varying vWorld: vec3f;
varying vUp: vec3f;
// Across the disc, m.
varying vAt: vec2f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let w = uniforms.pose * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vUp = (uniforms.pose * vec4f(0.0, 1.0, 0.0, 0.0)).xyz;
    vertexOutputs.vAt = vertexInputs.position.xz;
    vertexOutputs.position = uniforms.viewProjection * w;
}
