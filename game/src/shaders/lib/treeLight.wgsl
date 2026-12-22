// -----------------------------------------------------------------------------
// treeLight — the light on a conifer, near or far.
//
// The same sun radiance, SH sky, cascaded shadow maps, floodlight pool and
// aerial perspective as the snow and the rider. Needles are dark and let light
// through; snow is the ground's snow, down to the glints. A crown shades as a
// volume: normals lean away from the trunk, and occlusion comes with the model.
//
// Include after <snowNoise>, <snowShading>, <snowSpellLights>, <snowAtmosphere>.
// -----------------------------------------------------------------------------

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;

uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform glintIntensity: f32;
uniform glintGrazing: f32;

uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;

struct TreeSurface {
    world: vec3f,
    N: vec3f,
    /// Away from the trunk, level.
    out: vec3f,
    albedo: vec3f,
    snow: f32,
    ao: f32,
    /// How much sun comes through from behind, 0..1.
    thin: f32,
    emissive: vec3f,
};

fn treeTap(tex: texture_2d<f32>, samp: sampler, m: mat4x4f, params: vec4f, world: vec3f, rot: mat2x2f, taps: i32, soft: f32) -> f32 {
    let ndc = (m * vec4f(world, 1.0)).xyz;
    if (any(abs(ndc.xy) > vec2f(0.995)) || ndc.z < 0.0 || ndc.z > 1.0) { return 1.0; }
    let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 + ndc.y * 0.5);
    let r = max(soft / params.y, 0.0007);
    let z = ndc.z - 0.05 / params.x;
    var lit = 0.0;
    for (var i = 0; i < taps; i++) {
        lit += select(1.0, 0.0, textureSampleLevel(tex, samp, uv + rot * POISSON[i] * r, 0.0).r < z);
    }
    return lit / f32(taps);
}

/// The sun on a branch. A crown is a sieve of small casters, so there is no
/// penumbra worth estimating: a few turned taps in a soft disc, from a point
/// lifted a little toward the sun, for a fifth of what the ground's filter costs.
fn treeSun(world: vec3f, dist: f32, turn: f32, lift: f32) -> f32 {
    let sp = uniforms.cascadeSplits;
    if (dist >= sp.z) { return 1.0; }
    let cs = cos(turn);
    let sn = sin(turn);
    let rot = mat2x2f(cs, -sn, sn, cs);
    let p = world + uniforms.sunDir * lift;
    // The dither moves the seam between cascades, so there is no line.
    let d = dist * (1.0 + 0.10 * turn / 6.283);
    if (d < sp.x) {
        return treeTap(cascade0, cascade0Sampler, uniforms.cascadeMatrices[0], uniforms.cascadeParams[0], p, rot, 7, 0.09);
    }
    if (d < sp.y) {
        return treeTap(cascade1, cascade1Sampler, uniforms.cascadeMatrices[1], uniforms.cascadeParams[1], p, rot, 5, 0.22);
    }
    let s = treeTap(cascade2, cascade2Sampler, uniforms.cascadeMatrices[2], uniforms.cascadeParams[2], p, rot, 4, 0.5);
    return mix(s, 1.0, smoothstep(sp.z * 0.8, sp.z, dist));
}

/// Needles by tint: blue spruce to yellow fir, lighter at the tips.
fn treeNeedles(tint: f32, tone: f32) -> vec3f {
    var c = mix(vec3f(0.040, 0.088, 0.058), vec3f(0.034, 0.082, 0.086), clamp(tint, 0.0, 1.0));
    c = mix(c, vec3f(0.068, 0.098, 0.042), clamp(-tint, 0.0, 1.0));
    return c * (0.40 + 1.6 * tone);
}

const TREE_SNOW: vec3f = vec3f(0.855, 0.885, 0.945);

fn treeLit(q: TreeSurface, dist: f32, frag: vec2f, frame: f32, lift: f32, footprint: f32) -> vec3f {
    let V = normalize(uniforms.cameraPos - q.world);
    let L = uniforms.sunDir;
    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;
    let N = q.N;
    let NdotL = dot(N, L);
    let shadow = treeSun(q.world, dist, ign(frag + 5.588238 * frame) * 6.28318530718, lift);

    // Direct light, wrapped: snow scatters, and needles hide their own shadows.
    let wrap = mix(0.45, 0.6, q.snow);
    var color = q.albedo * INV_PI * sun * wrapDiffuse(NdotL, wrap) * shadow * mix(q.ao, 1.0, 0.45);

    // The sun behind the tree: warm green through the needles, white through the
    // rims of the snow.
    let back = pow(clamp(dot(V, -normalize(L + N * 0.35)), 0.0, 1.0), 3.0);
    let glow = mix(q.albedo * vec3f(2.6, 2.4, 1.2), vec3f(0.30, 0.31, 0.33), q.snow);
    color += sun * glow * back * q.thin * 0.42 * mix(0.25, 1.0, shadow);

    // Sky, and the snowfield's light from below, which is what keeps the
    // undersides from going to black.
    var irr = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let down = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irr += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 0.55 * down;
    color += q.albedo * INV_PI * irr * q.ao;

    if (q.snow > 0.3 && footprint < 0.2) {
        // The ground's own glints, on a slanted plane so a steep bough has them too.
        let g = snowGlints(q.world.xz + q.world.y * vec2f(0.71, 0.53), N, V, L, footprint, uniforms.glintIntensity, uniforms.glintGrazing);
        color += sun * g * shadow * 0.55 * q.snow;
    }

    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(
            q.world, N, V, q.albedo, vec3f(0.02), 0.8, wrap,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        ) * mix(q.ao, 1.0, 0.4);
    }
    color += q.emissive;
    return applyAerial(
        color, uniforms.cameraPos, q.world, -V, L, skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart, uniforms.aerialStrength
    );
}

/// Colored light the string lights spill on a decorated tree at night, in patches.
fn treeSpill(world: vec3f, seed: f32) -> vec3f {
    let h = noise2(world.xz * 0.9 + vec2f(world.y * 1.3, seed)) * 0.5 + 0.5;
    var c = mix(vec3f(1.0, 0.1, 0.05), vec3f(0.1, 0.9, 0.2), smoothstep(0.3, 0.5, h));
    c = mix(c, vec3f(1.0, 0.5, 0.1), smoothstep(0.5, 0.7, h));
    return mix(c, vec3f(0.15, 0.3, 1.0), smoothstep(0.75, 0.9, h));
}
