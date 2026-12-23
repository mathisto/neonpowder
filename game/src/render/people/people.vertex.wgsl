// People aboard the machines (render/people/people.js): thin instances of
// loads that were posed at load time, each dressed from its own outfits.

#include<instancesDeclaration>
#include<peopleMotion>

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute who: vec4f;        // slot, which person of the load, how much of it is sleeve (2: a board, 3: a ski), indoors
attribute bind: vec3f;       // place on the clothes; on the lens, place on the glass; on a board, place on it
attribute idle: vec4f;       // how far a turn of the head or a swing of the legs (w = 1) moves it
attribute gesture: vec4f;    // paired pose position delta, gesture mode
attribute gestureNormal: vec3f;
attribute tag: vec2f;        // the load's first outfit, a phase

uniform viewProjection: mat4x4f;
uniform time: f32;
uniform gestureEnergy: f32;
uniform pattern: array<vec4f, 20>; // the jacket's, its brand, the board's, the skis' (-1 for none)

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec3f;         // slot + 16 * outfit, pattern + 0.9 * sleeve, indoors
varying vBind: vec3f;
varying vMark: vec2f;        // brand on the jacket, on the board or skis
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let me = vertexInputs.who;
    let outfit = i32(me.y + vertexInputs.tag.x + 0.5) % 20;
    let ph = vertexInputs.tag.y + me.y * 2.1;
    let t = uniforms.time;
    let weight = gestureWeight(t, ph, vertexInputs.gesture.w, uniforms.gestureEnergy);
    let w = finalWorld * vec4f(peoplePoint(vertexInputs.position, vertexInputs.idle, vertexInputs.gesture, ph, t, uniforms.gestureEnergy), 1.0);
    vertexOutputs.vWorld = w.xyz;
    vertexOutputs.vNormal = (finalWorld * vec4f(normalize(vertexInputs.normal + vertexInputs.gestureNormal * weight), 0.0)).xyz;
    vertexOutputs.vUV = vertexInputs.uv;
    let worn = uniforms.pattern[outfit];
    let kind = select(worn.x + 0.9 * me.z, 1.0 - me.z, me.z > 1.5);
    vertexOutputs.vMark = vec2f(worn.y, select(worn.z, worn.w, me.z > 2.5));
    vertexOutputs.vAux = vec3f(me.x + 16.0 * f32(outfit), kind, me.w);
    vertexOutputs.vBind = vertexInputs.bind;
    let clip = uniforms.viewProjection * w;
    vertexOutputs.vViewDist = clip.w;
    vertexOutputs.position = clip;
}
