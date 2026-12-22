/**
 * Old tracks: the lines earlier riders cut down this slope.
 *
 * Each track is a deterministic S-curve down the fall line (+Z), seeded by its
 * lane and by a 260 m segment of the run, so the same stretch of mountain always
 * carries the same tracks. When persistence lands, recorded runs replace these.
 *
 * Two halves:
 *  - Drawing. Tracks are stamped into the deformation field (the same GPU snow
 *    buffer the rider's own board writes) as they enter its window, so an old
 *    track renders exactly like a fresh carve, only shallower.
 *  - Feel. The rider tests the curves analytically, so the physics never waits
 *    on the GPU: crossing a track's berm gives a small hop and costs a little
 *    speed; riding inside one is faster than breaking fresh powder.
 */

import { SEED_MIX } from "../core/worldSeed.js";

const LANE = 12; // metres between lane centers
const SEG = 260; // metres of run per presence roll
const PRESENCE = 0.55; // share of lane-segments that hold a track
const STEP = 0.5; // stamp spacing along a track, metres
const FADE = 18; // metres over which a track fades in and out of its segment
const MARGIN = 3; // stay this far inside the deformation window
const BUDGET = 40; // stamps per frame

/** Groove shape: a track already settled a little since it was ridden. */
const GROOVE_RADIUS = 0.32;
const GROOVE_DEPTH = 0.32;
const GROOVE_BERM = 0.42;
const GROOVE_PACK = 2.6;

/** Half-width of the packed floor, metres: inside it you are "in" the track. */
const IN_TRACK = 0.42;

function hash(a, b, c) {
    let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1) ^ SEED_MIX;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

/** The lane's curve parameters, fixed for the whole run. */
function laneParams(j) {
    return {
        base: j * LANE + (hash(j, 7, 1) - 0.5) * LANE * 0.5,
        a1: 2.5 + 5.5 * hash(j, 7, 2),
        k1: (Math.PI * 2) / (34 + 40 * hash(j, 7, 3)),
        p1: hash(j, 7, 4) * Math.PI * 2,
        a2: 0.6 + 1.4 * hash(j, 7, 5),
        k2: (Math.PI * 2) / (11 + 9 * hash(j, 7, 6)),
        p2: hash(j, 7, 7) * Math.PI * 2,
    };
}

const _lanes = new Map();
function lane(j) {
    let p = _lanes.get(j);
    if (!p) {
        p = laneParams(j);
        _lanes.set(j, p);
        if (_lanes.size > 512) _lanes.delete(_lanes.keys().next().value);
    }
    return p;
}

/** Track x at depth z, and dx/dz. */
function curve(p, z) {
    const x = p.base + p.a1 * Math.sin(z * p.k1 + p.p1) + p.a2 * Math.sin(z * p.k2 + p.p2);
    const dx = p.a1 * p.k1 * Math.cos(z * p.k1 + p.p1) + p.a2 * p.k2 * Math.cos(z * p.k2 + p.p2);
    return { x, dx };
}

/** 0..1: how present the track in lane j is at z (fades at segment ends). */
function presence(j, z) {
    const s = Math.floor(z / SEG);
    if (hash(j, s, 3) >= PRESENCE) return 0;
    const t = z - s * SEG;
    const inK = hash(j, s - 1, 3) < PRESENCE ? 1 : Math.min(1, t / FADE);
    const outK = hash(j, s + 1, 3) < PRESENCE ? 1 : Math.min(1, (SEG - t) / FADE);
    return Math.min(inK, outK);
}

export class OldTracks {
    /** @param {import("../terrain/deformation.js").DeformationField} field */
    constructor(field) {
        this.field = field;
        /** Previous window rect [x0, z0, x1, z1]; empty at the start. */
        this._prev = null;
        /** Points waiting for stamp budget: flat [x, z, yaw, amount]. */
        this._queue = [];
        /** Per-lane signed offset of the rider last frame, to spot crossings. */
        this._side = new Map();

        /** Outputs for the controller, refreshed by `sense()`. */
        this.inTrack = false;
        /** Set on the frame the rider crosses a track: 0..1 crossing strength. */
        this.crossed = 0;
        this.crossings = 0;
    }

    /** Queue stamps for track points that just entered the deformation window. */
    update() {
        const f = this.field;
        const half = f.size * 0.5 - MARGIN;
        const x0 = f.center.x - half, x1 = f.center.x + half;
        const z0 = f.center.y - half, z1 = f.center.y + half;
        const prev = this._prev;
        const fresh = (x, z) =>
            x >= x0 && x <= x1 && z >= z0 && z <= z1 &&
            !(prev && x >= prev[0] && x <= prev[2] && z >= prev[1] && z <= prev[3]);

        // Lanes whose widest swing could reach the window.
        const reach = 9;
        const j0 = Math.floor((x0 - reach) / LANE), j1 = Math.ceil((x1 + reach) / LANE);
        const zs = Math.ceil(z0 / STEP) * STEP;
        for (let j = j0; j <= j1; j++) {
            const p = lane(j);
            for (let z = zs; z <= z1; z += STEP) {
                const pr = presence(j, z);
                if (pr <= 0) continue;
                const c = curve(p, z);
                if (!fresh(c.x, z)) continue;
                this._queue.push(c.x, z, Math.atan2(c.dx, 1), pr);
            }
        }
        this._prev = [x0, z0, x1, z1];

        // Spend this frame's budget; drop anything that has left the window.
        const q = this._queue;
        let used = 0, i = 0;
        for (; i < q.length && used < BUDGET; i += 4) {
            const x = q[i], z = q[i + 1];
            if (x < x0 || x > x1 || z < z0 || z > z1) continue;
            const a = q[i + 3];
            f.brush(
                x, z, GROOVE_RADIUS,
                GROOVE_DEPTH * a, GROOVE_BERM * a, GROOVE_PACK * a, 0,
                q[i + 2], 2.6, 0.6
            );
            used++;
        }
        q.splice(0, i);
    }

    /**
     * Test the rider against nearby tracks.
     * @param {import("./controller.js").CharacterController} ch
     */
    sense(ch) {
        this.crossed = 0;
        this.inTrack = false;
        const px = ch.position.x, pz = ch.position.z;
        const j0 = Math.floor((px - 10) / LANE), j1 = Math.ceil((px + 10) / LANE);
        const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
        for (let j = j0; j <= j1; j++) {
            const pr = presence(j, pz);
            const prevSide = this._side.get(j);
            if (pr <= 0.3) {
                this._side.delete(j);
                continue;
            }
            const c = curve(lane(j), pz);
            const d = px - c.x;
            this._side.set(j, d);
            // Angle between the board and the track: crossing square-on hits
            // the berm hardest; running along it is riding in it.
            const tl = Math.hypot(c.dx, 1);
            const along = Math.abs(fx * (c.dx / tl) + fz * (1 / tl));
            const across = Math.sqrt(Math.max(0, 1 - along * along));
            if (Math.abs(d) < IN_TRACK && along > 0.9) this.inTrack = true;
            if (prevSide !== undefined && Math.sign(prevSide) !== Math.sign(d) && Math.abs(prevSide - d) < 3) {
                this.crossed = Math.max(this.crossed, Math.min(1, across * 1.6) * pr);
            }
        }
        if (this.crossed > 0.15) this.crossings++;
        else this.crossed = 0;
        // Forget lanes that drifted out of range.
        if (this._side.size > 16) {
            for (const k of this._side.keys()) if (k < j0 || k > j1) this._side.delete(k);
        }
    }
}
