// Lodges and billboards: thin instances of art/lodge's model. `kind` says what
// a vertex is made of, `ao` how much sky it sees, `tag` whose signs this copy has.

#include<instancesDeclaration>

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute kind: vec2f;
attribute ao: f32;
attribute pick: f32;
attribute tag: vec2f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec3f;
varying vLocal: vec3f;
varying vLocalN: vec3f;
// From the point to the camera, in the model's frame.
varying vToEye: vec3f;
varying vTag: vec2f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let w = finalWorld * vec4f(vertexInputs.position, 1.0);
    let turn = mat3x3f(finalWorld[0].xyz, finalWorld[1].xyz, finalWorld[2].xyz);
    // From the camera, not from the top of the mountain: kilometers down, 32 bits
    // no longer tell a picture from the planks 3 cm behind it.
    let rel = turn * vertexInputs.position + (finalWorld[3].xyz - uniforms.cameraPos);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = turn * vertexInputs.normal;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vMat = vec3f(vertexInputs.kind, vertexInputs.ao);
    vertexOutputs.vLocal = vertexInputs.position;
    vertexOutputs.vLocalN = vertexInputs.normal;
    vertexOutputs.vToEye = -rel * turn;
    vertexOutputs.vTag = vertexInputs.tag;
    var clip = uniforms.viewProjection * vec4f(rel, 0.0) + uniforms.viewProjection * vec4f(uniforms.cameraPos, 1.0);
    vertexOutputs.vViewDist = clip.w;
    // One mesh holds a lodge and a board: the one this copy is not goes out of sight.
    if ((vertexInputs.tag.y < -0.5) != (vertexInputs.pick > 0.5)) { clip = vec4f(3.0, 3.0, 3.0, 1.0); }
    vertexOutputs.position = clip;
}
