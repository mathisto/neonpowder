// The avalanche's cloud: one rectangle over the part of the screen it can be in
// (cloud.js measures it), with the ray of each pixel.

attribute position: vec3f;

uniform avRect: vec4f;     // NDC x0, y0, x1, y1
uniform avCamRight: vec3f; // scaled by the tangent of half the view
uniform avCamUp: vec3f;
uniform avCamFwd: vec3f;

varying vRay: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let c = mix(uniforms.avRect.xy, uniforms.avRect.zw, vertexInputs.position.xy);
    vertexOutputs.vRay = uniforms.avCamFwd + uniforms.avCamRight * c.x + uniforms.avCamUp * c.y;
    vertexOutputs.position = vec4f(c, 0.5, 1.0);
}
