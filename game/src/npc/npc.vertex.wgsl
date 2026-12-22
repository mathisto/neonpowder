// The crowd, posed: npcSkin does the work, char.fragment.wgsl shades it.

#include<npcSkin>

attribute position: vec4f;
attribute center: vec4f;
attribute normal: vec4f;
attribute uv: vec2f;
attribute boneIdx: vec4f;
attribute boneWt: vec4f;
attribute npc: vec4f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

var npcTex: texture_2d<f32>;
var npcTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vBind: vec3f;
varying vViewDist: f32;
varying vMark: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let s = npcPose(npcTex, vertexInputs.npc, vertexInputs.boneIdx, vertexInputs.boneWt, vertexInputs.center, vertexInputs.position.xyz, vertexInputs.normal.xyz);
    let slot = i32(vertexInputs.npc.y * 255.0 + 0.5);
    let mat = floor(vertexInputs.npc.x * 255.0 + 0.5);
    vertexOutputs.vWorld = s.pos;
    vertexOutputs.vNormal = s.nrm;
    vertexOutputs.vUV = vertexInputs.uv;
    // Which of this rider's sixteen palette rows, and the jacket's pattern with how much of this is sleeve behind the point.
    vertexOutputs.vAux = vec2f(mat + f32(slot) * 16.0, textureLoad(npcTex, vec2i(19, slot * 4), 0).z + vertexInputs.npc.z * 0.9);
    vertexOutputs.vMark = textureLoad(npcTex, vec2i(19, slot * 4 + 1), 0).w;
    // On the lens `center` is the place on the glass.
    vertexOutputs.vBind = select(vertexInputs.position.xyz, vertexInputs.center.xyz, abs(mat - 8.0) < 0.5) * NPC_REACH;
    vertexOutputs.vViewDist = distance(s.pos, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(s.pos, 1.0);
}
