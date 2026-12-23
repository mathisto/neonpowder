// Depth-prepass vertex stage for the tree decorations. Pairs with
// `treePrepass.fragment`, which drops the same near-camera pixels as the tree.

#include<snowClipmap>
#include<treeInstance>
#include<treeDecor>

attribute position: vec3f;
attribute normal: vec3f;
attribute anchor: vec3f;
attribute aux: vec4f;
attribute treeA: vec4f;
attribute treeB: vec4f;
attribute treeC: vec4f;

uniform viewProjection: mat4x4f;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform heightRes: f32;
uniform treeWind: vec4f;
uniform treeBrush: array<vec4f, 4>;
uniform treeFace: vec4f;
uniform treeDrops: array<vec4f, 4>;
uniform cameraPos: vec3f;

var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;
var treeData: texture_2d<f32>;

varying vViewZ: f32;
varying vMask: f32;
varying vFade: f32;
varying vFrame: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let tp = decorPlace(
        vertexInputs.position, vertexInputs.normal, vertexInputs.anchor, vertexInputs.aux,
        vertexInputs.treeA, vertexInputs.treeB, vertexInputs.treeC, uniforms.cameraPos
    );
    let clip = uniforms.viewProjection * vec4f(tp.world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.vFade = treeNearFade(vertexInputs.treeA, vertexInputs.treeB, uniforms.cameraPos);
    vertexOutputs.vFrame = floor(uniforms.treeWind.w * 60.0) % 64.0;
    vertexOutputs.position = clip;
}
