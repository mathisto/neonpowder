/**
 * The park: kickers and rails scattered down the endless slope.
 *
 * Placement is a deterministic cell grid (CELL_X by CELL_Z metres). Each cell
 * holds nothing, a kicker, or a rail with a small feed ramp in front of it, so
 * the same stretch of mountain always has the same features.
 *
 * Kickers are terrain. The height bake adds them on the GPU (so they render as
 * snow, take shadows and get carved), and the CPU evaluates the very same
 * formula exactly for the physics. This file is the single source for both:
 * `PARK_WGSL` below is spliced into the bake shader by the shader registry, and
 * its constants are generated from the ones here.
 *
 * Sizes follow docs/research/06-park-and-tricks.md: small to large kickers of
 * roughly 1 to 2.6 m, rails of 9 to 17 m, spaced so a rider at speed meets a
 * feature every few seconds and can pick a line between them.
 *
 * Halfpipes (docs/research/12-halfpipe.md) take whole cells. A few columns of
 * cells are pipe lanes, where most cells are pipes, and pipe cells that touch
 * end to end join into one long pipe. A pipe is carved down into the slope: a
 * flat bottom, two circular transitions that steepen to 80 degrees at the lip,
 * and a flat deck on each side. The bake also flattens the landform under the
 * pipe and its decks, so dunes never tilt the floor; the CPU mirror keeps that
 * smooth flattening and adds the sharp profile exactly, as it does kickers.
 */

export const CELL_X = 34;
export const CELL_Z = 120;
const P_KICKER = 0.4;
const P_RAIL = 0.62; // cumulative

const FEED_L = 3.0;
const FEED_H = 0.45;
const FEED_W = 2.2;

/** Rail sits this far above the feed's lip, and its far end this high off the snow. */
const RAIL_LIP_GAP = 0.1;
const RAIL_HEIGHT = 0.55;
const RAIL_MIN_CLEAR = 0.35;
/** A rail never runs more than this far above the snow under it. */
const RAIL_MAX_GAP = 0.95;

/** Rail magnetism: lateral reach (m), vertical window (m), and heading (cos). */
const RAIL_REACH = 0.75;
const RAIL_WINDOW = 0.9;
const RAIL_ALIGN = 0.6;

// ------------------------------------------------------------- halfpipes
/** Share of cell columns that are pipe lanes, and of a lane's cells that hold a pipe. */
const P_LANE = 0.16;
const P_LANE_PIPE = 0.62;
/** Pipes outside the lanes, as a share of all other cells. */
const P_PIPE = 0.05;
/** Half the flat bottom, the transition radius and its top angle (radians). */
export const PIPE_FLAT = 4.0;
export const PIPE_R = 5.5;
export const PIPE_TOP = (80 * Math.PI) / 180;
/** Lip distance from the center line, and wall height above the flat bottom. */
export const PIPE_LIP = PIPE_FLAT + PIPE_R * Math.sin(PIPE_TOP);
export const PIPE_DEPTH = PIPE_R * (1 - Math.cos(PIPE_TOP));
/** Gap before the first pipe of a run and after the last, and their ramps in and out. */
const PIPE_GAP = 6;
const PIPE_IN = 18;
const PIPE_OUT = 22;
/** The landform is flattened out to here from the center line, fading out by PIPE_FLAT1. */
const PIPE_FLAT0 = PIPE_LIP + 3.5;
const PIPE_FLAT1 = 16.5;
/** Height-texture texel, metres: the bake prefilters the profile at this spacing. */
const BAKE_TEXEL = 0.5;

/** Is cell (ci, cj) a halfpipe? */
export function pipeCell(ci, cj) {
    if (cj <= 0 && cj >= -1 && ci >= -1 && ci <= 0) return false; // keep the start clear
    const p = hash(ci, cj, 28);
    return hash(ci, 0, 27) < P_LANE ? p < P_LANE_PIPE : p < P_PIPE;
}

/** Wall height above the flat bottom at distance `a` from the center line. */
export function pipeProfile(a) {
    a = Math.abs(a);
    if (a <= PIPE_FLAT) return 0;
    if (a >= PIPE_LIP) return PIPE_DEPTH;
    const d = a - PIPE_FLAT;
    return PIPE_R - Math.sqrt(PIPE_R * PIPE_R - d * d);
}

/** Slope of the profile (rise over run, >= 0) at distance `a` from the center line. */
export function pipeSlope(a) {
    a = Math.abs(a);
    if (a <= PIPE_FLAT || a >= PIPE_LIP) return 0;
    const d = a - PIPE_FLAT;
    return d / Math.sqrt(PIPE_R * PIPE_R - d * d);
}

/**
 * A pipe cell's depth envelope at z, 0..1: it ramps in at the top of a run and
 * out at the bottom, and is 1 where it joins another pipe cell.
 */
export function pipeEnvelope(ci, cj, z) {
    const top = !pipeCell(ci, cj - 1), bot = !pipeCell(ci, cj + 1);
    const zA = cj * CELL_Z + PIPE_GAP, zB = (cj + 1) * CELL_Z - PIPE_GAP;
    let e = 1;
    if (top) e *= smoothstep(zA, zA + PIPE_IN, z);
    if (bot) e *= 1 - smoothstep(zB - PIPE_OUT, zB, z);
    return e;
}

/** The pipe's offset from the deck at (x, z): 0 on the deck, -depth on the floor. */
export function pipeHeight(x, z) {
    const ci = Math.floor(x / CELL_X), cj = Math.floor(z / CELL_Z);
    if (!pipeCell(ci, cj)) return 0;
    const a = Math.abs(x - (ci + 0.5) * CELL_X);
    if (a >= PIPE_LIP) return 0;
    const e = pipeEnvelope(ci, cj, z);
    return e > 0 ? e * (pipeProfile(a) - PIPE_DEPTH) : 0;
}

/**
 * What the bake stores for the pipe: the profile prefiltered against the
 * bicubic B-spline the clipmap reconstructs with, so the drawn wall lands on
 * the physics wall instead of a few centimetres inside it.
 */
export function pipeBakeHeight(x, z) {
    const t = BAKE_TEXEL;
    return (8 * pipeHeight(x, z) - pipeHeight(x - t, z) - pipeHeight(x + t, z)) / 6;
}

export function hash(a, b, c) {
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

/**
 * The cell's feature, or null. Kicker cells get a kicker; rail cells get the
 * feed ramp as their kicker, plus a rail.
 */
export function cellFeature(ci, cj) {
    if (cj === 0 && (ci === 0 || ci === -1)) return null; // keep the start clear
    if (pipeCell(ci, cj)) {
        // Shaped like a long, flat feature so the night lights and pylons keep
        // clear of it: x, z is the top of the cell's stretch, L its length.
        const top = !pipeCell(ci, cj - 1), bot = !pipeCell(ci, cj + 1);
        const z0 = cj * CELL_Z + (top ? PIPE_GAP : 0);
        const z1 = (cj + 1) * CELL_Z - (bot ? PIPE_GAP : 0);
        return {
            ci, cj, rail: false, pipe: true, top, bot,
            x: (ci + 0.5) * CELL_X, z: z0, yaw: 0,
            L: z1 - z0, H: 0, W: 2 * (PIPE_LIP + 4), railLen: 0,
        };
    }
    const r = hash(ci, cj, 21);
    if (r >= P_RAIL) return null;
    const rail = r >= P_KICKER;
    const s = hash(ci, cj, 25);
    return {
        ci, cj, rail,
        x: (ci + 0.2 + 0.6 * hash(ci, cj, 22)) * CELL_X,
        z: (cj + 0.1 + 0.55 * hash(ci, cj, 23)) * CELL_Z,
        yaw: (hash(ci, cj, 24) - 0.5) * 0.5,
        L: rail ? FEED_L : 4.5 + 4.0 * s,
        H: rail ? FEED_H : 1.1 + 1.5 * s,
        W: rail ? FEED_W : 4.2 + 2.0 * s,
        railLen: rail ? 9 + 8 * hash(ci, cj, 26) : 0,
    };
}

/** One kicker's height above the slope at (x, z). */
export function kickerHeight(k, x, z) {
    if (k.pipe) return 0;
    const dx = x - k.x, dz = z - k.z;
    const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
    const u = dx * sy + dz * cy;
    const v = dx * cy - dz * sy;
    const back = Math.max(0.8, 0.7 * k.H);
    if (u < 0 || u > k.L + back) return 0;
    const w = 1 - smoothstep(k.W * 0.5 - 0.7, k.W * 0.5 + 0.3, Math.abs(v));
    if (w <= 0) return 0;
    const t = u <= k.L ? (u / k.L) * (u / k.L) : 1 - (u - k.L) / back;
    return k.H * t * w;
}

/** Most a cable kicker may throw a rider above its lip, m. */
const LAUNCH_RISE_MAX = 14;

/** Is (x, z) on kicker k's top stretch, 55% of the way up to just past the lip? */
function inLip(k, x, z) {
    if (k.pipe) return false;
    const dx = x - k.x, dz = z - k.z;
    const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
    const u = dx * sy + dz * cy, v = dx * cy - dz * sy;
    return Math.abs(v) < k.W * 0.5 && u > k.L * 0.55 && u < k.L + 0.4;
}

function smoothstep(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

/**
 * WGSL for the bake: the same placement and profile, line for line. Integer
 * hashing wraps identically in JS (Math.imul) and WGSL (u32 multiply).
 */
export const PARK_WGSL = /* wgsl */ `
fn parkHash(a: i32, b: i32, c: i32) -> f32 {
    var h = (bitcast<u32>(a) * 0x27d4eb2du) ^ (bitcast<u32>(b) * 0x165667b1u) ^ (bitcast<u32>(c) * 0x9e3779b1u);
    h = (h ^ (h >> 15u)) * 0x85ebca6bu;
    h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
    h = h ^ (h >> 16u);
    return f32(h) / 4294967296.0;
}

fn parkIsPipe(ci: i32, cj: i32) -> bool {
    if (cj <= 0 && cj >= -1 && ci >= -1 && ci <= 0) { return false; }
    let p = parkHash(ci, cj, 28);
    if (parkHash(ci, 0, 27) < ${P_LANE}) { return p < ${P_LANE_PIPE}; }
    return p < ${P_PIPE};
}

fn pipeProfile(a0: f32) -> f32 {
    let a = abs(a0);
    if (a <= ${PIPE_FLAT.toFixed(4)}) { return 0.0; }
    if (a >= ${PIPE_LIP.toFixed(6)}) { return ${PIPE_DEPTH.toFixed(6)}; }
    let d = a - ${PIPE_FLAT.toFixed(4)};
    return ${PIPE_R.toFixed(4)} - sqrt(${(PIPE_R * PIPE_R).toFixed(4)} - d * d);
}

fn pipeEnvelope(ci: i32, cj: i32, z: f32) -> f32 {
    let zA = f32(cj) * ${CELL_Z}.0 + ${PIPE_GAP}.0;
    let zB = f32(cj + 1) * ${CELL_Z}.0 - ${PIPE_GAP}.0;
    var e = 1.0;
    if (!parkIsPipe(ci, cj - 1)) { e *= smoothstep(zA, zA + ${PIPE_IN}.0, z); }
    if (!parkIsPipe(ci, cj + 1)) { e *= 1.0 - smoothstep(zB - ${PIPE_OUT}.0, zB, z); }
    return e;
}

fn pipeHeight(p: vec2f) -> f32 {
    let ci = i32(floor(p.x / ${CELL_X}.0));
    let cj = i32(floor(p.y / ${CELL_Z}.0));
    if (!parkIsPipe(ci, cj)) { return 0.0; }
    let a = abs(p.x - (f32(ci) + 0.5) * ${CELL_X}.0);
    if (a >= ${PIPE_LIP.toFixed(6)}) { return 0.0; }
    let e = pipeEnvelope(ci, cj, p.y);
    return e * (pipeProfile(a) - ${PIPE_DEPTH.toFixed(6)});
}

// What the bake stores: prefiltered against the B-spline reconstruction (see park.js).
fn pipeBakeHeight(p: vec2f) -> f32 {
    let t = ${BAKE_TEXEL.toFixed(3)};
    return (8.0 * pipeHeight(p) - pipeHeight(p - vec2f(t, 0.0)) - pipeHeight(p + vec2f(t, 0.0))) / 6.0;
}

// How much of the landform the pipe flattens at p (0..1), and the pipe's
// center line x. The bake blends the landform toward a smoothed line along it.
fn pipeFlatten(p: vec2f) -> vec2f {
    let ci = i32(floor(p.x / ${CELL_X}.0));
    let cj = i32(floor(p.y / ${CELL_Z}.0));
    let xc = (f32(ci) + 0.5) * ${CELL_X}.0;
    let wx = 1.0 - smoothstep(${PIPE_FLAT0.toFixed(4)}, ${PIPE_FLAT1.toFixed(4)}, abs(p.x - xc));
    if (wx <= 0.0) { return vec2f(0.0, xc); }
    var w = 0.0;
    for (var j = -1; j <= 1; j++) {
        let c = cj + j;
        if (!parkIsPipe(ci, c)) { continue; }
        let z0 = f32(c) * ${CELL_Z}.0;
        let z1 = z0 + ${CELL_Z}.0;
        // Into the run from above and out of it below, the flattening fades
        // over 10 m; where two pipe cells meet it is whole on both sides.
        var rise = select(0.0, 1.0, p.y >= z0);
        if (!parkIsPipe(ci, c - 1)) { rise = smoothstep(z0 - 6.0, z0 + 4.0, p.y); }
        var fall = select(0.0, 1.0, p.y < z1);
        if (!parkIsPipe(ci, c + 1)) { fall = 1.0 - smoothstep(z1 - 4.0, z1 + 6.0, p.y); }
        let wz = rise * fall;
        w = max(w, wz);
    }
    return vec2f(w * wx, xc);
}

fn parkCell(ci: i32, cj: i32, p: vec2f) -> f32 {
    if (cj == 0 && (ci == 0 || ci == -1)) { return 0.0; }
    if (parkIsPipe(ci, cj)) { return 0.0; }
    let r = parkHash(ci, cj, 21);
    if (r >= ${P_RAIL}) { return 0.0; }
    let rail = r >= ${P_KICKER};
    let s = parkHash(ci, cj, 25);
    let kx = (f32(ci) + 0.2 + 0.6 * parkHash(ci, cj, 22)) * ${CELL_X}.0;
    let kz = (f32(cj) + 0.1 + 0.55 * parkHash(ci, cj, 23)) * ${CELL_Z}.0;
    let yaw = (parkHash(ci, cj, 24) - 0.5) * 0.5;
    var L = 4.5 + 4.0 * s;
    var H = 1.1 + 1.5 * s;
    var W = 4.2 + 2.0 * s;
    if (rail) { L = ${FEED_L.toFixed(3)}; H = ${FEED_H.toFixed(3)}; W = ${FEED_W.toFixed(3)}; }
    let d = p - vec2f(kx, kz);
    let sy = sin(yaw);
    let cy = cos(yaw);
    let u = d.x * sy + d.y * cy;
    let v = d.x * cy - d.y * sy;
    let back = max(0.8, 0.7 * H);
    if (u < 0.0 || u > L + back) { return 0.0; }
    let w = 1.0 - smoothstep(W * 0.5 - 0.7, W * 0.5 + 0.3, abs(v));
    var t = 1.0 - (u - L) / back;
    if (u <= L) { t = (u / L) * (u / L); }
    return H * t * w;
}

// ---------------------------------------------------------------- paint
// Dyed snow, as parks mark features: a line across each kicker's lip, lines
// down its sides, and dashed lead-in lines on the approach so a rider can line
// up from a distance. Kickers are colored by size (green small, blue medium,
// red large); rails and their feeds are yellow. Returns rgb and coverage.
fn parkPaintCell(ci: i32, cj: i32, p: vec2f, pw: f32) -> vec4f {
    if (cj == 0 && (ci == 0 || ci == -1)) { return vec4f(0.0); }
    if (parkIsPipe(ci, cj)) { return vec4f(0.0); }
    let r = parkHash(ci, cj, 21);
    if (r >= ${P_RAIL}) { return vec4f(0.0); }
    let rail = r >= ${P_KICKER};
    let s = parkHash(ci, cj, 25);
    let kx = (f32(ci) + 0.2 + 0.6 * parkHash(ci, cj, 22)) * ${CELL_X}.0;
    let kz = (f32(cj) + 0.1 + 0.55 * parkHash(ci, cj, 23)) * ${CELL_Z}.0;
    let yaw = (parkHash(ci, cj, 24) - 0.5) * 0.5;
    var L = 4.5 + 4.0 * s;
    var H = 1.1 + 1.5 * s;
    var W = 4.2 + 2.0 * s;
    if (rail) { L = ${FEED_L.toFixed(3)}; H = ${FEED_H.toFixed(3)}; W = ${FEED_W.toFixed(3)}; }
    let d = p - vec2f(kx, kz);
    let u = d.x * sin(yaw) + d.y * cos(yaw);
    let v = d.x * cos(yaw) - d.y * sin(yaw);
    if (u < -48.0 || u > L + 4.0 || abs(v) > W) { return vec4f(0.0); }

    // Neon Powder dye: size still reads small to large, in the HUD's neon.
    var col = vec3f(0.95, 0.08, 0.62);                      // large: magenta
    if (H < 1.6) { col = vec3f(0.45, 0.92, 0.08); }          // small: acid lime
    else if (H < 2.1) { col = vec3f(0.42, 0.14, 0.98); }     // medium: electric violet
    if (rail) { col = vec3f(0.02, 0.80, 0.96); }

    // Anti-aliased band: 1 inside [a, b], fading over the pixel footprint.
    let aa = max(pw, 0.02);
    let edge = W * 0.5 - 0.55;
    var a = 0.0;
    // Across the lip.
    let lip = (1.0 - smoothstep(0.0, aa, abs(u - (L - 0.25)) - 0.2)) * (1.0 - smoothstep(0.0, aa, abs(v) - edge));
    a = max(a, lip);
    // Down both sides of the ramp.
    if (u > 0.0 && u < L) {
        a = max(a, 1.0 - smoothstep(0.0, aa, abs(abs(v) - edge) - 0.13));
    }
    // Lead-in: dashes on the approach, bolder near the ramp. Rails get one
    // center line; kickers get two, in line with the ramp's edges.
    if (u < -1.0) {
        let dash = step(fract(u / 3.2), 0.62);
        let fade = 1.0 - smoothstep(6.0, 46.0, -u) * 0.65;
        var lane = abs(abs(v) - edge);
        if (rail) { lane = abs(v); }
        a = max(a, dash * fade * (1.0 - smoothstep(0.0, aa, lane - 0.11)));
    }
    return vec4f(col, a);
}

// A pipe's dye: a magenta coping line along each lip, on the deck edge, so
// the lip reads from inside and from above; a violet line where each wall
// meets the flat bottom; and dashed lead-ins down to the top of a run.
fn pipePaint(p: vec2f, pw: f32) -> vec4f {
    let ci = i32(floor(p.x / ${CELL_X}.0));
    let cj = i32(floor(p.y / ${CELL_Z}.0));
    let a = abs(p.x - (f32(ci) + 0.5) * ${CELL_X}.0);
    let aa = max(pw, 0.02);
    if (parkIsPipe(ci, cj)) {
        let e = pipeEnvelope(ci, cj, p.y);
        let k = smoothstep(0.15, 0.5, e);
        let coping = (1.0 - smoothstep(0.0, aa, abs(a - ${(PIPE_LIP + 0.3).toFixed(4)}) - 0.18)) * k;
        let foot = (1.0 - smoothstep(0.0, aa, abs(a - ${PIPE_FLAT.toFixed(4)}) - 0.09)) * k * 0.85;
        if (coping >= foot) { return vec4f(0.95, 0.08, 0.62, coping); }
        return vec4f(0.42, 0.14, 0.98, foot);
    }
    // The cell below starts a run: dashes in line with both lips.
    if (parkIsPipe(ci, cj + 1)) {
        let zA = f32(cj + 1) * ${CELL_Z}.0 + ${PIPE_GAP}.0;
        let back = zA - p.y;
        if (back > 0.0 && back < 46.0) {
            let dash = step(fract(back / 3.2), 0.62);
            let fade = 1.0 - smoothstep(6.0, 46.0, back) * 0.65;
            let line = 1.0 - smoothstep(0.0, aa, abs(a - ${(PIPE_LIP + 0.32).toFixed(4)}) - 0.12);
            return vec4f(0.95, 0.08, 0.62, dash * fade * line);
        }
    }
    return vec4f(0.0);
}

fn parkPaint(p: vec2f, pw: f32) -> vec4f {
    let ci = i32(floor(p.x / ${CELL_X}.0));
    let cj = i32(floor(p.y / ${CELL_Z}.0));
    var best = pipePaint(p, pw);
    for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) {
            let c = parkPaintCell(ci + i, cj + j, p, pw);
            if (c.a > best.a) { best = c; }
        }
    }
    return best;
}

fn parkHeight(p: vec2f) -> f32 {
    let ci = i32(floor(p.x / ${CELL_X}.0));
    let cj = i32(floor(p.y / ${CELL_Z}.0));
    var h = 0.0;
    for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) {
            h = max(h, parkCell(ci + i, cj + j, p));
        }
    }
    return h + pipeBakeHeight(p);
}
`;

const _pipe = { ci: 0, cj: 0, x: 0, v: 0, e: 0, de: 0, angle: 0 };

export class Park {
    constructor() {
        /** Rails near the rider, keyed by cell. */
        this.rails = new Map();
        /** Bumped whenever the set of rails changes, so the mesh can rebuild. */
        this.version = 0;
        this.terrain = null;
        /**
         * Kickers other systems build and draw as meshes (the lifts' cable
         * kickers). They are not in the GPU bake, so they stay out of
         * `featuresIn`: only the CPU height and the lip zone see them.
         */
        this.built = [];
    }

    /** Height of the park features alone at (x, z). */
    kickerHeight(x, z) {
        const ci = Math.floor(x / CELL_X), cj = Math.floor(z / CELL_Z);
        let h = 0;
        for (let j = -1; j <= 1; j++) {
            for (let i = -1; i <= 1; i++) {
                const k = cellFeature(ci + i, cj + j);
                if (k) h = Math.max(h, kickerHeight(k, x, z));
            }
        }
        const b = this.built;
        for (let i = 0; i < b.length; i++) {
            const k = b[i];
            if (Math.abs(x - k.x) < k.W + 1 && z > k.z - 1 && z < k.z + k.L + 4) h = Math.max(h, kickerHeight(k, x, z));
        }
        return h;
    }

    /** Kickers plus the halfpipes: everything the CPU adds to the landform. */
    featureHeight(x, z) {
        return this.kickerHeight(x, z) + pipeHeight(x, z);
    }

    /**
     * The halfpipe at (x, z), between its lips, or null. Filled into `out`:
     * center line x, signed offset v from it, depth envelope e and its slope
     * along z, and the wall's signed angle (radians, positive rising toward +x).
     */
    pipeAt(x, z, out = _pipe) {
        const ci = Math.floor(x / CELL_X), cj = Math.floor(z / CELL_Z);
        if (!pipeCell(ci, cj)) return null;
        const xc = (ci + 0.5) * CELL_X, v = x - xc;
        if (Math.abs(v) >= PIPE_LIP) return null;
        const e = pipeEnvelope(ci, cj, z);
        out.ci = ci; out.cj = cj; out.x = xc; out.v = v; out.e = e;
        out.de = (pipeEnvelope(ci, cj, z + 0.05) - pipeEnvelope(ci, cj, z - 0.05)) / 0.1;
        out.angle = Math.sign(v) * Math.atan(e * pipeSlope(v));
        return out;
    }

    /** True on or very near a kicker or feed ramp. */
    kickerAt(x, z) {
        return this.kickerHeight(x, z) > 0.03;
    }

    /**
     * On the top of a kicker's ramp, from 55% of the way up to just past the
     * lip: where a perfectly timed release counts (see the controller).
     */
    lipZone(x, z) {
        for (const k of this.featuresIn(x - 2, z - 2, x + 2, z + 2)) if (inLip(k, x, z)) return true;
        for (let i = 0; i < this.built.length; i++) if (inLip(this.built[i], x, z)) return true;
        return false;
    }

    /**
     * A built kicker that sets its own launch: the apex height (world y) a
     * rider leaving its lip at (x, z) should reach, or null (y: the rider's height, for a sanity check). The lifts' cable
     * kickers use it to put a rider over the rope at any sensible speed.
     */
    launchAt(x, z, y) {
        const b = this.built;
        for (let i = 0; i < b.length; i++) {
            const k = b[i];
            if (!k.apex) continue;
            const u = z - k.z, v = x - k.x;
            if (Math.abs(v) < k.W * 0.5 + 0.5 && u > k.L - 2 && u < k.L + 1.5) {
                // A rope a sane height over the lip, or no launch at all. The
                // lift's heights come from the CPU mirror, and a stretch it has
                // only just started to cover can read as 0 for a frame or two:
                // that once put the apex 350 m over the rider.
                const rise = k.apex - y;
                return rise > 0 && rise < LAUNCH_RISE_MAX ? k.apex : null;
            }
        }
        return null;
    }

    /** Every feature whose footprint may touch the rectangle. */
    *featuresIn(x0, z0, x1, z1) {
        const i0 = Math.floor(x0 / CELL_X) - 1, i1 = Math.floor(x1 / CELL_X) + 1;
        const j0 = Math.floor(z0 / CELL_Z) - 1, j1 = Math.floor(z1 / CELL_Z) + 1;
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const k = cellFeature(i, j);
                if (k) yield k;
            }
        }
    }

    /**
     * Keep rails built for the stretch around the rider.
     * @param {number} x @param {number} z
     * @param {{ heightAt(x:number,z:number):number }} terrain
     */
    update(x, z, terrain) {
        const keep = new Set();
        let changed = false;
        // Rail heights come from the CPU height mirror. When the mirror moves,
        // rebuild them all; and never build one outside it, where the lookup
        // clamps to the window's edge and reads a height tens of metres off.
        const hf = this.hf;
        if (hf && hf.cpuVersion !== this._cpuVersion) {
            this._cpuVersion = hf.cpuVersion;
            if (this.rails.size) {
                this.rails.clear();
                changed = true;
            }
        }
        for (const k of this.featuresIn(x - 90, z - 60, x + 90, z + 260)) {
            if (!k.rail) continue;
            const key = k.ci + "," + k.cj;
            if (hf) {
                const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw), far = k.L + k.railLen;
                if (!hf.covers(k.x, k.z) || !hf.covers(k.x + sy * far, k.z + cy * far)) continue;
            }
            keep.add(key);
            if (!this.rails.has(key)) {
                this.rails.set(key, buildRail(k, terrain));
                changed = true;
            }
        }
        for (const key of this.rails.keys()) {
            if (!keep.has(key)) {
                this.rails.delete(key);
                changed = true;
            }
        }
        if (changed) this.version++;
    }

    /**
     * Should the rider lock onto a rail this frame?
     * @returns {{ rail: Rail, s: number, dir: number } | null}
     */
    railContact(px, py, pz, pos, vel, vy, grounded) {
        const sp = Math.hypot(vel.x, vel.z);
        if (sp < 3) return null;
        for (const r of this.rails.values()) {
            const hx = pos.x - r.x0, hz = pos.z - r.z0;
            const s = (hx * r.hx + hz * r.hz) / r.hh; // along, in 3D metres
            if (s < 0 || s > r.length - 0.5) continue;
            const lat = Math.abs(hx * r.hz - hz * r.hx);
            if (lat > RAIL_REACH) continue;
            const ry = r.y0 + r.dy * s;
            const dyNow = pos.y - ry;
            if (dyNow < -RAIL_WINDOW || dyNow > RAIL_WINDOW) continue;
            const along = (vel.x * r.hx + vel.z * r.hz) / sp;
            if (Math.abs(along) < RAIL_ALIGN) continue;
            // Onto the first few metres from the feed at any vertical speed;
            // further along only when coming down onto it.
            if (!grounded && s > 3 && vy > 2) continue;
            return { rail: r, s, dir: Math.sign(along) };
        }
        return null;
    }
}

/**
 * A straight rail from the feed's lip down the hill, lifted where the snow
 * would poke through it.
 */
function buildRail(k, terrain) {
    const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
    const x0 = k.x + sy * k.L, z0 = k.z + cy * k.L;
    const y0 = terrain.heightAt(x0, z0) + RAIL_LIP_GAP;
    const gapAt = (len, y1, t) => {
        const x = x0 + sy * len * t, z = z0 + cy * len * t;
        return y0 + (y1 - y0) * t - terrain.heightAt(x, z);
    };
    // The far end sits RAIL_HEIGHT off the snow, lifted until the span clears
    // it. The first 1.2 m is skipped: there the rail starts 0.1 m over the
    // feed's lip by design, and a shortfall measured that close to the start,
    // divided by a small t, used to throw the far end metres into the air.
    const lineFor = (len) => {
        let y1 = terrain.heightAt(x0 + sy * len, z0 + cy * len) + RAIL_HEIGHT;
        for (let i = 1; i <= 16; i++) {
            const t = i / 16;
            if (t * len < 1.2) continue;
            const short = RAIL_MIN_CLEAR - gapAt(len, y1, t);
            if (short > 0) y1 += short / t;
        }
        return y1;
    };
    let len = k.railLen;
    let y1 = lineFor(len);
    // Where the snow falls away under the line, end the rail before the dip
    // rather than bridge it a man's height up in the air.
    for (let i = 6; i <= 16; i++) {
        if (gapAt(len, y1, i / 16) > RAIL_MAX_GAP) {
            len = Math.max(6, k.railLen * (i - 1) / 16);
            y1 = lineFor(len);
            break;
        }
    }
    return new Rail(x0, y0, z0, x0 + sy * len, y1, z0 + cy * len, terrain);
}

export class Rail {
    constructor(x0, y0, z0, x1, y1, z1, terrain) {
        this.x0 = x0; this.y0 = y0; this.z0 = z0;
        this.x1 = x1; this.y1 = y1; this.z1 = z1;
        const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
        this.length = Math.hypot(dx, dy, dz);
        this.dx = dx / this.length; this.dy = dy / this.length; this.dz = dz / this.length;
        const hl = Math.hypot(this.dx, this.dz);
        /** Horizontal unit direction, and the horizontal length per 3D metre. */
        this.hx = this.dx / hl; this.hz = this.dz / hl; this.hh = hl;
        /** Posts: [x, z, ground y] at a few points along the rail. */
        this.posts = [0.12, 0.5, 0.88].map((t) => {
            const x = x0 + dx * t, z = z0 + dz * t;
            return [x, y0 + dy * t, z, terrain.heightAt(x, z) - 0.3];
        });
    }

    pointAt(s, out) {
        out.x = this.x0 + this.dx * s;
        out.y = this.y0 + this.dy * s;
        out.z = this.z0 + this.dz * s;
        return out;
    }
}
