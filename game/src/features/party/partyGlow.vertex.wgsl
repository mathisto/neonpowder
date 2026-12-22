// Party marks: the beam over whoever is it, rings on the snow, the ball's halo
// and the burst's flash. One mesh of quads; each quad reads its place, shape
// and color from the arrays, and collapses when its strength is zero.
//
// position.xy is the corner, -1..1, and position.z the quad's index.

attribute position: vec3f;

uniform viewProjection: mat4x4f;
uniform camRight: vec3f;
uniform camUp: vec3f;
uniform itemPos: array<vec4f, 8>;    // xyz, kind
uniform itemShape: array<vec4f, 8>;  // width, height, time, strength
uniform itemColor: array<vec4f, 8>;  // rgb, cover
uniform itemUp: array<vec4f, 8>;     // the snow's normal

varying vCorner: vec2f;
varying vKind: f32;
varying vTime: f32;
varying vPaint: vec4f;
varying vPower: f32;
varying vWorld: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let i = i32(vertexInputs.position.z + 0.5);
    let q = vertexInputs.position.xy;
    let at = uniforms.itemPos[i];
    let shape = uniforms.itemShape[i];
    var w = at.xyz;
    if (at.w < 0.5) {
        // Beam: upright, turned to face the camera about its own axis.
        let side = normalize(vec3f(uniforms.camRight.x, 0.0, uniforms.camRight.z));
        w += side * q.x * shape.x + vec3f(0.0, (q.y * 0.5 + 0.5) * shape.y, 0.0);
    } else if (at.w < 1.5 || abs(at.w - 3.0) < 0.5) {
        // Ring and shock front: flat on the snow.
        let up = normalize(uniforms.itemUp[i].xyz);
        let a = normalize(cross(vec3f(0.0, 0.0, 1.0), up));
        w += (a * q.x + cross(up, a) * q.y) * shape.x + up * 0.22;
    } else {
        w += uniforms.camRight * q.x * shape.x + uniforms.camUp * q.y * shape.x;
    }
    vertexOutputs.vCorner = q;
    vertexOutputs.vKind = at.w;
    vertexOutputs.vTime = shape.z;
    vertexOutputs.vPower = shape.w;
    vertexOutputs.vPaint = uniforms.itemColor[i];
    vertexOutputs.vWorld = w;
    vertexOutputs.position = select(vec4f(0.0, 0.0, -2.0, 1.0), uniforms.viewProjection * vec4f(w, 1.0), shape.w > 0.0);
}
