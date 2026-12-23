import { boughs, SPRUCE } from "./treeMesh.js";

// One bit per branch, exactly representable in a float uniform. Select
// from the same long, low boughs that actually carry glass in buildDecor.
const ornaments = boughs(SPRUCE).slice(3,27).map((b,i) => ({...b, bit:1<<i}))
    .filter(b => b.len >= .07 && b.y >= .24 && b.y <= .68);

/** Recent canopy loads, keyed by world position so a re-streamed chunk
 * cannot mint another full load. Snowfall replenishes the missing fraction. */
export class TreeShedding {
    constructor() {
        this.clock = 0;
        this.recent = [];
        this.drops = [];
    }

    update(dt, snowfall) {
        this.clock += dt;
        if (dt <= 0) return;
        for (let i = this.recent.length - 1; i >= 0; i--) {
            const b = this.recent[i];
            b.k = Math.max(0, b.k - dt * snowfall / 90);
            if (!b.k) this.recent.splice(i, 1);
        }
    }

    take(tree, amount, angle = 0, trunk = false) {
        const { x, z } = tree;
        if (tree.decor) this._release(tree,amount,angle,trunk);
        const i = this.recent.findIndex(b => b.x === x && b.z === z);
        const b = i >= 0 ? this.recent[i] : { x, z, at: -Infinity, k: 0 };
        // A rider often brushes a branch one frame before hitting its trunk.
        const recent = this.clock - b.at < 2.4;
        if (recent && (!trunk || b.trunk)) return 0;
        const lost = Math.min(1 - b.k, amount);
        if (lost < 0.05) return 0;
        if (i >= 0) this.recent.splice(i, 1);
        // A second contact should never put snow back on the first side.
        if (!b.k) b.angle = angle;
        b.k += lost;
        // Do not replay the release ramp when knocking the rest loose.
        if (!recent) b.at = this.clock;
        b.trunk = trunk;
        this.recent.unshift(b);
        if (this.recent.length > 64) this.recent.pop();
        return lost;
    }

    // A strike often follows a light brush. Promote the same set of
    // ornaments without restarting its clock. Snowfall cannot regrow them.
    _release(tree, amount, angle, trunk) {
        const { x, z, yaw } = tree;
        let drop = this.drops.find(d => d.x === x && d.z === z);
        if (drop && (!trunk || drop.trunk || this.clock-drop.at > .24)) return;
        if (!drop) {
            drop = {x,z,at:this.clock,k:0};
            this.drops.unshift(drop);
            if (this.drops.length > 32) this.drops.pop();
        }
        const facing = b => Math.cos(b.turn-yaw-angle);
        const order = ornaments.slice().sort((a,b) => facing(b)-facing(a));
        const n = trunk ? 5 : amount > .48 ? 2 : 1;
        for (let i=0; i<n; i++) drop.k |= order[i].bit;
        drop.trunk = trunk;
    }

    /** The four closest affected crowns use the same slots as wind response. */
    write(out, focus, faces, entries = this.recent) {
        out.fill(0);
        for (const b of entries) {
            const d = (b.x - focus.x) ** 2 + (b.z - focus.z) ** 2;
            if (d > 40 ** 2) continue;
            for (let i = 0; i < out.length; i += 4) {
                if (out[i + 3] && d >= (out[i] - focus.x) ** 2 + (out[i + 1] - focus.z) ** 2) continue;
                out.copyWithin(i + 4, i);
                if (faces) {
                    faces.copyWithin(i / 4 + 1, i / 4);
                    faces[i / 4] = b.angle;
                }
                out[i] = b.x;
                out[i + 1] = b.z;
                out[i + 2] = this.clock - b.at;
                out[i + 3] = b.k;
                break;
            }
        }
    }
}
