// Each static octahedron belongs to one small board-event record. No CPU
// particle positions, velocities, collision loop or per-frame vertex upload.
attribute position: vec3f;
attribute normal: vec3f;
attribute clod: f32;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform clodTime: f32;
var clodTex: texture_2d<f32>;
var clodTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vViewDist: f32;
varying vViewZ: f32;
varying vMask: f32;

fn clodHash(x: u32) -> f32 {
    var h = x;
    h = (h ^ (h >> 16u)) * 2246822519u;
    h = (h ^ (h >> 13u)) * 3266489917u;
    return f32(h ^ (h >> 16u)) / 4294967295.0;
}

fn clodRotate(p: vec3f, axis: vec3f, angle: f32) -> vec3f {
    let c = cos(angle);
    return p * c + cross(axis, p) * sin(angle) + axis * dot(axis, p) * (1.0 - c);
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let id = i32(vertexInputs.clod + 0.5);
    let slot = id / 12;
    let born = textureLoad(clodTex, vec2i(slot, 0), 0);
    let travel = textureLoad(clodTex, vec2i(slot, 1), 0);
    let ground = textureLoad(clodTex, vec2i(slot, 2), 0);
    let seed = u32(id % 12) + u32(max(born.w, 0.0) * 4096.0) * 61u;
    let r0 = clodHash(seed + 17u);
    let r1 = clodHash(seed + 83u);
    let r2 = clodHash(seed + 193u);
    let r3 = clodHash(seed + 677u);
    let age = uniforms.clodTime - born.w - r0 * 0.025;
    let t = max(age, 0.0);
    let shedding = travel.w > 1.5;
    let life = select(0.55 + r2 * 0.36, 2.1 + r2 * 0.35, shedding);
    let speed = length(travel.xy);
    let f = select(vec2f(0.0, 1.0), travel.xy / max(speed, 0.001), speed > 0.01);
    let side = vec3f(f.y, 0.0, -f.x);
    let front = vec3f(f.x, 0.0, f.y);
    let landing = abs(travel.w) < 0.5;
    let angle = r1 * 6.2831853;
    let radial = vec3f(cos(angle), 0.0, sin(angle));
    let outward = select(side * travel.w, radial, landing);
    let strength = travel.z;
    var launch = front * speed * mix(0.22, 0.46, r0)
        + outward * (1.7 + r1 * 4.8) * strength
        + vec3f(0.0, (1.6 + r3 * 2.9) * (0.55 + strength * 0.45), 0.0);
    if (shedding) {
        // A branch drops a packet with small internal separation, rather than
        // firing the wide fountain a board edge makes.
        launch = front * speed + radial * (0.25 + r1 * 0.8) * strength + vec3f(0.0, -0.3 - r3 * 0.5, 0.0);
    }
    let center = born.xyz + launch * t + vec3f(0.0, -5.8 * t * t, 0.0);
    // A local tangent-plane collision stops a chunk at its first return to the
    // surface. It never sinks through the slope or needs a GPU readback.
    let height = dot(center - born.xyz, ground.xyz) + ground.w;
    let visible = age >= 0.0 && age < life && height > 0.0 && strength > 0.0;
    let shrink = 1.0 - smoothstep(life * 0.72, life, t);
    let size = select(0.027 + r2 * 0.038, 0.045 + r2 * 0.060, shedding);
    let radius = select(0.0, size * (0.6 + 0.4 * strength) * shrink, visible);
    let shape = vec3f(0.8 + r1 * 0.5, 0.7 + r3 * 0.6, 0.8 + r0 * 0.4);
    let axis = normalize(vec3f(r0 - 0.47, r1 - 0.53, r3 + 0.23));
    let spin = r2 * 6.2831853 + t * (r1 - 0.5) * 13.0;
    let world = center + clodRotate(vertexInputs.position * shape * radius, axis, spin);
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = clodRotate(normalize(vertexInputs.normal / shape), axis, spin);
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
