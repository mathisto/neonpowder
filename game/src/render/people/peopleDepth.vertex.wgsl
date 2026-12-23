#include<instancesDeclaration>
#include<peopleMotion>
attribute position: vec3f;
attribute idle: vec4f;
attribute gesture: vec4f;
attribute tag: vec2f;
attribute who: vec4f;
uniform time: f32;
uniform gestureEnergy: f32;
#ifdef PEOPLE_SHADOW
uniform lightViewProjection: mat4x4f;
#else
uniform viewProjection: mat4x4f;
varying vViewZ: f32;
varying vMask: f32;
#endif

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    let ph = vertexInputs.tag.y + vertexInputs.who.y * 2.1;
    let p = peoplePoint(vertexInputs.position, vertexInputs.idle, vertexInputs.gesture, ph, uniforms.time, uniforms.gestureEnergy);
    let world = finalWorld * vec4f(p, 1.0);
#ifdef PEOPLE_SHADOW
    vertexOutputs.position = uniforms.lightViewProjection * world;
#else
    let clip = uniforms.viewProjection * world;
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
#endif
}
