// Machines and lifts (render/hardware/hardware.js): thin instances of models
// made in art/machines, or a plain mesh. `mat` carries roughness, metal, an
// emission code and the occlusion of parts that have no room in the maps.

#include<instancesDeclaration>

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute mat: vec4f;
#ifdef HARD_NUMBER
attribute tag: vec2f;        // the number painted on it
#endif

uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec4f;
varying vViewDist: f32;
#ifdef HARD_NUMBER
varying vPlace: vec4f;       // place on the model, the number
varying vFacing: vec3f;
#endif

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let w = finalWorld * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = (finalWorld * vec4f(vertexInputs.normal, 0.0)).xyz;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vMat = vertexInputs.mat;
#ifdef HARD_NUMBER
    vertexOutputs.vPlace = vec4f(vertexInputs.position, vertexInputs.tag.x);
    vertexOutputs.vFacing = vertexInputs.normal;
#endif
    let clip = uniforms.viewProjection * w;
    vertexOutputs.vViewDist = clip.w;
    vertexOutputs.position = clip;
}
