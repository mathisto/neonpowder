// A packet is born on the bough, reaches the snow along the clod shader's
// mean arc, then settles into a soft mound. Keep the last 64 deposits across
// out-and-back trips. Only eight within 32 m go to the shared contact surface.
export class TreePiles {
    constructor() {
        this.history = [];
        this.data = new Float32Array(8 * 4);
        this.count = 0;
    }

    drop(x, y, z, vx, vz, load, heightAt) {
        // Center of the clods has -0.55 m/s vertical velocity and 11.6 m/s²
        // gravity. A second ground sample accounts for drift over a slope.
        let flight = 0;
        for (let i = 0; i < 2; i++) {
            const h = y - heightAt(x + vx * flight, z + vz * flight);
            if (!Number.isFinite(h)) return;
            flight = (Math.sqrt(0.55 ** 2 + 23.2 * Math.max(0, h)) - 0.55) / 11.6;
        }
        // Integral of (1-r²/R²)^3 is pi R² / 4. Scaling both dimensions
        // by the cube root keeps settled volume proportional to the packet.
        const scale = Math.cbrt(load);
        if (!(scale > 0)) return;
        if (this.history.length >= 64) this.history.shift();
        this.history.push({ x: x + vx * flight, z: z + vz * flight, age: -flight, scale, distance: 0 });
    }

    update(dt, focus) {
        this.count = 0;
        if (!this.history.length) return;
        for (const p of this.history) {
            p.age = Math.min(1, p.age + dt);
            p.distance = (focus.x - p.x) ** 2 + (focus.z - p.z) ** 2;
            if (p.age <= 0 || p.distance > 32 ** 2) continue;
            // Insertion by distance leaves the rider's local support intact
            // if several glades are visible. Indices also work when full.
            let i = this.count;
            const a = this.data;
            while (i > 0 && p.distance < (focus.x - a[i * 4 - 4]) ** 2 + (focus.z - a[i * 4 - 3]) ** 2) i--;
            if (i === 8) continue;
            const k = i * 4;
            if (i < this.count) a.copyWithin(k + 4, k, this.count * 4);
            this.count = Math.min(8, this.count + 1);
            const t = Math.min(1, p.age / 0.25);
            a[k] = p.x;
            a[k + 1] = p.z;
            a[k + 2] = 1.05 * p.scale;
            a[k + 3] = 0.19 * p.scale * t * t * (3 - 2 * t) * Math.min(1, (1024 - p.distance) / 380);
        }
    }

    height(x, z) {
        const a = this.data;
        let h = 0;
        for (let i = 0; i < this.count * 4; i += 4) {
            const s = 1 - ((x - a[i]) ** 2 + (z - a[i + 1]) ** 2) / a[i + 2] ** 2;
            if (s > 0) h += a[i + 3] * s * s * s;
        }
        return h;
    }
}
