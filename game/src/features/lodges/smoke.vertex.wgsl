// Chimney smoke: a stack of soft cards that rise, spread and lean with the wind.

#include<instancesDeclaration>

attribute position: vec3f; // corner (x, y), and which card this is, 0..1

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
/// Where the wind carries it, m for each second it has been out (x, z), and the time.
uniform wind: vec4f;

varying vWorld: vec3f;
varying vAt: vec2f;
varying vLife: vec2f; // age 0..1, the card's number

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let at = finalWorld[3].xyz;
    let id = vertexInputs.position.z;
    let age = fract(uniforms.wind.z * 0.085 + id + at.x * 0.137);
    let turn = id * 40.0 + age * 1.3;
    let size = 0.20 + 1.75 * age;
    let lean = age * age * 11.0;
    let c = at + vec3f(
        uniforms.wind.x * lean + sin(turn) * 0.35 * age,
        0.15 + 6.0 * age - 1.4 * age * age,
        uniforms.wind.y * lean + cos(turn * 1.3) * 0.35 * age);
    let f = normalize(uniforms.cameraPos - c);
    let r = normalize(vec3f(f.z, 0.0, -f.x));
    let u = cross(r, f);
    let w = c + (r * vertexInputs.position.x + u * vertexInputs.position.y) * size;
    vertexOutputs.vWorld = w;
    vertexOutputs.vAt = vertexInputs.position.xy;
    vertexOutputs.vLife = vec2f(age, id);
    vertexOutputs.position = uniforms.viewProjection * vec4f(w, 1.0);
}
