/**
 * The line planner: which way down the next 120 m.
 *
 * A strip of snow ahead of the rider is cut into rows ROW_Z apart and lanes
 * LANE_X apart. Every cell has a cost in seconds: slower snow, trees, towers,
 * rails, the edges of ramps, other riders where they will be by then, all
 * scaled by the rider's style. Dynamic programming finds the cheapest way
 * through, bending no harder than a board turns, toward the next checkpoint.
 * It reads only what a player could see: nothing past the strip.
 */

import { groomSD, whalesIn, whaleHeight } from "../../terrain/groom.js";
import { forestDepth } from "../../world/trees.js";
import { CELL_X, CELL_Z, PIPE_LIP, pipeCell } from "../../terrain/park.js";

export const ROWS = 20, LANES = 45;
const ROW_Z = 6, LANE_X = 2;
/** Lanes the line may move across in one row, and what each costs. */
const STEP = 3;
const STEP_COST = [0, 0.012, 0.05, 0.12];
/** Changing direction between rows, per lane of change squared. */
const BEND = 0.02;
/** Clearance kept from a trunk or a pole, past its own radius, m. */
const CLEAR = 1.3;

const N_DIR = STEP * 2 + 1;
const cell = new Float32Array(ROWS * LANES);
const cost = new Float32Array(LANES * N_DIR), cost2 = new Float32Array(LANES * N_DIR);
const from = new Int16Array(ROWS * LANES * N_DIR);
const _whales = [];

/** Add `c` to every cell within `r` of x at row j, fading to 0 at `r + soft`. */
function bump(j, x0, x, r, soft, c) {
    if (j < 0 || j >= ROWS) return;
    const a = Math.max(0, Math.ceil((x - r - soft - x0) / LANE_X)), b = Math.min(LANES - 1, Math.floor((x + r + soft - x0) / LANE_X));
    for (let i = a; i <= b; i++) {
        const d = Math.abs(x0 + i * LANE_X - x) - r;
        cell[j * LANES + i] += d <= 0 ? c : c * 0.12 * (1 - d / soft);
    }
}

/**
 * @param {object} o
 * @param {number} o.x @param {number} o.z where the rider is
 * @param {number} o.dir their heading, rad
 * @param {number} o.speed m/s
 * @param {{groom: number, trees: number, ramps: number}} o.style
 * @param {{x: number, z: number, half: number}} o.goal the next checkpoint
 * @param {{x: number, z: number, half: number}|null} o.after the one past it
 * @param {any} o.npcs the rider system: obstacles, features, pylons
 * @param {any} o.park
 * @param {{x: number, z: number, vx: number, vz: number}[]} o.others riders to go round
 * @param {{x: number, w: number}|null} [o.pull] a lane worth being in for the next rows
 * @param {Float32Array} out ROWS + 1 x positions; row 0 is the rider
 * @returns {number} the cost of the line, for judging how tight it is
 */
export function planLine(o, out) {
    const { x: px, z: pz, style, npcs, park } = o;
    const x0 = px - ((LANES - 1) / 2) * LANE_X;
    const x1 = x0 + (LANES - 1) * LANE_X, zEnd = pz + ROWS * ROW_Z;
    const sp = Math.max(10, o.speed);

    // ---- the snow itself
    for (let j = 0; j < ROWS; j++) {
        const z = pz + (j + 1) * ROW_Z;
        for (let i = 0; i < LANES; i += 2) {
            const x = x0 + i * LANE_X;
            const groomed = groomSD(x, z) < 0;
            const f = groomed ? -1 : forestDepth(x, z);
            const c = (groomed ? 0 : 0.012 + 0.03 * style.groom) + (f > 0 ? 0.09 * style.trees * Math.min(1, f / 6) : 0);
            cell[j * LANES + i] = c;
            if (i + 1 < LANES) cell[j * LANES + i + 1] = c;
        }
    }
    for (const w of whalesIn(x0 - 6, pz - 10, x1 + 6, zEnd + 10, _whales)) {
        for (let j = Math.floor((w.z - w.a - pz) / ROW_Z) - 1; j <= (w.z + w.a - pz) / ROW_Z; j++) {
            if (j >= 0 && whaleHeight(w, w.x, pz + (j + 1) * ROW_Z) > 0) bump(j, x0, w.x, w.b, 2, 0.12);
        }
    }

    // ---- what stands on it
    const solid = (x, z, r) => {
        const j = Math.round((z - pz) / ROW_Z) - 1;
        // Between rows it still has to be missed: both rows near it count.
        const dj = (z - pz) / ROW_Z - 1 - j;
        bump(j, x0, x, r + CLEAR, 2.5, 3);
        if (Math.abs(dj) > 0.2) bump(j + Math.sign(dj), x0, x, r + CLEAR * 0.8, 2, 2.2);
    };
    for (const s of npcs.obstacles) s.forEachSolidNear(x0 - 3, pz + 1, x1 + 3, zEnd + 3, solid);
    for (const t of npcs.night.pylons.values()) {
        if (t.x > x0 - 3 && t.x < x1 + 3 && t.z > pz + 1 && t.z < zEnd + 3) solid(t.x, t.z, 0.5);
    }
    const feature = (k) => {
        if (k.runout) return;
        const dx = k.dx || 0, dz = k.dz ?? 1;
        const len = k.L + (k.rail ? k.railLen : 0);
        if (k.z > zEnd || k.z + len < pz || k.x < x0 - 12 || k.x > x1 + 12) return;
        for (let j = Math.max(0, Math.ceil((k.z - pz) / ROW_Z) - 1); j < ROWS; j++) {
            const u = pz + (j + 1) * ROW_Z - k.z;
            if (u > len + 1) break;
            const cx = k.x + dx * u / dz;
            if (k.pipe) bump(j, x0, cx, k.W * 0.5 + 1, 2, 1.5);
            else if (k.rail) bump(j, x0, cx, 1.1, 1.5, u > k.L ? 0.7 : 0.25);
            else {
                // Up the middle is a jump; the sides are a wall.
                const w = k.W * 0.5;
                bump(j, x0, cx - w, 0.8, 0.8, 0.5);
                bump(j, x0, cx + w, 0.8, 0.8, 0.5);
                bump(j, x0, cx, Math.max(0.6, w - 1), 0.5, -0.14 * style.ramps);
            }
        }
    };
    npcs.eachFeature(x0, pz - 20, x1, zEnd, feature);
    for (const k of park.built || []) feature(k);
    for (let cj = Math.floor(pz / CELL_Z); cj <= Math.floor(zEnd / CELL_Z); cj++) {
        for (let ci = Math.floor(x0 / CELL_X); ci <= Math.floor(x1 / CELL_X); ci++) {
            if (!pipeCell(ci, cj)) continue;
            for (let j = 0; j < ROWS; j++) {
                const z = pz + (j + 1) * ROW_Z;
                if (z > cj * CELL_Z - 6 && z < (cj + 1) * CELL_Z + 6) bump(j, x0, (ci + 0.5) * CELL_X, PIPE_LIP + 1, 2, 1.5);
            }
        }
    }
    // Riders, where they will be when this one gets there.
    for (const r of o.others) {
        const dz = r.z - pz, rel = sp - r.vz;
        if (dz < -2 || dz > 60) continue;
        const t = rel > 1 ? dz / rel : dz < 4 ? 0 : 9;
        if (t > 4) continue;
        const j = Math.round((dz + r.vz * t) / ROW_Z) - 1, x = r.x + r.vx * t;
        for (let q = Math.max(0, j - 1); q <= j + 1; q++) bump(q, x0, x, 1.7, 1.5, 0.5);
    }
    if (o.pull) for (let j = 0; j < 4; j++) for (let i = 0; i < LANES; i++) cell[j * LANES + i] += Math.min(6, Math.abs(x0 + i * LANE_X - o.pull.x)) * o.pull.w;

    // ---- the checkpoint, if it is on the strip
    const g = o.goal;
    const gj = (g.z - pz) / ROW_Z - 1;
    let ex = g.x, ez = g.z, eh = g.half;
    if (gj < ROWS) {
        const j = Math.max(0, Math.min(ROWS - 1, Math.round(gj)));
        for (let i = 0; i < LANES; i++) {
            const d = Math.abs(x0 + i * LANE_X - g.x) - (g.half - 2);
            if (d > 0) cell[j * LANES + i] += 40 + d;
        }
        if (o.after) { ex = o.after.x; ez = o.after.z; eh = o.after.half; }
    }

    // ---- cheapest way through: state is a lane and the step that led to it
    cost.fill(1e9);
    const mid = (LANES - 1) / 2;
    const slope0 = Math.max(-STEP, Math.min(STEP, Math.round((Math.tan(Math.max(-1.1, Math.min(1.1, o.dir))) * ROW_Z) / LANE_X)));
    cost[mid * N_DIR + slope0 + STEP] = 0;
    for (let j = 0; j < ROWS; j++) {
        cost2.fill(1e9);
        for (let i = 0; i < LANES; i++) {
            for (let d = 0; d < N_DIR; d++) {
                const c = cost[i * N_DIR + d];
                if (c >= 1e9) continue;
                for (let e = 0; e < N_DIR; e++) {
                    const s = e - STEP, ni = i + s;
                    if (ni < 0 || ni >= LANES) continue;
                    const bend = e - d;
                    if (bend > 2 || bend < -2) continue;
                    const nc = c + cell[j * LANES + ni] + STEP_COST[s < 0 ? -s : s] + BEND * bend * bend;
                    const k = ni * N_DIR + e;
                    if (nc < cost2[k]) {
                        cost2[k] = nc;
                        from[j * LANES * N_DIR + k] = i * N_DIR + d;
                    }
                }
            }
        }
        cost.set(cost2);
    }
    // The end of the strip should leave the way to the next gate open.
    let best = -1, bc = 1e9;
    const rest = Math.max(1, ez - zEnd);
    for (let i = 0; i < LANES; i++) {
        const off = Math.max(0, Math.abs(x0 + i * LANE_X - ex) - (eh - 3));
        const need = off / rest;
        const c = off * 0.004 + (need > 0.3 ? (need - 0.3) * 4 : 0) + need * 0.5;
        for (let d = 0; d < N_DIR; d++) {
            const t = cost[i * N_DIR + d] + c;
            if (t < bc) { bc = t; best = i * N_DIR + d; }
        }
    }
    for (let j = ROWS - 1; j >= 0; j--) {
        out[j + 1] = x0 + Math.floor(best / N_DIR) * LANE_X;
        best = from[j * LANES * N_DIR + best];
    }
    out[0] = px;
    return bc;
}

/** The point `dist` metres down a planned line that started at depth z0. */
export function along(line, z0, z, dist, out) {
    const t = Math.max(0, Math.min(ROWS - 0.001, (z + dist - z0) / ROW_Z));
    const i = Math.floor(t), k = t - i;
    out.x = line[i] + (line[i + 1] - line[i]) * k;
    out.z = z0 + t * ROW_Z;
    return out;
}
