// The bore's shell is drawn only where there is snow over it, a few centimeters
// past the edge the snow is cut at, so the two meet in one carved rim.
var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;
uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform tunnelBore: vec4f;

/// Snow over this point, m (negative: it stands clear of the snow).
fn boreCover(p: vec3f) -> f32 {
    return sampleHeightBicubic(heightTex, heightTexSampler, worldToHeightUV(p.xz, uniforms.worldOrigin, uniforms.worldSize), 4096.0) - p.y;
}

fn boreGone(p: vec3f, part: f32, cover: f32) -> bool {
    let u = p.z - uniforms.tunnelBore.y;
    let v = p.x - uniforms.tunnelBore.x;
    if (part > 1.5) {
        let h = p.y - (uniforms.tunnelBore.z + uniforms.tunnelBore.w * u);
        return cover < -0.05 || h < tunnelArch(v) - 0.05;
    }
    if (part > 0.5) { return cover < 0.02; }
    return cover < -0.05 || tunnelSlot(u, v) < 0.985;
}
