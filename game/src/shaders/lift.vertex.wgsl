// Chairlifts: towers, haul ropes and terminals (one static mesh), and the
// chairs (thin instances of one template, moved each frame). Vertex color
// carries the albedo in rgb and a glow mask in a: 0 none, 1 the cable's LED
// strip, 2 a tower beacon, 3 an over ramp's edge.

#include<instancesDeclaration>

attribute position: vec3f;
attribute normal: vec3f;
attribute color: vec4f;

uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vColor: vec4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let w = finalWorld * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = normalize((finalWorld * vec4f(vertexInputs.normal, 0.0)).xyz);
    vertexOutputs.vColor = vertexInputs.color;
    vertexOutputs.position = uniforms.viewProjection * w;
}
