// Floodlight beams and lamp glows. Additive and unlit: this is light scattered
// toward the camera by the snow in the air, so it only adds.

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vKind: f32;
varying vT: f32;
varying vCorner: vec2f;

uniform cameraPos: vec3f;
uniform lampColor: vec3f;
uniform glowStrength: f32;
uniform beamStrength: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let dist = length(uniforms.cameraPos - input.vWorld);
    var c = vec3f(0.0);
    if (input.vKind > 0.5) {
        // The lamp itself: a hot core and a wide soft halo for the bloom to
        // spread. Stays visible far down the hill, which is what sells a lit run.
        let r2 = dot(input.vCorner, input.vCorner);
        // Windowed to exactly zero at the sprite's inscribed circle, or the
        // halo's tail draws the quad's square edge against a dark sky.
        let win = max(0.0, 1.0 - r2);
        let a = (exp(-r2 * 60.0) * 1.4 + exp(-r2 * 7.0) * 0.3) * win * win;
        c = uniforms.lampColor * uniforms.glowStrength * a;
    } else {
        // The beam: brightest near the lamp, gone before it reaches the snow so
        // it never draws a hard ring where the cone meets the ground. Facing
        // the view, the cone's surface stands in for the depth of lit air
        // behind it, so the silhouette edges fade out.
        let V = normalize(uniforms.cameraPos - input.vWorld);
        let facing = abs(dot(normalize(input.vNormal), V));
        let t = input.vT;
        let along = (1.0 - smoothstep(0.45, 0.95, t)) / (0.25 + t * 2.5);
        let near = smoothstep(2.0, 9.0, dist) * (1.0 - smoothstep(110.0, 190.0, dist));
        c = uniforms.lampColor * uniforms.beamStrength * pow(facing, 1.6) * along * near;
    }
    fragmentOutputs.color = vec4f(c, 1.0);
}
