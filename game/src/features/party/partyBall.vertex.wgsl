// The hot snowball: a lumpy sphere, grown by its world matrix.

#include<snowNoise>

attribute position: vec3f;

uniform world: mat4x4f;
uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vLocal: vec3f;
varying vNormal: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let p = vertexInputs.position;
    let w = uniforms.world * vec4f(p, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vLocal = p;
    vertexOutputs.vNormal = normalize((uniforms.world * vec4f(p, 0.0)).xyz);
    vertexOutputs.position = uniforms.viewProjection * w;
}
