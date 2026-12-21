// Shadow-pass vertex stage for the snowboard. Pairs with `terrainDepth`'s
// fragment stage, which writes NDC depth.

attribute position: vec3f;

uniform world: mat4x4f;
uniform lightViewProjection: mat4x4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.position =
        uniforms.lightViewProjection * (uniforms.world * vec4f(vertexInputs.position, 1.0));
}
