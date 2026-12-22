// Boost and signature-trick light: ribbons, the flame, speed lines and the
// ring on the snow. The CPU writes world-space quads every frame (fx.js).
//
// uv is the shape's own coordinates, shape.x picks it: 0 ribbon, 1 flame,
// 2 speed line, 3 round glow, 4 ring.

attribute position: vec3f;
attribute color: vec4f;
attribute uv: vec2f;
attribute shape: vec2f;

uniform viewProjection: mat4x4f;

varying vColor: vec4f;
varying vUV: vec2f;
varying vShape: vec2f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.vColor = vertexInputs.color;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vShape = vertexInputs.shape;
    vertexOutputs.position = uniforms.viewProjection * vec4f(vertexInputs.position, 1.0);
}
