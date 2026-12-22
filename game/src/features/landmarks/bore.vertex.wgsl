// The inside of the tunnel whale, in world space.

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;       // part (0 wall, 1 floor, 2 the slot's side), meters around the arch

uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vPart: vec2f;
varying vViewZ: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let clip = uniforms.viewProjection * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = vertexInputs.position;
    vertexOutputs.vNormal = vertexInputs.normal;
    vertexOutputs.vPart = vertexInputs.uv;
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.position = clip;
}
