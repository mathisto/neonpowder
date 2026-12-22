// A bright thread down the groove and a soft spill to each side, like dye on
// the snow by day and a glow at night. Fades out far down the hill, and right
// under the camera.

varying vWorld: vec3f;
varying vUV: vec2f;

uniform cameraPos: vec3f;
uniform tint: vec3f;
uniform light: f32;
uniform strength: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let d = distance(uniforms.cameraPos, input.vWorld);
    let r2 = input.vUV.x * input.vUV.x;
    let edge = max(0.0, 1.0 - r2);
    let core = exp(-r2 * 30.0);
    let across = (0.45 * exp(-r2 * 4.0) + 0.55 * core) * edge;
    let far = 1.0 - smoothstep(130.0, 230.0, d);
    let near = smoothstep(1.0, 4.0, d);
    let a = across * input.vUV.y * far * near * uniforms.strength;
    fragmentOutputs.color = vec4f(uniforms.tint * uniforms.light * (1.0 + core), a);
}
