// Depth of the near conifers, for the camera's prepass or, with TREE_LIGHT, one
// shadow cascade. The same placement as the beauty pass, through the shared
// include. Pairs with `treeCut.fragment`.

#include<snowClipmap>
#include<treeInstance>

attribute position: vec3f;
attribute part: f32;
attribute treeA: vec4f;
attribute treeB: vec4f;
attribute treeC: vec4f;

#ifdef TREE_LIGHT
uniform lightViewProjection: mat4x4f;
#else
uniform viewProjection: mat4x4f;
#endif
uniform cameraPos: vec3f;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform heightRes: f32;
uniform treeWind: vec4f;
uniform treeBrush: array<vec4f, 4>;
uniform treeFace: vec4f;
uniform treeFarEnd: vec2f;

var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;
var treeData: texture_2d<f32>;

varying vLeaf: vec4f;
varying vMisc: vec4f;
varying vViewZ: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let i0 = vertexInputs.treeA;
    let i1 = vertexInputs.treeB;
    let i2 = vertexInputs.treeC;
    let part = vertexInputs.part;
    let k = treeKind(i2);
    var p = vertexInputs.position;
    let away = distance(uniforms.cameraPos.xz, i0.xy);
    var o: TreeLocal;
    if (part > 0.5 && part < 1.5) {
#ifdef TREE_LIGHT
        // The shadow mesh has fewer, wider boughs than the tree it stands for.
        let keep = min(treeKeep(away), 0.56);
#else
        let keep = treeKeep(away);
#endif
        o = treeBough(p.x, p.y, i32(p.z), k, i1.w, i2.y * (1.0 - treeShed(i0, i1.w, i32(p.z), k)), keep, treeShake(i32(p.z), i0, i1.w));
    } else if (part > 1.5 && part < 2.5) {
        o = treePillow(p, part, i0, i1, k, i2.y, away);
    } else {
        if (part > 2.5) { p = vec3f(p.x * 0.5, p.y, p.z * 0.5); }
        o = treeTrunk(p, k);
    }
    let world = vec3f(i0.x, treeGround(i0.xy), i0.y) + treeStand(o.p, i0, i1);
#ifdef TREE_LIGHT
    let clip = uniforms.lightViewProjection * vec4f(world, 1.0);
    let share = 1.0;
#else
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    let share = min(treeNearFade(i0, i1, uniforms.cameraPos), 1.0 - smoothstep(uniforms.treeFarEnd.x, uniforms.treeFarEnd.y, away));
#endif
    vertexOutputs.vLeaf = vec4f(o.uv, part, 1.0);
    vertexOutputs.vMisc = vec4f(0.0, share, floor(uniforms.treeWind.w * 60.0) % 64.0, 0.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.position = clip;
}
