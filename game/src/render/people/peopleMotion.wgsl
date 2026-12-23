fn gestureWeight(t: f32, ph: f32, mode: f32, energy: f32) -> f32 {
    let rate = select(3.1, 7.6, mode < 1.5);
    return (0.5 - 0.5 * cos(t * rate + ph)) * (0.16 + 0.84 * energy);
}

fn peoplePoint(p: vec3f, idle: vec4f, gesture: vec4f, ph: f32, t: f32, energy: f32) -> vec3f {
    let head = 0.20 * sin(t * 0.37 + ph) * sin(t * 0.21 + ph * 1.7) + 0.05 * sin(t * 0.9 + ph * 2.3);
    let legs = 0.05 * sin(t * 1.35 + ph) + 0.03 * sin(t * 2.1 + ph * 1.3);
    return p + idle.xyz * select(head, legs, idle.w > 0.5)
        + gesture.xyz * gestureWeight(t, ph, gesture.w, energy);
}
