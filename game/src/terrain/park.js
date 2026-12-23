import { MILL } from "../core/course.js";
/**
 * The park: kickers and rails scattered down the endless slope.
 *
 * Placement is a deterministic cell grid (CELL_X by CELL_Z metres). Each cell
 * holds nothing, a kicker, or a rail with a small feed ramp in front of it, so
 * the same stretch of mountain always has the same features. Some pairs of
 * cells hold a park line instead: four or five features in one lane down the
 * fall line, spaced to flow into each other (see LINES).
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

import { SLOPE_GRADE } from "../core/world.js";
import { SEED_MIX, SEED_WGSL } from "../core/worldSeed.js";
import { landmarkCell, jumpKicker } from "../world/reserve.js";

export const CELL_X = 34;
export const CELL_Z = 120;
const P_KICKER = 0.4;
export const P_RAIL = 0.62; // cumulative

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
export const P_LANE = 0.16;
export const P_LANE_PIPE = 0.62;
/** Pipes outside the lanes, as a share of all other cells. */
export const P_PIPE = 0.05;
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
const PIPE_OUT = 34;
const PIPE_EASE = 0.12;

// Ease the first and last 12% of the exit. The constant middle grade
// limits the uphill contribution to 15.2%, including on a short pipe.
function pipeRunout(t) {
    const a = PIPE_EASE;
    const u = Math.max(0, Math.min(1, t));
    const edge = Math.min(u, 1 - u);
    const rise = (edge < a ? edge * edge / (2 * a) : edge - a / 2) / (1 - a);
    return u < 0.5 ? rise : 1 - rise;
}
/** The landform is flattened out to here from the center line, fading out by PIPE_FLAT1. */
const PIPE_FLAT0 = PIPE_LIP + 3.5;
const PIPE_FLAT1 = 16.5;
/** Height-texture texel, metres: the bake prefilters the profile at this spacing. */
const BAKE_TEXEL = 0.5;

/** Is cell (ci, cj) a halfpipe? Never on a landmark's ground. */
export function pipeCell(ci, cj) {
    return !MILL && pipePlanned(ci, cj) && !landmarkCell(ci, cj);
}

/** The pipe grid before landmarks: park lines are placed against it, so none moves. */
function pipePlanned(ci, cj) {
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
    if (bot) e *= pipeRunout((zB - z) / PIPE_OUT);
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
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1) ^ SEED_MIX;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

// ----------------------------------------------------------------- lines
/**
 * Park lines (docs/research/15-park-lines.md): runs of features down one lane
 * of the fall line, spaced so the landing of one rolls into the run-in of the
 * next. A line may start in every fourth row of cells (each column with its own
 * phase) and runs on into the cell below it, which then holds only the line's later features; the two rows after
 * that never start a line, so a line's last landing has the snow to itself.
 *
 * Each slot is [u, H, rail shape, rail length]: u is the foot's distance down
 * the line from its top, H a kicker's height (0 for a rail's feed ramp). The
 * spacing comes from measured air (see GAMEPLAY.md, The park): a full pop at
 * 18 m/s off a medium kicker flies about 38 m past the lip and a perfect one
 * about 46 m, and the next foot sits 62 m below, leaving a run-in to charge the
 * next pop. A rail is followed
 * by 16 m of snow before the next feed, and by 24 m before a kicker, so a rider
 * who pops off the end lands before the next takeoff or onto the next rail.
 */
const P_LINE = 0.6;
export const LINES = [
    {   // Jump line: four kickers, small to large ("start small").
        name: "Jump line",
        slots: [[0, 1.3], [62, 1.6], [124, 1.9], [186, 2.3]],
    },
    {   // Jib line: down rail, box, kinked rail, rainbow rail, a long down rail.
        name: "Jib line",
        slots: [[0, 0, "down", 12], [31, 0, "box", 10], [60, 0, "kink", 11], [90, 0, "rainbow", 10], [119, 0, "down", 14]],
    },
    {   // Mixed line: kicker, kinked rail, box, kicker, down rail.
        name: "Mixed line",
        slots: [[0, 1.7], [62, 0, "kink", 11], [92, 0, "box", 10], [129, 2.0], [191, 0, "down", 13]],
    },
];
/** Slots with u below this belong to the line's first cell, the rest to the second. */
const LINE_SPLIT = 113;
/** Most a line strays from its lane: yaw range (radians) and how far a lane sits off the cell's center. */
const LINE_YAW = 0.04;
const LINE_JITTER = 0.1;
/** The farthest any line feature reaches across its lane, for cheap rejects in the shaders. */
const LINE_HALF = 4.6;
/**
 * The open snow kept after a line's last feature: length and width. A perfect
 * pop at 20 m/s off the last kicker lands about 50 m past its lip; the trees'
 * own landing margin adds 34 m to this.
 */
const RUNOUT_L = 30;
const RUNOUT_W = 9;

/** Kicker length and width for a given height: the same mapping as the single kickers. */
function kickerDims(H) {
    const s = (H - 1.1) / 1.5;
    return { L: 4.5 + 4.0 * s, W: 4.2 + 2.0 * s };
}

/** Does a park line start in cell (ci, cj)? Every fourth row, clear of pipes and the start. */
export function lineCell(ci, cj) {
    // Each column has its own phase, so the lines of neighboring columns are
    // staggered rather than starting in one row across the mountain.
    if (((cj - Math.min(3, Math.floor(hash(ci, 0, 46) * 4))) & 3) !== 0) return false;
    if ((cj === 0 || cj === -1) && (ci === 0 || ci === -1)) return false;
    if (hash(ci, cj, 40) >= P_LINE) return false;
    return !pipePlanned(ci, cj) && !pipePlanned(ci, cj + 1) && !pipePlanned(ci, cj + 2);
}

/** The line that starts in cell (ci, cj): its type, size scale, yaw and top. */
function lineFrame(ci, cj) {
    const t = Math.min(LINES.length - 1, Math.floor(hash(ci, cj, 41) * LINES.length));
    return {
        t,
        s: 0.9 + 0.2 * hash(ci, cj, 42),
        yaw: (hash(ci, cj, 43) - 0.5) * 2 * LINE_YAW,
        x: (ci + 0.5 + (hash(ci, cj, 44) - 0.5) * 2 * LINE_JITTER) * CELL_X,
        z: cj * CELL_Z + 2 + 4 * hash(ci, cj, 45),
    };
}

/** The features of the line that starts in (ci, cj), in its first (half 0) or second cell. */
function lineFeatures(ci, cj, half, out) {
    const f = lineFrame(ci, cj);
    const line = LINES[f.t];
    const sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
    const n = line.slots.length;
    const dims = (i) => {
        const [u, h, , len] = line.slots[i];
        const rail = h === 0;
        const H = rail ? FEED_H : h * f.s;
        const d = rail ? { L: FEED_L, W: FEED_W } : kickerDims(H);
        return { n: i, x: f.x + sy * u, z: f.z + cy * u, yaw: f.yaw, rail, H, L: d.L, W: d.W, railLen: rail ? len : 0 };
    };
    for (let i = 0; i < n; i++) {
        const [u, h, shape, len] = line.slots[i];
        if ((u < LINE_SPLIT ? 0 : 1) !== half) continue;
        const rail = h === 0;
        const H = rail ? FEED_H : h * f.s;
        const d = rail ? null : kickerDims(H);
        const next = i + 1 < n ? line.slots[i + 1][0] - u : 0;
        out.push({
            /** The feature whose night spotlight this one shares: one tower per pair. */
            lead: dims(i - (i % 2)),
            ci, cj, rail, id: ci + "," + cj + "," + i, key: ci + "," + cj + "," + i,
            x: f.x + sy * u, z: f.z + cy * u, yaw: f.yaw, dx: sy, dz: cy,
            L: rail ? FEED_L : d.L, H, W: rail ? FEED_W : d.W,
            railLen: rail ? len : 0,
            shape: rail ? shape : null,
            line: line.name, n: i, count: n,
            /** Distance from this foot to the next feature's foot, or 0 at the end of the line. */
            next,
        });
    }
    // The runout: open snow after the last feature, reported as a flat
    // feature so trees, towers, lifts and spawns keep off the last landing.
    // It has no height, no paint and no lip, and riders do not aim at it.
    if (half === 1) {
        const last = dims(n - 1);
        const u = line.slots[n - 1][0] + last.L + (last.rail ? last.railLen : Math.max(0.8, 0.7 * last.H));
        out.push({
            lead: last.n % 2 ? dims(n - 2) : last,
            ci, cj, rail: false, runout: true, id: ci + "," + cj + ",out", key: ci + "," + cj + ",out",
            x: f.x + sy * u, z: f.z + cy * u, yaw: f.yaw, dx: sy, dz: cy,
            L: RUNOUT_L, H: 0, W: RUNOUT_W, railLen: 0, shape: null,
            line: line.name, n, count: n, next: 0,
        });
    }
}

const _cells = new Map();
const CELL_CACHE = 8192;
// Broad phase for the many fixed-site ground queries when the CPU mirror
// moves. A cell's nine source tiles are immutable. Built ramps remain live.
const candidates = new Map();
function kickerCandidates(ci, cj) {
    const key = ci * 100003 + cj;
    let list = candidates.get(key);
    if (list) return list;
    list = [];
    const x = ci * CELL_X, z = cj * CELL_Z;
    for (let j = cj - 1; j <= cj + 1; j++) {
        for (let i = ci - 1; i <= ci + 1; i++) {
            for (const k of cellFeatures(i, j)) {
                if (k.pipe || k.runout) continue;
                const end = k.L + Math.max(0.8, 0.7 * k.H);
                const dx = Math.sin(k.yaw) * end, dz = Math.cos(k.yaw) * end;
                const pad = k.W * 0.5 + 0.31;
                const x0 = k.x + Math.min(0, dx) - pad, x1 = k.x + Math.max(0, dx) + pad;
                const z0 = k.z + Math.min(0, dz) - pad, z1 = k.z + Math.max(0, dz) + pad;
                if (x1 >= x && x0 <= x + CELL_X && z1 >= z && z0 <= z + CELL_Z) list.push({ k, x0, x1, z0, z1 });
            }
        }
    }
    if (candidates.size >= CELL_CACHE) candidates.clear();
    candidates.set(key, list);
    return list;
}

/**
 * Every feature in cell (ci, cj): none, one kicker or rail, a pipe, or some of
 * a line's features. Cached; the objects are shared, so never mutate them.
 * @returns {Array<object>}
 */
export function cellFeatures(ci, cj) {
    if (MILL) return NONE;
    const key = ci * 100003 + cj;
    let f = _cells.get(key);
    if (f) return f;
    f = [];
    const mark = landmarkCell(ci, cj);
    if (mark) {
        // A landmark's cells hold its own features only: the big jump's kicker.
        const k = mark.kind === "jump" && ci === mark.ci ? jumpKicker(mark) : null;
        if (k && k.cj === cj) f.push(Object.assign(k, { id: ci + "," + cj, key: ci + "," + cj, dx: 0, dz: 1 }));
    } else if (lineCell(ci, cj)) lineFeatures(ci, cj, 0, f);
    else if (lineCell(ci, cj - 1)) lineFeatures(ci, cj - 1, 1, f);
    else {
        const k = singleFeature(ci, cj);
        if (k) {
            k.id = k.key = ci + "," + cj;
            k.dx = Math.sin(k.yaw); k.dz = Math.cos(k.yaw);
            f.push(k);
        }
    }
    if (_cells.size >= CELL_CACHE) _cells.clear();
    _cells.set(key, f);
    return f;
}

/** The cell's first feature, or null: enough to ask "is anything here?". */
export function cellFeature(ci, cj) {
    const f = cellFeatures(ci, cj);
    return f.length ? f[0] : null;
}

/**
 * A cell that holds no line: nothing, a pipe stretch, a kicker, or a rail with
 * its feed ramp as the kicker.
 */
function singleFeature(ci, cj) {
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
    if (k.pipe || k.runout) return 0;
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

/** Most a built kicker may throw a rider above its lip, m (16.8 needed at a boosted 44 m/s). */
const LAUNCH_RISE_MAX = 20;
/** The same when it takes a second tower in one throw, m. */
const AFTER_RISE_MAX = 22;
/** An "over" ramp sends slow riders off its lip at this speed at least, m/s. */
const OVER_MIN_SPEED = 12;
/** Lookup cells for the built kickers (m). */
const BUILT_X = 8;
const BUILT_Z = 16;
const NONE = [];
const builtKey = (x, z) => (Math.floor(x / BUILT_X) + 32768) * 65536 + (Math.floor(z / BUILT_Z) + 32768);

/** Is (x, z) on kicker k's top stretch, 55% of the way up to just past the lip? */
function inLip(k, x, z) {
    if (k.pipe || k.runout) return false;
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
 * How far up its approach each line slot's dashed lead-in runs: 48 m, or to
 * just past the feature before it, so dashes never run under a rail.
 */
function leadIn(slots, i) {
    if (i === 0) return 48;
    const [u0, h0, , len0] = slots[i - 1];
    const end = h0 === 0 ? FEED_L + len0 : kickerDims(h0 * 1.1).L + Math.max(0.8, 0.7 * h0 * 1.1);
    return Math.max(4, Math.min(48, slots[i][0] - u0 - end - 2));
}

/** The `parkLineSlot` cases: one per slot of every line type. */
function lineSlotCases() {
    let s = "";
    LINES.forEach((line, t) => line.slots.forEach(([u, h], i) => {
        const cell = u < LINE_SPLIT ? 0 : 1;
        s += `        case ${t * 8 + i}: { return vec4f(${u.toFixed(1)}, ${h.toFixed(3)}, ${cell}.0, ${leadIn(line.slots, i).toFixed(1)}); }\n`;
    }));
    return s;
}

/**
 * WGSL for the bake: the same placement and profile, line for line. Integer
 * hashing wraps identically in JS (Math.imul) and WGSL (u32 multiply).
 */
export const PARK_WGSL = /* wgsl */ `
fn parkHash(a: i32, b: i32, c: i32) -> f32 {
    var h = (bitcast<u32>(a) * 0x27d4eb2du) ^ (bitcast<u32>(b) * 0x165667b1u) ^ (bitcast<u32>(c) * 0x9e3779b1u) ^ ${SEED_WGSL};
    h = (h ^ (h >> 15u)) * 0x85ebca6bu;
    h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
    h = h ^ (h >> 16u);
    return f32(h) / 4294967296.0;
}

fn parkIsPipe(ci: i32, cj: i32) -> bool {
    return parkPipePlanned(ci, cj) && landmarkCell(ci, cj).x == 0;
}

fn parkPipePlanned(ci: i32, cj: i32) -> bool {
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
    if (!parkIsPipe(ci, cj + 1)) {
        let a = ${PIPE_EASE};
        let u = clamp((zB - z) / ${PIPE_OUT}.0, 0.0, 1.0);
        let edge = min(u, 1.0 - u);
        let rise = select(edge - a * 0.5, edge * edge / (2.0 * a), edge < a) / (1.0 - a);
        e *= select(1.0 - rise, rise, u < 0.5);
    }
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

// One kicker's height above the slope, in its own frame: u down it from the
// foot, v across it. The same profile as kickerHeight in park.js.
fn kickProfile(u: f32, v: f32, L: f32, H: f32, W: f32) -> f32 {
    let back = max(0.8, 0.7 * H);
    if (u < 0.0 || u > L + back) { return 0.0; }
    let w = 1.0 - smoothstep(W * 0.5 - 0.7, W * 0.5 + 0.3, abs(v));
    var t = 1.0 - (u - L) / back;
    if (u <= L) { t = (u / L) * (u / L); }
    return H * t * w;
}

// ----------------------------------------------------------------- lines
// See LINES in park.js. A line starts in every fourth row and runs on into the
// cell below; each cell holds the slots on its side of LINE_SPLIT.
fn parkIsLine(ci: i32, cj: i32) -> bool {
    if (((cj - min(3, i32(floor(parkHash(ci, 0, 46) * 4.0)))) & 3) != 0) { return false; }
    if ((cj == 0 || cj == -1) && (ci == 0 || ci == -1)) { return false; }
    if (parkHash(ci, cj, 40) >= ${P_LINE}) { return false; }
    return !parkPipePlanned(ci, cj) && !parkPipePlanned(ci, cj + 1) && !parkPipePlanned(ci, cj + 2);
}

// The big jump's kicker, in a cell that a landmark owns: foot x and z, and 1 if
// this cell holds one.
fn landmarkKicker(l: vec4i, ci: i32, cj: i32) -> vec3f {
    let z = f32(l.z) * ${CELL_Z}.0 + JUMP_FOOT_Z;
    let here = l.x == 1 && ci == l.y && cj == i32(floor(z / ${CELL_Z}.0));
    return vec3f((f32(ci) + 0.5) * ${CELL_X}.0, z, select(0.0, 1.0, here));
}

fn parkLineType(ci: i32, hj: i32) -> i32 {
    return min(${LINES.length - 1}, i32(floor(parkHash(ci, hj, 41) * ${LINES.length}.0)));
}

// The line's top (x, z), its yaw and its size scale.
fn parkLineFrame(ci: i32, hj: i32) -> vec4f {
    return vec4f(
        (f32(ci) + 0.5 + (parkHash(ci, hj, 44) - 0.5) * ${(2 * LINE_JITTER).toFixed(4)}) * ${CELL_X}.0,
        f32(hj) * ${CELL_Z}.0 + 2.0 + 4.0 * parkHash(ci, hj, 45),
        (parkHash(ci, hj, 43) - 0.5) * ${(2 * LINE_YAW).toFixed(4)},
        0.9 + 0.2 * parkHash(ci, hj, 42));
}

// Slot i of line type t: foot distance u, kicker height (0 for a rail's
// feed), which cell (0 first, 1 second) and lead-in length. x < 0 past the end.
fn parkLineSlot(t: i32, i: i32) -> vec4f {
    switch (t * 8 + i) {
${lineSlotCases()}        default: { return vec4f(-1.0); }
    }
}

// A line slot's kicker: length, height and width (a rail's feed, or a kicker
// scaled by the line).
fn parkLineDims(h: f32, s: f32) -> vec3f {
    if (h <= 0.0) { return vec3f(${FEED_L.toFixed(3)}, ${FEED_H.toFixed(3)}, ${FEED_W.toFixed(3)}); }
    let H = h * s;
    let k = (H - 1.1) / 1.5;
    return vec3f(4.5 + 4.0 * k, H, 4.2 + 2.0 * k);
}

fn parkLineH(ci: i32, hj: i32, half: f32, p: vec2f) -> f32 {
    let f = parkLineFrame(ci, hj);
    let sy = sin(f.z);
    let cy = cos(f.z);
    let d = p - f.xy;
    let v = d.x * cy - d.y * sy;
    if (abs(v) > ${LINE_HALF.toFixed(2)}) { return 0.0; }
    let u = d.x * sy + d.y * cy;
    let t = parkLineType(ci, hj);
    var h = 0.0;
    for (var i = 0; i < 8; i++) {
        let sl = parkLineSlot(t, i);
        if (sl.x < 0.0) { break; }
        if (sl.z != half) { continue; }
        let uu = u - sl.x;
        if (uu < 0.0 || uu > 20.0) { continue; }
        let k = parkLineDims(sl.y, f.w);
        h = max(h, kickProfile(uu, v, k.x, k.y, k.z));
    }
    return h;
}

fn parkCell(ci: i32, cj: i32, p: vec2f) -> f32 {
    if (cj == 0 && (ci == 0 || ci == -1)) { return 0.0; }
    let mark = landmarkCell(ci, cj);
    if (mark.x != 0) {
        let k = landmarkKicker(mark, ci, cj);
        return k.z * kickProfile(p.y - k.y, p.x - k.x, JUMP_KICK.x, JUMP_KICK.y, JUMP_KICK.z);
    }
    if (parkIsPipe(ci, cj)) { return 0.0; }
    if (parkIsLine(ci, cj)) { return parkLineH(ci, cj, 0.0, p); }
    if (parkIsLine(ci, cj - 1)) { return parkLineH(ci, cj - 1, 1.0, p); }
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
    return kickProfile(d.x * sy + d.y * cy, d.x * cy - d.y * sy, L, H, W);
}

// ---------------------------------------------------------------- paint
// Dyed snow, as parks mark features: a line across each kicker's lip, lines
// down its sides, and dashed lead-in lines on the approach so a rider can line
// up from a distance. Kickers are colored by size (green small, blue medium,
// red large); rails and their feeds are yellow. Returns rgb and coverage.
// u, v: the feature's frame; lead: how far up the approach the dashes run.
// The snow of a kicker's deck is packed and combed. Which way, for the snow
// shader: how much of a deck this is, the place across it, and across's x and z.
var<private> parkDeck: vec4f = vec4f(0.0);
fn kickDeck(u: f32, v: f32, L: f32, W: f32, yaw: f32) {
    let on = smoothstep(-0.8, 0.8, u) * (1.0 - smoothstep(L, L + 0.1, u)) * (1.0 - smoothstep(W * 0.5 - 0.5, W * 0.5 - 0.2, abs(v)));
    if (on > parkDeck.x) { parkDeck = vec4f(on, v, cos(yaw), -sin(yaw)); }
}

fn kickPaint(u: f32, v: f32, L: f32, H: f32, W: f32, rail: bool, pw: f32, lead: f32) -> vec4f {
    if (u < -lead || u > L + 4.0 || abs(v) > W) { return vec4f(0.0); }

    // Neon Powder dye: size still reads small to large, in muted race colors.
    var col = vec3f(0.46, 0.085, 0.17);                      // large: cranberry
    if (H < 1.6) { col = vec3f(0.055, 0.33, 0.22); }          // small: pine
    else if (H < 2.1) { col = vec3f(0.045, 0.20, 0.49); }     // medium: blue
    if (rail) { col = vec3f(0.055, 0.30, 0.42); }

    // Anti-aliased band: 1 inside [a, b], fading over the pixel footprint.
    let aa = max(pw, 0.02);
    let edge = W * 0.5 - 0.55;
    var a = 0.0;
    // Across the lip.
    let lip = (1.0 - smoothstep(0.0, aa, abs(u - (L - 0.22)) - 0.115)) * (1.0 - smoothstep(0.0, aa, abs(v) - edge));
    a = max(a, lip);
    // Down both sides of the ramp.
    if (u > 0.0 && u < L) {
        a = max(a, 1.0 - smoothstep(0.0, aa, abs(abs(v) - edge) - 0.072));
    }
    // Lead-in: dashes on the approach, bolder near the ramp. Rails get one
    // center line; kickers get two, in line with the ramp's edges.
    if (u < -1.0) {
        let tick = abs(fract((u + 2.0) / 6.0) - 0.5) * 6.0;
        let dash = 1.0 - smoothstep(0.46, 0.46 + aa, tick);
        let fade = 1.0 - smoothstep(6.0, 46.0, -u) * 0.65;
        var lane = abs(abs(v) - edge);
        if (rail) { lane = abs(v); }
        a = max(a, dash * fade * (1.0 - smoothstep(0.0, aa, lane - 0.085)));
    }
    return vec4f(col, a * 0.84);
}

fn parkLinePaint(ci: i32, hj: i32, half: f32, p: vec2f, pw: f32) -> vec4f {
    let f = parkLineFrame(ci, hj);
    let sy = sin(f.z);
    let cy = cos(f.z);
    let d = p - f.xy;
    let v = d.x * cy - d.y * sy;
    if (abs(v) > ${LINE_HALF.toFixed(2)}) { return vec4f(0.0); }
    let u = d.x * sy + d.y * cy;
    let t = parkLineType(ci, hj);
    var best = vec4f(0.0);
    for (var i = 0; i < 8; i++) {
        let sl = parkLineSlot(t, i);
        if (sl.x < 0.0) { break; }
        if (sl.z != half) { continue; }
        let uu = u - sl.x;
        if (uu < -sl.w || uu > 24.0) { continue; }
        let k = parkLineDims(sl.y, f.w);
        kickDeck(uu, v, k.x, k.z, f.z);
        let c = kickPaint(uu, v, k.x, k.y, k.z, sl.y <= 0.0, pw, sl.w);
        if (c.a > best.a) { best = c; }
    }
    return best;
}

fn parkPaintCell(ci: i32, cj: i32, p: vec2f, pw: f32) -> vec4f {
    if (cj == 0 && (ci == 0 || ci == -1)) { return vec4f(0.0); }
    let mark = landmarkCell(ci, cj);
    if (mark.x != 0) {
        let k = landmarkKicker(mark, ci, cj);
        if (k.z == 0.0) { return vec4f(0.0); }
        kickDeck(p.y - k.y, p.x - k.x, JUMP_KICK.x, JUMP_KICK.z, 0.0);
        return kickPaint(p.y - k.y, p.x - k.x, JUMP_KICK.x, JUMP_KICK.y, JUMP_KICK.z, false, pw, 112.0);
    }
    if (parkIsPipe(ci, cj)) { return vec4f(0.0); }
    if (parkIsLine(ci, cj)) { return parkLinePaint(ci, cj, 0.0, p, pw); }
    if (parkIsLine(ci, cj - 1)) { return parkLinePaint(ci, cj - 1, 1.0, p, pw); }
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
    kickDeck(u, v, L, W, yaw);
    return kickPaint(u, v, L, H, W, rail, pw, 48.0);
}

// A pipe's dye: a cranberry coping line along each lip, on the deck edge, so
// the lip reads from inside and from above; a blue line where each wall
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
        if (coping >= foot) { return vec4f(0.46, 0.085, 0.17, coping); }
        return vec4f(0.045, 0.20, 0.49, foot);
    }
    // The cell below starts a run: dashes in line with both lips.
    if (parkIsPipe(ci, cj + 1)) {
        let zA = f32(cj + 1) * ${CELL_Z}.0 + ${PIPE_GAP}.0;
        let back = zA - p.y;
        if (back > 0.0 && back < 46.0) {
            let dash = step(fract(back / 3.2), 0.62);
            let fade = 1.0 - smoothstep(6.0, 46.0, back) * 0.65;
            let line = 1.0 - smoothstep(0.0, aa, abs(a - ${(PIPE_LIP + 0.32).toFixed(4)}) - 0.12);
            return vec4f(0.46, 0.085, 0.17, dash * fade * line);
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
        /** Rails near the rider, keyed by feature id. */

        this.rails = new Map();
        /** Bumped whenever the set of rails changes, so the mesh can rebuild. */
        this.version = 0;
        this.terrain = null;
        /**
         * Kickers other systems build and draw as meshes (the lifts' cable
         * kickers and the ramps before towers and trees). They are not in the
         * GPU bake, so they stay out of `featuresIn`: only the CPU height, the
         * lip zone and the launch see them. Set with `setBuilt`.
         */
        this.built = [];
        this._builtCells = new Map();
    }

    /** Replace the built kickers, and index them: `heightAt` asks many times a frame. */
    setBuilt(list) {
        this.built = list;
        this._builtCells.clear();
        for (const k of list) {
            const r = k.W * 0.5 + 1, z1 = k.z + k.L + Math.max(0.8, 0.7 * k.H) + 1;
            for (let i = Math.floor((k.x - r) / BUILT_X); i <= Math.floor((k.x + r) / BUILT_X); i++) {
                for (let j = Math.floor((k.z - 1) / BUILT_Z); j <= Math.floor(z1 / BUILT_Z); j++) {
                    const key = (i + 32768) * 65536 + (j + 32768);
                    const cell = this._builtCells.get(key);
                    if (cell) cell.push(k);
                    else this._builtCells.set(key, [k]);
                }
            }
        }
    }

    /** The built kickers that may touch (x, z). */
    builtNear(x, z) {
        return this._builtCells.get(builtKey(x, z)) || NONE;
    }

    /** Height of the park features alone at (x, z). */
    kickerHeight(x, z) {
        const ci = Math.floor(x / CELL_X), cj = Math.floor(z / CELL_Z);
        let h = 0;
        for (const a of kickerCandidates(ci, cj)) {
            if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) h = Math.max(h, kickerHeight(a.k, x, z));
        }
        const b = this.builtNear(x, z);
        for (let i = 0; i < b.length; i++) h = Math.max(h, kickerHeight(b[i], x, z));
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
        for (const k of this.builtNear(x, z)) if (inLip(k, x, z)) return true;
        return false;
    }

    /**
     * A built kicker that sets its own launch: the upward speed a rider at
     * `p` leaves it with, or null for an ordinary kicker.
     *
     * A cable kicker (`apex`, a world height) throws to that height at any
     * speed. An "over" ramp (`over`, a list of { z, y } to pass above) solves
     * for the rider's own speed, so a slow rider and a fast one both clear the
     * tower or the trees; one under OVER_MIN_SPEED is sped up to it first.
     * A fast rider can fly far enough to come down right in front of the next
     * tower. `after` lists those: { from, z, y }, no landing between `from` and
     * z. A throw that would land there is raised to clear that tower as well.
     * @param {{x:number,y:number,z:number}} p
     * @param {{x:number,z:number}} vel horizontal velocity, sped up in place
     * @param {number} g gravity, m/s^2
     * @param {number} vy0 upward speed the rider already has
     */
    launch(p, vel, g, vy0 = 0) {
        const { x, y, z } = p;
        const b = this.builtNear(x, z);
        for (let i = 0; i < b.length; i++) {
            const k = b[i];
            const u = z - k.z, v = x - k.x;
            if (Math.abs(v) >= k.W * 0.5 + 0.5) continue;
            if (k.over && u > k.L * 0.3 && u < k.L + 1.5 && vel.z > 1) {
                const sp = Math.hypot(vel.x, vel.z);
                const boost = Math.max(1, OVER_MIN_SPEED / sp);
                const vz = Math.max(vel.z * boost, OVER_MIN_SPEED * 0.7);
                let vy = 0;
                for (const o of k.over) {
                    const t = (o.z - z) / vz;
                    if (t > 0.05) vy = Math.max(vy, (o.y - y) / t + 0.5 * g * t);
                }
                // Heights off the edge of the CPU mirror can read wrong for a
                // frame: an absurd throw is no launch at all.
                if (!(vy > 0) || (vy * vy) / (2 * g) > LAUNCH_RISE_MAX) return null;
                vy = Math.max(vy, vy0);
                for (const o of k.after || []) {
                    // Touchdown on the slope below, taken as a plane.
                    const c = vy + SLOPE_GRADE * vz;
                    const land = z + (vz * (c + Math.sqrt(c * c + 2 * g * k.H))) / g;
                    if (land < o.from) break;
                    const t = (o.z - z) / vz;
                    if (y + vy * t - 0.5 * g * t * t > o.y) continue;
                    const up = (o.y - y) / t + 0.5 * g * t;
                    if ((up * up) / (2 * g) > AFTER_RISE_MAX) break;
                    vy = up;
                }
                vel.x *= boost;
                vel.z *= boost;
                return vy;
            }
            if (k.apex && u > k.L - 2 && u < k.L + 1.5) {
                // A rope a sane height over the lip, or no launch at all. The
                // lift's heights come from the CPU mirror, and a stretch it has
                // only just started to cover can read as 0 for a frame or two:
                // that once put the apex 350 m over the rider.
                const rise = k.apex - y;
                return rise > 0 && rise < LAUNCH_RISE_MAX ? Math.sqrt(2 * g * rise) : null;
            }
        }
        return null;
    }

    /** Every feature whose footprint may touch the rectangle. */
    *featuresIn(x0, z0, x1, z1) {
        if (MILL) return;
        const i0 = Math.floor(x0 / CELL_X) - 1, i1 = Math.floor(x1 / CELL_X) + 1;
        const j0 = Math.floor(z0 / CELL_Z) - 1, j1 = Math.floor(z1 / CELL_Z) + 1;
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                yield* cellFeatures(i, j);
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
            const key = k.id;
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
            const a = hx * r.hx + hz * r.hz; // along, in plan metres
            if (a < 0 || a > r.plan) continue;
            const lat = Math.abs(hx * r.hz - hz * r.hx);
            if (lat > r.reach) continue;
            r.atPlan(a, _hit);
            const s = _hit.s;
            if (s > r.length - 0.5) continue;
            const dyNow = pos.y - _hit.y;
            if (dyNow < -RAIL_WINDOW || dyNow > RAIL_WINDOW) continue;
            const along = (vel.x * r.hx + vel.z * r.hz) / sp;
            if (Math.abs(along) < RAIL_ALIGN) continue;
            // Onto the first few metres from the feed at any vertical speed;
            // further along only when coming down onto it.
            if (!grounded && s > 3 && vy > 2) continue;
            // Turn the rail's direction to the segment under the rider: the
            // controller reads dx, dy, dz as the local tangent.
            r.pointAt(s, _hit);
            return { rail: r, s, dir: Math.sign(along) };
        }
        return null;
    }
}

const _hit = { x: 0, y: 0, z: 0, s: 0 };

/** A box's top sits lower than a rail's, and it takes a wider stance. */
const BOX_HEIGHT = 0.45;
const BOX_REACH = RAIL_REACH + 0.25;

/**
 * Shaped rails as clearance profiles: [fraction along, height over the snow].
 * The first point is the feed's lip. A kink runs flat (shallower than the
 * slope), down (steeper), flat again; a rainbow steepens all the way, an arc
 * over the slope.
 */
const RAIL_PROFILES = {
    kink: [[0, 0], [0.32, 0.95], [0.64, 0.42], [1, 0.75]],
    rainbow: [[0, 0], [0.2, 0.74], [0.4, 0.9], [0.6, 0.95], [0.8, 0.84], [1, 0.58]],
};
const RAIL_TAGS = { box: "Box", kink: "Kink", rainbow: "Rainbow" };

/** The rail (or box) for feature k, by its shape. */
function buildRail(k, terrain) {
    const prof = RAIL_PROFILES[k.shape];
    const r = (prof && shapedRail(k, terrain, prof)) || straightRail(k, terrain, k.shape === "box" ? BOX_HEIGHT : RAIL_HEIGHT);
    r.box = k.shape === "box";
    r.reach = r.box ? BOX_REACH : RAIL_REACH;
    const tag = RAIL_TAGS[k.shape];
    if (tag) r.styleTag = tag;
    return r;
}

/**
 * A straight rail from the feed's lip down the hill, lifted where the snow
 * would poke through it.
 */
function straightRail(k, terrain, endHeight) {
    const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
    const x0 = k.x + sy * k.L, z0 = k.z + cy * k.L;
    const y0 = terrain.heightAt(x0, z0) + RAIL_LIP_GAP;
    const gapAt = (len, y1, t) => {
        const x = x0 + sy * len * t, z = z0 + cy * len * t;
        return y0 + (y1 - y0) * t - terrain.heightAt(x, z);
    };
    // The far end sits endHeight off the snow, lifted until the span clears
    // it. The first 1.2 m is skipped: there the rail starts 0.1 m over the
    // feed's lip by design, and a shortfall measured that close to the start,
    // divided by a small t, used to throw the far end metres into the air.
    const lineFor = (len) => {
        let y1 = terrain.heightAt(x0 + sy * len, z0 + cy * len) + endHeight;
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
    return new Rail([x0, x0 + sy * len], [y0, y1], [z0, z0 + cy * len], terrain);
}

/**
 * A kinked or rainbow rail: corners at the profile's heights over the snow,
 * each lifted until the segment before it clears the snow. Null where the snow
 * dips so far under it that the rail would hang too high: the straight rail
 * handles that.
 */
function shapedRail(k, terrain, prof) {
    const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
    const x0 = k.x + sy * k.L, z0 = k.z + cy * k.L;
    const len = k.railLen;
    const xs = [], ys = [], zs = [];
    for (const [f, gap] of prof) {
        const x = x0 + sy * len * f, z = z0 + cy * len * f;
        xs.push(x); zs.push(z);
        ys.push(terrain.heightAt(x, z) + (f === 0 ? RAIL_LIP_GAP : gap));
    }
    let worst = 0;
    for (let i = 0; i + 1 < xs.length; i++) {
        // Lift the far corner until this segment clears; the first 1.2 m off
        // the feed is skipped, as for a straight rail.
        for (let j = 1; j <= 8; j++) {
            const t = j / 8;
            if (i === 0 && t * len * (prof[1][0] - prof[0][0]) < 1.2) continue;
            const x = xs[i] + (xs[i + 1] - xs[i]) * t, z = zs[i] + (zs[i + 1] - zs[i]) * t;
            const short = RAIL_MIN_CLEAR - (ys[i] + (ys[i + 1] - ys[i]) * t - terrain.heightAt(x, z));
            if (short > 0) ys[i + 1] += short / t;
        }
        for (let j = 1; j <= 8; j++) {
            const t = j / 8;
            const x = xs[i] + (xs[i + 1] - xs[i]) * t, z = zs[i] + (zs[i + 1] - zs[i]) * t;
            worst = Math.max(worst, ys[i] + (ys[i + 1] - ys[i]) * t - terrain.heightAt(x, z));
        }
    }
    if (worst > RAIL_MAX_GAP + 0.2) return null;
    return new Rail(xs, ys, zs, terrain);
}

/**
 * A rail: a polyline of corners that all lie on one heading in plan, so a
 * kink bends it only up and down. Same contract as the lifts' CableRail:
 * `pointAt` turns dx, dy, dz to the tangent of the segment at s.
 */
export class Rail {
    /** @param {number[]} xs @param {number[]} ys @param {number[]} zs */
    constructor(xs, ys, zs, terrain) {
        const n = xs.length - 1;
        this.xs = xs; this.ys = ys; this.zs = zs; this.n = n;
        this.x0 = xs[0]; this.y0 = ys[0]; this.z0 = zs[0];
        this.x1 = xs[n]; this.y1 = ys[n]; this.z1 = zs[n];
        /** Plan length, and the horizontal unit direction. */
        this.plan = Math.hypot(this.x1 - this.x0, this.z1 - this.z0);
        this.hx = (this.x1 - this.x0) / this.plan; this.hz = (this.z1 - this.z0) / this.plan;
        /** Arc length and plan distance to each corner. */
        this.cum = new Float64Array(n + 1);
        this.pa = new Float64Array(n + 1);
        for (let i = 0; i < n; i++) {
            const px = xs[i + 1] - xs[i], pz = zs[i + 1] - zs[i];
            this.pa[i + 1] = this.pa[i] + Math.hypot(px, pz);
            this.cum[i + 1] = this.cum[i] + Math.hypot(px, ys[i + 1] - ys[i], pz);
        }
        this.length = this.cum[n];
        this.reach = RAIL_REACH;
        this.box = false;
        this._seg = 0;
        this._tangent(0);
        /** Posts: [x, y, z, ground y] near the ends and under every corner. */
        const at = [];
        if (n === 1) at.push(0.12 * this.length, 0.5 * this.length, 0.88 * this.length);
        else {
            at.push(Math.min(0.6, this.length * 0.1));
            for (let i = 1; i < n; i++) at.push(this.cum[i]);
            at.push(this.length - Math.min(0.6, this.length * 0.1));
        }
        const q = { x: 0, y: 0, z: 0 };
        this.posts = at.map((s) => {
            this.pointAt(s, q);
            return [q.x, q.y, q.z, terrain.heightAt(q.x, q.z) - 0.3];
        });
        this._seg = 0;
        this._tangent(0);
    }

    _tangent(i) {
        const l = this.cum[i + 1] - this.cum[i] || 1;
        this.dx = (this.xs[i + 1] - this.xs[i]) / l;
        this.dy = (this.ys[i + 1] - this.ys[i]) / l;
        this.dz = (this.zs[i + 1] - this.zs[i]) / l;
        /** Horizontal length per 3D metre along this segment. */
        this.hh = Math.hypot(this.dx, this.dz);
    }

    pointAt(s, out) {
        let i = Math.min(Math.max(this._seg, 0), this.n - 1);
        while (i > 0 && s < this.cum[i]) i--;
        while (i < this.n - 1 && s > this.cum[i + 1]) i++;
        this._seg = i;
        const l = this.cum[i + 1] - this.cum[i] || 1;
        const f = Math.min(1, Math.max(0, (s - this.cum[i]) / l));
        out.x = this.xs[i] + (this.xs[i + 1] - this.xs[i]) * f;
        out.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * f;
        out.z = this.zs[i] + (this.zs[i + 1] - this.zs[i]) * f;
        this._tangent(i);
        return out;
    }

    /** Height and arc length at plan distance `a` from the start, into `out` (y, s). */
    atPlan(a, out) {
        let i = 0;
        while (i < this.n - 1 && a > this.pa[i + 1]) i++;
        const l = this.pa[i + 1] - this.pa[i] || 1;
        const f = (a - this.pa[i]) / l;
        out.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * f;
        out.s = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * f;
        return out;
    }
}
