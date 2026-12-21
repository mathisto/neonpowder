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

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let p = uniforms.worldOrigin + input.vUV * uniforms.worldSize;

    var h = terrainMacro(p, uniforms.windAngle, uniforms.heightAmp);

    // Rock displaces snow upward; snow then re-accumulates on the flatter faces,
    // which the snow material resolves from the mask in the aux bake.
    let rock = rockField(p, uniforms.windAngle);
    h += rock.x;

    // The endless downhill. A constant grade toward +Z, in absolute world
    // coordinates, so a re-bake centred anywhere joins the last one exactly.
    h -= SLOPE_GRADE * p.y;

    // Park features sit on the slope. The CPU subtracts these from its readback
    // and adds them back exactly (see Heightfield.heightAt), so physics sees
    // the sharp lip and the GPU's filtered copy is only for looks.
    h += parkHeight(p);

    fragmentOutputs.color = vec4f(h, rock.y, 0.0, 1.0);
}
