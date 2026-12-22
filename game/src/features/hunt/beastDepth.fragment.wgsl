// The Drifthound in the shadow maps and the depth prepass: hair is cut out by
// its picture. Writes what `terrainDepth` and `prepassMoving` write.

varying vUV: vec2f;
varying vSurf: vec4f;
varying vViewZ: f32;

var furTex: texture_2d<f32>;
var furTexSampler: sampler;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let a = textureSample(furTex, furTexSampler, input.vUV).r;
    if (abs(input.vSurf.z - 0.25) < 0.1 && a < 0.4) { discard; }
#ifdef SHADOW_MAP
    fragmentOutputs.color = vec4f(input.position.z, 0.0, 0.0, 1.0);
#else
    fragmentOutputs.color = vec4f(input.vViewZ, 0.0, 1.0, 1.0);
#endif
}
