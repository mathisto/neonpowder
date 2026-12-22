/// Soft dressing (flags.js) gets out of the camera's way: a screen door from 4 m off,
/// open at 1.8 m. The color pass and the depth prepass both ask this, so that neither
/// draws what the other left out. `z` is the vertex's `mat.z`, whose lowest bit says it
/// is soft; `away` goes from the camera to the point; `frame` moves the grain for the
/// temporal resolve. A flag goes as one: height counts only past 2.5 m.
fn softGone(z: f32, away: vec3f, frag: vec2f, frame: f32) -> bool {
    if ((u32(round(z * 255.0)) & 1u) == 0u) { return false; }
    let fade = smoothstep(1.8, 4.0, length(vec3f(away.x, max(abs(away.y) - 2.5, 0.0), away.z)));
    if (fade >= 0.999) { return false; }
    let q = frag + 5.588238 * frame;
    return fract(52.9829189 * fract(dot(q, vec2f(0.06711056, 0.00583715)))) >= fade;
}
