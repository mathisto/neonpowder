// Depth-prepass vertex stage for the conifers. Pairs with `treePrepass.fragment`,
// which drops the same near-camera pixels the beauty pass does.

#include<snowClipmap>
#include<treeInstance>

attribute position: vec3f;
attribute normal: vec3f;
attribute aux: vec4f;
attribute treeA: vec4f;
attribute treeB: vec4f;

uniform viewProjection: mat4x4f;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform heightRes: f32;
uniform treeWind: vec4f;
uniform cameraPos: vec3f;

var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;
varying vFade: f32;
varying vFrame: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var p = vertexInputs.position;
    if (vertexInputs.aux.x > 2.5) { p = vec3f(p.x * 0.5, p.y, p.z * 0.5); }
    let tp = treePlace(p, vertexInputs.normal, vertexInputs.aux, vertexInputs.treeA, vertexInputs.treeB);
    let clip = uniforms.viewProjection * vec4f(tp.world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.vFade = treeNearFade(vertexInputs.treeA, vertexInputs.treeB, uniforms.cameraPos);
    vertexOutputs.vFrame = floor(uniforms.treeWind.w * 60.0) % 64.0;
    vertexOutputs.position = clip;
}
