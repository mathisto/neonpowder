// The park's hardware (render/parkware/parkware.js): merged meshes in world
// coordinates. `mat` is roughness, metal, kind / 31.9 and occlusion; `tint` the
// square root of the paint's color, and the light a tube beside it throws on it.

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute mat: vec4f;
attribute tint: vec4f;

uniform world: mat4x4f;
uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform breeze: vec3f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec4f;
varying vTint: vec4f;
varying vViewDist: f32;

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
    let feather = kind > 21.5 && kind < 22.5 && ((u32(round(vertexInputs.mat.y * 255.0)) >> 4u) & 7u) == 5u;
    vertexOutputs.vNormal = (uniforms.world * vec4f(vertexInputs.normal, 0.0)).xyz;
    if (feather) {
        let n = vertexOutputs.vNormal;
        let blown = flutter(w.xyz, vertexInputs.mat.w, uniforms.breeze.xy);
        w = vec4f(w.xyz + n * blown.x, 1.0);
        vertexOutputs.vNormal = normalize(n - vec3f(-n.z, 0.0, n.x) * blown.y * step(0.001, vertexInputs.mat.w));
    }
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vMat = vertexInputs.mat;
    vertexOutputs.vTint = vec4f(vertexInputs.tint.rgb * vertexInputs.tint.rgb, vertexInputs.tint.a);
    vertexOutputs.vWorld = w.xyz;
    var clip = uniforms.viewProjection * w;
    vertexOutputs.vViewDist = clip.w;
    // Snow laid over the terrain: far away the terrain's own triangles are large
    // and come through it, so its depth is taken from a little nearer the eye.
    // So is a sponsor's cloth that hangs against such snow.
    if ((kind > 22.5 && kind < 24.5) || (kind > 21.5 && kind < 22.5 && vertexInputs.mat.y > 0.5)) {
        let near = uniforms.viewProjection * vec4f(mix(w.xyz, uniforms.cameraPos, 0.006), 1.0);
        clip.z = near.z / near.w * clip.w;
    } else if (kind > 21.5 && kind < 22.5 && !feather && dot(vertexOutputs.vNormal, uniforms.cameraPos - w.xyz) < 0.0) {
        // A banner has a print on each side, a finger apart. From 40 m that is less
        // than depth can tell, so the one that faces away steps back.
        let back = uniforms.viewProjection * vec4f(mix(w.xyz, uniforms.cameraPos, -0.006), 1.0);
        clip.z = back.z / back.w * clip.w;
    }
    vertexOutputs.position = clip;
}
