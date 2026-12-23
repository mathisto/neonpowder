/**
 * Where the flags and staked banners stand: a pure function of the place, asked
 * for by cell of the park and by nobody who places anything else, so the mountain
 * is the one it was. Every cluster is one sponsor's, that of the feature beside it.
 *
 * They stand beside where people ride and never on it: clear of every run-in,
 * ramp, rail, landing, pipe and whale here, and of the slaloms, trees, lifts and
 * light towers by what terrain/railMeshes.js passes in. Where a
 * stretch of a groomed run has none, a row of three stands along its edge.
 */

import { sponsorOf } from "../../brands/assign.js";
import { seededHash, WORLD_SEED } from "../../core/worldSeed.js";
import { CELL_X, CELL_Z, cellFeatures, PIPE_LIP } from "../../terrain/park.js";
import { groomColumn, groomSD, runFrame, whaleUnder } from "../../terrain/groom.js";
import { landmarkCell, laneHalf, reservedAt } from "../../world/reserve.js";
import { kickerBrand } from "./sponsors.js";

/**
 * @typedef {{ x: number, z: number, yaw: number, size: number }} Flag
 * @typedef {{ xa: number, za: number, xb: number, zb: number, high: number, wide: boolean }} Banner
 * @typedef {{ key: string, brand: number, x: number, z: number, flags: Flag[], banners: Banner[] }} Cluster
 */

/** The start is left as it is: half its width and its end, m. */
const START_X = 34, START_Z = 96;
/** Of the kickers and single rails that could have flags, the share that do. */
const KICKERS = 0.8, RAILS = 0.7;
/** A row beside a run stands at least this far from other clusters, m. */
const APART_X = 34, APART_Z = 62;

const chance = (a, b, n) => seededHash(WORLD_SEED, a, b, 6311 + n);

/** Is (x, z) clear of the start and of all that is ridden in the park? `own`: a feature whose sides were allowed for already. */
export function freeSnow(x, z, own = null, half = 0.5) {
    if (Math.abs(x) < START_X && z > -60 && z < START_Z) return false;
    const ci = Math.floor(x / CELL_X), cj = Math.floor(z / CELL_Z);
    for (let j = cj - 1; j <= cj + 1; j++) {
        for (let i = ci - 1; i <= ci + 1; i++) {
            for (const k of cellFeatures(i, j)) {
                if (k === own || k.big) continue;
                const dx = x - k.x, dz = z - k.z, u = dx * (k.dx || 0) + dz * (k.dz ?? 1), v = Math.abs(dx * (k.dz ?? 1) - dz * (k.dx || 0));
                if (k.pipe) { if (u > -30 && u < k.L + 12 && v < PIPE_LIP + 1.6 + half) return false; continue; }
                const end = k.L + (k.rail ? k.railLen : 0);
                // A landing widens as it goes.
                if (u > -48 && u < end + (k.rail ? 22 : 52) && v < k.W * 0.5 + 1.2 + half + 0.05 * Math.max(0, u - end)) return false;
            }
        }
    }
    return !whaleUnder(x, z);
}

/** A cluster's builder: flags in pairs or rows, only where there is room. */
class Made {
    constructor(key, brand, x, z) {
        this.key = key; this.brand = brand; this.x = x; this.z = z;
        /** @type {Flag[]} */ this.flags = [];
        /** @type {Banner[]} */ this.banners = [];
    }

    /** Flags at all of these places [x, z], or none. Are they there? */
    stand(at, ok, size = 1) {
        if (!at.every(([x, z]) => ok(x, z))) return false;
        for (const [x, z] of at) this.flags.push({ x, z, size, yaw: (chance(Math.round(x), Math.round(z), 1) - 0.5) * 0.5 });
        return true;
    }
}

function besideFeature(k, ok) {
    const at = (u, v) => [k.x + u * k.dx + v * k.dz, k.z + u * k.dz - v * k.dx];
    const pairs = (c, us, v, size) => { for (const u of us) c.stand([at(u, -v), at(u, v)], (x, z) => ok(x, z, k), size); };
    if (k.big) {
        // The avenue: between the arches, outside the chevrons.
        const c = new Made("d" + k.key, kickerBrand(k), k.x, k.z - 40), z0 = landmarkCell(k.ci, k.cj).z0;
        for (const u of [14, 46, 78, 110]) c.stand([-1, 1].map((m) => [k.x + m * (laneHalf(1, u) + 4.4), z0 + u]), () => true, 1.3);
        return c;
    }
    if (k.n > 0 && !(k.n === 2 && !k.rail)) return null;
    if (chance(k.ci, k.cj, 10 + (k.n || 0)) >= (k.rail ? RAILS : KICKERS)) return null;
    // A bare kicker stays bare. A rail has no banner to disagree with.
    const brand = k.rail ? sponsorOf("kicker", [k.ci, k.cj]) : kickerBrand(k);
    if (brand < 0) return null;
    const c = new Made("d" + k.key, brand, k.x, k.z);
    pairs(c, k.rail ? [-6] : k.H > 1.8 ? [-3, -13] : [-4], k.W * 0.5 + 2.3, k.H > 2 ? 1.12 : 1);
    return c;
}

function besidePipe(k, ok) {
    const c = new Made("d" + k.key, sponsorOf("kicker", [k.ci, k.cj]), k.x, k.z + 40), free = (x, z) => ok(x, z, k);
    // Behind the deck, 2 m clear of who rides along its middle; on its edge where there is no room.
    const pair = (u) => [4.3, 3, 2.6].some((v) => c.stand([-1, 1].map((m) => [k.x + m * (PIPE_LIP + v), k.z + u]), free));
    if (k.top) {
        // Who comes down the hill reads the ends of the decks first.
        for (const m of [-1, 1]) {
            const x = k.x + m * (PIPE_LIP + 2.9);
            if (free(x, k.z + 7)) c.banners.push({ xa: x - 1.7, za: k.z + 7, xb: x + 1.7, zb: k.z + 7, high: 1.0, wide: false });
        }
        pair(3);
    }
    for (let u = k.top ? 34 : 14; u < k.L - 12; u += 40) {
        pair(u);
        // Along the back of both decks, two names and then snow: the deck by the coping is
        // where riders drop in and come down.
        for (const m of [-1, 1]) {
            const x = k.x + m * (PIPE_LIP + 2.9);
            for (const s of [7, 14]) {
                if (u + s + 6 > k.L - 10) continue;
                const a = k.z + u + s, b = a + 6, up = m > 0;
                c.banners.push({ xa: x, za: up ? b : a, xb: x, zb: up ? a : b, high: 0.9, wide: true });
            }
        }
    }
    if (k.bot) pair(k.L - 4);
    return c;
}

/** Pairs down both sides of the lane to a pond or a tunnel, and on from it, by m from the top. */
const LANES = { pond: [26, 62, 98, 268, 318], tunnel: [22, 54, 190] };
function besideLane(s) {
    const c = new Made("d" + s.key, sponsorOf("kicker", [s.ci, s.cj]), s.x, s.z0 + 60);
    for (const u of LANES[s.kind] || []) c.stand([-1, 1].map((m) => [s.x + m * (laneHalf(s.k, u) + 2.2), s.z0 + u]), () => true, 1.1);
    return c;
}

const _host = new Map(), _row = new Map();
const keep = (map, key, make) => {
    let v = map.get(key);
    if (v !== undefined) return v;
    if (map.size > 4000) map.clear();
    map.set(key, (v = make()));
    return v;
};

/** The clusters beside the features of cell (ci, cj). */
function hosted(ci, cj, ok) {
    return keep(_host, ci + "," + cj, () => {
        const mark = landmarkCell(ci, cj), all = mark && mark.ci === ci && mark.cj === cj ? [besideLane(mark)] : [];
        for (const k of cellFeatures(ci, cj)) if (!k.runout) all.push(k.pipe ? besidePipe(k, ok) : besideFeature(k, ok));
        return all.filter((c) => c && (c.flags.length || c.banners.length));
    });
}

/** A row along the run in column ci, where a stretch of it has nothing else. */
function row(ci, cj, ok) {
    return keep(_row, ci + "," + cj, () => {
        // Off the groomed runs there are fewer.
        if (cj < 0 || (!groomColumn(ci) && chance(ci, cj, 21) > 0.6)) return null;
        const f = { x: 0, half: 0 }, near = [];
        for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 2; i <= ci + 2; i++) near.push(...hosted(i, j, ok));
        const first = chance(ci, cj, 20) < 0.5 ? -1 : 1;
        for (let n = 0; n < 12; n++) {
            const z = (cj + 0.08 + 0.07 * n) * CELL_Z, m = n & 1 ? -first : first;
            runFrame(ci, z, f);
            if (reservedAt(f.x, z, 12)) continue;
            if (near.some((c) => c.flags.some((q) => Math.abs(q.x - f.x) < APART_X && Math.abs(q.z - z) < APART_Z))) continue;
            const c = new Made(`w${ci},${cj}`, sponsorOf("kicker", [ci, cj]), f.x + m * f.half, z), at = [];
            for (let i = 0; i < 3; i++) { runFrame(ci, z + i * 7, f); at.push([f.x + m * (f.half + 1.5), z + i * 7]); }
            // The next run may lie right beside this one.
            c.stand(at, (x, q) => groomSD(x, q) > 0.8 && ok(x, q));
            if (c.flags.length) return c;
        }
        return null;
    });
}

/**
 * Every cluster with its middle in or near the rectangle.
 * @param {(x: number, z: number, own?: any) => boolean} [ok] whether a flag may stand there: `freeSnow` and what
 *   else its caller knows of. Its answer is kept, so it must always be the same.
 * @returns {Generator<Cluster>}
 */
export function* dressingIn(x0, z0, x1, z1, ok = freeSnow) {
    for (let cj = Math.floor(z0 / CELL_Z); cj <= Math.floor(z1 / CELL_Z); cj++) {
        for (let ci = Math.floor(x0 / CELL_X); ci <= Math.floor(x1 / CELL_X); ci++) {
            yield* hosted(ci, cj, ok);
            const c = row(ci, cj, ok);
            if (c) yield c;
        }
    }
}

// The next full row can cost several ms of placement tests. Warm one
// column per tick in the same caches used by dressingIn. No meshes or
// buffers are created, and a miss still computes synchronously as before.
export function warmDressing(x, z, column, ok) {
    const i = Math.floor(x / CELL_X) + column, j = Math.floor(z / CELL_Z) + 1;
    hosted(i, j, ok);
    row(i, j, ok);
}
