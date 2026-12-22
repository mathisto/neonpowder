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

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vMat: vec4f;
varying vTint: vec4f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let w = uniforms.world * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = (uniforms.world * vec4f(vertexInputs.normal, 0.0)).xyz;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vMat = vertexInputs.mat;
    vertexOutputs.vTint = vec4f(vertexInputs.tint.rgb * vertexInputs.tint.rgb, vertexInputs.tint.a);
    var clip = uniforms.viewProjection * w;
    vertexOutputs.vViewDist = clip.w;
    // Snow laid over the terrain: far away the terrain's own triangles are large
    // and come through it, so its depth is taken from a little nearer the eye.
    let kind = vertexInputs.mat.z * 31.875;
    // So is a sponsor's cloth that hangs against such snow.
    if ((kind > 22.5 && kind < 24.5) || (kind > 21.5 && kind < 22.5 && vertexInputs.mat.y > 0.5)) {
        let near = uniforms.viewProjection * vec4f(mix(w.xyz, uniforms.cameraPos, 0.006), 1.0);
        clip.z = near.z / near.w * clip.w;
    } else if (kind > 21.5 && kind < 22.5 && dot(vertexOutputs.vNormal, uniforms.cameraPos - w.xyz) < 0.0) {
        // A banner has a print on each side, a finger apart. From 40 m that is less
        // than depth can tell, so the one that faces away steps back.
        let back = uniforms.viewProjection * vec4f(mix(w.xyz, uniforms.cameraPos, -0.006), 1.0);
        clip.z = back.z / back.w * clip.w;
    }
    vertexOutputs.position = clip;
}
