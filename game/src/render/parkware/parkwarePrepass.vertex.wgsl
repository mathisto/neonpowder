// Depth prepass for the park's hardware, with the same pull toward the eye as
// parkware.vertex.wgsl.

attribute position: vec3f;
attribute normal: vec3f;
attribute mat: vec4f;

uniform world: mat4x4f;
uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform breeze: vec3f;

varying vViewZ: f32;
varying vMask: f32;
varying vAway: vec3f;
varying vSoft: f32;

/// How far a feather flag (flags.js) has blown along its normal, m, and how steeply it leans there, across.
/// `free` is how loose it is, 0 at the pole. Written the same in both of the park's vertex shaders.
fn flutter(p: vec3f, free: f32, breeze: vec2f) -> vec2f {
    let own = p.x * 0.9 + p.z * 0.37;
    let a = free * 5.2 - breeze.x * 5.4 + p.y * 1.3 + own;
    let b = free * 3.1 - breeze.x * 2.3 + own * 2.1;
    let sway = 0.085 * sin(a) + 0.07 * sin(b);
    return vec2f(free * sway, sway + free * (0.44 * cos(a) + 0.22 * cos(b))) * breeze.y;
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var w = uniforms.world * vec4f(vertexInputs.position, 1.0);
    let kind = vertexInputs.mat.z * 31.875;
    if (kind > 21.5 && kind < 22.5 && ((u32(round(vertexInputs.mat.y * 255.0)) >> 4u) & 7u) == 5u) {
        w = vec4f(w.xyz + vertexInputs.normal * flutter(w.xyz, vertexInputs.mat.w, uniforms.breeze.xy).x, 1.0);
    }
    var clip = uniforms.viewProjection * w;
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.vAway = w.xyz - uniforms.cameraPos;
    vertexOutputs.vSoft = vertexInputs.mat.z;
    // So is a sponsor's cloth that hangs against such snow.
    if ((kind > 22.5 && kind < 24.5) || (kind > 21.5 && kind < 22.5 && vertexInputs.mat.y > 0.5)) {
        let near = uniforms.viewProjection * vec4f(mix(w.xyz, uniforms.cameraPos, 0.006), 1.0);
        clip.z = near.z / near.w * clip.w;
    }
    vertexOutputs.position = clip;
}
