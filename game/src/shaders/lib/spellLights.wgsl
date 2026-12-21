// -----------------------------------------------------------------------------
// snowSpellLights — the light a spell puts into the snow.
//
// A small pool of tight-radius dynamic lights with one behaviour an ordinary
// point light does not give you: a spell lights the snow *from inside* the drift
// it is touching. That is not a diffuse term with a falloff on it — it is the
// same transmission lobe the sun drives, fed by a light that is two metres away
// instead of 150 million kilometres.
//
// So every light here runs the identical `snowSubsurface` the sun runs. Stand a
// glowing ribbon of water on a berm and the near face goes bright while the
// *far* side of the crest glows through, because the light entered the snow and
// came back out. Dropping that
// term and keeping only the diffuse is the difference between a spell that lights
// the snow and a spell that has a decal of light under it.
//
// Contract — a material including this must declare:
//
//   uniform spellLightPos: array<vec4f, 8>    (xyz world, w radius in metres)
//   uniform spellLightCol: array<vec4f, 8>    (rgb colour, w intensity)
//   uniform spellLightCount: f32
//
// and must include <snowShading> first, for `wrapDiffuse` and `snowSubsurface`.
//
// Eight lights. SNOWFLOW had four for its spells; Corduroy's night riding
// feeds the nearest eight floodlights through the same pool. The `count` gate
// still skips the loop outright on every daytime frame.
// -----------------------------------------------------------------------------

const SPELL_LIGHT_MAX: i32 = 8;

/// Corduroy: a light with negative intensity is a floodlight. Every floodlight
/// is the same warm-white lamp, so its color slot carries its aim instead: rgb
/// is the beam direction, and its length picks the cone. Length 1 is a pylon
/// lamp aimed straight down, fading out between about 44 and 66 degrees off
/// its axis; length 2 is a ramp spotlight, fading between about 22 and 39
/// degrees. No extra uniforms: the sign marks it, and `abs` restores the
/// intensity. FLOOD_LAMP must match LAMP in world/night.js.
const FLOOD_LAMP: vec3f = vec3f(1.0, 0.89, 0.76);

fn spellRadiance(c: vec4f, L: vec3f) -> vec3f {
    if (c.w >= 0.0) { return c.rgb * c.w; }
    let len = max(length(c.rgb), 1e-4);
    let tight = clamp(len - 1.0, 0.0, 1.0);
    let cosA = dot(L, -c.rgb / len);
    let cone = smoothstep(mix(0.40, 0.78, tight), mix(0.72, 0.93, tight), cosA);
    return FLOOD_LAMP * (-c.w) * cone;
}

/// Windowed inverse square.
///
/// Pure 1/d² never reaches zero, so a light with any reach at all keeps writing
/// a faint wash across the entire clipmap — which reads as the fog density
/// changing whenever a spell is cast. The window forces it to exactly zero at
/// `radius`, and the fourth power keeps the falloff physical everywhere except
/// the last fifth of the way out.
///
/// The 0.25 in the denominator is a soft core: without it the term runs away at
/// the light's own position, and every spell that puts its emitter on the snow —
/// which is most of them — burns a clipped white disc into the ground.
fn spellAttenuation(dist2: f32, radius: f32) -> f32 {
    let t2 = dist2 / max(radius * radius, 1e-4);
    if (t2 >= 1.0) { return 0.0; }
    let win = 1.0 - t2 * t2;
    return win * win / (dist2 + 0.25);
}

/// Snow's full response to the spell lights: wrapped diffuse plus transmission.
///
/// `thickness` and `sssRadius` are the same numbers the sun's term uses, so a
/// compressed trench answers a spell exactly as it answers the sun — tighter,
/// darker, less scattering — without any of that being restated here.
fn spellLighting(
    world: vec3f,
    N: vec3f,
    V: vec3f,
    albedo: vec3f,
    thickness: f32,
    sssStrength: f32,
    sssRadius: f32,
    lightPos: array<vec4f, 8>,
    lightCol: array<vec4f, 8>,
    count: f32
) -> vec3f {
    var acc = vec3f(0.0);
    let n = i32(count);

    for (var i = 0; i < SPELL_LIGHT_MAX; i++) {
        if (i >= n) { break; }

        let p = lightPos[i];
        let d = p.xyz - world;
        let dist2 = dot(d, d);
        let att = spellAttenuation(dist2, p.w);
        if (att <= 0.0) { continue; }

        let L = d * inverseSqrt(max(dist2, 1e-8));
        let radiance = spellRadiance(lightCol[i], L) * att;

        acc += albedo * (1.0 / PI) * wrapDiffuse(dot(N, L), 0.66) * radiance;
        acc += snowSubsurface(N, L, V, radiance, thickness, sssStrength, sssRadius) * albedo;
    }

    return acc;
}

/// The same lights, for a surface that is not snow — fabric, fur, water, ice.
///
/// Diffuse plus a GGX lobe, with a wrap term that the caller sizes: wool wraps a
/// long way, wet ice barely at all. No transmission, because the materials that
/// want it (the robe's thin under-layer, the water body itself) already have
/// their own and would double-count.
fn spellLightingSurface(
    world: vec3f,
    N: vec3f,
    V: vec3f,
    albedo: vec3f,
    f0: vec3f,
    roughness: f32,
    wrap: f32,
    lightPos: array<vec4f, 8>,
    lightCol: array<vec4f, 8>,
    count: f32
) -> vec3f {
    var acc = vec3f(0.0);
    let n = i32(count);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);

    for (var i = 0; i < SPELL_LIGHT_MAX; i++) {
        if (i >= n) { break; }

        let p = lightPos[i];
        let d = p.xyz - world;
        let dist2 = dot(d, d);
        let att = spellAttenuation(dist2, p.w);
        if (att <= 0.0) { continue; }

        let L = d * inverseSqrt(max(dist2, 1e-8));
        let radiance = spellRadiance(lightCol[i], L) * att;

        acc += albedo * (1.0 / PI) * wrapDiffuse(dot(N, L), wrap) * radiance;

        let NdotL = dot(N, L);
        if (NdotL > 0.0) {
            let H = normalize(V + L);
            let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), roughness);
            let Vis = visSmithGGXCorrelated(NdotV, NdotL, roughness);
            let F = fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), f0);
            acc += radiance * D * Vis * F * NdotL;
        }
    }

    return acc;
}

/// Lights on airborne snow: a billboarded grain has no thickness worth
/// modelling, so this is a single wide-wrap term. Cheap, because the spray is
/// the one system here that can have three thousand alpha-blended instances of
/// itself in flight.
fn spellLightingParticle(
    world: vec3f,
    N: vec3f,
    albedo: vec3f,
    lightPos: array<vec4f, 8>,
    lightCol: array<vec4f, 8>,
    count: f32
) -> vec3f {
    var acc = vec3f(0.0);
    let n = i32(count);

    for (var i = 0; i < SPELL_LIGHT_MAX; i++) {
        if (i >= n) { break; }

        let p = lightPos[i];
        let d = p.xyz - world;
        let dist2 = dot(d, d);
        let att = spellAttenuation(dist2, p.w);
        if (att <= 0.0) { continue; }

        let L = d * inverseSqrt(max(dist2, 1e-8));
        acc += albedo * (1.0 / PI) * wrapDiffuse(dot(N, L), 0.8)
             * spellRadiance(lightCol[i], L) * att;
    }

    return acc;
}
