// Sample the upwind canopy and terrain curvature, independent of the base
// downhill grade. A single local estimate serves all camera-near effects.
export class MountainWind {
    constructor() {
        this.exposure = this.target = 1;
        this.timer = 0;
        this.count = (x, z) => {
            const a = this.x - x, b = this.z - z;
            const up = a * this.dx + b * this.dz;
            if (up < 0 || up > 26) return;
            this.cover += (1 - up / 32) * Math.max(0, 1 - Math.abs(a * this.dz - b * this.dx) / 11);
        };
    }

    update(dt, p, degrees, trees, ground) {
        if (dt <= 0) return this.exposure;
        this.timer -= dt;
        const reset = this.x === undefined || Math.hypot(this.x - p.x, this.z - p.z) > 35;
        if (this.timer <= 0 || reset) {
            this.timer = 0.125;
            const { x, z } = p;
            this.x = x;
            this.z = z;
            this.dx = Math.sin(degrees * Math.PI / 180);
            this.dz = Math.cos(degrees * Math.PI / 180);
            this.cover = 0;
            trees.forEachSolidNear(x-29, z-29, x+29, z+29, this.count);
            let crest = 0;
            if (ground.covers(x, z, 25)) {
                const u = 22 * this.dx, v = 22 * this.dz;
                crest = ground.baseAt(x, z) - 0.5 * (ground.baseAt(x-u, z-v) + ground.baseAt(x+u, z+v));
            }
            this.target = (1 + 0.42 * Math.tanh(crest / 2)) / (1 + 0.33 * this.cover);
            this.target = Math.max(0.22, this.target);
            if (reset) this.exposure = this.target;
        }
        this.exposure += (this.target - this.exposure) * (1 - Math.exp(-dt * 3));
        return this.exposure;
    }
}
