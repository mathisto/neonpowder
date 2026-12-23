/**
 * Race courses: placed on the mountain by `hash`, so each has a name and is
 * the same every time.
 *
 * There is one course per ski run (300 m apart across the hill) and block of
 * BLOCK metres down it. A course is a start line, seven to nine checkpoints
 * 230 to 290 m apart and a finish: 2.1 to 2.7 km, 65 to 90 s at racing speed.
 * A checkpoint is 26 m wide and only its two posts are placed; everything
 * between two of them is the rider's choice. The legs are chosen for that
 * choice: from a handful of candidates each takes the one whose straight line
 * cuts deepest through a stand of trees, or runs over the most ramps, while
 * the groomed lane goes the long way round.
 */

import { hash, CELL_X, CELL_Z, cellFeatures, pipeCell } from "../../terrain/park.js";
import { groomSD } from "../../terrain/groom.js";
import { forestDepth, pisteCenter, pisteHalfWidth } from "../../world/trees.js";
import { coursesIn } from "../../world/slalom.js";
import { COL as LIFT_COL, BLOCK as LIFT_BLOCK, liftAt } from "../../world/lifts.js";
import { pylonAt, spotFor } from "../../world/night.js";
import { reservedAt } from "../../world/reserve.js";
import { gondolaAt } from "../machines/place.js";

const RUN_PITCH = 300;
export const BLOCK = 800;
/** Half the width of a checkpoint, and of the start and finish arches. */
export const CP_HALF = 13;
export const ARCH_HALF = 9;
/** Riders wait this far apart on the start line. */
export const GRID_GAP = 3.4;
const LEG_MIN = 230, LEG_MAX = 290;
/** Grid cell of the light pylons (world/night.js PX, PZ). */
const PYLON_X = 56, PYLON_Z = 70;

const FIRST = [
    "Lantern", "Magpie", "Copper", "Hollow", "Tin Roof", "Saltbox", "Long Shadow", "Paper Moon",
    "Rattle", "Candle", "Foxglove", "Iron Gate", "Night Shift", "Quarry", "Larch", "Smoke",
];
const LAST = ["Drop", "Cut", "Mile", "Traverse", "Gully", "Fall", "Descent", "Line"];

/** @typedef {{ x: number, z: number, half: number }} Gate */
/**
 * @typedef {{ id: string, name: string, start: {x: number, z: number}, gates: Gate[], length: number,
 *   par: number, x0: number, x1: number }} Course  gates: every checkpoint, the finish last
 */

/** Light towers, lift and gondola towers and spotlights near a point, as [x, z]. */
function* towers(park, x, z, r) {
    for (let j = Math.floor((z - r) / PYLON_Z) - 1; j <= Math.floor((z + r) / PYLON_Z) + 1; j++) {
        for (let i = Math.floor((x - r) / PYLON_X) - 1; i <= Math.floor((x + r) / PYLON_X) + 1; i++) {
            const p = pylonAt(i, j, park);
            if (p) yield [p.x, p.z];
        }
    }
    for (let k = Math.round((x - r - 6) / LIFT_COL); k <= Math.round((x + r + 6) / LIFT_COL); k++) {
        for (let j = Math.floor((z - 60) / LIFT_BLOCK); j <= Math.floor((z + 60) / LIFT_BLOCK); j++) {
            const L = lift(park, k, j);
            if (L) for (const s of L.sites) yield [L.x, s];
        }
    }
    for (const f of near(x, z, r + 30)) {
        const s = spotFor(f);
        yield [s.x, s.z];
    }
}

const _lifts = new Map();
function lift(park, k, j) {
    const key = k + "," + j;
    if (!_lifts.has(key)) _lifts.set(key, liftAt(k, j, park) || gondolaAt(k, j, park));
    return _lifts.get(key);
}

/** Park features whose cell is near a point. */
function near(x, z, r) {
    const out = [];
    for (let j = Math.floor((z - r) / CELL_Z) - 1; j <= Math.floor((z + r) / CELL_Z); j++) {
        for (let i = Math.floor((x - r) / CELL_X); i <= Math.floor((x + r) / CELL_X); i++) out.push(...cellFeatures(i, j));
    }
    return out;
}

/** Is a box of open snow free of ramps, rails, pipes, gates, trees and towers? */
export function openSnow(world, x, z0, z1, hw) {
    const { park, trees } = world;
    for (let z = z0; z <= z1; z += 20) if (reservedAt(x, z, hw + 4)) return false;
    for (let z = z0; z <= z1; z += 8) for (const v of [-hw, 0, hw]) if (forestDepth(x + v, z) > -3) return false;
    for (let j = Math.floor(z0 / CELL_Z); j <= Math.floor(z1 / CELL_Z); j++) {
        for (let i = Math.floor((x - hw - 7) / CELL_X); i <= Math.floor((x + hw + 7) / CELL_X); i++) if (pipeCell(i, j)) return false;
    }
    const zm = (z0 + z1) / 2, hz = (z1 - z0) / 2;
    for (const k of near(x, zm, Math.max(hz, hw) + 40)) {
        const end = k.L + (k.rail ? k.railLen : 6);
        if (Math.abs(k.x - x) < hw + k.W * 0.5 + 1.5 + Math.abs(k.dx || 0) * end && k.z < z1 + 2 && k.z + end > z0 - 2) return false;
    }
    if (coursesIn(x - hw - 1, z0, x + hw + 1, z1).length) return false;
    for (const [tx, tz] of towers(park, x, zm, Math.max(hz, hw) + 4)) {
        if (Math.abs(tx - x) < hw + 2.5 && tz > z0 - 3 && tz < z1 + 3) return false;
    }
    if (trees) {
        for (const t of [...trees.runsIn(x - hw, z0, x + hw, z1), ...trees.hopsIn(x - hw, z0, x + hw, z1)]) if (t) return false;
    }
    return true;
}

/** Can a post stand here? */
function postClear(world, x, z) {
    if (reservedAt(x, z, 4)) return false;
    for (const k of near(x, z, 45)) {
        const u = (x - k.x) * (k.dx || 0) + (z - k.z) * (k.dz ?? 1), v = (x - k.x) * (k.dz ?? 1) - (z - k.z) * (k.dx || 0);
        if (u > -14 && u < k.L + (k.rail ? k.railLen : 0) + 20 && Math.abs(v) < k.W * 0.5 + 2) return false;
    }
    for (const [tx, tz] of towers(world.park, x, z, 6)) if (Math.hypot(tx - x, tz - z) < 3) return false;
    return !pipeCell(Math.floor(x / CELL_X), Math.floor(z / CELL_Z));
}

/** What the straight line between two points goes through. */
function chord(ax, az, bx, bz) {
    let trees = 0, groomed = 0, ramps = 0, pipe = 0, wet = 0, landmark = 0;
    const n = 24;
    for (let i = 1; i < n; i++) {
        const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
        const l = reservedAt(x, z, 6);
        if (l) landmark++;
        if (l?.kind === "pond") wet++;
        if (forestDepth(x, z) > 2) trees++;
        if (groomSD(x, z) < 0) groomed++;
        if (pipeCell(Math.floor(x / CELL_X), Math.floor(z / CELL_Z))) pipe++;
    }
    for (const k of near((ax + bx) / 2, (az + bz) / 2, Math.abs(bz - az) / 2)) {
        if (k.rail || k.pipe || k.runout) continue;
        const t = (k.z - az) / (bz - az);
        if (t > 0.05 && t < 0.95 && Math.abs(ax + (bx - ax) * t - k.x) < 5) ramps++;
    }
    return { trees: trees / n, groomed: groomed / n, ramps, pipe: pipe / n, wet: wet / n, landmark: landmark / n };
}

const _cache = new Map();

/** The course of run `k`, block `j`, or null where there is no room for a start. */
export function courseAtBlock(world, k, j) {
    const id = "c" + k + "," + j;
    if (_cache.has(id)) return _cache.get(id);
    // A rider already at a start needs the full result immediately.
    const work = surveyCourse(world, k, j);
    let step;
    do { step = work.next(); } while (!step.done);
    return step.value;
}

/** Build far courses incrementally without publishing partial gates. */
export function* surveyCourse(world, k, j) {
    const id = "c" + k + "," + j;
    if (!_cache.has(id)) {
        const course = yield* build(world, k, j, id);
        // A restart or teleport can fill the cache while we are suspended.
        if (!_cache.has(id)) _cache.set(id, course);
    }
    return _cache.get(id);
}

function* build(world, k, j, id) {
    if (j < 0) return null;
    // The start: the first clear shelf in the block, wide enough for four.
    let start = null;
    const z0 = j * BLOCK + 90;
    for (let z = z0; !start && z < z0 + 320; z += 10) {
        yield;
        for (let i = 0; i < 9 && !start; i++) {
            const x = pisteCenter(k, z) + (hash(k * 31 + i, Math.round(z), 401) - 0.5) * 1.3 * pisteHalfWidth(k, z);
            if (openSnow(world, x, z - 12, z + 42, 9)) start = { x, z };
        }
    }
    if (!start) return null;
    const n = 8 + Math.floor(hash(k, j, 402) * 3);
    const gates = [];
    let px = start.x, pz = start.z, length = 0, cuts = 0;
    for (let i = 0; i < n; i++) {
        const last = i === n - 1;
        let best = null, score = -1e9;
        for (let c = 0; c < 14; c++) {
            yield;
            const z = pz + LEG_MIN + (LEG_MAX - LEG_MIN) * hash(k * 7 + c, j * 13 + i, 403);
            const room = pisteHalfWidth(k, z) - (last ? ARCH_HALF + 6 : CP_HALF + 1);
            // Toward either side of the run more than its middle.
            const u = hash(k * 7 + c, j * 13 + i, 404) * 2 - 1;
            const x = pisteCenter(k, z) + Math.sign(u) * Math.pow(Math.abs(u), 0.6) * room;
            const dx = Math.abs(x - px);
            if (dx > 85) continue;
            if (last ? !openSnow(world, x, z - 14, z + 16, ARCH_HALF + 1)
                : !postClear(world, x - CP_HALF, z) || !postClear(world, x + CP_HALF, z)) continue;
            const q = chord(px, pz, x, z);
            const s = Math.min(dx, 55) * 0.02 + Math.min(q.trees, 0.35) * (cuts < 3 ? 5 : -3) + q.ramps * 0.35
                - q.groomed * 1.2 - q.pipe * 12 - q.wet * 30 - q.landmark * 6 + hash(k * 7 + c, j * 13 + i, 405) * 0.5;
            if (s > score) { score = s; best = { x, z, half: last ? ARCH_HALF : CP_HALF, trees: q.trees, ramps: q.ramps }; }
        }
        if (!best) {
            const z = pz + 260;
            best = { x: pisteCenter(k, z), z, half: last ? ARCH_HALF : CP_HALF, trees: 0, ramps: 0 };
        }
        if (best.trees > 0.08) cuts++;
        length += Math.hypot(best.x - px, best.z - pz);
        gates.push(best);
        px = best.x; pz = best.z;
    }
    // Neighbors never share a first word.
    const a = ((k * 5 + j * 3) % FIRST.length + FIRST.length) % FIRST.length, b = Math.floor(hash(k, j, 407) * LAST.length);
    const xs = [start.x, ...gates.map((g) => g.x)];
    return {
        id, name: FIRST[a] + " " + LAST[b], start, gates, length: Math.round(length), par: length / 28,
        x0: Math.min(...xs) - 60, x1: Math.max(...xs) + 60,
    };
}

/** The courses nearest a point, closest start first, each with its distance. */
export function nearestCourses(world, x, z, n = 3) {
    const out = [];
    const k0 = Math.round(x / RUN_PITCH), j0 = Math.floor(z / BLOCK);
    for (let k = k0 - 1; k <= k0 + 1; k++) {
        for (let j = Math.max(0, j0 - 1); j <= Math.max(0, j0) + 1; j++) {
            const course = courseAtBlock(world, k, j);
            if (course) out.push({ course, d: Math.hypot(course.start.x - x, course.start.z - z) });
        }
    }
    return out.sort((a, b) => a.d - b.d).slice(0, n);
}

/** m:ss.cc */
export function clock(s) {
    if (!(s < 6000)) return "No time";
    const c = Math.round(s * 100), m = Math.floor(c / 6000);
    return m + ":" + String(((c % 6000) / 100).toFixed(2)).padStart(5, "0");
}
