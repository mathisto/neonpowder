// Lodges and billboards in the shadow maps and the depth prepass: the same choice
// between the two as lodge.vertex.wgsl makes. Pairs with `terrainDepth`'s and
// `prepass`'s fragment stages.

#include<instancesDeclaration>

attribute position: vec3f;
attribute pick: f32;
attribute tag: vec2f;

uniform viewProjection: mat4x4f;
uniform lightViewProjection: mat4x4f;

#ifdef LODGE_PREPASS
varying vViewZ: f32;
varying vMask: f32;
#endif

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let w = finalWorld * vec4f(vertexInputs.position, 1.0);
#ifdef LODGE_PREPASS
    var clip = uniforms.viewProjection * w;
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
#else
    var clip = uniforms.lightViewProjection * w;
#endif
    if ((vertexInputs.tag.y < -0.5) != (vertexInputs.pick > 0.5)) { clip = vec4f(3.0, 3.0, 3.0, 1.0); }
    vertexOutputs.position = clip;
}
