varying vWorld: vec3f;
varying vNormal: vec3f;
varying vPart: vec2f;
varying vViewZ: f32;

TUNNEL_CUT_SOURCE

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    if (boreGone(input.vWorld, input.vPart.x, boreCover(input.vWorld))) { discard; }
    fragmentOutputs.color = vec4f(input.vViewZ, select(0.0, 0.35, input.vPart.x > 0.5 && input.vPart.x < 1.5), 0.0, 1.0);
}
