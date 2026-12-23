// A conifer's surface up close: cards cut from the bough maps (art/trees), a
// trunk, and the tape on tree-run gates. The maps give each texel its normal,
// occlusion, tone, and how readily snow lies there; the tree's own load decides
// how much of it does. A card seen from below shows the bough's dark side.
//
// With TREE_BAKE it writes the surface instead of lighting it, for the far trees
// (one of two targets, by TREE_BAKE_STUFF).

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>
#include<treeCover>
#ifndef TREE_BAKE
#include<treeLight>
#endif

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAlong: vec3f;
varying vOut: vec3f;
varying vLeaf: vec4f;
varying vInst: vec4f;
varying vMisc: vec4f;

/// Normal x, normal along, occlusion; and snow, cover, tone.
var treeForm: texture_2d<f32>;
var treeFormSampler: sampler;
var treeStuff: texture_2d<f32>;
var treeStuffSampler: sampler;

/// Glow of the tape on tree-run gates: a little by day, like the rail LEDs at night.
uniform ribbonGlow: f32;
/// Christmas lights at full night (0 by day): their spill on the needles.
uniform decorGlow: f32;
uniform treeWind: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let part = input.vLeaf.z;
    let uv0 = input.vLeaf.xy;
    let size = vec2f(textureDimensions(treeStuff));
    let dx = dpdx(uv0);
    let dy = dpdy(uv0);
    let foot = sqrt(max(dot(dx * size, dx * size), dot(dy * size, dy * size)));
    let bough = part > 0.5 && part < 1.5;
    let pillow = part > 1.5 && part < 2.5;

    // Which side of the card this is: the true face, turned to the viewer.
#ifdef TREE_BAKE
    let V = vec3f(input.vInst.x, 0.0, input.vInst.z);
    let edge = abs(input.vWorld.xy);
    if (max(edge.x, edge.y) > 1.0) { discard; }
#else
    let V = normalize(uniforms.cameraPos - input.vWorld);
#endif
    let Nc = normalize(input.vNormal);
    let under = bough && dot(Nc, V) < 0.0;
    let uv = uv0 + vec2f(0.0, select(0.0, 0.5, under));
    let form = textureSampleGrad(treeForm, treeFormSampler, uv, dx, dy).rgb;
    let stuff = textureSampleGrad(treeStuff, treeStuffSampler, uv, dx, dy).rgb;

    var cover = 1.0;
    if (bough) { cover = treeCoverage(stuff.g, foot); }
#ifdef TREE_BAKE
    if (cover < 0.5) { discard; }
#else
    let noise = treeDither(input.position.xy, input.vMisc.z);
    if (min(cover, input.vMisc.y) <= noise * 0.98 + 0.01) { discard; }
#endif

    // ------------------------------------------------------------- the surface
    var N = Nc;
    var ao = input.vLeaf.w;
    var graded = 0.0;
    var tone = 0.4;
    var bark = 1.0;
    if (pillow) {
        // The rim is actual closed geometry, so its snow turns away from the
        // light rather than exposing a green back face at a grazing angle.
        N = Nc * select(-1.0, 1.0, dot(Nc, V) >= 0.0);
        ao *= 0.9;
    } else if (bough) {
        bark = step(0.75, uv0.x);
        let along = normalize(input.vAlong - Nc * dot(input.vAlong, Nc));
        // The map's x runs across the bough, the other way on a turned-over card.
        let across = cross(along, Nc) * select(1.0, -1.0, part > 1.1);
        let xy = form.rg * 2.0 - 1.0;
        let nz = sqrt(max(0.0, 1.0 - dot(xy, xy)));
        N = normalize(across * xy.x + along * xy.y + Nc * nz * select(1.0, -1.0, under));
        graded = stuff.r;
        tone = stuff.b;
        ao *= mix(0.45, 1.0, form.b) * select(1.0, 0.62, under);
    }

#ifdef TREE_BAKE
    // Under a card the crown is dark: carried in the occlusion.
    if (!bough) { graded = 0.12; tone = 0.35; }
    let leaned = normalize(mix(N, input.vOut, 0.25));
#ifdef TREE_BAKE_STUFF
    fragmentOutputs.color = vec4f(graded, ao, mix(tone, 0.9 + 0.1 * tone, bark), 1.0);
#else
    fragmentOutputs.color = vec4f(leaned * 0.5 + 0.5, 1.0);
#endif
#else
    let load = input.vInst.y;
    var q: TreeSurface;
    q.world = input.vWorld;
    q.out = input.vOut;
    q.emissive = vec3f(0.0);
    q.thin = 0.0;
    var snow = 0.0;
    var albedo: vec3f;
    if (pillow) {
        snow = 1.0;
        albedo = TREE_SNOW;
        q.thin = 0.08;
    } else if (bough) {
        // The pillow is 1 in the map and stays until a rider knocks it off; the
        // dusting on the needles comes with the load.
        snow = smoothstep(0.62 - 0.45 * load, 0.86 - 0.45 * load, graded) * smoothstep(-0.35, -0.05, load);
        albedo = treeNeedles(input.vInst.x, tone);
        if (bark > 0.5) { albedo = vec3f(0.105, 0.088, 0.074) * (0.6 + 0.8 * tone); }
        q.thin = select(1.0, 0.8, under) * (1.0 - 0.6 * bark);
        let lean = mix(0.42, 0.18, snow);
        N = normalize(mix(N, input.vOut, lean));
        if (input.vMisc.w > 0.5 && uniforms.decorGlow > 0.0) {
            q.emissive = treeSpill(input.vWorld, input.vInst.x * 7.0) * uniforms.decorGlow * 0.12 * smoothstep(0.35, 0.9, ao) * mix(0.35, 1.0, snow);
        }
    } else if (part > 2.5) {
        var c = vec3f(0.82, 0.03, 0.50);
        if (input.vInst.z > 1.5) { c = vec3f(0.02, 0.62, 0.86); }
        albedo = c;
        ao = 1.0;
        q.emissive = c * uniforms.ribbonGlow;
    } else {
        // Bark: gray brown plates, and snow blown against the windward side.
        let a = atan2(Nc.z, Nc.x);
        let plate = noise2(vec2f(a * 3.5, input.vWorld.y * 5.0)) * 0.5 + 0.5;
        albedo = vec3f(0.092, 0.074, 0.062) * (0.55 + 0.8 * plate);
        snow = smoothstep(0.25, 0.75, -dot(Nc.xz, uniforms.treeWind.xy) + 0.5 * (plate - 0.5) + 0.35 * (load - 0.5));
        snow = max(snow, smoothstep(0.06, 0.0, input.vInst.w));
    }
    q.albedo = mix(albedo, TREE_SNOW, snow);
    q.snow = snow;
    q.ao = mix(ao, max(ao, 0.35 + 0.65 * ao), snow);
    q.N = N;
    let wide = max(length(dpdx(input.vWorld)), length(dpdy(input.vWorld)));
    fragmentOutputs.color = vec4f(treeLit(q, input.vMisc.x, input.position.xy, input.vMisc.z, 0.10, wide), 1.0);
#endif
}
