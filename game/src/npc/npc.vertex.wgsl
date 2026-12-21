// The other riders, all in one draw: skinned out of the crowd texture and
// shaded by the player's own fabric fragment shader (char, with NPC defined).

#include<npcSkin>

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute aux: vec2f;        // (material id, baked occlusion)
attribute boneIdx: vec4f;
attribute boneWt: vec4f;
attribute npc: vec2f;        // (slot, part)

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

var npcTex: texture_2d<f32>;
var npcTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let slot = i32(vertexInputs.npc.x + 0.5);
    let world = npcSkinPoint(npcTex, slot, vertexInputs.boneIdx, vertexInputs.boneWt, vertexInputs.position);
    let n = npcSkinNormal(npcTex, slot, vertexInputs.boneIdx, vertexInputs.boneWt, vertexInputs.normal);

    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = n;
    vertexOutputs.vUV = vertexInputs.uv;
    // The slot picks this rider's eight palette entries.
    vertexOutputs.vAux = vec2f(vertexInputs.aux.x + f32(slot) * 8.0, vertexInputs.aux.y);
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
    if (npcShown(npcTex, slot, vertexInputs.npc.y) < 0.5) {
        vertexOutputs.position = vec4f(2.0, 2.0, 2.0, 1.0);
    } else {
        vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
    }
}
