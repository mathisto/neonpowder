// Depth-prepass vertex shader for the crowd: the same skinning as npc.vertex.wgsl.

#include<npcSkin>

attribute position: vec3f;
attribute boneIdx: vec4f;
attribute boneWt: vec4f;
attribute npc: vec2f;

uniform viewProjection: mat4x4f;

var npcTex: texture_2d<f32>;
var npcTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let slot = i32(vertexInputs.npc.x + 0.5);
    let world = npcSkinPoint(npcTex, slot, vertexInputs.boneIdx, vertexInputs.boneWt, vertexInputs.position);
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    if (npcShown(npcTex, slot, vertexInputs.npc.y) < 0.5) {
        vertexOutputs.position = vec4f(2.0, 2.0, 2.0, 1.0);
    } else {
        vertexOutputs.position = clip;
    }
}
