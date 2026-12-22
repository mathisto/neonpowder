// Machines and lifts (render/hardware/hardware.js): thin instances of models
// made in art/machines, or a plain mesh. `mat` carries roughness, metal, an
// emission code and the occlusion of parts that have no room in the maps.

#include<instancesDeclaration>

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute mat: vec4f;
#ifdef HARD_MARKED
attribute tag: vec2f;        // the number painted on it, and whose name: see `mark` in hardware.js
#endif

uniform viewProjection: mat4x4f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec4f;
varying vViewDist: f32;
#ifdef HARD_MARKED
varying vPlace: vec4f;       // place on the model, the number
varying vFacing: vec4f;      // normal on the model; -1 if this copy is mirrored
varying vBrand: f32;
#endif

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let w = finalWorld * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = (finalWorld * vec4f(vertexInputs.normal, 0.0)).xyz;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vMat = vertexInputs.mat;
#ifdef HARD_MARKED
    vertexOutputs.vPlace = vec4f(vertexInputs.position, vertexInputs.tag.x);
    vertexOutputs.vFacing = vec4f(vertexInputs.normal, sign(determinant(mat3x3f(finalWorld[0].xyz, finalWorld[1].xyz, finalWorld[2].xyz))));
    vertexOutputs.vBrand = vertexInputs.tag.y;
#endif
    let clip = uniforms.viewProjection * w;
    vertexOutputs.vViewDist = clip.w;
    vertexOutputs.position = clip;
}
