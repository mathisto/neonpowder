// Boards, bindings, skis, poles and weapons. GEAR_STRAPS: the player's board,
// whose bindings hang open when a boot is out of them (see gearPlace.wgsl).

#include<instancesDeclaration>
#include<gearPlace>

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute slot: f32;
#ifdef GEAR_STRAPS
attribute extra: f32;
attribute openPos: vec3f;
attribute openNrm: vec3f;
#endif
#ifdef GEAR_CROWD
attribute gearA: vec4f;      // color, design
attribute gearB: vec4f;      // color, kind: 0 board, 1 ski, 2 pole
#endif

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vSlot: f32;
varying vExtra: f32;
varying vViewDist: f32;
#ifdef GEAR_CROWD
varying vA: vec4f;
varying vB: vec4f;
#endif

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    var p = vertexInputs.position;
    var n = vertexInputs.normal;
    vertexOutputs.vExtra = 0.0;
#ifdef GEAR_STRAPS
    let k = strapOpen(vertexInputs.slot, vertexInputs.extra, uniforms.strapsOpen);
    p = mix(p, vertexInputs.openPos, k);
    n = mix(n, vertexInputs.openNrm, k);
    vertexOutputs.vExtra = vertexInputs.extra;
#endif
    let w = finalWorld * vec4f(p, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = (finalWorld * vec4f(n, 0.0)).xyz;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vSlot = vertexInputs.slot;
    vertexOutputs.vViewDist = distance(w.xyz, uniforms.cameraPos);
#ifdef GEAR_CROWD
    vertexOutputs.vA = vertexInputs.gearA;
    vertexOutputs.vB = vertexInputs.gearB;
#endif
    vertexOutputs.position = uniforms.viewProjection * w;
}
