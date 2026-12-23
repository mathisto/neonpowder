import { MILL, clearway, width } from "../core/course.js";
/**
 * Groomed runs and snow-gun whales.
 *
 * A groomed run is a 20 m strip down the middle of some columns of park cells,
 * meandering a few metres either way. Inside it the snow is smooth: the wind
 * sastrugi is gone, the shader draws corduroy (fine ridges along the run, a
 * seam every cat pass) and every track a rider cuts erases it. Just outside each
 * edge the blade leaves a windrow, a low rounded berm of pushed snow, which is
 * baked into the heightfield, so the board feels it. The start area is groomed
 * too, and funnels into the run below it.
 *
 * Snow guns stand at the edge of some groomed cells that hold nothing else, and
 * each has built a whale: an oblong mound of fresh machine snow on the run, up to
 * about 2.6 m high, wet and slow to ride through, and shaped well enough to
 * launch off. A gun runs all night, so the whale is already there when the rider
 * arrives; the plume keeps feeding it (vfx/snowGuns.js).
 *
 * Like park.js, this file is the single source for the GPU and the CPU:
 * `GROOM_WGSL` and `WHALE_WGSL` are spliced into the shaders by the registry,
 * and their constants come from here. Research: docs/research/17-snow.md.
 */

import { CELL_X, CELL_Z, P_LANE, P_LANE_PIPE, P_PIPE, P_RAIL, hash, pipeCell, lineCell, cellFeatures } from "./park.js";
import { DRIFT_WGSL } from "./drifts.js";
import { SEED_WGSL } from "../core/worldSeed.js";
import { P_COURSE } from "../world/slalom.js";
import { COL as LIFT_COL } from "../world/lifts.js";
import { landmarkCell, laneSD, laneHalf, endFade, tunnelHeight, TUNNEL, reserveWGSL } from "../world/reserve.js";

/** Share of park-cell columns that carry a groomed run (column 0 always does). */
const P_GROOM = 0.34;
/** Half the groomed width, the meander's amplitude (m) and its wavelength (m). */
export const GROOM_HALF = 10;
const MEANDER_A = 2.5;
const MEANDER_L = 340;
/** One cat pass across, m: seams fall every pass. */
const PASS_W = 5;
/** Windrow: height, distance of its crest outside the edge, and its half-width (m). */
const WINDROW_H = 0.24;
const WINDROW_AT = 0.9;
const WINDROW_W = 0.75;
/** The start apron: half-width and top edge, and where it has narrowed into the run. */
const APRON_HALF = 24;
const APRON_TOP = -45;
const APRON_Z0 = 30;
const APRON_Z1 = 150;
/** A pipe cell in a groomed column fades the run out over this length at each end. */
const PIPE_FADE = 15;

/** Share of eligible groomed cells with a snow gun and its whale. */
const P_WHALE = 0.5;
/** The gun stands this far up the run from its whale, m: a fan gun throws 30 to 50 m. */
const GUN_BACK = 24;
/** Keep a whale this far from a chairlift or light-tower line, m. */
const LIFT_CLEAR = 12;

// ----------------------------------------------------------------- runs

/** Does column ci carry a groomed run? Never a halfpipe lane. */
export function groomColumn(ci) {
    if (hash(ci, 0, 27) < P_LANE) return false;
    if (ci === 0) return true;
    return hash(ci, 0, 60) < P_GROOM;
}

/** The run's center line in column ci at z, and its half-width. */
export function runFrame(ci, z, out) {
    const ph = hash(ci, 0, 61) * 6.2831853;
    let x = (ci + 0.5) * CELL_X + MEANDER_A * (Math.sin((6.2831853 * z) / MEANDER_L + ph)
        + 0.35 * Math.sin((6.2831853 * z) / (MEANDER_L * 0.43) + 2.1 * ph));
    let half = GROOM_HALF;
    if (ci === 0 && z < APRON_Z1) {
        const b = smoothstep(APRON_Z0, APRON_Z1, z);
        x = x * b;
        half = APRON_HALF + (GROOM_HALF - APRON_HALF) * b;
    }
    out.x = x;
    out.half = half;
    return out;
}

const _f = { x: 0, half: 0 };

/** 0 outside a pipe stretch, 1 inside, faded at its ends: it pushes the run out. */
function pipeFade(ci, z) {
    const cj = Math.floor(z / CELL_Z);
    let s = 0;
    for (let j = cj - 1; j <= cj + 1; j++) {
        if (!pipeCell(ci, j)) continue;
        const z0 = j * CELL_Z, z1 = (j + 1) * CELL_Z;
        s = Math.max(s, smoothstep(z0 - PIPE_FADE, z0, z) * (1 - smoothstep(z1, z1 + PIPE_FADE, z)));
    }
    // A run ends at a landmark's edge too, inside it, so nothing outside moves.
    const mark = landmarkCell(ci, cj);
    return mark ? Math.max(s, endFade(z - mark.z0, mark.len)) : s;
}

/**
 * Signed distance to the nearest groomed run at (x, z), m: negative inside.
 * Also fills `out.v`, the distance across the run from its left edge (for the
 * passes), and `out.ci`, the run's column, when `out` is given.
 */
export function groomSD(x, z, out = null) {
    if (MILL) {
        if (out) { out.v = x; out.ci = 0; }
        return clearway(x, z) - width(z);
    }
    let best = 1e9;
    const c = Math.floor(x / CELL_X);
    for (let ci = c - 1; ci <= c + 1; ci++) {
        if (!groomColumn(ci)) continue;
        if (ci === 0 && z < APRON_TOP - 20) continue;
        runFrame(ci, z, _f);
        let d = Math.abs(x - _f.x) - _f.half;
        if (ci === 0) d = Math.max(d, APRON_TOP - z);
        d += pipeFade(ci, z) * 40;
        if (d < best) {
            best = d;
            if (out) { out.v = x - _f.x + _f.half; out.ci = ci; }
        }
    }
    // The packed lane down a landmark.
    const mark = landmarkCell(c, Math.floor(z / CELL_Z));
    if (mark) {
        const d = laneSD(mark, x, z);
        if (d < best) {
            best = d;
            if (out) { out.v = x - mark.x + laneHalf(mark.k, z - mark.z0); out.ci = mark.ci; }
        }
    }
    return best;
}

/** Height of the windrow berm at a signed distance from the run's edge, m. */
export function windrow(sd) {
    const t = (sd - WINDROW_AT) / WINDROW_W;
    return WINDROW_H * Math.exp(-t * t);
}

// ----------------------------------------------------------------- whales

/** Is the cell free of park features, slalom courses and the start? */
function cellEmpty(ci, cj) {
    if (cj === 0 && (ci === 0 || ci === -1)) return false;
    if (cellFeatures(ci, cj).length || landmarkCell(ci, cj)) return false;
    if (lineCell(ci, cj - 2)) return false; // a line's runout
    return hash(ci, cj, 71) >= P_COURSE;
}

/**
 * The whale in cell (ci, cj), or null: center (x, z), height H, half-length a
 * (down the run) and half-width b, and the gun that built it (gx, gz, side).
 */
export function whaleAt(ci, cj) {
    if (MILL) return null;
    if (!groomColumn(ci) || cj < 1) return null;
    if (hash(ci, cj, 62) >= P_WHALE) return null;
    if (!cellEmpty(ci, cj)) return null;
    const z = (cj + 0.3 + 0.4 * hash(ci, cj, 63)) * CELL_Z;
    if (pipeFade(ci, z) > 0) return null;
    runFrame(ci, z, _f);
    const side = hash(ci, cj, 64) < 0.5 ? -1 : 1;
    const x = _f.x + side * 1.5;
    const lift = Math.abs(x - Math.round(x / LIFT_COL) * LIFT_COL);
    if (lift < LIFT_CLEAR) return null;
    const s = hash(ci, cj, 65);
    const H = 1.6 + 1.0 * s;
    const gz = z - GUN_BACK;
    runFrame(ci, gz, _f);
    const gx = _f.x + side * (_f.half + 2.2);
    return {
        ci, cj, x, z, H,
        // Quantized as the shader packs it, so the two agree.
        a: Math.floor((7 + 3 * hash(ci, cj, 66)) * 16) / 16,
        b: 3.8 + 1.2 * s,
        side, gx, gz,
    };
}

/** Height of a whale above the slope at (x, z), m. The bake adds the same. */
export function whaleHeight(w, x, z) {
    const u = (z - w.z) / w.a, v = (x - w.x) / w.b;
    const r2 = u * u + v * v;
    if (r2 >= 1) return 0;
    const k = 1 - r2;
    return w.H * k * k;
}

/** The whale whose footprint holds (x, z), or null. */
export function whaleUnder(x, z) {
    const ci = Math.floor(x / CELL_X), cj = Math.floor(z / CELL_Z);
    const mark = landmarkCell(ci, cj);
    if (mark) return mark.k === 3 && tunnelHeight(z - mark.z0 - TUNNEL.U, x - mark.x) > 0 ? tunnelWhale(mark) : null;
    for (let j = cj - 1; j <= cj + 1; j++) {
        const w = whaleAt(ci, j);
        if (w && whaleHeight(w, x, z) > 0) return w;
    }
    return null;
}

/** Every whale with its center inside the rectangle. */
export function whalesIn(x0, z0, x1, z1, out = []) {
    out.length = 0;
    for (let cj = Math.floor(z0 / CELL_Z); cj <= Math.floor(z1 / CELL_Z); cj++) {
        for (let ci = Math.floor(x0 / CELL_X); ci <= Math.floor(x1 / CELL_X); ci++) {
            const w = whaleAt(ci, cj);
            if (w) out.push(w);
            const mark = landmarkCell(ci, cj);
            if (mark && mark.k === 3 && mark.ci === ci && mark.cj === cj) out.push(tunnelWhale(mark));
        }
    }
    return out;
}

/** A tunnel whale (world/reserve.js) in the terms of the ones above: a gun beside its top end. */
function tunnelWhale(m) {
    const z = m.z0 + TUNNEL.U, side = m.seed < 0.5 ? -1 : 1;
    return {
        ci: m.ci, cj: m.cj, x: m.x, z, H: TUNNEL.H, a: TUNNEL.A, b: TUNNEL.B,
        side, gx: m.x + side * 15, gz: z - TUNNEL.A - 14, tunnel: true,
    };
}

function smoothstep(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

// ----------------------------------------------------------------- WGSL

/**
 * The run's distance field, self-contained (the vertex shader has no park
 * code), with its own copy of the park hash.
 */
export const GROOM_HASH_WGSL = /* wgsl */ `
fn groomHash(a: i32, b: i32, c: i32) -> f32 {
    var h = (bitcast<u32>(a) * 0x27d4eb2du) ^ (bitcast<u32>(b) * 0x165667b1u) ^ (bitcast<u32>(c) * 0x9e3779b1u) ^ ${SEED_WGSL};
    h = (h ^ (h >> 15u)) * 0x85ebca6bu;
    h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
    h = h ^ (h >> 16u);
    return f32(h) / 4294967296.0;
}
`;

export const GROOM_WGSL = /* wgsl */ `
${reserveWGSL()}
${GROOM_HASH_WGSL}

fn groomColumn(ci: i32) -> bool {
    if (groomHash(ci, 0, 27) < ${P_LANE}) { return false; }
    if (ci == 0) { return true; }
    return groomHash(ci, 0, 60) < ${P_GROOM};
}

fn groomIsPipe(ci: i32, cj: i32) -> bool {
    if (landmarkCell(ci, cj).x != 0) { return false; }
    if (cj <= 0 && cj >= -1 && ci >= -1 && ci <= 0) { return false; }
    let p = groomHash(ci, cj, 28);
    if (groomHash(ci, 0, 27) < ${P_LANE}) { return p < ${P_LANE_PIPE}; }
    return p < ${P_PIPE};
}

fn groomPipeFade(ci: i32, z: f32) -> f32 {
    let cj = i32(floor(z / ${CELL_Z}.0));
    var s = 0.0;
    for (var j = cj - 1; j <= cj + 1; j++) {
        if (!groomIsPipe(ci, j)) { continue; }
        let z0 = f32(j) * ${CELL_Z}.0;
        let z1 = z0 + ${CELL_Z}.0;
        s = max(s, smoothstep(z0 - ${PIPE_FADE}.0, z0, z) * (1.0 - smoothstep(z1, z1 + ${PIPE_FADE}.0, z)));
    }
    let mark = landmarkCell(ci, cj);
    if (mark.x != 0) { s = max(s, lmEndFade(z - f32(mark.z) * ${CELL_Z}.0, lmLen(mark.x))); }
    return s;
}

// The run's center x and half-width in column ci at z.
fn groomFrame(ci: i32, z: f32) -> vec2f {
    let ph = groomHash(ci, 0, 61) * 6.2831853;
    var x = (f32(ci) + 0.5) * ${CELL_X}.0 + ${MEANDER_A.toFixed(3)} * (sin(6.2831853 * z / ${MEANDER_L}.0 + ph)
        + 0.35 * sin(6.2831853 * z / ${(MEANDER_L * 0.43).toFixed(3)} + 2.1 * ph));
    var half = ${GROOM_HALF.toFixed(3)};
    if (ci == 0 && z < ${APRON_Z1}.0) {
        let b = smoothstep(${APRON_Z0}.0, ${APRON_Z1}.0, z);
        x = x * b;
        half = mix(${APRON_HALF.toFixed(3)}, ${GROOM_HALF.toFixed(3)}, b);
    }
    return vec2f(x, half);
}

// x = signed distance to the nearest run (negative inside), y = distance across
// that run from its left edge, z = its column.
fn groomField(p: vec2f) -> vec3f {
    var best = vec3f(1e9, 0.0, 0.0);
    let c = i32(floor(p.x / ${CELL_X}.0));
    for (var ci = c - 1; ci <= c + 1; ci++) {
        if (!groomColumn(ci)) { continue; }
        if (ci == 0 && p.y < ${APRON_TOP - 20}.0) { continue; }
        let f = groomFrame(ci, p.y);
        var d = abs(p.x - f.x) - f.y;
        if (ci == 0) { d = max(d, ${APRON_TOP}.0 - p.y); }
        d += groomPipeFade(ci, p.y) * 40.0;
        if (d < best.x) { best = vec3f(d, p.x - f.x + f.y, f32(ci)); }
    }
    let mark = landmarkCell(c, i32(floor(p.y / ${CELL_Z}.0)));
    if (mark.x != 0) {
        let d = lmLane(mark, p);
        if (d.x < best.x) { best = vec3f(d.x, p.x - (f32(mark.y) + 0.5) * ${CELL_X}.0 + d.y, f32(mark.y)); }
    }
    return best;
}

fn groomWindrow(sd: f32) -> f32 {
    let t = (sd - ${WINDROW_AT.toFixed(3)}) / ${WINDROW_W.toFixed(3)};
    return ${WINDROW_H.toFixed(3)} * exp(-t * t);
}

${DRIFT_WGSL}
const GROOM_PASS_W: f32 = ${PASS_W.toFixed(3)};
`;

/**
 * Whales, for the shaders that already carry the park code (the height bake
 * and the snow fragment shader): placement needs the park's own rules.
 */
export const WHALE_WGSL = /* wgsl */ `
fn whaleCellEmpty(ci: i32, cj: i32) -> bool {
    if (cj == 0 && (ci == 0 || ci == -1)) { return false; }
    if (landmarkCell(ci, cj).x != 0) { return false; }
    if (parkIsPipe(ci, cj) || parkIsLine(ci, cj) || parkIsLine(ci, cj - 1) || parkIsLine(ci, cj - 2)) { return false; }
    if (parkHash(ci, cj, 21) < ${P_RAIL}) { return false; }
    return parkHash(ci, cj, 71) >= ${P_COURSE};
}

// The whale in cell (ci, cj): (x, z, H, packed a + b / 16), or H = 0 for none.
fn whaleIn(ci: i32, cj: i32) -> vec4f {
    if (cj < 1 || !groomColumn(ci)) { return vec4f(0.0); }
    if (parkHash(ci, cj, 62) >= ${P_WHALE}) { return vec4f(0.0); }
    if (!whaleCellEmpty(ci, cj)) { return vec4f(0.0); }
    let z = (f32(cj) + 0.3 + 0.4 * parkHash(ci, cj, 63)) * ${CELL_Z}.0;
    if (groomPipeFade(ci, z) > 0.0) { return vec4f(0.0); }
    let f = groomFrame(ci, z);
    let side = select(1.0, -1.0, parkHash(ci, cj, 64) < 0.5);
    let x = f.x + side * 1.5;
    let lift = abs(x - round(x / ${LIFT_COL}.0) * ${LIFT_COL}.0);
    if (lift < ${LIFT_CLEAR}.0) { return vec4f(0.0); }
    let s = parkHash(ci, cj, 65);
    let a = 7.0 + 3.0 * parkHash(ci, cj, 66);
    let b = 3.8 + 1.2 * s;
    return vec4f(x, z, 1.6 + 1.0 * s, floor(a * 16.0) + b / 16.0);
}

// x = height of any whale at p (m), y = 0..1 how far onto its body p is.
fn whaleField(p: vec2f) -> vec2f {
    let ci = i32(floor(p.x / ${CELL_X}.0));
    let cj = i32(floor(p.y / ${CELL_Z}.0));
    var out = vec2f(0.0);
    let mark = landmarkCell(ci, cj);
    if (mark.x == 3) {
        let h = lmTunnelHeight(p.y - f32(mark.z) * ${CELL_Z}.0 - ${TUNNEL.U.toFixed(1)}, p.x - (f32(mark.y) + 0.5) * ${CELL_X}.0);
        return vec2f(h, smoothstep(0.0, 1.5, h));
    }
    for (var j = cj - 1; j <= cj + 1; j++) {
        let w = whaleIn(ci, j);
        if (w.z <= 0.0) { continue; }
        let a = floor(w.w) / 16.0;
        let b = fract(w.w) * 16.0;
        let u = (p.y - w.y) / a;
        let v = (p.x - w.x) / b;
        let r2 = u * u + v * v;
        if (r2 >= 1.0) { continue; }
        let k = 1.0 - r2;
        out = max(out, vec2f(w.z * k * k, smoothstep(0.0, 0.25, k)));
    }
    return out;
}
`;
