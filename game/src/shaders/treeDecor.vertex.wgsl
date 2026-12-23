// Christmas decorations on the decorated pines: bulbs, baubles and the star.
// One mesh per level of detail, thin-instanced over the decorated trees only.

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
uniform cameraPos: vec3f;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform heightRes: f32;
uniform treeWind: vec4f;
uniform treeBrush: array<vec4f, 4>;
uniform treeFace: vec4f;
uniform treeDrops: array<vec4f, 4>;

var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;
var treeData: texture_2d<f32>;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAux: vec4f;
varying vViewDist: f32;
varying vFade: f32;
varying vFrame: f32;
varying vTwinkle: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let i0 = vertexInputs.treeA;
    let i1 = vertexInputs.treeB;
    let aux = vertexInputs.aux;
    let tp = decorPlace(vertexInputs.position, vertexInputs.normal, vertexInputs.anchor, aux, i0, i1, vertexInputs.treeC, uniforms.cameraPos);
    vertexOutputs.vWorld = tp.world;
    vertexOutputs.vNormal = tp.normal;
    vertexOutputs.vAux = aux;
    vertexOutputs.vViewDist = distance(tp.world, uniforms.cameraPos);
    vertexOutputs.vFade = treeNearFade(i0, i1, uniforms.cameraPos);
    let t = uniforms.treeWind.w;
    vertexOutputs.vFrame = floor(t * 60.0) % 64.0;
    // A slow, uneven shimmer per bulb; about one in ten fades right down and
    // back now and then, like an old string.
    let ph = aux.w * 6.28318530718 + i1.w * 17.0;
    var tw = 0.84 + 0.16 * sin(t * (0.9 + aux.w) + ph);
    if (fract(aux.w * 7.31 + i1.w * 3.7) < 0.1) {
        tw *= 0.3 + 0.7 * smoothstep(-0.6, 0.4, sin(t * 0.7 + ph * 3.0));
    }
    vertexOutputs.vTwinkle = tw;
    vertexOutputs.position = uniforms.viewProjection * vec4f(tp.world, 1.0);
}
