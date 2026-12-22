// The Drifthound: skin, teeth, ice and coat in one mesh on one set of bones.
// See coat.js for the coat and beast.fragment.wgsl for what `surf` says.
//
// skin      x: three bones as a + 64 b + 4096 c;  yz: the first two weights
// tangent   which way a lock runs; its length is how far the wind moves it

attribute position: vec3f;
attribute skin: vec3f;
attribute tangent: vec3f;
attribute uv: vec2f;
attribute surf: vec4f;
#ifndef DEPTH_ONLY
attribute normal: vec3f;
attribute color: vec4f;
#endif

uniform bones: array<mat4x4f, 40>;
uniform sway: vec3f;
#ifdef SHADOW_MAP
uniform lightViewProjection: mat4x4f;
#else
uniform viewProjection: mat4x4f;
#endif
#ifndef DEPTH_ONLY
uniform cameraPos: vec3f;
varying vWorld: vec3f;
varying vLocal: vec3f;
varying vNormal: vec3f;
varying vTangent: vec3f;
varying vColor: vec4f;
varying vViewDist: f32;
#else
varying vViewZ: f32;
#endif
varying vUV: vec2f;
varying vSurf: vec4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let id = i32(vertexInputs.skin.x + 0.5);
    let w = vec3f(vertexInputs.skin.yz, max(0.0, 1.0 - vertexInputs.skin.y - vertexInputs.skin.z));
    let m = uniforms.bones[id & 63] * w.x + uniforms.bones[(id >> 6u) & 63] * w.y + uniforms.bones[(id >> 12u) & 63] * w.z;
    let p = vertexInputs.position;
    var world = (m * vec4f(p, 1.0)).xyz;
    // The air, and what the body did a moment ago: no two locks the same.
    let give = length(vertexInputs.tangent);
    let s = uniforms.sway;
    let v = sin(p.x * 13.0 + s.y * 9.0) * 0.35 + sin(p.z * 11.0 - s.z * 11.0 + p.y * 7.0) * 0.35;
    world += (s * (0.75 + v) + vec3f(v, 0.4 * v, -v) * length(s) * 0.25) * give;

    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vSurf = vertexInputs.surf;
#ifdef SHADOW_MAP
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = 0.0;
#else
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.position = clip;
#ifdef DEPTH_ONLY
    vertexOutputs.vViewZ = clip.w;
#else
    vertexOutputs.vWorld = world;
    vertexOutputs.vLocal = p;
    vertexOutputs.vNormal = (m * vec4f(vertexInputs.normal, 0.0)).xyz;
    vertexOutputs.vTangent = (m * vec4f(vertexInputs.tangent, 0.0)).xyz / max(give, 1e-6);
    vertexOutputs.vColor = vertexInputs.color;
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
#endif
#endif
}
