// The conifers: one unit tree, thin-instanced thousands of times. See
// `lib/treeInstance.wgsl` for the per-instance layout.

#include<snowClipmap>
#include<treeInstance>

attribute position: vec3f;
attribute normal: vec3f;
attribute aux: vec4f;
attribute treeA: vec4f;
attribute treeB: vec4f;
attribute treeC: vec4f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform heightRes: f32;
uniform treeWind: vec4f;

var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAux: vec4f;
varying vLocal: vec3f;
varying vInst: vec4f;
varying vViewDist: f32;
varying vFade: f32;
varying vFrame: f32;
varying vDecor: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let i0 = vertexInputs.treeA;
    let i1 = vertexInputs.treeB;
    let i2 = vertexInputs.treeC;
    var p = vertexInputs.position;
    // The ribbon band exists only on marked trees; elsewhere it folds into
    // the trunk, where the depth test hides it.
    if (vertexInputs.aux.x > 2.5 && i2.z < 0.5) { p = vec3f(p.x * 0.5, p.y, p.z * 0.5); }
    let tp = treePlace(p, vertexInputs.normal, vertexInputs.aux, i0, i1);
    vertexOutputs.vWorld = tp.world;
    vertexOutputs.vNormal = tp.normal;
    vertexOutputs.vAux = vertexInputs.aux;
    vertexOutputs.vLocal = vertexInputs.position;
    vertexOutputs.vInst = vec4f(i2.x, i2.y, i2.z, i1.w);
    vertexOutputs.vViewDist = distance(tp.world, uniforms.cameraPos);
    vertexOutputs.vFade = treeNearFade(i0, i1, uniforms.cameraPos);
    vertexOutputs.vFrame = floor(uniforms.treeWind.w * 60.0) % 64.0;
    vertexOutputs.vDecor = i2.w;
    vertexOutputs.position = uniforms.viewProjection * vec4f(tp.world, 1.0);
}
