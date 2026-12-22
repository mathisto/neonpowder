// Bakes the atmospheric scattering integral into an equirectangular LUT.
// Re-run only when the sun moves, never per frame.

#include<snowNoise>
#include<snowAtmosphere>

varying vUV: vec2f;

uniform sunDir: vec3f;
uniform sunIntensity: f32;
uniform groundBounce: vec3f;
/// 1 while night riding is on: the moonlit sky is graded toward deep blue.
uniform night: f32;
/// Strength of the day sky's own blue: the "Ambient blue" setting, 0 to 2.
uniform blue: f32;

/// What the integral above leaves out of a mountain sky: ozone, which takes the
/// red and some of the green on a long slant path, and the thin air of two
/// thousand meters, which scatters a fifth less. As baked, the sky gave level
/// ground 26% of the beam's light against the 10 to 15% of a clear day, so the sun
/// hardly told on snow; the zenith was slate and the horizon band gray; and since
/// shaded snow, fog and distance all take their color from this one table,
/// so were they. Least toward the sun, whose glow keeps its warmth, and more as the
/// sun goes down: ozone is why the zenith stays blue at dusk and not green.
fn clearAir(col: vec3f, dir: vec3f) -> vec3f {
    let hz = 1.0 - smoothstep(0.0, 0.35, dir.y);
    let away = 1.0 - 0.75 * smoothstep(0.55, 1.0, dot(dir, uniforms.sunDir));
    let tint = mix(vec3f(0.48, 0.68, 0.90), vec3f(0.58, 0.73, 0.92), hz);
    let path = clamp(0.245 / (max(uniforms.sunDir.y, 0.0) + 0.02), 0.5, 2.2);
    return col * pow(tint, vec3f(uniforms.blue * away * path * (1.0 - uniforms.night)));
}

/// The horizon glow.
///
/// Single scattering plus one isotropic pass leaves the last few degrees above
/// the horizon a stop darker than the snow in front of them, and the shared
/// model then pulls them to neutral grey: a dull grey belt under a blue sky.
/// A long hazy path is the brightest part of a clear sky after the sun's own
/// glow, because light scattered many times piles up in it, and it is faintly
/// blue. A gentle lift and a cool tint stand in for those higher orders.
fn horizonGlow(col: vec3f, y: f32) -> vec3f {
    let glow = 1.0 - smoothstep(0.0, 0.22, max(y, 0.0));
    let c = col * (1.0 + 0.45 * glow);
    return mix(c, c * vec3f(0.90, 0.98, 1.12), glow * 0.6);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let dir = latLongToDir(input.vUV);
    var col = clearAir(horizonGlow(
        nishitaSky(dir, uniforms.sunDir, uniforms.sunIntensity, uniforms.groundBounce),
        dir.y
    ), dir);

    // ---- below the horizon ------------------------------------------------
    // The integral hands over to the flat snow-bounce radiance two degrees
    // under the horizon and holds it all the way down. On a flat field that
    // band is a sliver behind the terrain. On the endless downhill it is not:
    // looking down the fall line the snow ends fifteen degrees below the
    // horizon, and every distant surface between there and the horizon
    // dissolves into exactly this lookup. It drew as a flat grey wall, darker
    // than the bright horizon right above it, with a hard line where the two
    // met.
    //
    // A real view down onto a far snowfield is the horizon haze at the horizon,
    // thinning toward the ground's own colour as the line of sight steepens and
    // passes through less air. So: the radiance just above the horizon in the
    // same azimuth, easing into the snow bounce toward the nadir.
    if (dir.y < 0.0) {
        let hz = normalize(vec3f(dir.x, 0.006, dir.z));
        let horizon = clearAir(horizonGlow(
            nishitaSky(hz, uniforms.sunDir, uniforms.sunIntensity, uniforms.groundBounce),
            0.0
        ), hz);
        let down = smoothstep(0.0, 1.0, -dir.y);
        col = mix(horizon, uniforms.groundBounce, down * (2.0 - down));
    }

    // ---- night -------------------------------------------------------------
    // The "sun" at night is the moon, and the same integral run at its
    // brightness gives a dim copy of the day: a muddy grey-brown belt at the
    // horizon under a slate dome. Eyes in moonlight lose colour, and what is
    // left reads blue (the Purkinje shift film-makers grade night toward), so
    // the whole baked sky, and with it the fog and the ambient on the snow, is
    // pulled toward a deep indigo-blue, the horizon most of all.
    if (uniforms.night > 0.0) {
        let lum = dot(col, vec3f(0.2126, 0.7152, 0.0722));
        let hz = 1.0 - smoothstep(0.0, 0.35, abs(dir.y));
        let blue = lum * mix(vec3f(0.55, 0.72, 1.35), vec3f(0.42, 0.58, 1.30), hz);
        col = mix(col, blue * mix(1.0, 0.8, hz), uniforms.night);
    }

    // The solar disc itself is kept out of nishitaSky so the IBL projection can
    // use the same LUT without a 100,000x spike blowing out the SH fit.
    fragmentOutputs.color = vec4f(col, 1.0);
}
