// Shadow-pass vertex stage for the chairlifts, instanced or not. Pairs with
// `terrainDepth`'s fragment stage.

#include<instancesDeclaration>

attribute position: vec3f;

uniform lightViewProjection: mat4x4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
#include<instancesVertex>
    vertexOutputs.position = uniforms.lightViewProjection * (finalWorld * vec4f(vertexInputs.position, 1.0));
}
