// Depth-prepass vertex shader for the crowd: the surface of npc.vertex.wgsl.

#include<npcSkin>

attribute position: vec4f;
attribute center: vec4f;
attribute normal: vec4f;
attribute boneIdx: vec4f;
attribute boneWt: vec4f;
attribute npc: vec4f;

uniform viewProjection: mat4x4f;

var npcTex: texture_2d<f32>;
var npcTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let s = npcPose(npcTex, vertexInputs.npc, vertexInputs.boneIdx, vertexInputs.boneWt, vertexInputs.center, vertexInputs.position.xyz, vertexInputs.normal.xyz);
    let clip = uniforms.viewProjection * vec4f(s.pos, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
