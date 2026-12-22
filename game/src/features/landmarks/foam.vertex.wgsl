// The board's wake on the water: a ribbon laid along its track.

attribute position: vec3f;
attribute uv: vec2f;       // across -1..1, age in seconds
attribute uv2: vec2f;      // distance along the track, strength

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

varying vWorld: vec3f;
varying vUV: vec2f;
varying vUV2: vec2f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.vWorld = vertexInputs.position;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vUV2 = vertexInputs.uv2;
    vertexOutputs.position = uniforms.viewProjection * vec4f(vertexInputs.position, 1.0);
}
