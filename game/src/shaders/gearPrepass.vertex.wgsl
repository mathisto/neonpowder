// Depth-prepass vertex stage for the player's board. Pairs with the shared
// `prepass` fragment stage.

#include<gearPlace>

attribute position: vec3f;
attribute slot: f32;
attribute extra: f32;
attribute openPos: vec3f;

uniform world: mat4x4f;
uniform viewProjection: mat4x4f;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let p = mix(vertexInputs.position, vertexInputs.openPos, strapOpen(vertexInputs.slot, vertexInputs.extra, uniforms.strapsOpen));
    let clip = uniforms.viewProjection * (uniforms.world * vec4f(p, 1.0));
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
