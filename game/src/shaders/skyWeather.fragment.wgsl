// A cheap climate resolve of the clear-sky LUT. The costly atmosphere integral
// and its SH readback remain load/explicit sun-change work. Every material's
// aerial perspective/reflection samples this same resolved sky.
varying vUV: vec2f;
var clearSky: texture_2d<f32>;
var clearSkySampler: sampler;
uniform storm: f32;
uniform cloudRadiance: vec3f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let clear = textureSampleLevel(clearSky, clearSkySampler, input.vUV, 0.0).rgb;
    let ceiling = uniforms.cloudRadiance * mix(1.08, 0.88, smoothstep(0.0, 0.6, input.vUV.y));
    fragmentOutputs.color = vec4f(mix(clear, ceiling, uniforms.storm), 1.0);
}
