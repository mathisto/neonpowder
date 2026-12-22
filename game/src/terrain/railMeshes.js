/**
 * Draws what stands in the park to be ridden: rails and boxes, the kickers'
 * edges, and the ramps the lifts and trees put up. One merged mesh, rebuilt
 * when the set of nearby pieces changes (every few seconds at speed); each
 * piece is made once and kept while it is near. See render/parkware.
 */

import { loadParkware, ParkMesh, Kit, parkware } from "../render/parkware/parkware.js";
import { railKit } from "../render/parkware/rails.js";
import { rampKit } from "../render/parkware/ramps.js";

/** Kickers are drawn this far to the sides, behind and ahead, m. */
const SIDE = 120, BEHIND = 70, AHEAD = 260;
/** Nearer than this a piece has all its parts, m. */
const CLOSE = 60;
/** Frames between two uploads while more pieces are still to be made. */
const BATCH = 20;
/** Far pieces made in a frame at most. */
const A_FRAME = 2;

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
        this.ware = new ParkMesh("rails", { scene, sky, shadows });
        this.mesh = this.ware.mesh;
        this.material = this.ware.material;
        /** Finished pieces by key: { sig, kit }. */
        this._made = new Map();
        this._shown = "";
        this._wait = 0;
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
        const moved = Math.abs(cameraPos.x - this._x) > 12 || Math.abs(cameraPos.z - this._z) > 12;
        if (!moved && !this._more && park.version === this._version && park.built === this._built && hf?.cpuVersion === this._cpu) return;
        this._x = cameraPos.x; this._z = cameraPos.z;
        this._version = park.version; this._built = park.built; this._cpu = hf?.cpuVersion;
        this._rebuild();
    }

    /** Every piece near, as [key, what it depends on, how to make it]. */
    *_near() {
        const away = (a, b) => (Math.hypot(a - this._x, b - this._z) > CLOSE ? "far" : "");
        for (const [key, r] of this.park.rails) {
            const f = away((r.xs[0] + r.xs[r.n]) / 2, (r.zs[0] + r.zs[r.n]) / 2);
            yield ["r" + key, r.ys.reduce((a, y) => a + y, 0).toFixed(3) + r.xs[0].toFixed(2) + r.zs[0].toFixed(2) + f, () => railKit(r, !!f)];
        }
        const { park, _x: x, _z: z } = this, hf = park.hf;
        if (!hf || !park.featuresIn) return;
        const base = (a, b) => hf.baseAt(a, b);
        const ok = (k) => hf.covers(k.x, k.z, 8) && hf.covers(k.x + (k.dx || 0) * (k.L + 4), k.z + (k.dz ?? 1) * (k.L + 4), 8);
        for (const k of park.featuresIn(x - SIDE, z - BEHIND, x + SIDE, z + AHEAD)) {
            if (k.pipe || k.runout || !ok(k)) continue;
            if (Math.abs(k.x - x) > SIDE || k.z < z - BEHIND || k.z > z + AHEAD) continue;
            const f = away(k.x, k.z);
            yield ["k" + k.id, f, () => rampKit(k, base, { far: !!f })];
        }
        for (const k of park.built) {
            if (Math.abs(k.x - x) > SIDE || k.z < z - BEHIND || k.z > z + AHEAD || !ok(k)) continue;
            const f = away(k.x, k.z), key = "b" + k.x.toFixed(2) + "," + k.z.toFixed(2);
            yield [key, base(k.x, k.z).toFixed(2) + base(k.x, k.z + k.L).toFixed(2) + k.led + f, () => rampKit(k, base, { far: !!f, led: k.led || (k.over ? "pink" : "cyan") })];
        }
    }

    _rebuild() {
        const keep = new Set();
        let left = A_FRAME, shown = "", now = !this._made.size;
        this._more = false;
        for (const [key, sig, make] of this._near()) {
            keep.add(key);
            const old = this._made.get(key);
            if (!old || old.sig !== sig) {
                // One that is near and not there yet (a ramp just put up, a rider just put down) cannot wait.
                const due = !old && !sig.endsWith("far");
                if (due) now = true;
                if (due || left-- > 0) this._made.set(key, { sig, kit: make() });
                else { this._more = true; if (!old) continue; }
            }
            shown += key + this._made.get(key).sig + ";";
        }
        for (const key of this._made.keys()) if (!keep.has(key)) this._made.delete(key);
        if (shown === this._shown || (this._more && !now && ++this._wait < BATCH)) return;
        this._wait = 0;
        this._shown = shown;
        const all = (this._all ||= new Kit(60000)).clear();
        for (const { kit } of this._made.values()) all.add(kit);
        this.ware.fill(all);
    }
}
