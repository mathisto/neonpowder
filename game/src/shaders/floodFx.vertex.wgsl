// One additive batch. Each quad expands around a point on the lamp axis.
// position is its world center, normal.xy the offset in meters, normal.z
// the radius. uv.x is zero for a lamp and positive for airborne scattering.
attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;

uniform viewProjection: mat4x4f;
uniform camRight: vec3f;
uniform camUp: vec3f;
uniform cameraPos: vec3f;

varying vCorner: vec2f;
varying vScatter: f32;
varying vFade: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let n = vertexInputs.normal;
    let center = vertexInputs.position;
    let w = center + uniforms.camRight * n.x + uniforms.camUp * n.y;
    let d = distance(uniforms.cameraPos, center);
    vertexOutputs.vCorner = n.xy / max(n.z, 1e-4);
    vertexOutputs.vScatter = vertexInputs.uv.x;
    // Entering a lit patch should not turn the whole frame milky.
    vertexOutputs.vFade = smoothstep(0.7 * n.z, 1.7 * n.z, d) * (1.0 - smoothstep(90.0, 185.0, d));
    vertexOutputs.position = uniforms.viewProjection * vec4f(w, 1.0);
}
