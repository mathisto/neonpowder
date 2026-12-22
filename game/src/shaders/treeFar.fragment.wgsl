// A far tree: normals and materials from the baked side nearest the camera's,
// in the same light as the near ones.

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>
#include<treeCover>
#include<treeLight>
#include<treeFarCell>

varying vWorld: vec3f;
varying vCell: vec4f;
varying vTurn: vec4f;
varying vInst: vec4f;
varying vMisc: vec4f;

var farForm: texture_2d<f32>;
var farFormSampler: sampler;
var farStuff: texture_2d<f32>;
var farStuffSampler: sampler;

uniform decorGlow: f32;
uniform treeWind: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let noise = treeDither(input.position.xy, input.vMisc.z);
    let uv = farUV(input.vCell, noise);
    let dx = dpdx(input.vCell.xy) / vec2f(8.0, 6.0);
    let dy = dpdy(input.vCell.xy) / vec2f(8.0, 6.0);
    let f = textureSampleGrad(farForm, farFormSampler, uv, dx, dy);
    let cover = farCover(f.a);
    // Drawn as the near tree fades out: the two share one dither, so together
    // they cover every pixel once.
    if (cover <= noise * 0.98 + 0.01 || 1.0 - input.vMisc.y >= noise) { discard; }
    let st = textureSampleGrad(farStuff, farStuffSampler, uv, dx, dy).rgb / max(f.a, 0.02);
    let n = normalize(f.rgb / max(f.a, 0.02) * 2.0 - 1.0);

    var q: TreeSurface;
    q.world = input.vWorld;
    let c = input.vTurn.x;
    let s = input.vTurn.y;
    q.N = normalize(vec3f(c * n.x + s * n.z, n.y, -s * n.x + c * n.z));
    q.out = q.N;
    let load = input.vInst.y;
    q.snow = smoothstep(0.62 - 0.45 * load, 0.86 - 0.45 * load, st.r);
    let bark = smoothstep(0.80, 0.88, st.b);
    q.albedo = mix(treeNeedles(input.vInst.x, min(st.b, 0.6)), vec3f(0.095, 0.08, 0.068), bark);
    // Snow blown against the trunk, as on the near ones.
    q.snow = max(q.snow, bark * smoothstep(0.25, 0.75, 0.35 * (load - 0.5) - dot(q.N.xz, uniforms.treeWind.xy)));
    q.albedo = mix(q.albedo, TREE_SNOW, q.snow);
    q.ao = mix(st.g, max(st.g, 0.35 + 0.65 * st.g), q.snow);
    q.thin = 0.8;
    q.emissive = vec3f(0.0);
    if (input.vMisc.w > 0.5) { q.emissive = treeSpill(q.world, input.vInst.x * 7.0) * uniforms.decorGlow * 0.08 * q.ao; }
    // Lifted clear of its own shadow, which the maps already hold.
    fragmentOutputs.color = vec4f(treeLit(q, input.vMisc.x, input.position.xy, input.vMisc.z, 2.2, 1.0), 1.0);
}
