/**
 * Draws what stands in the park to be ridden: rails and boxes, the kickers'
 * edges, and the ramps the lifts and trees put up; and the sponsors' flags and
 * banners beside them, which nobody can hit. One merged mesh; each
 * piece is made once, sent once and kept while it is near. See render/parkware.
 */

import { loadParkware, ParkMesh, parkware } from "../render/parkware/parkware.js";
import { dressingIn, freeSnow, warmDressing } from "../render/parkware/dressing.js";
import { dressingKit } from "../render/parkware/flags.js";
import { railKit } from "../render/parkware/rails.js";
import { rampKit } from "../render/parkware/ramps.js";
import { kickerBrand, railBrand } from "../render/parkware/sponsors.js";
import { coursesIn } from "../world/slalom.js";
import { forestDepth } from "../world/trees.js";
import { BLOCK, COL, liftAt } from "../world/lifts.js";
import { pylonAt, spotFor } from "../world/night.js";
import { gondolaAt } from "../features/machines/place.js";

/** Kickers are drawn this far to the sides, behind and ahead, m. */
const SIDE = 120, BEHIND = 70, AHEAD = 260;
/** Nearer than this a piece has all its parts, m. */
const CLOSE = 60;
/** Far pieces made in a frame at most. */
const A_FRAME = 1;
/** Flags are drawn this far to the sides, behind and ahead, m. */
const FLAG_SIDE = 110, FLAG_BEHIND = 30, FLAG_AHEAD = 230;
/** Grid of the light towers (world/night.js). */
const PYLON_X = 56, PYLON_Z = 70;

/** Is (x, z) in a lodge or a billboard, or in the way of someone reading it from uphill? */
export function beforeSign(s, x, z) {
    const dx = x - s.x, dz = z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw), u = Math.abs(dx * c - dz * n), v = dx * n + dz * c;
    return s.kind === "lodge" ? u < 7.6 && v > -14 && v < 6.6 : u < 3.1 * (s.size || 1) + 1.2 && v > -26 && v < 1.6;
}

export class RailMeshes {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("./park.js").Park} park
     */
    constructor(scene, sky, shadows, park) {
        this.scene = scene;
        this.park = park;
        this._warmColumn = -4;
        // Flags probe the same static obstacles repeatedly. Keep the small
        // neighborhood here, including rejected cells. Rider-built ramps
        // and race gates are still checked dynamically in _inWay.
        this._lampCells = new Map();
        this._liftCells = new Map();
        // A crowded stretch has 82,000 vertices: with room for it from the start, all is never sent again on the way.
        this.ware = new ParkMesh("rails", { scene, sky, shadows }, { room: { v: 128000, i: 300000 } });
        this.mesh = this.ware.mesh;
        this.material = this.ware.material;
        /** Finished pieces by key: { sig, kit }. */
        this._made = new Map();
        /** Gates of a race that is on, [{ x, z, half }]: no flag stands before or in them. */
        this.gates = [];
        /** Lodges and billboards: no flag stands in one, or before what it has to say. */
        this.signs = [];
        this._free = (x, z, own) => freeSnow(x, z, own) && !this._stands(x, z);
        this._x = this._z = 1e9;
        loadParkware(scene);
    }

    /** @param {import("../render/depthPass.js").DepthPass} depth */
    registerPrepass(depth) {
        this.ware.registerPrepass(depth);
    }

    async warmUp() {
        await this.ware.warmUp();
    }

    update(cameraPos) {
        const { park } = this, hf = park.hf;
        this.ware.push(cameraPos);
        if (!parkware()) return;
        if (hf?.refreshAge >= 2) {
            warmDressing(cameraPos.x, cameraPos.z + FLAG_AHEAD, this._warmColumn, this._free);
            if (++this._warmColumn > 4) this._warmColumn = -4;
        }
        const moved = Math.abs(cameraPos.x - this._x) > 12 || Math.abs(cameraPos.z - this._z) > 12;
        if (!moved && !this._more && park.version === this._version && park.built === this._built && hf?.cpuVersion === this._cpu) return;
        this._x = cameraPos.x; this._z = cameraPos.z;
        this._version = park.version; this._built = park.built; this._cpu = hf?.cpuVersion;
        this._rebuild();
    }

    /** Is a tree, a slalom, a lift, a light tower or a ramp's spotlight at (x, z)? The same for ever. */
    _stands(x, z) {
        if (forestDepth(x, z) > -2 || coursesIn(x - 1.5, z - 6, x + 1.5, z + 4).length) return true;
        const { park } = this, k = Math.round(x / COL), j = Math.floor(z / BLOCK);
        for (let i = k - 1; i <= k + 1; i++) {
            const key = i + "," + j;
            let L = this._liftCells.get(key);
            if (L === undefined) {
                L = liftAt(i, j, park) || gondolaAt(i, j, park) || null;
                if (this._liftCells.size >= 128) this._liftCells.clear();
                this._liftCells.set(key, L);
            }
            if (L && Math.abs(x - L.x) < L.half + 1.6 && z > L.sites[0] - 30 && z < L.sites[L.sites.length - 1] + 14) return true;
        }
        const ci = Math.floor(x / PYLON_X), cj = Math.floor(z / PYLON_Z);
        for (let b = cj - 1; b <= cj + 1; b++) for (let a = ci - 1; a <= ci + 1; a++) {
            const key = a + "," + b;
            let p = this._lampCells.get(key);
            if (p === undefined) {
                p = pylonAt(a, b, park);
                if (this._lampCells.size >= 512) this._lampCells.clear();
                this._lampCells.set(key, p);
            }
            if (p && Math.hypot(p.x - x, p.z - z) < 1.6) return true;
        }
        for (const f of park.featuresIn(x - 30, z - 50, x + 30, z + 50)) {
            const s = spotFor(f);
            if (Math.hypot(s.x - x, s.z - z) < 1.6) return true;
        }
        return false;
    }

    /** Take the flags out of a race's lanes, or put them back with []. @param {{ x: number, z: number, half: number }[]} gates */
    clearFor(gates) {
        this.gates = gates;
        this._x = this._z = 1e9;
    }

    /**
     * Take the flags away from lodges and billboards. Theirs is the later choice: who
     * stands where is asked of the flags' places by nobody.
     * @param {{ key: string, kind: string, x: number, z: number, yaw: number, size?: number }[]} signs
     */
    clearSigns(signs) {
        if (signs.length === this.signs.length && signs.every((s, i) => s.key === this.signs[i].key)) return;
        this.signs = signs.slice();
        this._x = this._z = 1e9;
    }

    /** Does a flag at (x, z) have to give way to a ramp put up since, to a race's gate, or to a lodge or a billboard? */
    _inWay(x, z) {
        for (const k of this.park.built) if (Math.abs(x - k.x) < k.W * 0.5 + 1.6 && z > k.z - 40 && z < k.z + k.L + 45) return true;
        for (const g of this.gates) if (Math.abs(x - g.x) < g.half + 1.5 && z > g.z - 36 && z < g.z + 14) return true;
        for (const s of this.signs) if (beforeSign(s, x, z)) return true;
        return false;
    }

    /** Every piece near, as [key, what it depends on, how to make it]. */
    *_near() {
        const away = (a, b) => (Math.hypot(a - this._x, b - this._z) > CLOSE ? "far" : "");
        for (const [key, r] of this.park.rails) {
            const f = away((r.xs[0] + r.xs[r.n]) / 2, (r.zs[0] + r.zs[r.n]) / 2);
            yield ["r" + key, r.ys.reduce((a, y) => a + y, 0).toFixed(3) + r.xs[0].toFixed(2) + r.zs[0].toFixed(2) + f, () => railKit(r, !!f, undefined, railBrand(String(key)))];
        }
        const { park, _x: x, _z: z } = this, hf = park.hf;
        if (!hf || !park.featuresIn) return;
        const base = (a, b) => hf.baseAt(a, b);
        const ok = (k) => hf.covers(k.x, k.z, 8) && hf.covers(k.x + (k.dx || 0) * (k.L + 4), k.z + (k.dz ?? 1) * (k.L + 4), 8);
        for (const k of park.featuresIn(x - SIDE, z - BEHIND, x + SIDE, z + AHEAD)) {
            if (k.pipe || k.runout || !ok(k)) continue;
            if (Math.abs(k.x - x) > SIDE || k.z < z - BEHIND || k.z > z + AHEAD) continue;
            const f = away(k.x, k.z);
            yield ["k" + k.id, f, () => rampKit(k, base, { far: !!f, brand: kickerBrand(k) })];
        }
        for (const k of park.built) {
            if (Math.abs(k.x - x) > SIDE || k.z < z - BEHIND || k.z > z + AHEAD || !ok(k)) continue;
            const f = away(k.x, k.z), key = "b" + k.x.toFixed(2) + "," + k.z.toFixed(2);
            yield [key, base(k.x, k.z).toFixed(2) + base(k.x, k.z + k.L).toFixed(2) + k.led + f, () => rampKit(k, base, { far: !!f, led: k.led || (k.over ? "pink" : "cyan"), brand: kickerBrand(k) })];
        }
        const y = (a, b) => hf.baseAt(a, b);
        for (const d of dressingIn(x - FLAG_SIDE, z - FLAG_BEHIND - 60, x + FLAG_SIDE, z + FLAG_AHEAD, this._free)) {
            if (Math.abs(d.x - x) > FLAG_SIDE || d.z < z - FLAG_BEHIND - 40 || d.z > z + FLAG_AHEAD) continue;
            if (!d.flags.every((f) => hf.covers(f.x, f.z, 2)) || !d.banners.every((b) => hf.covers(b.xa, b.za, 2) && hf.covers(b.xb, b.zb, 2))) continue;
            const flags = d.flags.filter((f) => !this._inWay(f.x, f.z));
            const banners = d.banners.filter((b) => !this._inWay(b.xa, b.za) && !this._inWay(b.xb, b.zb));
            const left = d.flags.map((f) => +flags.includes(f)).join("") + "," + d.banners.map((b) => +banners.includes(b)).join("");
            // It is soft and small: it can wait its turn like a far piece.
            yield [d.key, left + "far", () => dressingKit({ ...d, flags, banners }, y)];
        }
    }

    _rebuild() {
        const keep = new Set();
        let left = A_FRAME;
        this._more = false;
        for (const [key, sig, make] of this._near()) {
            keep.add(key);
            const old = this._made.get(key);
            if (old?.sig === sig) continue;
            // One that is near and not there yet (a ramp just put up, a rider just put down) cannot wait.
            if ((!old && !sig.endsWith("far")) || left-- > 0) this._made.set(key, { sig, kit: make() });
            else this._more = true;
        }
        for (const key of this._made.keys()) if (!keep.has(key)) this._made.delete(key);
        this.ware.swap(Array.from(this._made.values(), (m) => m.kit));
    }
}
