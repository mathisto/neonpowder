// Blood in the air. The quads are laid out in world space on the CPU
// (droplets.js); this only projects them.
attribute position: vec3f;
/// uv across the drop (-1..1), kind (0 drop, 1 mist, 2 clot), opacity
attribute color: vec4f;

uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vData: vec4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.vWorld = vertexInputs.position;
    vertexOutputs.vData = vertexInputs.color;
    vertexOutputs.position = uniforms.viewProjection * vec4f(vertexInputs.position, 1.0);
}
