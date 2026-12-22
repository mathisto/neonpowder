/**
 * Where the lodges and the billboards stand: pure placement from the hash of the
 * place, like everything else on the mountain, so the same seed always has the
 * same ones.
 *
 * Nothing here is ever asked by the code that places the rest. A lodge or a
 * board looks at what is already there and stands where there is room; if there
 * is none in its stretch of run, there is no lodge there. So the mountain is the
 * one it was before, tree for tree, and no random sequence has a new draw in it.
 *
 * Trees grow outside the runs' edges only (`forestDepth` >= 0), so everything
 * here stands inside them and no tree ever has to give way.
 */

import { CELL_X, CELL_Z, hash, pipeCell } from "../../terrain/park.js";
import { groomSD, whalesIn } from "../../terrain/groom.js";
import { forestDepth, pisteCenter, pisteHalfWidth } from "../../world/trees.js";
import { coursesIn } from "../../world/slalom.js";
import { COL, BLOCK, OVER_GAP, OVER_L, OVER_LANDING, OVER_RUNIN, liftAt } from "../../world/lifts.js";
import { spotFor } from "../../world/night.js";
import { landmarkCell } from "../../world/reserve.js";
import { WORLD_SEED } from "../../core/worldSeed.js";
import { brandAt, brandIndex, pickBrand } from "../../brands/assign.js";
import { gondolaAt } from "../machines/place.js";
import { BLOCK as RACE_BLOCK, courseAtBlock } from "../rivals/courses.js";

/** One lodge at most in this much of each run, m. */
export const LODGE_BLOCK = 1000;
/** One board at most in this much of each run, m. */
export const BOARD_BLOCK = 180;
/** The runs are this far apart (world/trees.js). */
export const RUN_PITCH = 300;

/** Ground plan of a lodge in its own frame: x across, z down the hill, the deck at the uphill end, m. */
export const LODGE = { X: 5, Z0: -4.2, Z1: 4.2, DECK_X: 6, DECK_Z: -9, EAVE: 0.9 };
/** A board: half its width, the height of its lower edge and its upper one. */
export const BOARD = { X: 3.1, POST_X: 2.2, LOW: 2.3, HIGH: 5.4 };

/** The same plan as circles [x, z, r], for keeping clear of things. */
const LODGE_ROOM = [[-2.9, -6.4, 3.5], [2.9, -6.4, 3.5], [-2.9, -2, 3.5], [2.9, -2, 3.5], [-2.9, 2.2, 3.5], [2.9, 2.2, 3.5]];
const BOARD_ROOM = [[-2, 0, 1.6], [0, 0, 1.6], [2, 0, 1.6]];

/** Free snow around a lodge and a board, past everything's own room, m. */
const LODGE_GAP = 1, BOARD_GAP = 1.5;
/** Lodges on two runs are never nearer than this, m. */
const APART = 200;
/** Two boards of one sponsor are never nearer than this, m; on two runs, not even this far. */
export const SAME = 230;
export const IN_SIGHT = 420;
/** The start: nothing here (x half-width, z from, z to). */
const START = [34, -60, 95];
/** An avalanche runs down the middle of the run (features/avalanche): keep off it, m. */
export const MIDDLE = 24;
/** The flight of a rider who goes straight off a kicker (world/trees.js has the same). */
export const FLIGHT = 185;
const PYLON_X = 56, PYLON_Z = 70;

const _lifts = new Map();
/** The lift or gondola in a column, as the strip it keeps, or null. */
function line(k, j, park) {
    const key = k * 4096 + j;
    let s = _lifts.get(key);
    if (s === undefined) {
        const L = liftAt(k, j, park), G = L ? null : gondolaAt(k, j, park), a = L || G;
        s = a && {
            x: a.x, w: a.half + (L ? 7 : 6.5),
            z0: a.sites[0] - (OVER_GAP + OVER_L + OVER_RUNIN), z1: a.sites[a.sites.length - 1] + OVER_LANDING,
        };
        if (_lifts.size > 2000) _lifts.clear();
        _lifts.set(key, s);
    }
    return s;
}

/** Distance from a point to a segment. */
function toSegment(x, z, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/**
 * What a round footprint at (x, z) would be in the way of, or null.
 * @param {{ park: any, trees: any }} world
 * @param {number} r its radius, m
 * @returns {string|null}
 */
export function conflict(world, x, z, r) {
    const { park, trees } = world;
    if (Math.abs(x) < START[0] + r && z > START[1] - r && z < START[2] + r) return "start";
    if (forestDepth(x, z) > -r - 1.5) return "trees";
    const k = Math.round(x / RUN_PITCH);
    if (Math.abs(x - pisteCenter(k, z)) < MIDDLE + r) return "middle";
    if (groomSD(x, z) < 1.2 + r) return "groomed run";
    for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
        const ci = Math.floor((x + dx) / CELL_X), cj = Math.floor((z + dz) / CELL_Z);
        if (landmarkCell(ci, cj)) return "landmark";
        if (pipeCell(ci, cj)) return "pipe";
    }
    for (const f of park.featuresIn(x - 70, z - FLIGHT - 40, x + 70, z + 60)) {
        const dx = x - f.x, dz = z - f.z, sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
        const u = dx * sy + dz * cy, v = Math.abs(dx * cy - dz * sy);
        const end = f.L + (f.rail ? f.railLen : 0);
        // The trees' own rule: run-in, ramp or rail, and a landing that widens.
        if (u > -50 - r && u < end + 40 + r && v < f.W * 0.5 + 6 + r + 0.13 * Math.max(0, u - end)) return f.rail ? "rail" : "kicker";
        if (!f.rail && !f.pipe && u > 0 && u < end + FLIGHT + r && v < 4.6 + r) return "flight";
        const s = spotFor(f);
        if (Math.hypot(x - s.x, z - s.z) < r + 2) return "spotlight";
    }
    if (coursesIn(x - r - 3, z - r - 8, x + r + 3, z + r + 6).length) return "slalom";
    for (let cj = Math.floor((z - r - 80) / PYLON_Z); cj <= Math.floor((z + r + 40) / PYLON_Z); cj++) {
        for (let ci = Math.floor((x - r - 7) / PYLON_X); ci <= Math.floor((x + r + 7) / PYLON_X); ci++) {
            const p = trees.pylon(ci, cj);
            if (!p) continue;
            const dx = Math.abs(p.x - x), dz = z - p.z;
            if (Math.hypot(dx, dz) < r + 2.5) return "light tower";
            if (p.ramp && dx < 5 + r && dz > -(OVER_GAP + OVER_L + OVER_RUNIN) - r && dz < OVER_LANDING + 36 + r) return "tower ramp";
        }
    }
    const c = Math.round(x / COL);
    for (let i = c - 1; i <= c + 1; i++) {
        for (let j = Math.floor((z - 60) / BLOCK); j <= Math.floor((z + 60) / BLOCK); j++) {
            const L = line(i, j, park);
            if (L && Math.abs(x - L.x) < L.w + r && z > L.z0 - r && z < L.z1 + r) return "lift";
        }
    }
    if (trees.runsIn(x - r - 2, z - r - 25, x + r + 2, z + r + 6).length) return "tree run";
    if (trees.hopsIn(x - r - 2, z - r - 30, x + r + 2, z + r + 6).length) return "tree hop";
    for (const w of whalesIn(x - 20, z - 30, x + 20, z + 45)) {
        if (Math.hypot((x - w.x) / (w.b + r + 2), (z - w.z) / (w.a + r + 8)) < 1 || Math.hypot(x - w.gx, z - w.gz) < r + 3) return "whale";
    }
    for (let j = Math.floor(z / RACE_BLOCK) - 3; j <= Math.floor(z / RACE_BLOCK); j++) {
        const race = courseAtBlock(world, k, j);
        if (race && onRace(race, x, z, r)) return "race";
    }
    return null;
}

/** On a race's start, in a gate, or on the straight line from one to the next. */
function onRace(race, x, z, r) {
    let a = race.start;
    if (Math.abs(x - a.x) < 11 + r && z > a.z - 14 - r && z < a.z + 44 + r) return true;
    for (const g of race.gates) {
        if (Math.abs(z - g.z) < 16 + r && Math.abs(x - g.x) < g.half + 3 + r) return true;
        if (toSegment(x, z, a.x, a.z, g.x, g.z) < 5 + r) return true;
        a = g;
    }
    return false;
}

/** Is all of a plan clear, stood at (x, z) and turned by `yaw`? */
function roomFor(world, plan, gap, x, z, yaw) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const [px, pz, r] of plan) if (conflict(world, x + px * c + pz * s, z - px * s + pz * c, r + gap)) return false;
    return true;
}

// ------------------------------------------------------------------ lodges
const _lodges = new Map(), _boards = new Map();

/**
 * The lodge of run `k` in block `j`, or null. `side` is which side of the run it
 * is on, `yaw` its turn: the deck and the front look up the hill, a little toward
 * the run.
 * @returns {{ key: string, x: number, z: number, yaw: number, side: number, look: number, signs: number[] } | null}
 */
export function lodgeAt(world, k, j) {
    const found = _lodges.get("l" + k + "," + j);
    if (found !== undefined) return found;
    const work = findLodge(world, k, j);
    for (;;) {
        const s = work.next();
        if (s.done) return s.value;
    }
}

/** The same search in small steps, for doing it between frames. Its value is the lodge. */
export function* findLodge(world, k, j) {
    if (j < 0) return null;
    const key = "l" + k + "," + j;
    if (_lodges.has(key)) return _lodges.get(key);
    let found = null;
    // Two runs can come close together: those of odd number give way to their neighbors.
    const others = [];
    if (k & 1) {
        for (const dk of [-1, 1]) {
            for (const dj of [-1, 0, 1]) {
                const l = yield* findLodge(world, k + dk, j + dj);
                if (l) others.push(l);
            }
        }
    }
    const first = k === 0 && j === 0;
    // A new rider meets the first one early.
    const z0 = j * LODGE_BLOCK + (first ? 170 : 90), span = first ? 780 : LODGE_BLOCK - 180, n = first ? 130 : 136;
    const from = first ? 0 : hash(k, j, 501), side0 = hash(k, j, 502) < 0.5 ? -1 : 1;
    const turn = 0.2 + 0.24 * hash(k, j, 503);
    for (let i = 0; i < n && !found; i++) {
        const z = z0 + ((from + i / n) % 1) * span;
        for (let c = 0; c < 26 && !found; c++) {
            // By the trees if there is room, else a little farther out on the snow.
            const side = c & 1 ? -side0 : side0, x = pisteCenter(k, z) + side * (pisteHalfWidth(k, z) - 13.5 - 3 * (c >> 1));
            if (!roomFor(world, LODGE_ROOM, LODGE_GAP, x, z, side * turn) || others.some((l) => Math.hypot(l.x - x, l.z - z) < APART)) continue;
            found = { key, kind: "lodge", k, j, x, z, yaw: side * turn, side, look: hash(k, j, 504), signs: signsOf(k, j) };
        }
        yield;
    }
    _lodges.set(key, found);
    return found;
}

const MUG = brandIndex("thirdthermos"), MUTUAL = brandIndex("lastrun"), LONGABOUT = brandIndex("longway");

/**
 * Who has its name on a lodge: five posters, then who rents out its skis. All
 * six differ, and none is one of the three with a sign of its own there.
 */
function signsOf(k, j) {
    const out = [], not = [MUG, MUTUAL, LONGABOUT];
    for (let i = 0; i < 6; i++) {
        const b = pickBrand((WORLD_SEED ^ Math.floor(hash(k, j, 505 + i) * 4294967296)) >>> 0, i < 5 ? "lodge" : "board", not);
        out.push(b);
        not.push(b);
    }
    return out;
}

// -------------------------------------------------------------- billboards
/**
 * The billboard of run `k` in stretch `i`, or null. It faces up the hill, turned
 * toward the middle of the run. `ad` is which of its brand's two pictures it has.
 * @returns {{ key: string, x: number, z: number, yaw: number, side: number, brand: number, ad: "a"|"b" } | null}
 */
export function boardAt(world, k, i) {
    if (i < 0) return null;
    const key = "b" + k + "," + i;
    if (_boards.has(key)) return _boards.get(key);
    let best = null, cost = Infinity;
    const side0 = hash(k, i, 511) < 0.5 ? -1 : 1;
    for (let c = 0; c < 44; c++) {
        const side = c % 3 === 2 ? -side0 : side0;
        const z = (i + 0.15 + 0.7 * hash(k * 64 + c, i, 512)) * BOARD_BLOCK;
        const w = pisteHalfWidth(k, z), out = MIDDLE + 6 + (w - MIDDLE - 14) * hash(k * 64 + c, i, 513);
        const x = pisteCenter(k, z) + side * out;
        // Beside a groomed run if there is one, where people ride; else not far from the middle.
        const q = Math.abs(groomSD(x, z) - 7) * 0.04 + (out - MIDDLE) * 0.012 + (side === side0 ? 0 : 0.4) + 0.3 * hash(k * 64 + c, i, 514);
        if (q >= cost) continue;
        const yaw = side * (0.16 + 0.2 * Math.min(1, (out - MIDDLE) / 40));
        if (!roomFor(world, BOARD_ROOM, BOARD_GAP, x, z, yaw)) continue;
        const l = lodgeAt(world, k, Math.floor(z / LODGE_BLOCK));
        if (l && Math.abs(l.z - z) < 45 && Math.abs(l.x - x) < 40) continue;
        cost = q;
        best = { key, kind: "board", k, i, x, z, yaw, side, brand: 0, ad: "a" };
    }
    if (best) {
        best.brand = sponsor(world, best);
        best.ad = hash(k, i, 515) < 0.5 ? "a" : "b";
    }
    _boards.set(key, best);
    return best;
}

/**
 * Whose board it is. Along a run no two in a row are the same. Where runs come
 * near each other, a run of odd number keeps off what its neighbors have: it can
 * see their boards from its own.
 */
function sponsor(world, { k, i, x, z }) {
    if (!(k & 1)) return brandAt(WORLD_SEED, "billboard", i, k);
    const not = [];
    for (const dk of [-1, 1]) {
        for (let d = -3; d <= 3; d++) {
            const b = boardAt(world, k + dk, i + d);
            if (b && Math.hypot(b.x - x, b.z - z) < IN_SIGHT) not.push(b.brand);
        }
    }
    if (i & 1) {
        for (const d of [-1, 1]) {
            const b = boardAt(world, k, i + d);
            if (b) not.push(b.brand);
        }
    }
    return pickBrand((WORLD_SEED ^ Math.floor(hash(k, i, 516) * 4294967296)) >>> 0, "billboard", not);
}

/**
 * Every lodge and board standing in a stretch of the hill, into `out`. A stretch
 * that has not been searched yet is searched now where `must(z0, z1, run)` says so,
 * and left out where it does not.
 */
export function sitesIn(world, x0, z0, x1, z1, out = [], must = () => true) {
    out.length = 0;
    const take = (s) => { if (s && s.x > x0 && s.x < x1 && s.z > z0 && s.z < z1) out.push(s); };
    for (let k = Math.round(x0 / RUN_PITCH); k <= Math.round(x1 / RUN_PITCH); k++) {
        for (let j = Math.max(0, Math.floor(z0 / LODGE_BLOCK)); j <= Math.floor(z1 / LODGE_BLOCK); j++) {
            if (_lodges.has("l" + k + "," + j) || must(j * LODGE_BLOCK, (j + 1) * LODGE_BLOCK, k)) take(lodgeAt(world, k, j));
        }
        for (let i = Math.max(0, Math.floor(z0 / BOARD_BLOCK)); i <= Math.floor(z1 / BOARD_BLOCK); i++) {
            if (_boards.has("b" + k + "," + i) || must(i * BOARD_BLOCK, (i + 1) * BOARD_BLOCK, k)) take(boardAt(world, k, i));
        }
    }
    return out;
}

/**
 * The searches for a stretch of run `k`, for doing them ahead of time: one race
 * course, one lodge or one board each, as generators that stop often. (A race
 * course is one long step: it is the rivals' own code, asked for its answer.)
 */
export function* survey(world, k, z0, z1) {
    for (let j = Math.max(0, Math.floor(z0 / RACE_BLOCK) - 3); j <= Math.floor(z1 / RACE_BLOCK); j++) { courseAtBlock(world, k, j); yield; }
    for (let j = Math.max(0, Math.floor(z0 / LODGE_BLOCK)); j <= Math.floor(z1 / LODGE_BLOCK); j++) yield* findLodge(world, k, j);
    for (let i = Math.max(0, Math.floor(z0 / BOARD_BLOCK)); i <= Math.floor(z1 / BOARD_BLOCK); i++) { boardAt(world, k, i); yield; }
}
