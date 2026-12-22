/**
 * Where the machines are: pure placement from the hash of the place, so the
 * same stretch of mountain always has the same gondolas and snowcats.
 *
 * Gondolas stand on the chairlifts' column boundaries (x = 56 k), which light
 * towers keep off, in the 1000 m blocks that hold no chairlift. One always
 * stands beside the first big jump, on the nearest boundary with no chairlift.
 *
 * Snowcats work the groomed runs. A cat drives a loop, up one pass and down the
 * next, in the longest stretch of each 480 m of a run that has nothing in it: no
 * park feature with its run-in and landing, no slalom, whale, light tower,
 * chairlift or gondola.
 */

import { CELL_X, hash } from "../../terrain/park.js";
import { groomColumn, groomSD, runFrame, whalesIn } from "../../terrain/groom.js";
import { coursesIn } from "../../world/slalom.js";
import { spotFor, pylonAt } from "../../world/night.js";
import { reserveCuts, reservedAt } from "../../world/reserve.js";
import { COL, BLOCK, liftAt, siteClear, overClear, OVER_L, OVER_RUNIN } from "../../world/lifts.js";

// ---------------------------------------------------------------- gondolas

/** Share of the blocks with no chairlift that hold a gondola, and on the boundary under the start. */
const P_GONDOLA = 0.6;
const P_CENTER = 1;
/** Half the distance between the two cables, m. */
export const CABLE_HALF = 3.4;
const SPAN_MIN = 85;
const SPAN_MAX = 135;
/** Longest span allowed, to carry the line over something in the way. */
const SPAN_FAR = 210;
const LINE_MIN = 300;
/** A ramp under a cable starts this far below a tower, and throws the rider onto it this far past its lip. */
const RAMP_AFTER = 20;
export const RAMP_THROW = 24;

/** Boundaries tried for the gondola near the start, in order: clear of the first jump (world/reserve.js). */
const FIRST = [2, -2, 3, -3];

const _gondolas = new Map();

/** The gondola in column k, block j, or null. Cached. */
export function gondolaAt(k, j, park) {
    const key = k * 4096 + j;
    let G = _gondolas.get(key);
    if (G === undefined) {
        if (_gondolas.size > 4000) _gondolas.clear();
        G = place(k, j, park);
        _gondolas.set(key, G);
    }
    return G;
}

function place(k, j, park) {
    const first = j === 0 && k === FIRST.find((c) => !liftAt(c, 0, park));
    if (!first && hash(k, j, 171) >= (k === 0 ? P_CENTER : P_GONDOLA)) return null;
    if (k === 0 && j < 0) return null;
    if (liftAt(k, j, park)) return null;
    const x = k * COL + (hash(k, j, 172) - 0.5) * 2;
    const half = CABLE_HALF;
    let z0 = j * BLOCK + 60 + 160 * hash(k, j, 173);
    let z1 = Math.min(z0 + 520 + 360 * hash(k, j, 174), (j + 1) * BLOCK - 50);
    if (first) { z0 = 300; z1 = 940; }

    // Ramp spotlights stand to the height of the cabins: keep the longest
    // stretch with none of them under the line.
    const cuts = [];
    for (const f of park.featuresIn(x - 30, z0 - 30, x + 30, z1 + 30)) {
        const s = spotFor(f);
        if (Math.abs(s.x - x) < half + 3 && s.z > z0 - 12 && s.z < z1 + 12) cuts.push(s.z);
    }
    reserveCuts(x, z0, z1, half + 7, cuts);
    cuts.sort((a, b) => a - b);
    let best = [z0, z0], a = z0;
    for (const c of [...cuts, Infinity]) {
        const b = Math.min(z1, c - 10);
        if (b - a > best[1] - best[0]) best = [a, b];
        a = Math.max(a, c + 10);
    }
    [z0, z1] = best;
    if (z1 - z0 < LINE_MIN) return null;

    const sites = [];
    for (let z = z0; z < z0 + 260; z += 4) if (siteClear(park, x, z, half, true)) { sites.push(z); break; }
    if (!sites.length) return null;
    for (let i = 0; i < 20; i++) {
        const last = sites[sites.length - 1];
        const want = last + SPAN_MIN + (SPAN_MAX - SPAN_MIN) * hash(k, j, 180 + i);
        let got = null;
        if (want < z1 - 60) {
            for (let d = 0; d <= SPAN_FAR && got === null; d += 4) {
                for (const z of d ? [want + d, want - d] : [want]) {
                    if (z < last + SPAN_MIN * 0.7 || z > last + SPAN_FAR || z > z1 - 60) continue;
                    if (siteClear(park, x, z, half, false)) { got = z; break; }
                }
            }
        }
        if (got === null) break;
        sites.push(got);
    }
    // The bottom station: as near the end as it can stand.
    const last = sites[sites.length - 1];
    let end = null;
    for (let z = Math.min(z1, last + SPAN_FAR); z > last + 50 && end === null; z -= 4) if (siteClear(park, x, z, half, true)) end = z;
    if (end !== null) sites.push(end);
    else while (sites.length > 2 && !siteClear(park, x, sites[sites.length - 1], half, true)) sites.pop();
    if (sites.length < 4 || sites[sites.length - 1] - sites[0] < LINE_MIN) return null;

    const upSide = hash(k, j, 175) < 0.5 ? -1 : 1;
    // Ramps under the cables: the downhill one first, whose cabins move with the rider.
    const ramps = [];
    for (let i = 1; i < sites.length - 2 && ramps.length < 3; i++) {
        const side = ramps.length === 1 ? upSide : -upSide;
        const z = sites[i] + RAMP_AFTER, rx = x + side * half;
        if (sites[i + 1] - z < OVER_L + RAMP_THROW + 25) continue;
        if (overClear(park, rx, z - OVER_RUNIN - 6, z + OVER_L + RAMP_THROW + 10)) ramps.push({ span: i, side, x: rx, z });
    }
    return {
        key: "g" + k + "," + j, k, j, x, half, sites, upSide, ramps,
        phase: hash(k, j, 176), first,
        /** Ground and cable height per site, from the CPU mirror (NaN until known). */
        g: null, H: null, cpu: -1,
    };
}

// ---------------------------------------------------------------- snowcats

/** Half the distance between the two passes a cat drives, m. */
export const PASS = 2.9;
/** Room a cat needs either side of the loop's center line, m. */
const CAT_ROOM = PASS + 2.6;
export const CAT_BLOCK = 480;
const CAT_MIN = 44;
const CAT_MAX = 170;
const P_CAT = 0.9;
/** Snow kept clear above a feature's foot and below its end, m. */
const RUNIN = 20;
const RUNOUT = 38;

const _cats = new Map();
const _frame = { x: 0, half: 0 };

/** Center of the loop in column ci at z. In the start apron it keeps off the middle, where the rider drops in. */
export function catLine(ci, z) {
    const x = runFrame(ci, z, _frame).x;
    return ci === 0 && z < 150 ? Math.max(x, 11) : x;
}

/** The loops cats drive in column ci, block cb: [{ key, ci, z0, z1 }]. Cached. */
export function catRuns(ci, cb, park) {
    const key = ci * 4096 + cb;
    let r = _cats.get(key);
    if (r === undefined) {
        if (_cats.size > 2000) _cats.clear();
        r = findRuns(ci, cb, park);
        _cats.set(key, r);
    }
    return r;
}

function findRuns(ci, cb, park) {
    const out = [];
    if (!groomColumn(ci) || cb < 0) return out;
    let z0 = cb * CAT_BLOCK;
    const z1 = z0 + CAT_BLOCK;
    if (ci === 0 && cb === 0) {
        // One in view of the start.
        out.push({ key: "c0", ci, z0: 52, z1: 112 });
        z0 = 160;
    }
    if (hash(ci, cb, 181) >= P_CAT && !(ci === 0 && cb < 4)) return out;
    let best = null, start = null;
    for (let z = z0; z <= z1; z += 4) {
        const ok = z < z1 - 4 && clearAt(ci, z, park);
        if (ok && start === null) start = z;
        if (!ok && start !== null) {
            if (!best || z - start > best[1] - best[0]) best = [start, z - 4];
            start = null;
        }
    }
    if (best && best[1] - best[0] >= CAT_MIN) {
        const extra = Math.max(0, best[1] - best[0] - CAT_MAX) * hash(ci, cb, 182);
        const a = best[0] + extra;
        out.push({ key: "c" + ci + "," + cb, ci, z0: a, z1: Math.min(best[1], a + CAT_MAX) });
    }
    return out;
}

/** Can a cat work both passes at z? */
function clearAt(ci, z, park) {
    const x = catLine(ci, z);
    if (groomSD(x - CAT_ROOM, z) > -0.6 || groomSD(x + CAT_ROOM, z) > -0.6) return false;
    if (reservedAt(x, z, CAT_ROOM + 3)) return false;
    for (const f of park.featuresIn(x - 30, z - 90, x + 30, z + 60)) {
        const dx = x - f.x, dz = z - f.z, sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
        const u = dx * sy + dz * cy, v = dx * cy - dz * sy;
        const end = f.L + (f.rail ? f.railLen : 0.7 * f.H);
        if (u > -RUNIN && u < end + (f.runout ? 6 : f.rail ? 24 : RUNOUT) && Math.abs(v) < f.W * 0.5 + CAT_ROOM + 1) return false;
        const s = spotFor(f);
        if (Math.abs(s.x - x) < CAT_ROOM + 1 && Math.abs(s.z - z) < 9) return false;
    }
    if (coursesIn(x - CAT_ROOM - 1, z - 14, x + CAT_ROOM + 1, z + 14).length) return false;
    for (const w of whalesIn(x - 30, z - 40, x + 30, z + 40)) if (Math.abs(w.z - z) < w.a + 9) return false;
    for (let cj = Math.floor((z - 9) / 70); cj <= Math.floor((z + 9) / 70); cj++) {
        for (let k = Math.floor((x - 9) / COL); k <= Math.floor((x + 9) / COL); k++) {
            const p = pylonAt(k, cj, park);
            if (p && Math.abs(p.x - x) < CAT_ROOM + 1 && Math.abs(p.z - z) < 9) return false;
        }
    }
    const k = Math.round(x / COL), j = Math.floor(z / BLOCK);
    if (Math.abs(x - k * COL) < CAT_ROOM + 11) {
        const L = liftCached(k, j, park) || gondolaAt(k, j, park);
        if (L && z > L.sites[0] - 45 && z < L.sites[L.sites.length - 1] + 20) return false;
    }
    return true;
}

const _lifts = new Map();
function liftCached(k, j, park) {
    const key = k * 4096 + j;
    if (!_lifts.has(key)) {
        if (_lifts.size > 2000) _lifts.clear();
        _lifts.set(key, liftAt(k, j, park));
    }
    return _lifts.get(key);
}

export { CELL_X };
