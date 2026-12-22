// Depth prepass for the park's hardware, with the same pull toward the eye as
// parkware.vertex.wgsl. Pairs with the shared `prepass` fragment stage.

attribute position: vec3f;
attribute mat: vec4f;

uniform world: mat4x4f;
uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let w = uniforms.world * vec4f(vertexInputs.position, 1.0);
    var clip = uniforms.viewProjection * w;
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    let kind = vertexInputs.mat.z * 31.875;
    // So is a sponsor's cloth that hangs against such snow.
    if ((kind > 22.5 && kind < 24.5) || (kind > 21.5 && kind < 22.5 && vertexInputs.mat.y > 0.5)) {
        let near = uniforms.viewProjection * vec4f(mix(w.xyz, uniforms.cameraPos, 0.006), 1.0);
        clip.z = near.z / near.w * clip.w;
    }
    vertexOutputs.position = clip;
}
