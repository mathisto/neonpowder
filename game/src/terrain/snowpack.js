import { TrailMemory } from "./trailMemory.js";

/**
 * A coarse mirror of the player's swept shoulders, in the same moving window
 * as deformSim. A board bridges the fine grain, so 20 cm samples suffice.
 * No GPU readback. One byte per cell for height and fracture, four for
 * compression and the time the board left that patch.
 * Physics is local to solo riding. Replays have a separate field, disabled
 * by default, and ranked lines never inherit someone's free-ride berms.
 */
const D = 5, N = 80 * D;
const wrap = i => ((i % N) + N) % N;
const index = (x, z) => wrap(x) + N * wrap(z);
const smooth = t => t * t * (3 - 2 * t);

export class Snowpack {
    constructor() {
        this.cells = new Uint8Array(N * N);
        this.marks = new Uint32Array(N * N);
        this.history = new TrailMemory();
        this.enabled = false;
        this.reset();
    }

    reset() {
        this.history.reset();
        this.time = 1;
        this.refillRate = 1;
        this.cells.fill(0);
        this.marks.fill(0);
        this.cx = this.cz = 0;
        this.cooldown = this.intact = this.fracture = 0;
        this.hasBerms = false;
    }

    // Clear only the strips exiting the GPU window, including on uphill travel.
    follow(x, z) {
        const a = Math.round(x * D), b = Math.round(z * D);
        if (Math.abs(this.cx - a) >= N || Math.abs(this.cz - b) >= N) {
            this.reset();
        } else {
            for (let i = Math.min(a, this.cx); i < Math.max(a, this.cx); i++) {
                for (let j = wrap(i - N / 2); j < N * N; j += N) this.cells[j] = this.marks[j] = 0;
            }
            for (let i = Math.min(b, this.cz); i < Math.max(b, this.cz); i++) {
                const start = N * wrap(i - N / 2);
                this.cells.fill(0, start, start + N);
                this.marks.fill(0, start, start + N);
            }
        }
        this.cx = a;
        this.cz = b;
    }

    inside(x, z) {
        return Math.max(Math.abs(x * D - this.cx), Math.abs(z * D - this.cz)) < N / 2 - 1;
    }

    height(x, z) {
        if (!this.enabled || !this.hasBerms || !this.inside(x, z)) return 0;
        const i = Math.floor(x * D), j = Math.floor(z * D);
        const u = x * D - i, v = z * D - j, a = this.cells;
        const near = (a[index(i, j)] & 127) * (1 - u) + (a[index(i + 1, j)] & 127) * u;
        const far = (a[index(i, j + 1)] & 127) * (1 - u) + (a[index(i + 1, j + 1)] & 127) * u;
        return (near * (1 - v) + far * v) * 0.001;
    }

    // A board's endcap already covers the next frame's contact, especially
    // at 144 Hz. Only a settled line assists a return pass. The low byte
    // stores the peak compaction and the upper 24 bits hold 1/16 s ticks.
    _sample(k) {
        const mark = this.marks[k];
        if (!mark) return 0;
        const age = this.time - (mark >>> 8) / 16;
        return age < 0.25 ? 0 : (mark & 255) / 255 * Math.exp(-age * this.refillRate / 300);
    }

    packed(x, z) {
        if (!this.enabled || !this.inside(x,z)) return 0;
        const i = Math.floor(x * D), j = Math.floor(z * D);
        const u = x * D - i, v = z * D - j;
        const near = this._sample(index(i,j)) * (1-u) + this._sample(index(i+1,j)) * u;
        const far = this._sample(index(i,j+1)) * (1-u) + this._sample(index(i+1,j+1)) * u;
        return near * (1-v) + far * v;
    }

    // Sample before the stroke. The tail breaks the plate; only a new
    // leading edge can report a crack. Group successive fractures by time.
    load(x, z, cover, pressure, dt) {
        this.cooldown = Math.max(0, this.cooldown - dt);
        const broken = this.cells[index(Math.round(x * D), Math.round(z * D))] & 128;
        this.intact = broken ? 0 : cover;
        // At high frame rates the previous endcap already covers our
        // center. Keep breaking the advancing edge, without extra impulses.
        this.fracture = pressure >= 0.57 + 0.15 * cover ? cover : 0;
        if (!this.fracture) return 0;
        this.intact = 0;
        if (cover < 0.2) return 0;
        const crack = !broken && !this.cooldown;
        this.cooldown = 0.18;
        return crack ? Math.min(1, cover * (pressure + 0.06)) : 0;
    }

    // Mirror the swept core and sideways-only ridges in deformSim. A second
    // pass cuts down an existing shoulder. Max composition prevents pumping
    // a pile up in place by feathering the controls.
    sweep(ax, az, x, z, radius, ridge, bias, comp = 0, fracture = this.fracture, restored = false) {
        const carry = radius >= 0.34 && ridge >= 0.008;
        if (!carry && !fracture && !this.hasBerms && !comp) return;
        if (carry) this.hasBerms = true;
        const dx = x - ax, dz = z - az, inv = 1 / (dx * dx + dz * dz);
        const reach = radius * 2;
        const left = Math.ceil((Math.min(ax, x) - reach) * D), right = (Math.max(ax, x) + reach) * D;
        const start = Math.ceil((Math.min(az, z) - reach) * D), end = (Math.max(az, z) + reach) * D;
        for (let j = start; j <= end; j++) {
            for (let i = left; i <= right; i++) {
                const px = i / D - ax, pz = j / D - az;
                const t = (px * dx + pz * dz) * inv, s = Math.max(0, Math.min(1, t));
                const u = Math.sqrt((px - s * dx) ** 2 + (pz - s * dz) ** 2) / radius;
                if (u >= 1.95) continue;
                const k = index(i, j);
                let broken = this.cells[k] & 128, height = this.cells[k] & 127;
                if (u < 1) {
                    if (fracture >= 0.2) broken = 128;
                    const bevel = smooth(Math.max(0, (u - 0.48) / 0.52));
                    height = Math.min(height, Math.round(340 * bevel));
                    if (comp) {
                        const old = this.marks[k], settled = restored || (old && this.time-(old >>> 8)/16 >= 0.25);
                        const at = Math.floor((this.time - (settled ? 0.25 : 0)) * 16);
                        const keep = settled && old ? Math.round(255 * this._sample(k)) : old & 255;
                        const amount = Math.min(255,Math.round(255 * comp * (1-bevel)));
                        this.marks[k] = (at << 8) | Math.max(keep, amount);
                    }
                }
                if (carry && t >= 0 && t <= 1 && u > 0.85) {
                    const side = Math.sign(px * dz - pz * dx);
                    const amount = ridge * (1 - smooth(Math.abs(u - 1.4) / 0.55)) * (1 + 0.84 * bias * side);
                    height = Math.max(height, Math.min(85, Math.round(amount * 1000)));
                }
                this.cells[k] = height | broken;
            }
        }
    }
}
