// Sky beams over the big jump: one camera-facing quad each, from the foot
// (a corner's y = 0) to the top (1), widening as it climbs.

attribute position: vec3f;
attribute normal: vec3f;   // half-width at the foot, at the top, height
attribute uv: vec2f;       // side -1..1, up 0..1

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;

varying vUV: vec2f;
varying vDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let foot = vertexInputs.position;
    let s = vertexInputs.normal;
    let to = foot.xz - uniforms.cameraPos.xz;
    let d = max(length(to), 0.01);
    let side = vec2f(to.y, -to.x) / d;
    let half = mix(s.x, s.y, vertexInputs.uv.y);
    let p = vec3f(
        foot.x + side.x * half * vertexInputs.uv.x,
        foot.y + s.z * vertexInputs.uv.y,
        foot.z + side.y * half * vertexInputs.uv.x);
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vDist = d;
    vertexOutputs.position = uniforms.viewProjection * vec4f(p, 1.0);
}
