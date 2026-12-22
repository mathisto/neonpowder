// The landmarks' structures: towers, arches, rails, boards. Placed in world
// space, with the glow mask in the color's alpha and a running phase in uv.x.

attribute position: vec3f;
attribute normal: vec3f;
attribute color: vec4f;
attribute uv: vec2f;

uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vColor: vec4f;
varying vPhase: vec2f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.vWorld = vertexInputs.position;
    vertexOutputs.vNormal = vertexInputs.normal;
    vertexOutputs.vColor = vertexInputs.color;
    vertexOutputs.vPhase = vertexInputs.uv;
    vertexOutputs.position = uniforms.viewProjection * vec4f(vertexInputs.position, 1.0);
}
