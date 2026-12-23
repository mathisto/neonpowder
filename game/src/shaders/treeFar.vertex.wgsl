// Trees past the last bough: one upright picture each, turned to the camera and
// cut from the maps `tree.vertex.wgsl` bakes at the start (eight sides of every
// kind). The picture holds normals and materials, not light, so a far tree is
// lit like a near one. With TREE_LIGHT it faces the sun and casts its shadow.

#include<snowClipmap>
#include<treeInstance>

/// (across -1..1, up 0..1, 0).
attribute position: vec3f;
attribute treeA: vec4f;
attribute treeB: vec4f;
attribute treeC: vec4f;

#ifdef TREE_LIGHT
uniform lightViewProjection: mat4x4f;
#else
uniform viewProjection: mat4x4f;
#endif
uniform cameraPos: vec3f;
uniform sunDir: vec3f;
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
/// uv in the cell, kind, side (fractional: between two baked sides).
varying vCell: vec4f;
/// cos and sin of the tree's turn, height on the tree, view depth.
varying vTurn: vec4f;
varying vInst: vec4f;
varying vMisc: vec4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let i0 = vertexInputs.treeA;
    let i1 = vertexInputs.treeB;
    let i2 = vertexInputs.treeC;
    let k = treeKind(i2);
    let p = vertexInputs.position;
    let h = i0.w;
    let away = distance(uniforms.cameraPos.xz, i0.xy);
#ifdef TREE_LIGHT
    var to = normalize(uniforms.sunDir.xz);
#else
    var to = (uniforms.cameraPos.xz - i0.xy) / max(away, 0.01);
#endif
    let right = vec2f(-to.y, to.x);
    let y = mix(FAR_Y0, FAR_Y1, p.y);
    var r = vec3f(right.x * p.x * FAR_HALF * h * i1.x, y * h, right.y * p.x * FAR_HALF * h * i1.x);
    r.x += i1.y * r.y;
    r.z += i1.z * r.y;
    let world = vec3f(i0.x, treeGround(i0.xy), i0.y) + r;
    vertexOutputs.vWorld = world;
    // The baked view v shows the tree turned by v * 45 degrees, seen from -z.
    // Turning the tree by its yaw and then to the camera is one turn.
    let face = atan2(-to.x, -to.y);
    let side = (i0.z - face) / 6.28318530718 * FAR_VIEWS;
    vertexOutputs.vCell = vec4f(p.x * 0.5 + 0.5, p.y, f32(k), side - floor(side / FAR_VIEWS) * FAR_VIEWS);
    var clip: vec4f;
#ifdef TREE_LIGHT
    clip = uniforms.lightViewProjection * vec4f(world, 1.0);
    let fade = 1.0;
#else
    clip = uniforms.viewProjection * vec4f(world, 1.0);
    let fade = smoothstep(uniforms.treeFarEnd.x, uniforms.treeFarEnd.y, away);
#endif
    vertexOutputs.vTurn = vec4f(cos(i0.z), sin(i0.z), y, clip.w);
    vertexOutputs.vInst = vec4f(i2.x, i2.y - 0.22 * dot(to, uniforms.treeWind.xy), i2.z, i1.w);
    vertexOutputs.vMisc = vec4f(distance(world, uniforms.cameraPos), fade, floor(uniforms.treeWind.w * 60.0) % 64.0, i2.w - 2.0 * f32(k));
    vertexOutputs.position = clip;
}
