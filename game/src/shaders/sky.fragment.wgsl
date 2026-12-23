#include<snowNoise>
#include<snowAtmosphere>
#include<snowShading>
#include<snowRidge>

varying vDir: vec3f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;

uniform sunDir: vec3f;
uniform sunColor: vec3f;
uniform sunIntensity: f32;
uniform time: f32;
uniform windDir: vec2f;
uniform cloudAmount: f32;
uniform stormAmount: f32;
uniform cameraPosition: vec3f;
/// Direct solar irradiance at the ground, on the same scale the LUT stores
/// radiance in — so the range is lit by the identical number the snow is.
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
/// Peak height of the far range, metres. Zero switches it off entirely.
uniform ridgeAmp: f32;
/// The camera's position in the far field, already scaled by its parallax.
uniform farOrigin: vec2f;
/// Strength of the far field's own haze; 1 is the tuned look.
uniform farHaze: f32;

/// 0 by day, 1 at night, eased: stars, the moon's face and the aurora.
uniform night: f32;
/// x strength, y neon (0 natural, 1 full palette), z star brightness,
/// w accumulated aurora time (seconds times the speed setting).
uniform aurora: vec4f;
/// The aurora hour, 0..1: curtains fill the sky from the horizon to overhead.
uniform auroraSwell: f32;
/// Per-frame offset for the aurora's step dither, so TAA resolves it; zero
/// when TAA is off, which leaves a fixed pattern instead of a crawling one.
uniform ditherOffset: f32;

// =============================================================== far range ==

/// Shade a point on the far range.
///
/// Deliberately the *snow field's* material logic, not a separate one: the same
/// wrapped diffuse, the same SH ambient, the same near-white albedo that is
/// never 1.0. A distant mountain rendered with its own ad-hoc lighting is the
/// classic way a matte painting announces itself — it does not sit in the same
/// light as the ground in front of it.
fn shadeRidge(hit: RidgeHit, dir: vec3f, shadow: f32) -> vec3f {
    let N = hit.normal;
    let L = uniforms.sunDir;

    // Snow-capped: snow everywhere above the snow line, and below it only on
    // the gentler faces, so the lower flanks show dark rock ribs and the summits
    // read white. Steep faces shed snow at any height. The snow line wanders
    // with the terrain so it never draws as a contour.
    let steep = 1.0 - N.y;
    let lineN = noise2(hit.off * 0.0011 + uniforms.farOrigin * 0.0011) * 0.18;
    let snowLine = uniforms.ridgeAmp * (0.30 + lineN);
    let high = smoothstep(snowLine - 260.0, snowLine + 260.0, hit.lift);
    let holds = mix(mix(0.16, 0.40, high), 0.52, high);
    let snowMask = clamp(1.0 - smoothstep(holds, holds + 0.26, steep), 0.0, 1.0)
                 * mix(0.55, 1.0, high);

    let rock = vec3f(0.050, 0.052, 0.062);
    let snow = vec3f(0.855, 0.885, 0.945);
    let albedo = mix(rock, snow, snowMask);

    const INV_PI: f32 = 0.31830988618;
    let diff = wrapDiffuse(dot(N, L), mix(0.15, 0.62, snowMask));
    var col = albedo * INV_PI * uniforms.sunRadiance * diff * shadow;

    // Back-lit snow glows rather than going to a dark silhouette; the same
    // `snowSubsurface` the ground runs, so the two agree.
    let V = -dir;
    col += snowSubsurface(N, L, V, uniforms.sunRadiance, 0.45, snowMask, 1.0)
         * albedo * mix(0.5, 1.0, shadow);

    // Sky fill: at this distance most of what is left after extinction, and
    // the reason distant snow reads blue rather than grey.
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Bounce off the range's own snow.
    col += albedo * INV_PI * shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
         * uniforms.ambientIntensity * 0.30 * clamp(-N.y * 0.5 + 0.5, 0.0, 1.0)
         * snowMask;

    // ---- aerial perspective ------------------------------------------------
    // Valley haze that pools on the floor the range stands on, plus a thin
    // clear-air term that fades whole ranges with distance. The pooled part is
    // what layers the ridgelines: every ridge's feet are lost in haze while its
    // crest stands clear, so each line reads against the paler one behind it.
    //
    // The haze is measured from the floor under the hit, and the camera sits
    // high above that floor looking downhill (the slope has dropped away), so
    // a ray to a far summit crosses over the haze rather than through it,
    // while a ray down to the valley floor ends inside it. Integrated in closed
    // form along the straight ray, heights clamped at the floor.
    let d = hit.dist;
    const H: f32 = 400.0;
    let floorY = farBase(hit.off).x;
    let h0 = max(0.0 - floorY, 0.0);
    let h1 = max(hit.height - floorY, 0.0);
    var pooled: f32;
    if (abs(h1 - h0) < 1.0) {
        pooled = d * exp(-h0 / H);
    } else {
        pooled = d * H * (exp(-h0 / H) - exp(-h1 / H)) / (h1 - h0);
    }
    let tau = (pooled / 2500.0 + d / 60000.0) * uniforms.farHaze;
    let ext = 1.0 - exp(-tau);

    let inscatter = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(dir), 0.0).rgb;
    return mix(col, inscatter, ext);
}

// ================================================================= night ==

/// Smooth 1D value noise in [0, 1].
fn vnoise1(x: f32) -> f32 {
    let i = floor(x);
    let f = x - i;
    let u = f * f * (3.0 - 2.0 * f);
    return mix(hash11(i), hash11(i + 1.0), u);
}

/// Smooth 2D value noise in [0, 1].
fn vnoise2(p: vec2f) -> f32 {
    let i = floor(p);
    let f = p - i;
    let u = f * f * (3.0 - 2.0 * f);
    let a = hash21(i);
    let b = hash21(i + vec2f(1.0, 0.0));
    let c = hash21(i + vec2f(0.0, 1.0));
    let e = hash21(i + vec2f(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, e, u.x), u.y);
}

/// Star field: one candidate star per cell of a direction grid, drawn as a
/// soft disc about two pixels wide whatever the resolution, so it neither
/// sparkles under TAA's jitter nor vanishes at low resolution. Everything
/// hashes off the cell, so the stars are nailed to the sky.
fn starLayer(dir: vec3f, cells: f32, density: f32, pix: f32, seed: f32) -> vec3f {
    let g = dir * cells;
    let cell = floor(g);
    let h = hash33(cell + seed);
    if (h.x > density) { return vec3f(0.0); }
    // Keep the star inside the middle of its cell, so it is never cut by a
    // cell boundary.
    let star = normalize((cell + 0.25 + 0.5 * hash33(cell + seed + 17.0)) / cells);
    let ang = length(cross(dir, star));
    let r = max(pix * 1.1, 0.00045);
    let core = exp(-(ang * ang) / (r * r));
    // Heavy-tailed brightness: many faint, a few bright.
    let b = pow(h.y, 6.0) * 5.0 + 0.12;
    // Colour by temperature, blue-white to warm.
    let temp = mix(vec3f(0.75, 0.85, 1.25), vec3f(1.2, 0.95, 0.75), h.z);
    // Thin, slow scintillation, stronger near the horizon where the air path
    // is long.
    let tw = 1.0 - (0.25 + 0.35 * (1.0 - smoothstep(0.0, 0.5, dir.y)))
                 * vnoise1(uniforms.time * (2.0 + 3.0 * h.z) + h.x * 91.0);
    return temp * b * core * tw;
}

// ---- aurora ------------------------------------------------------------------
//
// A plane-stack march (after nimitz's "Auroras", Shadertoy XtGGRt; see
// docs/research/11-aurora-sky-snowfall.md), but through an explicit set of
// vertical sheets rather than a general noise field, so the look is authored:
//
//   * curtains are repeated sheets across a long east-west arc, meandered by
//     two slow sines and a noise, which folds them;
//   * each sheet is the same footprint at every altitude, so marching planes
//     upward along a slanted ray draws it as a hanging curtain, and the bright
//     vertical rays fall out of brightness varying *along* the arc only;
//   * colour is set by altitude above the sheet's lower edge: hot pink fringe,
//     green body, then cyan and magenta (or red, with neon at zero) toward the
//     tall ray tops;
//   * the sheet is widened to at least the horizontal distance between two
//     samples (and dimmed to match), so a thin curtain never falls between
//     steps: no banding near the horizon, no sparkle.
//
// Everything is a function of the view direction and time, never of the
// screen or the camera's position: the aurora is hung on the heavens.

fn auroraRamp(u: f32, neon: f32) -> vec3f {
    let fringe = mix(vec3f(0.55, 0.10, 0.85), vec3f(1.00, 0.10, 0.55), neon);
    let green = vec3f(0.10, 1.00, 0.36);
    let upper = mix(vec3f(0.30, 0.95, 0.40), vec3f(0.00, 0.85, 1.00), neon);
    let top = mix(vec3f(0.95, 0.12, 0.18), vec3f(0.85, 0.08, 1.00), neon);
    var c = mix(fringe, green, smoothstep(0.0, 0.055, u));
    c = mix(c, upper, smoothstep(0.16, 0.42, u));
    c = mix(c, top, smoothstep(0.40, 0.80, u));
    return c;
}

fn auroraMarch(dir: vec3f, t: f32, jitter: f32, neon: f32) -> vec3f {
    // Fade in above the horizon, where the planes are far apart and the march
    // would show its steps.
    let fade = smoothstep(0.015, 0.16, dir.y);
    if (fade <= 0.0) { return vec3f(0.0); }

    const STEPS: i32 = 18;
    const SPACING: f32 = 1.9;   // between curtains, in units of the base altitude
    const SPAN: f32 = 1.7;      // top of the march, above the base

    let invY = 1.0 / max(dir.y, 0.015);
    let hl = length(dir.xz);
    var acc = vec3f(0.0);

    // Slow drift of the curtains along and across the arc.
    let drift = vec2f(t * 0.035, t * 0.010);

    var hPrev = 1.0;
    for (var i = 0; i < STEPS; i++) {
        let u = (f32(i) + jitter) / f32(STEPS);
        // Steps bunch near the bottom, where the light is.
        let a = u * u;
        let h = 1.0 + SPAN * a;
        let dh = max(h - hPrev, SPAN / f32(STEPS * STEPS));
        hPrev = h;

        let p = dir.xz * (h * invY);
        let s = p.x + drift.x;
        // Folds: two slow sines of different periods, plus a wandering noise.
        let fold = 1.10 * sin(s * 0.19 + t * 0.041)
                 + 0.55 * sin(s * 0.53 - t * 0.067 + 1.3)
                 + 1.1 * (vnoise1(s * 0.31 + t * 0.022) - 0.5)
                 + 0.35 * (vnoise1(s * 1.1 - t * 0.05) - 0.5);
        let c = p.y + fold;

        // The auroral band: the display lives in a broad arc across the sky
        // ahead (down the fall line, +z), from about forty-five degrees up down
        // to the horizon, with a second arc passing nearly overhead. The band itself
        // breathes and wanders slowly.
        // Beyond its centre the band thins slowly rather than stopping, so
        // farther curtains keep stacking down to the horizon.
        let bc = c - (4.2 + 1.2 * sin(t * 0.013));
        let band = select(exp(-bc * bc / 10.0), 0.6 + 0.4 * exp(-bc / 4.0), bc > 0.0)
                 + 0.8 * exp(-(c - 0.3) * (c - 0.3) / 3.0) + 0.5 * uniforms.auroraSwell;

        let cc = c + drift.y;
        let k = floor(cc / SPACING + 0.5);
        let local = cc - k * SPACING;

        // Sheet thickness varies along the arc, and is widened to the
        // horizontal travel of one step so the ray cannot skip it.
        let w0 = 0.10 + 0.14 * vnoise1(s * 0.83 + k * 7.13);
        let travel = dh * invY * hl;
        let w = max(w0, travel * 0.55);
        let sheet = exp(-(local * local) / (w * w)) * (w0 / w);
        // Most samples fall between curtains: leave before the costly part.
        if (band * sheet < 0.003) { continue; }

        // How strong this curtain is here: a slow patchy envelope, and a pulse.
        let env = band * smoothstep(0.22 - 0.3 * uniforms.auroraSwell, 0.80 - 0.35 * uniforms.auroraSwell, vnoise2(vec2f(s * 0.09 + t * 0.006, k * 1.71 + 3.0)));
        if (env * sheet < 0.003) { continue; }
        let pulse = 0.65 + 0.35 * sin(vnoise1(s * 0.11 + k * 4.0) * 6.28 + t * 0.37);

        // Rays: brightness varies fast along the arc only, so each streak runs
        // up the whole curtain. A short flicker rides on top, kept shallow so
        // it shimmers rather than strobes.
        let r1 = vnoise1(s * 2.6 + k * 3.1 + t * 0.21);
        let r2 = vnoise1(s * 7.9 - k * 1.7 - t * 0.55);
        let rays = 0.30 + 0.70 * r1 * r1 + 0.35 * r2 * r2;
        let flick = 0.88 + 0.12 * vnoise1(s * 13.0 + t * 2.7);

        // Each ray starts at its own height and reaches its own height: the
        // ragged lower border and the tall pillars.
        let bottom = 0.07 * vnoise1(s * 1.9 + k * 11.0 + t * 0.05)
                   + 0.05 * vnoise1(s * 0.45 + k * 5.0 - t * 0.02);
        let ue = a - bottom;
        if (ue <= 0.0) { continue; }
        let decay = mix(6.5, 1.5, r1 * r1);
        let wAlt = smoothstep(0.0, 0.03, ue) * exp(-ue * decay);

        let dens = sheet * env * pulse * rays * flick * wAlt;
        // The aurora hour: some stretches of curtain burn magenta and violet
        // from the hem up, and drift along it.
        let hot = uniforms.auroraSwell * smoothstep(0.48, 0.70, vnoise1(s * 0.27 + k * 2.7 - t * 0.045));
        let ramp = mix(auroraRamp(ue, neon), mix(vec3f(1.0, 0.05, 0.55), vec3f(0.45, 0.12, 1.0), smoothstep(0.02, 0.35, ue)), hot);
        acc += ramp * dens * dh * min(invY, 7.0);
    }
    return acc * fade;
}

// =================================================================== main ==

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let dir = normalize(input.vDir);
    // Angular size of a pixel, taken before any branch (derivatives need
    // uniform control flow).
    let pix = length(fwidth(dir));
    let uv = dirToLatLong(dir);

    var col = textureSampleLevel(skyLUT, skyLUTSampler, uv, 0.0).rgb;

    // ------------------------------------------------------- far-field range
    // Mountains, valley floor and the slope's own continuation, marched in a
    // frame that follows the camera (see `farBase` in ridge.wgsl). The lower
    // bound reaches below the clipmap's far edge looking downhill, which sits
    // fifteen degrees under the horizon; the clipmap is drawn after the sky
    // and covers everything below its own silhouette.
    var hidden = false;
    if (uniforms.ridgeAmp > 1.0 && dir.y < 0.42 && dir.y > -0.34) {
        let hit = ridgeMarch(uniforms.farOrigin, dir, uniforms.ridgeAmp);
        if (hit.hit) {
            let shadow = ridgeShadow(hit.off, uniforms.farOrigin, hit.height, uniforms.sunDir, uniforms.ridgeAmp);
            col = shadeRidge(hit, dir, shadow);
            hidden = true;
        }
    }

    let mu = dot(dir, uniforms.sunDir);
    if (!hidden) {
        // ------------------------------------------------------ solar disc
        // ~0.53 degrees across, with limb darkening. At night it is the moon:
        // the same disc, given a face of grey maria.
        let discCos = cos(0.0046);
        if (mu > discCos) {
            let r = sqrt(max(0.0, 1.0 - mu * mu)) / 0.0046;
            let limb = pow(max(0.0, 1.0 - r * r * 0.72), 0.42);
            let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(uniforms.sunDir.y) > 0.95);
            let ex = normalize(cross(up, uniforms.sunDir));
            let ey = cross(uniforms.sunDir, ex);
            let fp = vec2f(dot(dir, ex), dot(dir, ey)) / 0.0046;
            let maria = smoothstep(0.42, 0.62, vnoise2(fp * 2.3 + 7.0)) * 0.42
                      + smoothstep(0.55, 0.75, vnoise2(fp * 5.1 + 2.0)) * 0.15;
            let face = 1.0 - maria * uniforms.night;
            col += uniforms.sunColor * uniforms.sunIntensity * 42.0 * limb * face;
        }
    }
    // The aureole is forward scatter in the air in front of the range as well.
    let aureole = pow(max(0.0, mu), 1400.0) * 5.5 + pow(max(0.0, mu), 64.0) * 0.28;
    col += uniforms.sunColor * uniforms.sunIntensity * aureole * 0.5 * select(1.0, 0.35, hidden);

    // ------------------------------------------------------------- cirrus
    // Thin, high, wind-aligned. Restrained on purpose.
    var cloud = 0.0;
    if (!hidden && uniforms.cloudAmount > 0.001 && dir.y > 0.0) {
        let planeY = 1.0 / max(0.06, dir.y);
        var cp = dir.xz * planeY * 0.5 + uniforms.windDir * uniforms.time * 0.004;
        let a = atan2(uniforms.windDir.x, uniforms.windDir.y);
        cp = rot2(a) * cp;
        cp.x *= 0.28;

        let n = fbmd(cp, 4, 2.13, 0.52).x;
        cloud = smoothstep(0.06, 0.34, n);
        cloud *= smoothstep(0.0, 0.22, dir.y) * (1.0 - smoothstep(0.55, 1.0, dir.y) * 0.45);
        // Thinner at night: the aurora wants a clear sky.
        cloud *= uniforms.cloudAmount * (1.0 - 0.6 * uniforms.night);

        let sunLit = pow(max(0.0, mu * 0.5 + 0.5), 3.0);
        let cloudCol = mix(vec3f(0.52, 0.60, 0.74), uniforms.sunColor * 1.35, sunLit * 0.75);
        col = mix(col, cloudCol * (0.55 + uniforms.sunIntensity * 0.06), cloud * 0.62 * (1.0 - uniforms.stormAmount));
        // A low, opaque ceiling in snowfall, including overhead. Broad density
        // variation rides over the climate LUT; the horizon still matches its
        // aerial-perspective endpoint, so no hard fog/sky seam can appear.
        let ceiling = smoothstep(0.0, 0.16, dir.y) * uniforms.stormAmount;
        col *= 1.0 - ceiling * (0.12 + 0.16 * smoothstep(-0.3, 0.4, n));
        cloud = mix(cloud, 1.0, uniforms.stormAmount);
    }

    // -------------------------------------------------------------- night
    // Behind the range and the moon's glare, in front of nothing: both the
    // aurora and the stars are emissive, so they add.
    if (!hidden && uniforms.night > 0.001 && dir.y > -0.02) {
        let nt = uniforms.night;
        var aur = vec3f(0.0);
        if (uniforms.aurora.x > 0.001) {
            let jit = fract(ign(fragmentInputs.position.xy) + uniforms.ditherOffset);
            aur = auroraMarch(dir, uniforms.aurora.w, jit, uniforms.aurora.y)
                * (uniforms.aurora.x * 4.0 * nt);
        }
        let aurLum = dot(aur, vec3f(0.2126, 0.7152, 0.0722));

        if (uniforms.aurora.z > 0.001) {
            var stars = starLayer(dir, 360.0, 0.11, pix, 0.0)
                      + starLayer(dir, 140.0, 0.05, pix, 41.0) * 1.6;
            // Lost toward the horizon in the long air path, washed out near
            // the moon, and dimmed (never hidden) behind bright curtains.
            stars *= smoothstep(-0.02, 0.25, dir.y);
            stars *= 1.0 - smoothstep(0.96, 0.999, mu) * 0.9;
            stars *= 1.0 - 0.5 * clamp(aurLum * 3.0, 0.0, 1.0);
            stars *= 1.0 - cloud;
            col += stars * (0.045 * uniforms.aurora.z * nt);
        }
        col += aur * (1.0 - cloud * 0.5) * (1.0 - uniforms.stormAmount);
    }

    fragmentOutputs.color = vec4f(col, 1.0);
}
