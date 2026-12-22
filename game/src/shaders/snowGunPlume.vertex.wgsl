// -----------------------------------------------------------------------------
// Snow-gun plumes.
//
// Like the snowfall, every grain is a pure function of its index and the time:
// a static grid of quads, no per-grain state anywhere. Each gun owns a block of
// indices. A grain leaves the barrel's mouth on a cone around the aim, is
// carried by the fan's jet (which decays over about 1.6 s), falls at the slow
// terminal speed of a snow pellet, drifts downwind, and swells into a cloud as
// it goes, landing on the whale the gun has built (terrain/groom.js).
//
// Shading is the snowfall's fragment shader: the varyings are the same.
// -----------------------------------------------------------------------------

attribute position: vec3f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform camRight: vec3f;
uniform camUp: vec3f;
uniform camFwd: vec3f;
/** Seconds, wrapped on the CPU. */
uniform snowTime: f32;
/** Per gun: xyz = barrel mouth, w = landing time, s. */
uniform gunMouth: array<vec4f, 6>;
/** Per gun: xyz = launch velocity, m/s, w = output 0..1 (0 = off). */
uniform gunVel: array<vec4f, 6>;
/** xz = wind, m/s. */
uniform windVec: vec3f;
/** x = grains per gun, y = pixels per radian, z = jet decay time, w = terminal fall speed. */
uniform plumeParams: vec4f;

varying vWorld: vec3f;
varying vCorner: vec2f;
varying vAlpha: f32;
varying vViewDist: f32;

/** Half the smallest on-screen grain, pixels. */
const MIN_RADIUS_PX: f32 = 0.75;
/** How fast a falling grain reaches its terminal speed, s. */
const FALL_TAU: f32 = 0.3;

fn pcg(v: u32) -> u32 {
    let s = v * 747796405u + 2891336453u;
    let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
    return (w >> 22u) ^ w;
}

fn u01(v: u32) -> f32 {
    return f32(v >> 8u) * (1.0 / 16777216.0);
}

fn culled() -> vec4f {
    return vec4f(0.0, 0.0, -1.0, 1.0);
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let fi = vertexInputs.position.x;
    let corner = vertexInputs.position.yz;

    vertexOutputs.vCorner = corner;
    vertexOutputs.vAlpha = 0.0;
    vertexOutputs.vWorld = uniforms.cameraPos;
    vertexOutputs.vViewDist = 0.0;
    vertexOutputs.position = culled();

    let per = uniforms.plumeParams.x;
    let g = i32(floor(fi / per));
    if (g > 5) { return vertexOutputs; }
    let mouth = uniforms.gunMouth[g];
    let gv = uniforms.gunVel[g];
    let flow = gv.w;
    if (flow <= 0.0) { return vertexOutputs; }

    var s = pcg(u32(fi) * 2654435761u + 31u);
    let hKeep = u01(s); s = pcg(s);
    let hAge = u01(s); s = pcg(s);
    let hA = u01(s); s = pcg(s);
    let hR = u01(s); s = pcg(s);
    let hSize = u01(s); s = pcg(s);
    let hSpeed = u01(s);
    if (hKeep >= flow) { return vertexOutputs; }

    // Two populations: a third of the grains only live through the first
    // quarter of the flight, so the jet off the barrel is dense and bright,
    // and the rest drift all the way down onto the whale as a cloud.
    let tLand = mouth.w;
    let jet = hSpeed < 0.34;
    let life = select(tLand, 0.25 * tLand, jet);
    let t = fract(uniforms.snowTime / life + hAge) * life;
    let u = t / tLand;

    // The launch cone: about 8 degrees around the aim, denser at its core.
    let v0 = gv.xyz;
    let sp = length(v0);
    let d = v0 / max(sp, 1e-3);
    let e1 = normalize(cross(d, vec3f(0.0, 1.0, 0.0)));
    let e2 = cross(e1, d);
    let ang = hA * 6.2831853;
    let r = sqrt(hR) * 0.11;
    let vel = (d + (e1 * cos(ang) + e2 * sin(ang)) * r) * sp * (0.86 + 0.28 * hSpeed);

    // The jet: carried by the fan's air, which decays; then the grain falls
    // at its terminal speed and drifts with the wind.
    let tau = uniforms.plumeParams.z;
    let vt = uniforms.plumeParams.w;
    let f = tau * (1.0 - exp(-t / tau));
    let wind = vec3f(uniforms.windVec.x, 0.0, uniforms.windVec.z);
    var p = mouth.xyz + vec3f(vel.x, vel.y, vel.z) * f + wind * (t - f);
    p.y -= vt * (t - FALL_TAU * (1.0 - exp(-t / FALL_TAU)));
    // Turbulence: the cloud billows as it slows.
    let wob = 0.35 * u * vec3f(sin(3.1 * t + hA * 9.0), 0.6 * sin(2.3 * t + hR * 7.0), cos(2.7 * t + hSize * 8.0));
    p += wob;

    let rel = p - uniforms.cameraPos;
    let z = dot(rel, uniforms.camFwd);
    let dist = length(rel);
    if (z < 0.12 || dist < 0.5) { return vertexOutputs; }

    // A tight jet at the mouth that swells into a soft cloud.
    var rad = 0.04 + 0.6 * u * (0.5 + hSize);
    var alpha = 0.45 * smoothstep(0.0, 0.02, u) * (1.0 - smoothstep(0.8, 1.0, u));
    if (jet) { alpha *= 1.0 - smoothstep(0.17, 0.25, u); }
    alpha *= 0.3 / (0.3 + rad);
    alpha *= smoothstep(0.5, 2.5, dist);

    let pxPerRad = uniforms.plumeParams.y;
    let rpx = rad * pxPerRad / z;
    if (rpx < MIN_RADIUS_PX) {
        let k = rpx / MIN_RADIUS_PX;
        alpha *= k * k;
        rad = MIN_RADIUS_PX * z / pxPerRad;
    }
    if (alpha < 0.003) { return vertexOutputs; }

    let world = p + (uniforms.camRight * corner.x + uniforms.camUp * corner.y) * rad;
    vertexOutputs.vWorld = world;
    vertexOutputs.vAlpha = alpha;
    vertexOutputs.vViewDist = dist;
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
