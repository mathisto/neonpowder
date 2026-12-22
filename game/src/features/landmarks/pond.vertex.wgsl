// The pond and its ice. Water vertices sit still; a floe's follow its pose.

attribute position: vec3f;
attribute normal: vec3f;
attribute color: vec4f;     // floe color, and 1 + the floe's index (0: water)

uniform viewProjection: mat4x4f;
uniform floeA: array<vec4f, 12>;   // x, z, dip, 0
uniform floeB: array<vec4f, 12>;   // tilt x, tilt z

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vColor: vec4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var p = vertexInputs.position;
    var n = vertexInputs.normal;
    if (vertexInputs.color.a > 0.5) {
        let i = i32(vertexInputs.color.a - 0.5);
        let a = uniforms.floeA[i];
        let b = uniforms.floeB[i];
        let d = p.xz - a.xy;
        p.y += a.z + d.x * b.x + d.y * b.y;
        n = normalize(n + vec3f(-b.x, 0.0, -b.y) * n.y);
    }
    vertexOutputs.vWorld = p;
    vertexOutputs.vNormal = n;
    vertexOutputs.vColor = vertexInputs.color;
    vertexOutputs.position = uniforms.viewProjection * vec4f(p, 1.0);
}
