varying vUV: vec2f;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform windAngle: f32;
uniform heightAmp: f32;
var valley: texture_2d<f32>;
var valleySampler: sampler;
var rolls: texture_2d<f32>;
var rollsSampler: sampler;

MILL_DRIFT_SOURCE

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let p = uniforms.worldOrigin + input.vUV * uniforms.worldSize;
    let uv = ((p + vec2f(512.,380.)) * 0.5 + 0.5) / vec2f(512.,2048.);
    let h = textureSample(valley, valleySampler, uv).r;
    let detail = textureSample(rolls, rollsSampler, (p + vec2f(96.,0.)) / vec2f(192.,3100.)).r;
    // Read the grade of the same valley grid used by collision. The
    // takeoff texture is separate, so prepared kickers cannot turn to rock.
    let east = textureSample(valley, valleySampler, uv, vec2i(1,0)).r;
    let south = textureSample(valley, valleySampler, uv, vec2i(0,1)).r;
    let grade = length(vec2f(east-h,south-h))*0.5;
    let face = smoothstep(0.84,1.56,grade);
    let rock = max(face, smoothstep(170.,340.,abs(p.x)) * 0.72);
    let crust = smoothstep(0.54, 0.86, powderDepth(p));
    fragmentOutputs.color = vec4f(h + detail, select(-crust, rock, rock > 0.), 0., 1.);
}
