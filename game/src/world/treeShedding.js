/** Recent canopy loads, keyed by world position so a re-streamed chunk
 * cannot mint another full load. Snowfall replenishes the missing fraction. */
export class TreeShedding {
    constructor() {
        this.clock = 0;
        this.recent = [];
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

    /** The four closest affected crowns use the same slots as wind response. */
    write(out, focus, faces) {
        out.fill(0);
        for (const b of this.recent) {
            const d = (b.x - focus.x) ** 2 + (b.z - focus.z) ** 2;
            if (d > 40 ** 2) continue;
            for (let i = 0; i < out.length; i += 4) {
                if (out[i + 3] && d >= (out[i] - focus.x) ** 2 + (out[i + 1] - focus.z) ** 2) continue;
                out.copyWithin(i + 4, i);
                faces.copyWithin(i / 4 + 1, i / 4);
                faces[i / 4] = b.angle;
                out[i] = b.x;
                out[i + 1] = b.z;
                out[i + 2] = this.clock - b.at;
                out[i + 3] = b.k;
                break;
            }
        }
    }
}
