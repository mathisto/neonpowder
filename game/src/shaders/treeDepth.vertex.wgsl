// Shadow-cascade vertex stage for the conifers. The same placement as the
// beauty pass, through the shared include. Pairs with `terrainDepth`'s
// fragment stage.

#include<snowClipmap>
#include<treeInstance>

attribute position: vec3f;
attribute normal: vec3f;
attribute aux: vec4f;
attribute treeA: vec4f;
attribute treeB: vec4f;

uniform lightViewProjection: mat4x4f;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform heightRes: f32;
uniform treeWind: vec4f;

var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var p = vertexInputs.position;
    // Ribbon bands never cast: fold them into the trunk.
    if (vertexInputs.aux.x > 2.5) { p = vec3f(p.x * 0.5, p.y, p.z * 0.5); }
    let tp = treePlace(p, vertexInputs.normal, vertexInputs.aux, vertexInputs.treeA, vertexInputs.treeB);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(tp.world, 1.0);
}
