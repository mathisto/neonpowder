// Lodges and billboards: thin instances of art/lodge's model. `kind` says what
// a vertex is made of, `ao` how much sky it sees, `tag` whose signs this copy has.

#include<instancesDeclaration>

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute kind: vec2f;
attribute ao: f32;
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
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = turn * vertexInputs.normal;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vMat = vec3f(vertexInputs.kind, vertexInputs.ao);
    vertexOutputs.vLocal = vertexInputs.position;
    vertexOutputs.vLocalN = vertexInputs.normal;
    vertexOutputs.vToEye = (uniforms.cameraPos - w.xyz) * turn;
    vertexOutputs.vTag = vertexInputs.tag;
    let clip = uniforms.viewProjection * w;
    vertexOutputs.vViewDist = clip.w;
    vertexOutputs.position = clip;
}
