// The conifers' depth passes: the shared `prepass` output, or the shadow maps'
// with TREE_LIGHT, for exactly the pixels the beauty pass draws. TREE_FAR reads
// the baked sides instead of the bough maps.

#include<treeCover>

#ifdef TREE_FAR
#include<treeFarCell>
varying vCell: vec4f;
varying vTurn: vec4f;
varying vMisc: vec4f;
var farForm: texture_2d<f32>;
var farFormSampler: sampler;
#else
varying vLeaf: vec4f;
varying vMisc: vec4f;
varying vViewZ: f32;
var treeStuff: texture_2d<f32>;
var treeStuffSampler: sampler;
#endif

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let noise = treeDither(input.position.xy, input.vMisc.z);
#ifdef TREE_FAR
    let cover = farCover(textureSampleGrad(farForm, farFormSampler, farUV(input.vCell, noise),
        dpdx(input.vCell.xy) / vec2f(8.0, 6.0), dpdy(input.vCell.xy) / vec2f(8.0, 6.0)).a);
    if (1.0 - input.vMisc.y >= noise) { discard; }
    let z = input.vTurn.w;
#else
    let uv = input.vLeaf.xy;
    let size = vec2f(textureDimensions(treeStuff));
    let dx = dpdx(uv) * size;
    let dy = dpdy(uv) * size;
    let foot = sqrt(max(dot(dx, dx), dot(dy, dy)));
    var cover = textureSample(treeStuff, treeStuffSampler, uv).g;
    cover = treeCoverage(cover, foot);
    if (abs(input.vLeaf.z - 1.0) > 0.5) { cover = 1.0; }
    cover = min(cover, input.vMisc.y);
    let z = input.vViewZ;
#endif
#ifdef TREE_LIGHT
    if (cover < 0.5) { discard; }
    fragmentOutputs.color = vec4f(input.position.z, 0.0, 0.0, 1.0);
#else
    if (cover <= noise * 0.98 + 0.01) { discard; }
    fragmentOutputs.color = vec4f(z, 0.0, 0.0, 1.0);
#endif
}
