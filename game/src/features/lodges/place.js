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
 * No tree ever has to give way either. At the edge of the woods and a little way
 * into them a site is measured against the trees that really grow there, and
 * takes a gap or goes elsewhere.
 */

import { CELL_X, CELL_Z, hash, pipeCell } from "../../terrain/park.js";
import { groomSD, whalesIn } from "../../terrain/groom.js";
import { forestDepth, pisteCenter, pisteHalfWidth } from "../../world/trees.js";
import { coursesIn } from "../../world/slalom.js";
import { COL, BLOCK, OVER_GAP, OVER_L, OVER_LANDING, OVER_RUNIN, liftAt } from "../../world/lifts.js";
import { spotFor } from "../../world/night.js";
import { landmarkCell } from "../../world/reserve.js";
import { WORLD_SEED } from "../../core/worldSeed.js";
import { brandIndex, pickBrand } from "../../brands/assign.js";
import { CAT_BLOCK, PASS, catLine, catRuns, gondolaAt } from "../machines/place.js";
import { BLOCK as RACE_BLOCK, surveyCourse } from "../rivals/courses.js";

/** One lodge at most in this much of each run, m. */
export const LODGE_BLOCK = 520;
/** One board, or one pair in a V, at most in this much of each run, m. */
export const BOARD_BLOCK = 130;
/** The runs are this far apart (world/trees.js). */
export const RUN_PITCH = 300;

/** Ground plan of a lodge in its own frame: x across, z down the hill, the deck at the uphill end, m. */
export const LODGE = { X: 5, Z0: -4.2, Z1: 4.2, DECK_X: 6, DECK_Z: -9, EAVE: 0.9 };
/** A board: half its width, the height of its lower edge and its upper one. */
export const BOARD = { X: 3.1, POST_X: 2.2, LOW: 2.3, HIGH: 5.4 };

/** The same plan as circles [x, z, r], for keeping clear of things. */
const LODGE_ROOM = [
    [-2.9, -6.4, 3.5], [2.9, -6.4, 3.5], [-2.9, -2, 3.5], [2.9, -2, 3.5], [-2.9, 2.2, 3.5], [2.9, 2.2, 3.5],
    [-5.2, -8.2, 1], [5.2, -8.2, 1], [-5.2, 4.3, 1], [5.2, 4.3, 1]];
/**
 * What a board can be: one of 6 by 3 m, two of those in a shallow V whose point is
 * up the hill, a big one of 9 by 4.5 m that reads from the far side of a run, or a
 * low one of 3 by 1.5 m. `panels` are [x, z, turn, scale].
 */
const V = 0.35, VX = 0.15 + 3.1 * Math.cos(V), VZ = 3.1 * Math.sin(V);
const KINDS = {
    one: { room: [[-2, 0.2, 1.5], [0, 0.2, 1.5], [2, 0.2, 1.5]], panels: [[0, 0, 0, 1]] },
    pair: { room: [[-4.3, VZ + 0.9, 1.6], [-1.6, VZ - 0.4, 1.6], [1.6, VZ - 0.4, 1.6], [4.3, VZ + 0.9, 1.6]], panels: [[-VX, VZ, V, 1], [VX, VZ, -V, 1]] },
    big: { room: [[-3.1, 0.2, 1.9], [0, 0.2, 1.9], [3.1, 0.2, 1.9]], panels: [[0, 0, 0, 1.5]] },
    low: { room: [[-0.9, 0.1, 0.9], [0.9, 0.1, 0.9]], panels: [[0, 0, 0, 0.5]] },
};

/** Free snow around a lodge and a board, past everything's own room, m. */
const LODGE_GAP = 0.8, BOARD_GAP = 0.8, TIGHT = 0.2;
/** How far into the woods a lodge and a board may stand, m. */
const LODGE_WOODS = 5, BOARD_WOODS = 9;
/** Room for a tree's branches beside a wall or a board, m. */
const BRANCHES = 1.7;
/** Lodges on two runs are never nearer than this, m. */
const APART = 200;
/** Two boards of one sponsor are never nearer than this, m; on two runs, not even this far. */
export const SAME = 230;
export const IN_SIGHT = 300;
/** The first minute: a lodge and three boards of three sponsors stand on the start's run above these, m. */
export const FIRST_LODGE = 400, FIRST_BOARDS = 500;
const WELCOME = Math.floor(FIRST_BOARDS / BOARD_BLOCK);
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

const _woods = new Map();
/** The trees of one 32 m square, as the forest itself would grow them. */
function woods(trees, ci, cj) {
    const key = ci * 65536 + cj;
    let t = _woods.get(key);
    if (!t) {
        t = trees._chunk(ci, cj).trees.map((q) => [q.x, q.z]);
        if (_woods.size > 600) _woods.clear();
        _woods.set(key, t);
    }
    return t;
}

/** Does a tree stand within `r` of the segment from a to b? */
function treeOn(trees, ax, az, bx, bz, r) {
    const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, z0 = Math.min(az, bz) - r, z1 = Math.max(az, bz) + r;
    for (let cj = Math.floor(z0 / 32); cj <= Math.floor(z1 / 32); cj++) {
        for (let ci = Math.floor(x0 / 32); ci <= Math.floor(x1 / 32); ci++) {
            for (const [x, z] of woods(trees, ci, cj)) if (toSegment(x, z, ax, az, bx, bz) < r) return true;
        }
    }
    return false;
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
 * @param {{ deep?: number, shoulder?: number, middle?: number, aside?: number }} [may] how far it may stand into the
 *   woods, between the trees, how far onto a groomed run, away from the snowcats, and how near the middle of the run
 *   and the side of a kicker's, rail's or lift's lane, m
 * @returns {string|null}
 */
export function conflict(world, x, z, r, options) {
    return allOf(findConflict(world, x, z, r, options));
}

function* findConflict(world, x, z, r, { deep = 0, shoulder = -1.2, middle = MIDDLE, aside = 6 } = {}) {
    const { park, trees } = world;
    if (Math.abs(x) < START[0] + r && z > START[1] - r && z < START[2] + r) return "start";
    const wood = forestDepth(x, z);
    if (wood > deep) return "trees";
    const k = Math.round(x / RUN_PITCH);
    if (Math.abs(x - pisteCenter(k, z)) < middle + r) return "middle";
    if (groomSD(x, z) < r - shoulder) return "groomed run";
    if (shoulder > 0 && catNear(park, x, z, r)) return "snowcat";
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
        if (u > -50 - r && u < end + 40 + r && v < f.W * 0.5 + aside + r + 0.13 * Math.max(0, u - end)) return f.rail ? "rail" : "kicker";
        if (!f.rail && !f.pipe && u > 0 && u < end + FLIGHT + r && v < 5.2 + r) return "flight";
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
            if (L && Math.abs(x - L.x) < L.w - (6 - aside) * 0.75 + r && z > L.z0 - r && z < L.z1 + r) return "lift";
        }
    }
    if (trees.runsIn(x - r - 2, z - r - 25, x + r + 2, z + r + 6).length) return "tree run";
    if (trees.hopsIn(x - r - 2, z - r - 30, x + r + 2, z + r + 6).length) return "tree hop";
    for (const w of whalesIn(x - 20, z - 30, x + 20, z + 45)) {
        if (Math.hypot((x - w.x) / (w.b + r + 2), (z - w.z) / (w.a + r + 8)) < 1 || Math.hypot(x - w.gx, z - w.gz) < r + 3) return "whale";
    }
    for (let j = Math.floor(z / RACE_BLOCK) - 3; j <= Math.floor(z / RACE_BLOCK); j++) {
        const race = yield* surveyCourse(world, k, j);
        if (race && onRace(race, x, z, r)) return "race";
    }
    // Last, because the trees have to be grown to be asked.
    if (wood > -r - 3 && treeOn(trees, x, z, x, z, r + BRANCHES)) return "trees";
    return null;
}

/** Does a snowcat's loop pass within `r` and a cat's width of (x, z)? */
function catNear(park, x, z, r) {
    const c = Math.floor(x / CELL_X), b = Math.floor(z / CAT_BLOCK);
    for (let ci = c - 1; ci <= c + 1; ci++) {
        if (Math.abs(x - catLine(ci, z)) > PASS + 3.4 + r) continue;
        for (let cb = b - 1; cb <= b; cb++) for (const q of catRuns(ci, cb, park)) if (z > q.z0 - 14 - r && z < q.z1 + 14 + r) return true;
    }
    return false;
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
function* roomFor(world, plan, gap, x, z, yaw, may) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const [px, pz, r] of plan) if (yield* findConflict(world, x + px * c + pz * s, z - px * s + pz * c, r + gap, may)) return false;
    return true;
}

/** The turn of something at (x, z) that faces a rider this far up the middle of run `k`, m. */
const facing = (k, x, z, up) => Math.atan2(x - pisteCenter(k, z - up), up);

/** Can that rider see it, or is a tree in the way? */
const seen = (world, k, x, z, up) => !treeOn(world.trees, x, z, pisteCenter(k, z - up), z - up, 2.6);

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
    return found !== undefined ? found : allOf(findLodge(world, k, j));
}

/** Runs a search to its end. */
function allOf(work) {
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
    const from = hash(k, j, 501), side0 = hash(k, j, 502) < 0.5 ? -1 : 1;
    // A new rider meets the first one early: there we look closer, and settle for less room.
    for (const [z0, span, step, off, gap, shoulder, middle, aside] of first
        ? [[125, 170, 6, 2, LODGE_GAP], [110, 280, 4, 2, TIGHT], [104, 292, 4, 2, TIGHT, 7], [100, 299, 2, 1, 0.1, 9, 20.5, 3], [56, 60, 2, 1, 0.1, 9, 20.5, 3]]
        : [[j * LODGE_BLOCK + 60, LODGE_BLOCK - 170, 5, 2, 0.5]]) {
        const may = { deep: LODGE_WOODS, shoulder, middle, aside };
        const n = Math.floor(span / step);
        for (let i = 0; i < n && !found; i++) {
            const z = z0 + ((from + i / n) % 1) * span, w = pisteHalfWidth(k, z), m = Math.floor((w + LODGE_WOODS - (middle || MIDDLE) - 9) / off);
            for (let c = 0; c < 2 * m && !found; c++) {
                if (c && !(c % 4)) yield;
                // By the trees if there is room, else a little farther out on the snow.
                const side = c & 1 ? -side0 : side0, x = pisteCenter(k, z) + side * (w + LODGE_WOODS - 6 - off * (c >> 1));
                let yaw = Math.max(-0.6, Math.min(0.6, 0.85 * facing(k, x, z, 75)));
                // Straight up the hill it is narrower.
                if (middle && !(yield* roomFor(world, LODGE_ROOM, gap, x, z, yaw, may))) yaw *= 0.3;
                if (!(yield* roomFor(world, LODGE_ROOM, gap, x, z, yaw, may)) || others.some((l) => Math.hypot(l.x - x, l.z - z) < APART)) continue;
                if (!seen(world, k, x, z - 9, 60)) continue;
                found = { key, kind: "lodge", k, j, x, z, yaw, side, look: hash(k, j, 504), signs: signsOf(k, j) };
            }
            yield;
        }
        if (found) break;
    }
    if (_lodges.has(key)) return _lodges.get(key);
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
 * The boards of run `k` in stretch `i`: none, one, or two in a V. They face a
 * rider coming down the middle of the run. `ad` is which of its brand's two
 * pictures a board has, `size` its scale: 1 is 6 by 3 m, and they are 0.5, 1 or 1.5.
 * @returns {{ key: string, x: number, z: number, yaw: number, side: number, size: number, brand: number, ad: "a"|"b" }[]}
 */
export function boardsAt(world, k, i) {
    return i < 0 ? [] : _boards.get("b" + k + "," + i) || allOf(findBoards(world, k, i));
}

/** The same search in small steps. Its value is the boards. */
export function* findBoards(world, k, i) {
    if (i < 0) return [];
    const key = "b" + k + "," + i;
    const known = _boards.get(key);
    if (known) return known;
    const welcome = k === 0 && i < WELCOME, h = hash(k, i, 510);
    const order = h < 0.25 ? ["pair", "big", "one"] : h < 0.6 ? ["big", "one", "pair"] : h < 0.8 ? ["one", "big", "low"] : ["low", "one", "big"];
    let best = null;
    if (welcome) {
        // The first minute has its boards on every mountain: look closer, then everywhere, before giving up.
        const may = { deep: BOARD_WOODS, shoulder: 7, middle: 20.5 };
        for (const kind of ["big", "one", "low"]) if ((best = yield* find(world, k, i, kind, 900, TIGHT, WORTH, may))) break;
        best ||= (yield* find(world, k, i, "one", 900, TIGHT, 0, may)) || (yield* find(world, k, i, "low", 2500, 0.1, 0, { ...may, aside: 3 }));
    } else for (const kind of order) if ((best = yield* find(world, k, i, kind, 200, BOARD_GAP, WORTH))) break;
    const out = [];
    if (best) {
        const { x, z, yaw, side, kind } = best, s = Math.sin(yaw), c = Math.cos(yaw), not = yield* taken(world, k, i, x, z);
        KINDS[kind].panels.forEach(([px, pz, turn, size], n) => {
            const brand = pickBrand((WORLD_SEED ^ Math.floor(hash(k, 2 * i + n, 516) * 4294967296)) >>> 0, "billboard", not);
            not.push(brand);
            out.push({
                key: key + (n ? "v" : ""), kind: "board", k, i, x: x + px * c + pz * s, z: z - px * s + pz * c, yaw: yaw + turn, side, size,
                brand, ad: hash(k, 2 * i + n, 515) < 0.5 ? "a" : "b",
            });
        });
    }
    if (_boards.has(key)) return _boards.get(key);
    _boards.set(key, out);
    return out;
}

/** A board stands only where it can be read for this much of the way, over all three lines, m. */
const WORTH = 24;
/** Where riders come down: across from the middle of a run, and below the start straight down from it, m. */
const LINES = [0, -26, 26], FROM_START = [0, -40, 40];

/**
 * For how much of the way down a board can be read, m, summed over the lines
 * riders take: near enough for its size, well inside the picture, and not edge on.
 */
function readable(k, x, z, yaw, size) {
    let sum = 0;
    const s = Math.sin(yaw), c = Math.cos(yaw), start = k === 0 && z < FIRST_BOARDS + 40;
    for (let up = 10; up < 60 * size; up += 6) {
        // By then a rider from the start is under way.
        if (start && z - up < 30) break;
        const at = z - up, mid = pisteCenter(k, at), way = start ? 0 : (pisteCenter(k, at + 20) - mid) / 20;
        for (let i = 0; i < 3; i++) {
            const dx = x - (start ? FROM_START[i] : mid + LINES[i]), d = Math.hypot(dx, up);
            if (d < 60 * size && Math.abs(Math.atan2(dx, up) - way) < 0.6 && dx * s + up * c > 0.78 * d) sum += i ? 6 : start ? 18 : 9;
        }
    }
    return sum;
}

/** The best of `n` places in stretch `i` for a board of this kind, or null: where it is read the longest, and for `least` m of riding or more. */
function* find(world, k, i, kind, n, gap, least, may = { deep: BOARD_WOODS }) {
    const welcome = k === 0 && i < WELCOME, plan = KINDS[kind], side0 = hash(k, i, 511) < 0.5 ? -1 : 1, size = plan.panels[0][3];
    const reach = kind === "pair" ? 6 : kind === "big" ? 5 : kind === "one" ? 3.6 : 1.9, tries = [];
    for (let c = 0; c < n; c++) {
        if ((c & 31) === 0) yield;
        const side = c & 1 ? -side0 : side0;
        let z = (i + 0.14 + 0.72 * hash(k * 64 + c, i, 512)) * BOARD_BLOCK;
        if (k === 0 && i === 0) z = 48 + (z / BOARD_BLOCK) * (BOARD_BLOCK - 55);
        const near = (may.middle || MIDDLE) + reach + gap, out = near + (pisteHalfWidth(k, z) + BOARD_WOODS - near) * hash(k * 64 + c, i, 513) ** (welcome && least ? 1.7 : 1.2);
        const x = pisteCenter(k, z) + side * out, yaw = Math.max(-0.75, Math.min(0.75, 0.9 * facing(k, x, z, 50 * size)));
        // Never on the straight way down from the start.
        if (welcome && Math.abs(x) < reach + 5) continue;
        const read = readable(k, x, z, yaw, size);
        if (read >= least) tries.push({ x, z, yaw, side, kind, worth: read + (side === side0 ? 8 : 0) + 12 * hash(k * 64 + c, i, 514) });
    }
    tries.sort((a, b) => b.worth - a.worth);
    let asked = 0;
    yield;
    for (const t of tries) {
        const { x, z, yaw } = t;
        if (++asked % 4 === 0) yield;
        if (!(yield* roomFor(world, plan.room, gap, x, z, yaw, may))) continue;
        // Nothing in front of a lodge, and nothing against one.
        let hides = false;
        for (let j = Math.floor(z / LODGE_BLOCK) - 1; j <= Math.floor(z / LODGE_BLOCK) + 1; j++) {
            const l = yield* findLodge(world, k, j);
            if (l && (Math.hypot(l.x - x, l.z - z) < 19 || (z < l.z && l.z - z < 60 && Math.abs(l.x - x) < 15))) hides = true;
        }
        if (!hides && seen(world, k, x, z - 1, 55)) return t;
    }
    return null;
}

/**
 * The sponsors a board at (x, z) may not have, because one of theirs is in sight.
 * Of three boards in a row the first chooses freely, the second keeps off it and
 * the third off both; runs of odd number keep off what their neighbors have.
 */
function* taken(world, k, i, x, z) {
    const not = [], turn = i % 3;
    for (let d = -2; d <= 2; d++) {
        const o = i + d;
        if (!d || o < 0 || o % 3 >= turn) continue;
        for (const b of yield* findBoards(world, k, o)) if (Math.hypot(b.x - x, b.z - z) < SAME + 12 || (k === 0 && i < WELCOME && o < WELCOME)) not.push(b.brand);
    }
    if (k & 1) {
        for (const dk of [-1, 1]) {
            for (let d = -3; d <= 3; d++) for (const b of yield* findBoards(world, k + dk, i + d)) if (Math.hypot(b.x - x, b.z - z) < IN_SIGHT + 12) not.push(b.brand);
        }
    }
    return not;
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
            if (_boards.has("b" + k + "," + i) || must(i * BOARD_BLOCK, (i + 1) * BOARD_BLOCK, k)) boardsAt(world, k, i).forEach(take);
        }
    }
    return out;
}

/**
 * The searches for a stretch of run `k`, for doing them ahead of time: one race
 * course, one lodge or one board each. Nested checks for nearby race gates
 * and buildings must yield too, even outside the requested stretch.
 */
export function* survey(world, k, z0, z1) {
    for (let j = Math.max(0, Math.floor(z0 / RACE_BLOCK) - 3); j <= Math.floor(z1 / RACE_BLOCK); j++) { yield* surveyCourse(world, k, j); yield; }
    for (let j = Math.max(0, Math.floor(z0 / LODGE_BLOCK) - 1); j <= Math.floor(z1 / LODGE_BLOCK) + 1; j++) yield* findLodge(world, k, j);
    // A run of odd number asks what its neighbors have first.
    for (const n of k & 1 ? [k - 1, k + 1, k] : [k]) {
        for (let i = Math.max(0, Math.floor(z0 / BOARD_BLOCK)); i <= Math.floor(z1 / BOARD_BLOCK); i++) { yield* findBoards(world, n, i); yield; }
    }
}
