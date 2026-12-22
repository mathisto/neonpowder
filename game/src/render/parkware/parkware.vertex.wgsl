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
    if (kind > 22.5 && kind < 24.5) {
        let near = uniforms.viewProjection * vec4f(mix(w.xyz, uniforms.cameraPos, 0.006), 1.0);
        clip.z = near.z / near.w * clip.w;
    }
    vertexOutputs.position = clip;
}
