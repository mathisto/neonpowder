// Neon light, premultiplied: the color is added, and `cover` darkens what is
// behind it by that much first, so the same trail reads against bright day snow
// as well as in the dark.

varying vColor: vec4f;
varying vUV: vec2f;
varying vShape: vec2f;

uniform power: f32;
uniform cover: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV;
    let e = abs(uv.x);
    let kind = input.vShape.x;
    var a = 0.0;
    var hot = 0.0; // how far the middle burns toward white
    if (kind < 0.5) {
        // Ribbon: two bright rims and a thin veil between them.
        let rim = smoothstep(0.62, 0.86, e) * (1.0 - smoothstep(0.9, 1.0, e));
        a = rim + 0.22 * (1.0 - e * e);
        hot = rim * 0.35;
    } else if (kind < 1.5) {
        // Flame: a tapered tongue, hottest at the board.
        let w = (1.0 - uv.y) * (0.35 + 0.65 * smoothstep(0.0, 0.18, uv.y));
        let s = clamp(1.0 - e / max(w, 1e-3), 0.0, 1.0);
        a = s * s * (1.0 - uv.y) * 1.6;
        hot = s * s * (1.0 - uv.y) * 0.8;
    } else if (kind < 2.5) {
        // Speed line: thin, fading at both ends.
        let s = 1.0 - e;
        a = s * s * smoothstep(0.0, 0.3, uv.y) * (1.0 - smoothstep(0.5, 1.0, uv.y));
    } else if (kind < 3.5) {
        let r2 = dot(uv, uv);
        let win = max(0.0, 1.0 - r2);
        a = (exp(-r2 * 18.0) * 1.3 + exp(-r2 * 4.0) * 0.35) * win * win;
        hot = exp(-r2 * 18.0);
    } else {
        // Ring: a hard leading edge with a wash behind it.
        let r = length(uv);
        a = smoothstep(0.55, 0.93, r) * (1.0 - smoothstep(0.93, 1.0, r));
        hot = a * a * 0.4;
    }
    a = clamp(a * input.vColor.a, 0.0, 2.0);
    let c = mix(input.vColor.rgb, vec3f(1.0), clamp(hot, 0.0, 1.0));
    fragmentOutputs.color = vec4f(c * a * uniforms.power, clamp(a * uniforms.cover, 0.0, 1.0));
}
