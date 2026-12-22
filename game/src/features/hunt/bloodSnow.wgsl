// What the snow material does with the blood in it (bloodSim.fragment.wgsl).
//
// Snow is bright because light bounces around in it many times before it comes
// back out. A trace of blood gets its chance at the light on every one of those
// bounces, so a little is vivid pink, and more goes to deep red and then nearly
// black: the reflectance of a scattering layer with an absorber in it
// (Kubelka and Munk), with blood taking green and blue about thirty times
// harder than red.

struct Blood {
    load: f32,
    wet: f32,
    dry: f32,
    grad: vec2f,
};

/// `win`: center xz, size in meters (0: no blood anywhere), pit depth in meters.
fn bloodAt(tex: texture_2d<f32>, samp: sampler, win: vec4f, p: vec2f, fp: f32) -> Blood {
    var o: Blood;
    let uv = (p - win.xy) / win.z + 0.5;
    if (any(uv < vec2f(0.005)) || any(uv > vec2f(0.995))) { return o; }
    let c0 = textureSampleLevel(tex, samp, uv, 0.0);
    let near = c0.r + c0.g;
    // Finer than the simulation: the edge breaks up along the crystals.
    let sharp = 1.0 - smoothstep(0.004, 0.05, fp);
    let warp = vec2f(noise2(p * 31.0), noise2(p * 31.0 + 9.0)) * 0.022 + vec2f(noise2(p * 83.0), noise2(p * 83.0 + 4.0)) * 0.009;
    let e = max(1.5 / 1024.0, fp * 0.7 / win.z);
    let w = uv + warp * sharp / win.z;
    let c = textureSampleLevel(tex, samp, w, 0.0);
    let x = textureSampleLevel(tex, samp, w + vec2f(e, 0.0), 0.0);
    let z = textureSampleLevel(tex, samp, w + vec2f(0.0, e), 0.0);
    if (near + c.r + c.g + x.g + z.g < 1e-4) { return o; }
    let m = mix(c, (c + x + z) / 3.0, 1.0 - sharp * 0.7);
    let speck = 1.0 + sharp * 0.75 * noise2(p * 57.0) * (1.0 - smoothstep(0.25, 1.2, m.r + m.g));
    o.load = (m.r + m.g) * speck;
    o.wet = smoothstep(0.1, 0.5, m.r);
    o.dry = m.b;
    // Melted in where it lies deep, and standing a little proud where it pools.
    let hc = m.r * 0.012 - c.a * win.w;
    o.grad = vec2f(x.r * 0.012 - x.a * win.w - hc, z.r * 0.012 - z.a * win.w - hc) / (e * win.z);
    o.grad = clamp(o.grad, vec2f(-1.2), vec2f(1.2));
    return o;
}

/// Snow of this albedo with that much blood in it.
fn bloodTint(albedo: vec3f, b: Blood) -> vec3f {
    // Dried blood browns: it takes some red, and lets a little green go.
    let take = mix(vec3f(0.42, 7.4, 6.0), vec3f(1.0, 6.6, 6.8), b.dry * 0.8);
    // Soaked snow scatters less, so the same blood looks deeper.
    let k = take * b.load * (1.0 + 0.7 * b.wet);
    let r = 1.0 + k - sqrt(k * k + 2.0 * k);
    return albedo * r;
}
