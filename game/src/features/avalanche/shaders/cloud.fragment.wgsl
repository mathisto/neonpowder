// -----------------------------------------------------------------------------
// The avalanche's cloud: a ray march through a wall of tumbling snow.
//
// The shape is a smooth nose and top (shape.wgsl) pushed in and out by tiling
// cauliflower noise that rolls up the face. Far from it a ray takes long steps
// on the distance to the smooth shape; within reach of the bumps it takes short
// ones and gathers density. Snow this thick goes opaque within a few meters, so
// each pixel is lit once, at the depth its light comes from: sun with the
// cloud's own mass in the way, sky in the crevices, the glow of light coming
// through thin edges, and the floodlights at night.
//
// It ends at whatever the depth prepass holds: a tree, the ground, or the
// avalanche's own core, which is marked with a zero alpha and is always solid.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vRay: vec3f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var depthTex: texture_2d<f32>;
var depthTexSampler: sampler;
var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;
var noiseTex: texture_3d<f32>;
var noiseTexSampler: sampler;

uniform avFront: vec4f;
uniform avArms: vec4f;
uniform avRoll: vec4f;   // (churn time, core drawn, clear radius round the camera m, opacity)
uniform avWorld: vec3f;
uniform avFrame: f32;
uniform avNight: f32;       // 0 day, 1 night
uniform avLamps: vec3f;     // light off the towers it has swallowed, at its foot
uniform avCamFwd: vec3f;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

#include<avalancheShape>

const STEPS: i32 = 54;
const FAR: f32 = 620.0;

/// The bumps, m: what is taken off the distance to the smooth shape.
/// `fine` fades the smallest ones out where a pixel covers more than they do.
fn bumps(p: vec3f, a: AvPoint, fine: f32) -> f32 {
    let q = avChurn(p, a.h);
    let big = textureSampleLevel(noiseTex, noiseTexSampler, q / 64.0, 0.0);
    var v = 9.0 * (big.r - 0.5) + 4.0 * (big.g - 0.5) + 1.8 * (big.b - 0.5);
    if (fine > 0.01) {
        let sml = textureSampleLevel(noiseTex, noiseTexSampler, q.zxy / 15.0 + 0.37, 0.0);
        v += fine * (2.3 * (sml.r - 0.5) + 1.5 * (sml.g - 0.5) + 0.9 * (sml.b - 0.5));
    }
    return v * avAmp(a.top);
}

struct Hit {
    pos: vec3f,
    alpha: f32,
    t: f32,
    ground: f32,
};

fn march(ro: vec3f, rd: vec3f, tEnd: f32, solid: bool, jitter: f32) -> Hit {
    var t = 0.15 + jitter * 0.5;
    var a = 0.0;
    var wt = 0.0;
    var g = ro.y;
    let maxTop = uniforms.avFront.z * 1.05 + 9.0;
    let clear = uniforms.avRoll.z;
    for (var i = 0; i < STEPS; i++) {
        if (t >= tEnd || a > 0.985) { break; }
        let p = ro + rd * t;
        g = avGround(p.xz);
        let m = avShape(p, g);
        // Over the top and still climbing: nothing up there.
        if (m.h > maxTop && rd.y > -0.2) { break; }
        let amp = avAmp(m.top);
        let reach = 8.0 * amp + 1.0;
        if (m.d > reach) {
            t += max((m.d - reach) * 0.9, 0.7 + t * 0.012) * (0.85 + 0.3 * jitter);
            continue;
        }
        let d = m.d - bumps(p, m, 1.0 - smoothstep(60.0, 150.0, t));
        // A crisp face; torn and thin along the top and the back.
        let loose = clamp(smoothstep(12.0, 75.0, m.s) + 0.5 * smoothstep(0.6, 1.1, m.h / m.top), 0.0, 1.0);
        let edge = mix(0.7, 7.0, loose) * (0.35 + 0.65 * amp);
        if (d > 0.0) {
            t += max(d * 0.55, 0.35 + t * 0.006);
            continue;
        }
        var sigma = mix(1.5, 0.16, loose) * clamp(-d / edge, 0.0, 1.0);
        sigma *= smoothstep(clear * 0.35, clear * 1.6 + 0.01, t);
        let dt = min(0.45 + t * 0.008 + 0.9 * loose, max(tEnd - t, 0.05));
        let k = (1.0 - a) * (1.0 - exp(-sigma * dt));
        a += k;
        wt += k * (t + dt * 0.4);
        t += dt;
    }
    if (solid && t >= tEnd) {
        wt += (1.0 - a) * tEnd;
        a = 1.0;
    }
    let tm = select(tEnd, wt / max(a, 1e-4), a > 1e-4);
    return Hit(ro + rd * tm, a, tm, g);
}

/// Distance at a point near a known one: the ground is taken as the hill's own
/// plane from there, which saves a fetch a tap.
fn near(p: vec3f, p0: vec3f, g0: f32, fine: f32) -> f32 {
    let m = avShape(p, g0 - 0.27 * (p.z - p0.z));
    return m.d - bumps(p, m, fine);
}

fn cloud(ray: vec3f, frag: vec2f) -> vec4f {
    let len = length(ray);
    let rd = ray / len;
    let ro = uniforms.cameraPos;
    let pre = textureLoad(depthTex, vec2i(frag), 0);
    let tEnd = min(pre.r * len, FAR);
    let jitter = fract(ign(frag + 5.588238 * uniforms.avFrame));
    let hit = march(ro, rd, tEnd, pre.a < 0.5 && pre.r < 9000.0, jitter);
    if (hit.alpha < 0.004) { return vec4f(0.0); }

    let p = hit.pos;
    let g = avGround(p.xz);
    let fine = 1.0 - smoothstep(60.0, 150.0, hit.t);
    let m = avShape(p, g);
    let b = bumps(p, m, fine);
    let d0 = m.d - b;
    let e = 0.28 + hit.t * 0.005;
    var N = vec3f(
        near(p + vec3f(e, 0.0, 0.0), p, g, fine) - d0,
        near(p + vec3f(0.0, e, 0.0), p, g, fine) - d0,
        near(p + vec3f(0.0, 0.0, e), p, g, fine) - d0
    );
    N = normalize(N + vec3f(0.0, 1e-4, 0.0));

    let L = uniforms.sunDir;
    let V = -rd;
    // The cloud in its own light: two short taps for the bumps, one long one for
    // the mass of it.
    let o1 = max(0.0, -near(p + L * 3.0, p, g, 0.0));
    let o2 = max(0.0, -near(p + L * 9.0, p, g, 0.0));
    let far = p + L * 30.0;
    let o3 = max(0.0, -avShape(far, g - 0.27 * (far.z - p.z)).d);
    let depth = o1 * 0.55 + o2 * 0.22 + o3 * 0.16;
    let lit = exp(-depth);

    // Crevices between the bumps, and the dark at the foot of the wall.
    let amp = avAmp(m.top);
    let hollow = smoothstep(-3.4, 3.2, b / amp);
    let foot = clamp(m.h / (0.35 * m.top + 1.0), 0.0, 1.0);
    let open = mix(0.30, 1.0, hollow) * mix(0.55, 1.0, foot);

    const INV_PI: f32 = 0.31830988618;
    let sun = uniforms.sunRadiance;
    let albedo = vec3f(0.91, 0.94, 0.99);
    var col = albedo * INV_PI * sun * wrapDiffuse(dot(N, L), 0.55) * lit;
    // Light coming through: strong where the snow toward the sun is thin.
    let mu = dot(rd, L);
    let thin = exp(-depth * 0.45) * (1.0 - 0.5 * hit.alpha);
    col += sun * albedo * (phaseMie(mu, 0.55) * 0.5 + 0.018) * thin;
    // Snow this white passes light on many times over: the shaded face still glows,
    // most of all toward the top, where the sun is just behind it.
    col += albedo * sun * vec3f(0.95, 1.0, 1.08) * mix(0.036, 0.080, clamp(m.h / m.top, 0.0, 1.0)) * open * open * (1.0 + 1.6 * uniforms.avNight);
    col += uniforms.avLamps * exp(-max(m.h, 0.0) / (0.28 * m.top + 1.0)) * mix(0.25, 1.0, hollow)
        * (0.55 + 0.45 * sin(p.x * 0.061) * sin(p.x * 0.023 + 1.0));
    // Sky, and a little light off the snowfield in front.
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * open;
    col += albedo * sun * 0.012 * (1.0 - foot * 0.6) * open;

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingParticle(
            p, N, albedo, uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        ) * mix(1.0, 3.2, hollow);
    }
    col = applyAerial(
        col, ro, p, rd, L, skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength
    );
    return vec4f(col, hit.alpha * uniforms.avRoll.w);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let c = cloud(input.vRay, input.position.xy);
    if (c.a < 0.004) { discard; }
    fragmentOutputs.color = c;
}
