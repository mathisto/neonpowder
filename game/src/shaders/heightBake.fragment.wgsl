// Bakes the macro landform (broad dunes + medium drifts + rock outcrops) into a
// single-channel float texture covering the whole playable field.
//
// Baked rather than evaluated live for one reason: the CPU needs the same
// heights for character grounding, footfall placement and spell hit points, and
// reading back a GPU bake is the only way to guarantee the two never disagree.
// Re-implementing the noise in JS would drift the moment f32 and f64 rounding
// diverged, and the character would float or sink by centimetres.

#include<snowNoise>
#include<snowTerrain>

varying vUV: vec2f;

uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform windAngle: f32;
uniform heightAmp: f32;

const SLOPE_GRADE: f32 = SLOPE_GRADE_VALUE;

// Kickers and rail feed ramps, generated from src/terrain/park.js.
PARK_WGSL_SOURCE

// Groomed runs and snow-gun whales, generated from src/terrain/groom.js.
GROOM_WGSL_SOURCE
WHALE_WGSL_SOURCE

// The ground of the big jump, the pond and the tunnel whale, from src/world/reserve.js.
LANDMARK_WGSL_SOURCE

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let p = uniforms.worldOrigin + input.vUV * uniforms.worldSize;

    var h = terrainMacro(p, uniforms.windAngle, uniforms.heightAmp);

    // Rock displaces snow upward; snow then re-accumulates on the flatter faces,
    // which the snow material resolves from the mask in the aux bake.
    // A groomed run has no rock showing: the cats bury it.
    let groom = groomField(p);
    let groomed = 1.0 - smoothstep(-2.0, 1.5, groom.x);
    let rock = rockField(p, uniforms.windAngle) * (1.0 - groomed);
    // Accumulation is relief in the same bake that grounds the board. Cats
    // clear the center, then the lee shoulder rises over several board lengths.
    // Pipe grading and landmark cuts below remove the accumulation there.
    let powder = powderDepth(p);
    let loose = smoothstep(0.0, 8.5, groom.x);
    let drift = powder * powder * loose;
    h += rock.x + (1.32 * drift - 0.09 * loose) * clamp(uniforms.heightAmp * 2.5, 0.0, 1.0);

    // The endless downhill. A constant grade toward +Z, in absolute world
    // coordinates, so a re-bake centred anywhere joins the last one exactly.
    h -= SLOPE_GRADE * p.y;

    // Halfpipes: flatten the landform under each pipe and its decks toward a
    // smooth line down its center (a B-spline through the landform sampled
    // every 30 m), so dunes never tilt the floor and rocks never poke through.
    // This stays in the CPU mirror; only the sharp profile below is exact.
    var rockMask = rock.y;
    let fl = pipeFlatten(p);
    if (fl.x > 0.0) {
        let s = p.y / 30.0;
        let i = floor(s);
        let f = s - i;
        let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
        let w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
        let w2 = (1.0 + 3.0 * f + 3.0 * f * f - 3.0 * f * f * f) / 6.0;
        let w3 = f * f * f / 6.0;
        var refH = 0.0;
        for (var m = 0; m < 4; m++) {
            let zk = (i - 1.0 + f32(m)) * 30.0;
            let hk = terrainMacro(vec2f(fl.y, zk), uniforms.windAngle, uniforms.heightAmp) - SLOPE_GRADE * zk;
            var wm = w0;
            if (m == 1) { wm = w1; } else if (m == 2) { wm = w2; } else if (m == 3) { wm = w3; }
            refH += hk * wm;
        }
        h = mix(h, refH, fl.x);
        rockMask *= 1.0 - fl.x;
    }

    // A landmark's own ground, shaped in place of the landform.
    let mark = landmarkGround(p, uniforms.windAngle, uniforms.heightAmp);
    h = mix(h, mark.y, mark.x);
    rockMask *= 1.0 - mark.x;

    // Park features sit on the slope. The CPU subtracts these from its readback
    // and adds them back exactly (see Heightfield.heightAt), so physics sees
    // the sharp lip and the GPU's filtered copy is only for looks.
    h += parkHeight(p);

    // The windrow the blade leaves just outside a run's edge, and the whales.
    // Both stay in the CPU mirror as terrain, so the board rides them.
    // Break the continuous blade ridge into low worn sections and loaded banks.
    h += groomWindrow(groom.x) * mix(0.30, 1.46, powder);
    let whale = whaleField(p);
    h += whale.x + whale.y * 0.07 * noise2(p * 0.8);

    // Store the refrozen skin in the unused negative half of the rock
    // channel. Snow and exposed rock are mutually exclusive.
    let crust = smoothstep(0.54, 0.86, powder) * (1.0 - fl.x) * (1.0 - mark.x);
    fragmentOutputs.color = vec4f(h, select(-crust, rockMask, rockMask > 0.0), 0.0, 1.0);
}
