// Slalom gates: plastic flex poles and the fabric panels between them, lit by
// the same sun radiance, SH sky and light pool the board and rails use.
//
// Pole vertices carry uv.y = -1 and take their vertex color as is. Panel
// vertices carry panel coordinates, u across (left to right seen from uphill)
// and v down, with the gate number packed into uv.x as u + 2 * number. The
// panel is drawn here: sewn sleeves at the poles held with straps, a light top
// hem, a dark hatched band along the bottom, the gate number on a dark plate,
// stitches, the weave, and the creases the sleeves pull. A thin panel
// is one sheet, so the back face turns its normal to the eye and mirrors u,
// which keeps the number reading the right way round from downhill too; and
// sunlight through the fabric lights it from behind.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vColor: vec3f;
varying vUV: vec2f;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
// Panel width and height, meters (PANEL_W, PANEL_H in gateFlags.js).
uniform panelSize: vec2f;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

fn segDist(p: vec2f, a: vec2f, b: vec2f) -> f32 {
    let pa = p - a;
    let ba = b - a;
    let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}

// Distance to a seven-segment digit in a box 1 wide by 2 tall, centered.
fn digitDist(p: vec2f, d: u32) -> f32 {
    var masks = array<u32, 10>(0x3Fu, 0x06u, 0x5Bu, 0x4Fu, 0x66u, 0x6Du, 0x7Du, 0x07u, 0x7Fu, 0x6Fu);
    let m = masks[min(d, 9u)];
    let g = 0.1; // the gap at each segment end
    var e = 1e3;
    if ((m & 0x01u) != 0u) { e = min(e, segDist(p, vec2f(-0.5 + g, 1.0), vec2f(0.5 - g, 1.0))); }
    if ((m & 0x02u) != 0u) { e = min(e, segDist(p, vec2f(0.5, 1.0 - g), vec2f(0.5, g))); }
    if ((m & 0x04u) != 0u) { e = min(e, segDist(p, vec2f(0.5, -g), vec2f(0.5, -1.0 + g))); }
    if ((m & 0x08u) != 0u) { e = min(e, segDist(p, vec2f(-0.5 + g, -1.0), vec2f(0.5 - g, -1.0))); }
    if ((m & 0x10u) != 0u) { e = min(e, segDist(p, vec2f(-0.5, -g), vec2f(-0.5, -1.0 + g))); }
    if ((m & 0x20u) != 0u) { e = min(e, segDist(p, vec2f(-0.5, 1.0 - g), vec2f(-0.5, g))); }
    if ((m & 0x40u) != 0u) { e = min(e, segDist(p, vec2f(-0.5 + g, 0.0), vec2f(0.5 - g, 0.0))); }
    return e;
}

fn roundBox(p: vec2f, half: vec2f, r: f32) -> f32 {
    let q = abs(p) - half + vec2f(r);
    return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let Ng = normalize(input.vNormal);
    let V = normalize(uniforms.cameraPos - input.vWorld);
    let L = uniforms.sunDir;
    let front = dot(Ng, V) >= 0.0;
    let N = select(-Ng, Ng, front);

    // ---- the panel's print, worked out everywhere so the derivatives stay in
    // uniform control flow, then used only where this is cloth.
    let cloth = select(0.0, 1.0, input.vUV.y >= 0.0);
    let num = floor(max(input.vUV.x, 0.0) * 0.5);
    var u = input.vUV.x - num * 2.0;
    u = select(1.0 - u, u, front);
    let W = uniforms.panelSize.x;
    let H = uniforms.panelSize.y;
    let pm = vec2f((u - 0.5) * W, (0.5 - input.vUV.y) * H);

    let base = input.vColor;
    let dark = vec3f(0.03, 0.03, 0.04);
    var print = base;
    // Sleeves round the poles: a double layer, a shade deeper.
    let sleeve = smoothstep(W * 0.5 - 0.05, W * 0.5 - 0.044, abs(pm.x));
    print = mix(print, base * 0.55, sleeve);
    // A light hem along the top.
    let hem = smoothstep(H * 0.5 - 0.026, H * 0.5 - 0.02, pm.y);
    print = mix(print, mix(base, vec3f(0.92), 0.55), hem);
    // A dark band along the bottom, hatched in the gate color.
    let bandY = -H * 0.5 + 0.12;
    let band = (1.0 - smoothstep(bandY - 0.004, bandY + 0.004, pm.y)) * (1.0 - sleeve);
    let hatch = step(fract((pm.x - pm.y * 1.2) * 11.0), 0.32);
    print = mix(print, mix(dark, base * 0.85, hatch), band);
    // The number plate and the number.
    let c = vec2f(0.0, 0.05);
    let plate = roundBox(pm - c, vec2f(0.12, 0.19), 0.035);
    let aaP = max(fwidth(plate), 1e-4);
    print = mix(print, vec3f(0.85), 1.0 - smoothstep(-aaP, aaP, plate - 0.012) );
    print = mix(print, dark, 1.0 - smoothstep(-aaP, aaP, plate));
    var dp = (pm - c) / 0.125;
    dp.x = dp.x + dp.y * 0.12; // a slight forward lean
    let dd = digitDist(dp, u32(num)) - 0.17;
    let aaD = max(fwidth(dd), 1e-4);
    print = mix(print, vec3f(0.93, 0.94, 0.96), 1.0 - smoothstep(-aaD, aaD, dd));

    // How it is made: everything below is finer than a finger, so it goes as a
    // pixel grows past it.
    let px = max(length(fwidth(pm)), 1e-5);
    let fine = 1.0 - smoothstep(0.0012, 0.0045, px);
    let ax = W * 0.5 - abs(pm.x);
    let ay = H * 0.5 - abs(pm.y);
    // Stitches: two rows down each sleeve's seam, one along each hem.
    let dashY = smoothstep(0.30, 0.38, abs(fract(pm.y * 95.0) - 0.5) * 2.0);
    let dashX = smoothstep(0.30, 0.38, abs(fract(pm.x * 95.0) - 0.5) * 2.0);
    let rowS = min(abs(ax - 0.053), abs(ax - 0.060));
    let rowH = min(abs(H * 0.5 - pm.y - 0.029), abs(H * 0.5 + pm.y - 0.010));
    let thread = max((1.0 - smoothstep(0.0009, 0.0019, rowS)) * dashY, (1.0 - smoothstep(0.0009, 0.0019, rowH)) * dashX * step(0.05, ax));
    print = mix(print, vec3f(0.86, 0.87, 0.90), thread * fine * 0.75);
    // Straps that close the sleeve on the pole, three to a side.
    let sy = min(min(abs(pm.y - H * 0.5 + 0.075), abs(pm.y)), abs(pm.y + H * 0.5 - 0.075));
    let strap = (1.0 - smoothstep(0.0130, 0.0145, sy)) * (1.0 - smoothstep(0.078, 0.080, ax));
    print = mix(print, vec3f(0.045, 0.045, 0.055), strap);
    // Creases run in from the straps, and the cloth is woven.
    let run = clamp(ax / 0.30, 0.0, 1.0);
    let crease = sin((pm.y + 0.02 * sin(ax * 17.0 + num)) * 70.0 / (1.0 + run * 1.6)) * (1.0 - run) * (1.0 - run) * smoothstep(0.045, 0.075, ax);
    let weave = sin(pm.x * 2400.0) * sin(pm.y * 2400.0) * (1.0 - smoothstep(0.0003, 0.0012, px));
    let shade = 1.0 + (0.16 * crease * (1.0 - smoothstep(0.004, 0.014, px)) + 0.10 * weave) * (1.0 - strap)
        - 0.22 * (1.0 - smoothstep(0.0, 0.009, abs(ax - 0.050))) * fine;

    let albedo = mix(base, print * shade, cloth);
    // Snow round the pole's foot is as dull as cloth; the pole shines.
    let snowy = (1.0 - cloth) * smoothstep(0.02, 0.05, base.b - base.r) * step(0.7, base.r);
    let rough = mix(0.32, 0.85, max(cloth, snowy));

    const INV_PI: f32 = 0.31830988618;
    let ndl = dot(N, L);
    var col = albedo * INV_PI * uniforms.sunRadiance * wrapDiffuse(ndl, mix(0.15, 0.3, cloth));
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    // Sun through the fabric from behind: a thin panel glows when backlit.
    col += cloth * albedo * INV_PI * uniforms.sunRadiance * max(-ndl, 0.0) * 0.4;

    let Hh = normalize(L + V);
    let gloss = 2.0 / (rough * rough) - 2.0;
    let spec = pow(max(dot(N, Hh), 0.0), gloss) * (gloss + 8.0) / 25.13 * 0.04;
    col += uniforms.sunRadiance * spec * max(ndl, 0.0) * (1.0 - 0.7 * cloth);

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(
            input.vWorld, N, V, albedo, vec3f(0.04), rough, mix(0.2, 0.5, cloth),
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    fragmentOutputs.color = vec4f(col, 1.0);
}
