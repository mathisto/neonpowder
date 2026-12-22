// The snowboard's surface: a two-tone top sheet with a stripe, a dark base and
// lacquer specular, lit by the same sun radiance and SH sky the snow uses.

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>
#include<snowSpellLights>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vLocal: vec3f;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
uniform topColor: vec3f;
uniform stripeColor: vec3f;
// The neon rim around the board's outline (0 for props).
uniform edgeColor: vec3f;
uniform edgeGlow: f32;
// 1 for props (rails): one material all over, no top sheet or stripe.
uniform propMode: f32;
// Corduroy: an LED strip's emission, for rails at night. 0 everywhere else.
// The side faces carry the strip; the top glows less, so the rail reads as a
// lit line from up the hill without turning into a light saber.
uniform glow: f32;
uniform glowColor: vec3f;
uniform spellLightPos: array<vec4f, 8>;
uniform spellLightCol: array<vec4f, 8>;
uniform spellLightCount: f32;
#ifdef BOARD_GRAPHIC
// The player's earned board design, nose at the top of the picture.
uniform graphicOn: f32;
var graphicTexSampler: sampler;
var graphicTex: texture_2d<f32>;
#endif

// The board's half width at z (metres along it), as character/board.js
// builds it: sidecut from 0.27 m tips to a 0.245 m waist, elliptical tips past
// the contact point at 0.8 of the half length.
fn boardHalfWidth(z: f32) -> f32 {
    let a = min(abs(z) / 0.78, 1.0);
    let side = 0.245 + (0.27 - 0.245) * a * a;
    if (a <= 0.8) { return side * 0.5; }
    let t = (a - 0.8) / 0.2;
    return side * 0.5 * sqrt(max(0.0, 1.0 - t * t));
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let N = normalize(input.vNormal);
    let V = normalize(uniforms.cameraPos - input.vWorld);
    let L = uniforms.sunDir;

    // Local frame: x across, y up, z along the board (nose at +z).
    let lp = input.vLocal;
    let isTop = lp.y > 0.004;
    var albedo = vec3f(0.035, 0.037, 0.045);       // sintered base
    var rough = 0.55;
    if (uniforms.propMode > 0.5) {
        albedo = uniforms.topColor;
        rough = 0.3;
    } else if (isTop) {
        albedo = uniforms.topColor;
        // A chevron stripe down the middle, pointing at the nose.
        let chev = abs(lp.x) * 1.6 + lp.z;
        let band = fract(chev * 2.2);
        if (band < 0.32) { albedo = uniforms.stripeColor; }
        rough = 0.28;
    }
#ifdef BOARD_GRAPHIC
    let art = pow(textureSample(graphicTex, graphicTexSampler, vec2f(lp.x / 0.27 + 0.5, 0.5 - lp.z / 1.56)).rgb, vec3f(2.2));
    if (uniforms.graphicOn > 0.5) { albedo = art; rough = 0.28; }
#endif

    const INV_PI: f32 = 0.31830988618;
    let ndl = max(dot(N, L), 0.0);
    var col = albedo * INV_PI * uniforms.sunRadiance * wrapDiffuse(dot(N, L), 0.15);
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Lacquer: a plain Blinn lobe is enough at the size this is on screen.
    let H = normalize(L + V);
    let gloss = 2.0 / (rough * rough) - 2.0;
    let spec = pow(max(dot(N, H), 0.0), gloss) * (gloss + 8.0) / 25.13 * 0.04;
    col += uniforms.sunRadiance * spec * ndl;

    if (uniforms.spellLightCount > 0.5) {
        col += spellLightingSurface(
            input.vWorld, N, V, albedo, vec3f(0.04), rough, 0.2,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

#ifdef BOARD_GRAPHIC
    // Neon ink: the design gives off a little of its own light, so it reads at night.
    if (uniforms.graphicOn > 0.5) { col += art * 0.9; }
#endif

    if (uniforms.glow > 0.0) {
        let side = 1.0 - abs(N.y);
        col += uniforms.glowColor * uniforms.glow * (0.25 + 0.75 * side * side);
    }

    // Neon rim: the side wall, and a 2.5 cm band of the top sheet along the
    // outline, measured from the outline itself so it follows the tips.
    if (uniforms.edgeGlow > 0.0 && uniforms.propMode < 0.5) {
        let inset = boardHalfWidth(lp.z) - abs(lp.x);
        let wall = 1.0 - abs(N.y);
        let rim = select(0.0, 1.0 - smoothstep(0.014, 0.026, inset), isTop);
        var rimGlow = max(rim, wall * wall);
#ifdef BOARD_GRAPHIC
        // `wall` reads the world normal, so a flipped board would glow all over its face and hide the design.
        if (uniforms.graphicOn > 0.5) { rimGlow = 1.0 - smoothstep(0.012, 0.022, inset); }
#endif
        col += uniforms.edgeColor * uniforms.edgeGlow * rimGlow;
    }

    fragmentOutputs.color = vec4f(col, 1.0);
}
