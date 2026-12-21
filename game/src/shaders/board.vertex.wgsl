// The snowboard. A rigid mesh: the CPU places it under the rider's feet each
// frame through `world`, so this stage is a plain transform.

attribute position: vec3f;
attribute normal: vec3f;

uniform world: mat4x4f;
uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vLocal: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let w = uniforms.world * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = normalize((uniforms.world * vec4f(vertexInputs.normal, 0.0)).xyz);
    vertexOutputs.vLocal = vertexInputs.position;
    vertexOutputs.position = uniforms.viewProjection * w;
}
