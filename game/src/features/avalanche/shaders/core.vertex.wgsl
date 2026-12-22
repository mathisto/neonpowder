// The avalanche's solid core: a sheet a few meters inside the cloud, drawn only
// into the shadow cascades (AV_SHADOW) and the depth prepass, never on screen.
// `position` is (along the front -1..1, along the profile 0..1, 0).

attribute position: vec3f;

uniform avFront: vec4f;
uniform avArms: vec4f;
uniform avRoll: vec4f;
uniform avWorld: vec3f;
var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;
var noiseTex: texture_3d<f32>;
var noiseTexSampler: sampler;

#ifdef AV_SHADOW
uniform lightViewProjection: mat4x4f;
#else
uniform viewProjection: mat4x4f;
varying vViewZ: f32;
#endif

#include<avalancheShape>

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let u = vertexInputs.position.x;
    let v = vertexInputs.position.y;
    let x = uniforms.avFront.x + u * (0.55 + 0.45 * abs(u)) * (uniforms.avFront.w + 40.0);
    let bulk = avBulk(x);
    let nose = min(AV_NOSE, 6.0 + bulk * 0.6);
    var s: f32;
    var h: f32;
    var n: vec2f; // outward, (toward the toe, up)
    if (v < 0.55) {
        let a = v / 0.55 * 1.5707963;
        s = nose * (1.0 - cos(a));
        h = bulk * sin(a);
        n = normalize(vec2f(cos(a) * bulk, sin(a) * nose + 0.001));
    } else {
        let w = (v - 0.55) / 0.45;
        s = nose + w * (uniforms.avArms.z + uniforms.avArms.w - nose);
        h = bulk * (1.0 - 0.75 * smoothstep(uniforms.avArms.z * 0.6, uniforms.avArms.z + uniforms.avArms.w, s));
        n = vec2f(0.0, 1.0);
    }
    let toe = uniforms.avFront.y + avOffset(x).x;
    let z0 = toe - s;
    let big = textureSampleLevel(noiseTex, noiseTexSampler, avChurn(vec3f(x, 0.0, z0), s, h) / 64.0, 0.0);
    let amp = avAmp(bulk);
    let swell = amp * (9.0 * (big.r - 0.5) + 4.0 * (big.g - 0.5)) - min(4.5, bulk * 0.35);
    s -= n.x * swell;
    h += n.y * swell;
    let z = toe - s;
    var w = vec3f(x, avGround(vec2f(x, z)) + max(h, -1.0), z);
    if (uniforms.avRoll.y < 0.5 || bulk < 2.0) { w.y -= 1.0e4; }

#ifdef AV_SHADOW
    var c = uniforms.lightViewProjection * vec4f(w, 1.0);
    // Taller than the light volume was fitted for: flatten onto its near plane.
    c.z = max(c.z, 0.0);
    vertexOutputs.position = c;
#else
    let c = uniforms.viewProjection * vec4f(w, 1.0);
    vertexOutputs.vViewZ = c.w;
    vertexOutputs.position = c;
#endif
}
