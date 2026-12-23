// The conifers: ninety cards and a trunk, bent into one of six kinds of tree and
// thin-instanced. See `lib/treeInstance.wgsl` for how, and for the per-instance
// layout. With TREE_BAKE it draws every kind from every side into the maps the
// far trees are cut from (`treeFar.vertex.wgsl`).

#include<snowClipmap>
#include<treeInstance>

/// Bough cards: (across -1..1, out 0..1, bough). Trunk, tape: a unit trunk.
attribute position: vec3f;
/// Part: 0 trunk, 1 bough, 2 + height snow pillow, 3 tape on a tree-run gate.
attribute part: f32;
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
uniform treeFarEnd: vec2f;

var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;
var treeData: texture_2d<f32>;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAlong: vec3f;
varying vOut: vec3f;
/// Card map uv, part (1.25 on a card that is turned over), occlusion.
varying vLeaf: vec4f;
/// Tint, snow load, tape color, height on the tree.
varying vInst: vec4f;
/// View distance, share drawn, frame, decorated.
varying vMisc: vec4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let i0 = vertexInputs.treeA;
    let i1 = vertexInputs.treeB;
    let i2 = vertexInputs.treeC;
    let part = vertexInputs.part;
    let k = treeKind(i2);
    var p = vertexInputs.position;
    var o: TreeLocal;
    var load = i2.y;
#ifdef TREE_BAKE
    if (part > 1.5 && part < 2.5) {
        // Far representations retain their original cards, without near caps.
        o = treeBough(p.x, p.y, i32(p.z), k, i1.w, 0.55, 1.0, vec2f(0.0));
        o.p = vec3f(1000.0);
    }
    else if (part > 0.5 && part < 1.5) { o = treeBough(p.x, p.y, i32(p.z), k, i1.w, 0.55, 1.0, vec2f(0.0)); }
    else { if (part > 2.5) { p = vec3f(0.0); } o = treeTrunk(p, k); }
    // Instance i0 = (view, kind): turn the tree and lay it in its cell.
    let q = treeTurn(o.p, i0.z);
    let cell = vec2f(q.x / FAR_HALF, (q.y - FAR_Y0) / (FAR_Y1 - FAR_Y0) * 2.0 - 1.0);
    vertexOutputs.vWorld = vec3f(cell, 0.0);
    vertexOutputs.vNormal = o.n;
    vertexOutputs.vAlong = o.along;
    vertexOutputs.vOut = normalize(vec3f(o.p.x, 0.06, o.p.z));
    vertexOutputs.vMisc = vec4f(0.0, 1.0, 0.0, 0.0);
    let grid = vec2f(FAR_VIEWS, FAR_KINDS);
    let xy = (i0.xy + 0.5 + 0.5 * cell) / grid * 2.0 - 1.0;
    // The views are seen from -z: near is small z.
    vertexOutputs.position = vec4f(xy, 0.5 + q.z, 1.0);
#else
    let away = distance(uniforms.cameraPos.xz, i0.xy);
    if (part > 0.5 && part < 1.5) {
        let shed = treeShed(i0, i1.w, i32(p.z), k);
        o = treeBough(p.x, p.y, i32(p.z), k, i1.w, load * (1.0 - shed), treeKeep(away), treeShake(i32(p.z), i0, i1.w));
        load -= (load + 0.60) * shed;
        // More on the side the wind blows onto.
        let side = treeTurn(vec3f(o.along.x, 0.0, o.along.z), i0.z);
        load -= 0.22 * dot(side.xz, uniforms.treeWind.xy);
    } else if (part > 1.5 && part < 2.5) {
        o = treePillow(p, part, i0, i1, k, load, away);
    } else {
        // The tape exists only on marked trees; elsewhere it folds into the trunk.
        if (part > 2.5 && i2.z < 0.5) { p = vec3f(p.x * 0.5, p.y, p.z * 0.5); }
        o = treeTrunk(p, k);
    }
    let world = vec3f(i0.x, treeGround(i0.xy), i0.y) + treeStand(o.p, i0, i1);
    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = treeTurn(o.n, i0.z);
    vertexOutputs.vAlong = treeTurn(o.along, i0.z);
    vertexOutputs.vOut = treeTurn(normalize(vec3f(o.p.x, 0.06, o.p.z)), i0.z);
    let near = treeNearFade(i0, i1, uniforms.cameraPos);
    let far = 1.0 - smoothstep(uniforms.treeFarEnd.x, uniforms.treeFarEnd.y, away);
    vertexOutputs.vMisc = vec4f(distance(world, uniforms.cameraPos), min(near, far),
        floor(uniforms.treeWind.w * 60.0) % 64.0, i2.w - 2.0 * f32(k));
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
#endif
    let over = select(0.0, 0.25, part > 0.5 && part < 1.5 && (i32(p.z) & 1) == 1);
    vertexOutputs.vLeaf = vec4f(o.uv, part + over, o.ao);
#ifdef TREE_BAKE
    // Which way the camera is, in the tree's own frame.
    vertexOutputs.vInst = vec4f(sin(i0.z), 0.0, -cos(i0.z), o.p.y);
#else
    vertexOutputs.vInst = vec4f(i2.x, load, i2.z, o.p.y);
#endif
}
