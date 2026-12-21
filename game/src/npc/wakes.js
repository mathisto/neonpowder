/**
 * Riders' wakes: the line each other rider has just cut, so riding across it
 * feels like crossing a track.
 *
 * Every rider's board writes a groove into the snow; this keeps the matching
 * line as a short polyline per rider (a point every STEP metres, the last
 * KEEP of them, each forgotten after LIFE seconds) and tests the player's
 * move each frame against it. Crossing one square-on at speed gives the same
 * small hop and speed cost as crossing an old track (see oldTracks.js); the
 * controller takes the larger of the two.
 */

const STEP = 0.6; // metres between recorded points
const KEEP = 140; // points per rider, about 84 m of line
const LIFE = 45; // seconds a point is remembered
const NEAR = 30; // only riders whose last point is this close are tested, m

export class RiderWakes {
    /** @param {{ riders: Array<{ ch: any }> }} npcs */
    constructor(npcs) {
        this.npcs = npcs;
        /** @type {Map<object, { x: Float32Array, z: Float32Array, t: Float32Array, head: number, n: number }>} */
        this.lines = new Map();
        this.time = 0;
        /** Outputs for the controller, refreshed by `sense()`. */
        this.crossed = 0;
        this.crossings = 0;
    }

    /** Record where every rider is now. Call once a frame. */
    update(dt) {
        this.time += dt;
        const live = new Set();
        for (const r of this.npcs.riders) {
            const ch = r.ch;
            live.add(r);
            let L = this.lines.get(r);
            if (!L) {
                L = { x: new Float32Array(KEEP), z: new Float32Array(KEEP), t: new Float32Array(KEEP), head: 0, n: 0 };
                this.lines.set(r, L);
            }
            // Only boards on the snow leave a line.
            if (!ch.grounded || ch.rail || ch.bail > 0) {
                if (L.n) L.gap = true;
                continue;
            }
            const p = ch.position;
            if (L.n) {
                const i = (L.head + KEEP - 1) % KEEP;
                const dx = p.x - L.x[i], dz = p.z - L.z[i];
                if (dx * dx + dz * dz < STEP * STEP && !L.gap) continue;
                // A teleport or a respawn: start a new line rather than join it.
                if (dx * dx + dz * dz > 25) L.n = 0;
            }
            if (L.gap) {
                L.n = 0;
                L.gap = false;
            }
            L.x[L.head] = p.x;
            L.z[L.head] = p.z;
            L.t[L.head] = this.time;
            L.head = (L.head + 1) % KEEP;
            L.n = Math.min(L.n + 1, KEEP);
        }
        for (const r of this.lines.keys()) if (!live.has(r)) this.lines.delete(r);
    }

    /**
     * Test the player's move from (px, pz) to where it is now against every
     * nearby wake. Sets `crossed`, 0..1: how hard the berm was hit.
     */
    sense(ch, px, pz) {
        this.crossed = 0;
        const qx = ch.position.x, qz = ch.position.z;
        const mx = qx - px, mz = qz - pz;
        const ml = Math.hypot(mx, mz);
        if (ml < 1e-4 || ml > 5) return;
        for (const [r, L] of this.lines) {
            if (L.n < 2 || r.ch === ch) continue;
            const last = (L.head + KEEP - 1) % KEEP;
            if (Math.abs(L.x[last] - qx) > NEAR + KEEP * STEP || Math.abs(L.z[last] - qz) > NEAR + KEEP * STEP) continue;
            for (let k = 1; k < L.n; k++) {
                const i = (L.head + KEEP - 1 - k) % KEEP;
                const j = (i + 1) % KEEP;
                if (this.time - L.t[i] > LIFE) break;
                const ax = L.x[i], az = L.z[i];
                const bx = L.x[j], bz = L.z[j];
                // Cheap reject before the exact segment test.
                if (Math.max(ax, bx) < Math.min(px, qx) - 0.1 || Math.min(ax, bx) > Math.max(px, qx) + 0.1) continue;
                if (Math.max(az, bz) < Math.min(pz, qz) - 0.1 || Math.min(az, bz) > Math.max(pz, qz) + 0.1) continue;
                const ex = bx - ax, ez = bz - az;
                const den = mx * ez - mz * ex;
                if (Math.abs(den) < 1e-6) continue;
                const s = ((ax - px) * ez - (az - pz) * ex) / den;
                const u = ((ax - px) * mz - (az - pz) * mx) / den;
                if (s < 0 || s > 1 || u < 0 || u > 1) continue;
                // Square-on hits hardest; a fresh line is crisper than an old one.
                const el = Math.hypot(ex, ez) || 1;
                const across = Math.abs(den) / (ml * el);
                const fresh = 1 - 0.5 * ((this.time - L.t[i]) / LIFE);
                this.crossed = Math.max(this.crossed, Math.min(1, across * 1.6) * fresh * 0.85);
            }
        }
        if (this.crossed > 0.15) this.crossings++;
        else this.crossed = 0;
    }
}
