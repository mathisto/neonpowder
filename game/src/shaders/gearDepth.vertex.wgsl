// Shadow-pass vertex stage for the player's board. Pairs with `terrainDepth`'s
// fragment stage, which writes NDC depth.

#include<gearPlace>

attribute position: vec3f;
attribute slot: f32;
attribute extra: f32;
attribute openPos: vec3f;

uniform world: mat4x4f;
uniform lightViewProjection: mat4x4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let p = mix(vertexInputs.position, vertexInputs.openPos, strapOpen(vertexInputs.slot, vertexInputs.extra, uniforms.strapsOpen));
    vertexOutputs.position = uniforms.lightViewProjection * (uniforms.world * vec4f(p, 1.0));
}
