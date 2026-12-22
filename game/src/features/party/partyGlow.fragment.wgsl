// Party marks. Premultiplied: the color adds light, and the cover darkens what
// is behind it a little, so a mark still reads against sunlit snow.

varying vCorner: vec2f;
varying vKind: f32;
varying vTime: f32;
varying vPaint: vec4f;
varying vPower: f32;
varying vWorld: vec3f;

uniform cameraPos: vec3f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let q = input.vCorner;
    let t = input.vTime;
    let r = length(q);
    var a = 0.0;
    var core = 0.0;
    if (input.vKind < 0.5) {
        // Beam: a bright line in a soft column, thinner and fainter with
        // height, with bands of light climbing it. Up close it would fill the
        // view, so it fades out around the camera.
        let h = q.y * 0.5 + 0.5;
        let x = abs(q.x);
        let near = smoothstep(3.0, 11.0, distance(uniforms.cameraPos.xz, input.vWorld.xz));
        let band = 0.72 + 0.28 * sin(h * 90.0 - t * 9.0);
        let fade = pow(1.0 - h, 1.5) * smoothstep(0.0, 0.012, h);
        core = exp(-x * x * 90.0) * fade * band * near;
        a = exp(-x * x * 9.0) * (1.0 - smoothstep(0.7, 1.0, x)) * fade * 0.45 * mix(0.25, 1.0, near);
    } else if (input.vKind < 1.5) {
        // Ring on the snow: a rim with three gaps turning, over a soft pool.
        let ang = atan2(q.y, q.x);
        let gap = smoothstep(0.1, 0.24, abs(sin(ang * 1.5 + t * 1.4)));
        let rim = smoothstep(0.1, 0.02, abs(r - 0.8)) * gap;
        core = rim;
        a = exp(-r * r * 3.0) * (1.0 - smoothstep(0.75, 1.0, r)) * 0.55 + rim * 0.5;
    } else if (input.vKind < 2.5) {
        // Halo.
        let win = max(0.0, 1.0 - r * r);
        a = exp(-r * r * 5.0) * win * win;
        core = exp(-r * r * 22.0) * win * 0.5;
    } else if (input.vKind < 3.5) {
        // Shock front: a thin circle running out over the snow.
        let front = smoothstep(0.16, 0.0, abs(r - 0.82)) * (1.0 - t);
        core = front;
        a = front * 0.8 + exp(-r * r * 2.5) * (1.0 - smoothstep(0.7, 1.0, r)) * (1.0 - t) * 0.12;
    } else {
        // Flash: a hot middle and uneven rays.
        let ang = atan2(q.y, q.x);
        let ray = 0.5 + 0.5 * sin(ang * 9.0 + 1.3) * sin(ang * 5.0 - 0.7);
        let win = 1.0 - smoothstep(0.55, 1.0, r);
        core = exp(-r * r * 14.0) * (1.0 - t);
        a = (exp(-r * r * 6.0) + ray * exp(-r * 4.0) * 0.7) * win * (1.0 - t);
    }
    let p = input.vPower;
    let light = input.vPaint.rgb * (a * 0.7 + core * 1.6) * p + vec3f(core * 0.35 * p);
    let cover = clamp((a * 0.8 + core) * input.vPaint.a, 0.0, 0.92);
    fragmentOutputs.color = vec4f(light, cover);
}
