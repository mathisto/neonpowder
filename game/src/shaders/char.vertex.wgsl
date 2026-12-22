// The player's rider: skinned out of the transform texture, loose cloth on top.

#include<snowCharSkin>

attribute position: vec3f;   // bind pose
attribute normal: vec3f;
attribute uv: vec2f;
attribute slot: f32;         // material
attribute center: vec3f;     // the joint this vertex turns about, bind pose
attribute boneIdx: vec4f;
attribute boneWt: vec4f;
attribute sway: vec2f;       // (drape node, how much)

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

var charTex: texture_2d<f32>;
var charTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vBind: vec3f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let h = closeHand(vertexInputs.position, vertexInputs.normal, vertexInputs.boneIdx.x, textureLoad(charTex, vec2i(13, 4), 0).zw);
    let s = underArm(charTex, 0, vertexInputs.boneIdx, vertexInputs.boneWt, skinBlend(charTex, 0, vertexInputs.boneIdx, vertexInputs.boneWt, vertexInputs.center, h.pos, h.nrm));
    let world = s.pos + drapeOffset(charTex, 4, vertexInputs.sway, vertexInputs.position, s.nrm);

    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = s.nrm;
    vertexOutputs.vUV = vertexInputs.uv;
    // How much of this is sleeve: the weight of both arms' bones.
    let arm = dot(select(vec4f(0.0), vertexInputs.boneWt, abs(vertexInputs.boneIdx - 8.5) < vec4f(2.75)), vec4f(1.0));
    vertexOutputs.vAux = vec2f(vertexInputs.slot, min(arm, 1.0));
    // On the lens `center` is the place on the glass: it turns with one bone, so it is free to use.
    vertexOutputs.vBind = select(vertexInputs.position, vertexInputs.center, abs(vertexInputs.slot - 8.0) < 0.5);
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
