/**
 * Weapons lying in the snow (docs/research/14-combat.md).
 *
 * Placement is pure: each spot is hashed from the park cell, tree run or lift
 * it belongs to, so every game, and every friend in a room, finds the same
 * weapons in the same places. Three kinds of spot:
 *
 * - "landing": beside a kicker's landing or a rail's far end, just off the
 *   line (22% of features).
 * - "run": in a tree run's gate, between the two trees (60% of runs), and
 *   "edge": at a tree run's edge, between the outer gate trees and the wall
 *   (45% of runs).
 * - "hut": behind the operator's hut at a lift terminal (50% of terminals).
 *
 * Riding over a weapon takes it (combat.js decides who and how). A placed
 * weapon comes back RESPAWN seconds after it was taken. A weapon a rider drops
 * (knocked down, or knocked loose by a steal) lies where it fell for DROP_LIFE
 * seconds. Taken and dropped weapons are local to each game: a friend who
 * takes one does not take it from ours.
 */

import { CELL_X, CELL_Z, cellFeature, hash, pipeCell } from "../terrain/park.js";
import { COL as LIFT_COL, BLOCK as LIFT_BLOCK } from "../world/lifts.js";
import { WEAPONS } from "./weapons.js";

/** Seconds until a taken spot has a weapon again. */
export const RESPAWN = 150;
/** Seconds a dropped weapon lies in the snow. */
export const DROP_LIFE = 90;
/** Ride within this of a weapon to pick it up, m. */
export const GRAB_R = 1.2;
/** Spots are listed this far around the player, m. */
const NEAR = 160;
const MAX_DROPS = 16;

/** The weapon at a spot: poles most often, shovels least. */
function kindAt(r) {
    return r < 0.45 ? 1 : r < 0.8 ? 2 : 3;
}

function spot(key, kind, x, z, r) {
    const w = kindAt(r);
    return { key, kind, x, z, y: NaN, w, uses: WEAPONS[w].uses, yaw: r * 40, dyn: false };
}

export class Pickups {
    /**
     * @param {object} o
     * @param {import("../terrain/park.js").Park} o.park
     * @param {any} o.terrain
     * @param {import("../world/trees.js").Trees} [o.trees]
     * @param {import("../world/lifts.js").Lifts} [o.lifts]
     */
    constructor(o) {
        this.park = o.park;
        this.terrain = o.terrain;
        this.trees = o.trees || null;
        this.lifts = o.lifts || null;
        this.time = 0;
        /** Weapons on the snow near the player, with heights: what is drawn and can be taken. */
        this.near = [];
        /** Dropped weapons: { key, x, z, y, w, uses, yaw, dyn: true, until, lock, lockT }. */
        this.drops = [];
        this._cells = new Map();
        this._liftSpots = new Map();
        /** Spot key -> the time it has a weapon again. */
        this._taken = new Map();
        this._refresh = 0;
        this._n = 0;
        this.enabled = true;
    }

    /** Spots in park cell (ci, cj): a feature's landing, or a tree run's gate and edge. Cached. */
    cellSpots(ci, cj) {
        const key = ci * 65536 + cj;
        let list = this._cells.get(key);
        if (list) return list;
        list = [];
        const k = cellFeature(ci, cj);
        if (k && !k.pipe) {
            if (hash(ci, cj, 141) < 0.22) {
                const sy = Math.sin(k.yaw), cy = Math.cos(k.yaw);
                const end = k.L + (k.rail ? k.railLen : 0);
                const u = end + (k.rail ? 3 : 9 + 6 * hash(ci, cj, 142));
                const v = (hash(ci, cj, 143) < 0.5 ? -1 : 1) * (k.W * 0.5 + 3.2);
                const x = k.x + sy * u + cy * v, z = k.z + cy * u - sy * v;
                if (this._clear(x, z)) list.push(spot("l" + ci + "," + cj, "landing", x, z, hash(ci, cj, 144)));
            }
        } else if (!k && this.trees) {
            const run = this.trees.runAt(ci, cj);
            if (run && run.gates.length >= 3) {
                const g = run.gates;
                if (hash(ci, cj, 145) < 0.6) {
                    // In a gate, between its two trees, away from the first and last.
                    const i = 1 + Math.floor(hash(ci, cj, 146) * (g.length - 2));
                    list.push(spot("r" + ci + "," + cj, "run", g[i].x, g[i].z, hash(ci, cj, 147)));
                }
                if (hash(ci, cj, 148) < 0.45) {
                    // At the edge: between the outer gate trees and the wall,
                    // halfway between two gates down the run.
                    const cx = (run.box.x0 + run.box.x1) * 0.5, off = (run.box.x1 - run.box.x0) * 0.5 - 4.8;
                    const i = Math.floor(hash(ci, cj, 149) * (g.length - 1));
                    const s = hash(ci, cj, 150) < 0.5 ? -1 : 1;
                    list.push(spot("e" + ci + "," + cj, "edge", cx + s * off, (g[i].z + g[i + 1].z) * 0.5, hash(ci, cj, 151)));
                }
            }
        }
        this._cells.set(key, list);
        if (this._cells.size > 4000) this._cells.clear();
        return list;
    }

    /** Spots behind the operator's huts of lift (k, j). Cached. */
    liftSpots(k, j) {
        const key = k * 4096 + j;
        let list = this._liftSpots.get(key);
        if (list) return list;
        list = [];
        const L = this.lifts && this.lifts._def(k, j);
        if (L) {
            const ends = [[L.sites[0], true], [L.sites[L.sites.length - 1], false]];
            for (let e = 0; e < 2; e++) {
                if (hash(k, j, 160 + e) >= 0.5) continue;
                const [z, top] = ends[e];
                // The hut stands half + 3.4 m out from the line, 2 m along it
                // from the wheel, 1.6 m half-deep, its windows facing the line
                // and the wheel. Behind it: on the far side from the wheel,
                // inside the corridor the trees keep clear of (half + 7 m).
                const x = L.x + L.upSide * (L.half + 3.9), hz = z + (top ? 2 - 3.3 : -2 + 3.3);
                list.push(spot("h" + k + "," + j + "," + e, "hut", x, hz, hash(k, j, 162 + e)));
            }
        }
        this._liftSpots.set(key, list);
        return list;
    }

    /** Off every feature, pipe and halfpipe deck. */
    _clear(x, z) {
        if (pipeCell(Math.floor(x / CELL_X), Math.floor(z / CELL_Z))) return false;
        return this.park.kickerHeight(x, z) < 0.02;
    }

    /**
     * @param {number} dt
     * @param {{x: number, z: number}} at the player
     */
    update(dt, at) {
        this.time += dt;
        const t = this.time;
        for (let i = this.drops.length - 1; i >= 0; i--) if (this.drops[i].until <= t) this.drops.splice(i, 1);
        this._refresh -= dt;
        if (this._refresh > 0) return;
        this._refresh = 0.25;
        const near = this.near;
        near.length = 0;
        if (!this.enabled) return;
        const hf = this.terrain.heightfield;
        const add = (s) => {
            if ((s.x - at.x) ** 2 + (s.z - at.z) ** 2 > NEAR * NEAR) return;
            if (!s.dyn) {
                const back = this._taken.get(s.key);
                if (back !== undefined) {
                    if (back > t) return;
                    this._taken.delete(s.key);
                }
            }
            if (!hf || hf.covers(s.x, s.z)) {
                s.y = this.terrain.heightAt(s.x, s.z);
                near.push(s);
            }
        };
        const i0 = Math.floor((at.x - NEAR) / CELL_X), i1 = Math.floor((at.x + NEAR) / CELL_X);
        const j0 = Math.floor((at.z - NEAR) / CELL_Z), j1 = Math.floor((at.z + NEAR) / CELL_Z);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const s of this.cellSpots(i, j)) add(s);
        if (this.lifts) {
            const k0 = Math.round((at.x - NEAR) / LIFT_COL), k1 = Math.round((at.x + NEAR) / LIFT_COL);
            const b0 = Math.floor((at.z - NEAR - 40) / LIFT_BLOCK), b1 = Math.floor((at.z + NEAR + 40) / LIFT_BLOCK);
            for (let k = k0; k <= k1; k++) for (let j = b0; j <= b1; j++) for (const s of this.liftSpots(k, j)) add(s);
        }
        for (const d of this.drops) add(d);
    }

    /** The nearest weapon within GRAB_R of (x, z) that `who` may take, or null. */
    at(x, z, y, who) {
        let best = null, bd = GRAB_R * GRAB_R;
        for (const s of this.near) {
            const d2 = (s.x - x) ** 2 + (s.z - z) ** 2;
            if (d2 > bd || Math.abs(s.y - y) > 1.5) continue;
            if (s.dyn && s.lock === who && s.lockT > this.time) continue;
            if (!s.dyn && this._taken.has(s.key)) continue;
            if (s.dyn && !this.drops.includes(s)) continue;
            best = s; bd = d2;
        }
        return best;
    }

    /** The nearest weapon within `range` of (x, z), downhill of z - 3, for a rider to ride to. */
    seek(x, z, range) {
        let best = null, bd = range * range;
        for (const s of this.near) {
            if (s.z < z - 3) continue;
            if (!s.dyn && this._taken.has(s.key)) continue;
            const d2 = (s.x - x) ** 2 + (s.z - z) ** 2;
            if (d2 < bd) { best = s; bd = d2; }
        }
        return best;
    }

    /** Take a weapon off the snow. */
    take(s) {
        if (s.dyn) {
            const i = this.drops.indexOf(s);
            if (i >= 0) this.drops.splice(i, 1);
        } else {
            this._taken.set(s.key, this.time + RESPAWN);
        }
        const i = this.near.indexOf(s);
        if (i >= 0) this.near.splice(i, 1);
    }

    /**
     * A weapon falls on the snow at (x, z). `lock` (a fighter) cannot pick it
     * straight back up for a moment, so riding on does not swap it back.
     */
    drop(x, z, w, uses, lock = null) {
        if (!w || uses <= 0) return null;
        const d = {
            key: "d" + ++this._n, kind: "drop", x, z, y: this.terrain.heightAt(x, z), w, uses,
            yaw: Math.random() * Math.PI * 2, dyn: true, until: this.time + DROP_LIFE, lock, lockT: this.time + 2.5,
        };
        this.drops.push(d);
        if (this.drops.length > MAX_DROPS) this.drops.shift();
        this.near.push(d);
        return d;
    }
}
