// The park's depth prepass: the shared `prepass` stage, less what the color pass
// leaves out of soft dressing close to the camera.

#include<parkwareSoft>

varying vViewZ: f32;
varying vMask: f32;
varying vAway: vec3f;
varying vSoft: f32;

uniform breeze: vec3f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    if (softGone(input.vSoft, input.vAway, input.position.xy, uniforms.breeze.z)) { discard; }
    fragmentOutputs.color = vec4f(input.vViewZ, input.vMask, 0.0, 1.0);
}
