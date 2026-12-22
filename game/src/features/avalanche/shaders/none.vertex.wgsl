// The core on screen: nothing. The cloud (cloud.fragment.wgsl) is what is seen.

attribute position: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.position = vec4f(0.0, 0.0, -1.0, 1.0) + 0.0 * vertexInputs.position.xyzz;
}
