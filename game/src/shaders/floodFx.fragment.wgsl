// A hot bulb with a tight halo, then a much broader low-energy contribution
// through the air. Each lobe goes to zero with zero slope at its boundary.
varying vCorner: vec2f;
varying vScatter: f32;
varying vFade: f32;

uniform lampColor: vec3f;
uniform glowStrength: f32;
uniform beamStrength: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let r2 = dot(input.vCorner, input.vCorner);
    let win = max(0.0, 1.0 - r2);
    var energy = uniforms.beamStrength * input.vScatter * input.vFade * win;
    if (input.vScatter == 0.0) {
        energy = uniforms.glowStrength * (exp(-r2 * 72.0) * 1.4 + exp(-r2 * 7.0) * 0.18);
    }
    fragmentOutputs.color = vec4f(uniforms.lampColor * energy * win * win, 1.0);
}
