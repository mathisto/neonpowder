// Slalom gates: flex poles and their cloth panels. The CPU writes world-space
// positions and normals every frame for the gates near the rider, so this
// stage is a plain transform plus the per-vertex color and panel coordinates.

attribute position: vec3f;
attribute normal: vec3f;
attribute color: vec4f;
attribute uv: vec2f;

uniform world: mat4x4f;
uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vColor: vec3f;
varying vUV: vec2f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let w = uniforms.world * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = (uniforms.world * vec4f(vertexInputs.normal, 0.0)).xyz;
    vertexOutputs.vColor = vertexInputs.color.rgb;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.position = uniforms.viewProjection * w;
}
