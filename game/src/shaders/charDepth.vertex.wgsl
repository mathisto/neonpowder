// Shadow-pass vertex shader for the rider: the surface of char.vertex.wgsl
// through the light's matrix.

#include<snowCharSkin>

attribute position: vec3f;
attribute normal: vec3f;
attribute center: vec3f;
attribute boneIdx: vec4f;
attribute boneWt: vec4f;
attribute sway: vec2f;

uniform lightViewProjection: mat4x4f;

var charTex: texture_2d<f32>;
var charTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let h = closeHand(vertexInputs.position, vertexInputs.normal, vertexInputs.boneIdx.x, textureLoad(charTex, vec2i(13, 4), 0).zw);
    let s = underArm(charTex, 0, vertexInputs.boneIdx, vertexInputs.boneWt, skinBlend(charTex, 0, vertexInputs.boneIdx, vertexInputs.boneWt, vertexInputs.center, h.pos, h.nrm));
    let world = s.pos + drapeOffset(charTex, 4, vertexInputs.sway, vertexInputs.position, s.nrm);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
}
