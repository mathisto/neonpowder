// The ghost rider: a neon outline that is brightest where the body turns away
// from the eye, with a thin fill and slow bands of light running up it.

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vViewDist: f32;

uniform cameraPos: vec3f;
uniform tint: vec3f;
uniform light: f32;
uniform opacity: f32;
uniform time: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let V = normalize(uniforms.cameraPos - input.vWorld);
    let f = 1.0 - abs(dot(normalize(input.vNormal), V));
    let rim = f * f;
    let band = 0.5 + 0.5 * sin((input.vWorld.y * 5.0 - uniforms.time * 1.6) * 6.2831853);
    let glow = 0.55 + 1.7 * rim + 0.25 * band * (1.0 - rim);
    // Farther off the outline is all that reads, so the fill thickens.
    let fill = mix(0.3, 0.6, smoothstep(15.0, 70.0, input.vViewDist));
    let a = clamp(fill + 0.65 * rim, 0.0, 0.95) * uniforms.opacity;
    fragmentOutputs.color = vec4f(uniforms.tint * uniforms.light * glow, a);
}
