// Floodlight beams and lamp glows, one additive mesh.
//
// uv.x is the kind: 0 for a beam-cone vertex (already in world space, with its
// outward normal), 1 for a glow sprite corner (position is the lamp, normal.xy
// the corner offset in metres, normal.z the sprite's half-size).

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;

uniform viewProjection: mat4x4f;
uniform camRight: vec3f;
uniform camUp: vec3f;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vKind: f32;
varying vT: f32;
varying vCorner: vec2f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var w = vertexInputs.position;
    vertexOutputs.vCorner = vec2f(0.0);
    if (vertexInputs.uv.x > 0.5) {
        let n = vertexInputs.normal;
        w = w + uniforms.camRight * n.x + uniforms.camUp * n.y;
        vertexOutputs.vCorner = n.xy / max(n.z, 1e-4);
    }
    vertexOutputs.vWorld = w;
    vertexOutputs.vNormal = vertexInputs.normal;
    vertexOutputs.vKind = vertexInputs.uv.x;
    vertexOutputs.vT = vertexInputs.uv.y;
    vertexOutputs.position = uniforms.viewProjection * vec4f(w, 1.0);
}
