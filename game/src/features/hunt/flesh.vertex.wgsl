// The Drifthound and what is left of the rider. Vertex color carries the
// albedo in rgb and what the surface is in a:
//   0 to 0.9  fur, skin or cloth, and how readily blood takes to it there
//   1         ice (glows cyan)      2  an eye (glows magenta)
//   3         raw meat              4  bone and teeth

#include<instancesDeclaration>

attribute position: vec3f;
attribute normal: vec3f;
attribute color: vec4f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

varying vWorld: vec3f;
varying vLocal: vec3f;
varying vNormal: vec3f;
varying vColor: vec4f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let w = finalWorld * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vLocal = vertexInputs.position;
    vertexOutputs.vNormal = normalize((finalWorld * vec4f(vertexInputs.normal, 0.0)).xyz);
    vertexOutputs.vColor = vertexInputs.color;
    vertexOutputs.vViewDist = distance(w.xyz, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * w;
}
