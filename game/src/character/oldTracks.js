import { BASIN } from "../core/course.js";
/**
 * Old tracks: the lines earlier riders cut down this slope.
 *
 * Each track is a deterministic S-curve down the fall line (+Z), seeded by its
 * lane and by a 260 m segment of the run, so the same stretch of mountain always
 * carries the same tracks. Lines that were really ridden here, the player's best
 * and a friend's from a link (features/daily/), join them with `addLine`.
 *
 * Two halves:
 *  - Drawing. Tracks are stamped into the deformation field (the same GPU snow
 *    buffer the rider's own board writes) as they enter its window, so an old
 *    track renders exactly like a fresh carve, only shallower.
 *  - Feel. The rider tests the curves analytically, so the physics never waits
 *    on the GPU: crossing a track's berm gives a small hop and costs a little
 *    speed; riding inside one is faster than breaking fresh powder.
 */

import { cutTrack } from "../terrain/contact.js";
import { groomSD } from "../terrain/groom.js";
import { SEED_MIX } from "../core/worldSeed.js";

const LANE = 12; // metres between lane centers
const SEG = 260; // metres of run per presence roll
const PRESENCE = 0.55; // share of lane-segments that hold a track
const STEP = 0.5; // stamp spacing along a track, metres
const FADE = 18; // metres over which a track fades in and out of its segment
const MARGIN = 3; // stay this far inside the deformation window
const BUDGET = 40; // stamps per frame

/** Half-width of the packed floor, metres: inside it you are "in" the track. */
const IN_TRACK = 0.42;
/** Ridden lines are looked up by stretches of the run this long, metres. */
const BAND = 8;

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
    if (BASIN) return 0; // No synthetic crossing ruts on a fresh solo course.
    const s = Math.floor(z / SEG);
    if (hash(j, s, 3) >= PRESENCE) return 0;
    const t = z - s * SEG;
    const inK = hash(j, s - 1, 3) < PRESENCE ? 1 : Math.min(1, t / FADE);
    const outK = hash(j, s + 1, 3) < PRESENCE ? 1 : Math.min(1, (SEG - t) / FADE);
    return Math.min(inK, outK);
}

/**
 * A line someone rode: points STEP apart or so along it, each with the yaw of
 * travel there. Where the rider was in the air there are simply no points.
 */
class RiddenLine {
    constructor(x, z, yaw, cut) {
        this.cut = cut;
        this.x = x;
        this.z = z;
        this.yaw = yaw;
        /** Not stamped into the window it was added in yet. */
        this.fresh = true;
        /** Point indices by BAND of z. @type {Map<number, number[]>} */
        this.bands = new Map();
        for (let i = 0; i < x.length; i++) {
            const b = Math.floor(z[i] / BAND);
            const list = this.bands.get(b);
            if (list) list.push(i);
            else this.bands.set(b, [i]);
        }
    }

    /** The point nearest (px, pz) within `reach` metres, or -1. */
    near(px, pz, reach) {
        let best = -1, d2 = reach * reach;
        for (let b = Math.floor((pz - reach) / BAND); b <= Math.floor((pz + reach) / BAND); b++) {
            const list = this.bands.get(b);
            if (!list) continue;
            for (const i of list) {
                const d = (this.x[i] - px) ** 2 + (this.z[i] - pz) ** 2;
                if (d < d2) { d2 = d; best = i; }
            }
        }
        return best;
    }
}

export class OldTracks {
    /** @param {import("../terrain/deformation.js").DeformationField} field */
    constructor(field) {
        this.field = field;
        /** Previous window rect [x0, z0, x1, z1]; empty at the start. */
        this._prev = null;
        /** Points waiting for stamp budget: flat [x, z, yaw, amount, fromX, fromZ]. */
        this._queue = [];
        /** Per-lane signed offset of the rider last frame, to spot crossings. */
        this._side = new Map();
        /** Lines really ridden here, by name. @type {Map<string, RiddenLine>} */
        this.lines = new Map();

        /** Outputs for the controller, refreshed by `sense()`. */
        this.inTrack = false;
        /** Set on the frame the rider crosses a track: 0..1 crossing strength. */
        this.crossed = 0;
        this.crossings = 0;
    }

    /** Carve a ridden line into this mountain, in place of any with the same name. */
    addLine(name, x, z, yaw, cut) {
        this.lines.set(name, new RiddenLine(x, z, yaw, cut));
        this._side.delete(name);
    }

    /** What is already carved around the rider stays until the snow fills it. */
    removeLine(name) {
        this.lines.delete(name);
        this._side.delete(name);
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
                this._queue.push(c.x, z, Math.atan2(c.dx, 1), pr, curve(p, z - STEP).x, z - STEP);
            }
        }
        for (const l of this.lines.values()) {
            for (let b = Math.floor(z0 / BAND); b <= Math.floor(z1 / BAND); b++) {
                const list = l.bands.get(b);
                if (!list) continue;
                for (const i of list) {
                    const x = l.x[i], z = l.z[i];
                    if (!i || l.cut?.[i]) continue;
                    if (l.fresh ? x >= x0 && x <= x1 && z >= z0 && z <= z1 : fresh(x, z)) {
                        this._queue.push(x, z, l.yaw[i], 1, l.x[i - 1], l.z[i - 1]);
                    }
                }
            }
            l.fresh = false;
        }
        this._prev = [x0, z0, x1, z1];

        // Spend this frame's budget; drop anything that has left the window.
        const q = this._queue;
        let used = 0, i = 0;
        for (; i < q.length && used < BUDGET; i += 6) {
            const x = q[i], z = q[i + 1];
            if (x < x0 || x > x1 || z < z0 || z > z1) continue;
            const pipe = this.park?.pipeAt(x, z);
            const scale = pipe ? 1 / Math.max(0.15, Math.cos(pipe.angle)) : 1;
            cutTrack(f, q[i + 4], q[i + 5], x, z, q[i + 2], 0, 0,
                !!pipe || groomSD(x, z) < 0, scale, 0.68 * q[i + 3]);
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
        for (const [name, l] of this.lines) {
            const i = l.near(px, pz, 2);
            if (i < 0) {
                this._side.delete(name);
                continue;
            }
            const tx = Math.sin(l.yaw[i]), tz = Math.cos(l.yaw[i]);
            const d = (px - l.x[i]) * tz - (pz - l.z[i]) * tx;
            const along = Math.abs(fx * tx + fz * tz);
            const prevSide = this._side.get(name);
            this._side.set(name, d);
            if (Math.abs(d) < IN_TRACK && along > 0.9) this.inTrack = true;
            if (prevSide !== undefined && Math.sign(prevSide) !== Math.sign(d)) {
                this.crossed = Math.max(this.crossed, Math.min(1, 1.6 * Math.sqrt(Math.max(0, 1 - along * along))));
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
