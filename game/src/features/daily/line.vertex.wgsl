// The tint on a ridden line (features/daily/line.js): a ribbon in world space.
// uv.x runs -1..1 across it, uv.y is 0 where the rider was in the air.

attribute position: vec3f;
attribute uv: vec2f;

uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vUV: vec2f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.vWorld = vertexInputs.position;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.position = uniforms.viewProjection * vec4f(vertexInputs.position, 1.0);
}
