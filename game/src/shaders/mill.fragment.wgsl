varying vUV: vec2f;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform windAngle: f32;
uniform heightAmp: f32;
var valley: texture_2d<f32>;
var valleySampler: sampler;
var rolls: texture_2d<f32>;
var rollsSampler: sampler;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let p = uniforms.worldOrigin + input.vUV * uniforms.worldSize;
    let uv = ((p + vec2f(512.,380.)) * 0.5 + 0.5) / vec2f(512.,2048.);
    let h = textureSample(valley, valleySampler, uv).r;
    let detail = textureSample(rolls, rollsSampler, (p + vec2f(96.,0.)) / vec2f(192.,3100.)).r;
    let rock = smoothstep(170.,340.,abs(p.x)) * 0.72;
    fragmentOutputs.color = vec4f(h + detail, rock, 0., 1.);
}
