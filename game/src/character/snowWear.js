/**
 * Powder held by the player's clothing. These nine weights travel with the
 * pose in instant replay. Zeros are clean fabric. The fragment shader breaks
 * the deposits up around individual folds in bind space.
 */
import {
    B_ROOT, B_CHEST, B_NECK, B_HEAD, B_FORE_L, B_FORE_R, B_HAND_L, B_HAND_R, B_SHIN_L, B_SHIN_R,
} from "./figure.js";

const ANCHOR = [B_SHIN_L, B_SHIN_R, B_FORE_L, B_FORE_R, B_CHEST, B_CHEST, B_ROOT, B_HEAD, B_NECK];
const clamp = x => Math.max(0, Math.min(1, x));

export class SnowWear {
    constructor() {
        // Shins L/R, sleeves L/R, chest, back, hip, helmet, fresh snowfall.
        this.pos = new Float32Array(9);
        this.prev = new Float32Array(9);
        this.count = 3;
        this.zones = this.pos.subarray(0, 8);
        this.pending = new Float32Array(9);
    }

    reset() {
        this.pos.fill(0);
        this.prev.fill(0);
        this.pending.fill(0);
    }

    update(dt, ch, fig, weather, spray) {
        if (!(dt > 0)) return;
        this.prev.set(this.pos);
        const h = Math.min(0.1, dt);
        const riding = ch.grounded && !ch.rail && !ch.captor;
        const speed = clamp(ch.speed / 25);
        const loose = ch.surface === "groomed" ? 0.24 : ch.surface === "track" ? 0.12 : 1;
        const carve = Math.abs(ch.carve);
        const plume = riding && !ch.bail ? speed * loose * (0.065 + 0.15 * clamp((ch.trackSink || 0) / 0.06) + 0.68 * carve) : 0;
        // The low glove catches the spray. Work in actual joint heights,
        // so switching stance does not swap deposits already on the rider.
        const j = fig.joint;
        const lowLeft = clamp(0.5 + (j[B_HAND_R * 3 + 1] - j[B_HAND_L * 3 + 1]) * 1.4);
        const load = fig.crash.active && riding ? fig.crash.load : null;
        // Component of the chest's forward axis pointing into the ground.
        const front = clamp(0.5 - fig.world[B_CHEST * 16 + 9] * 1.5);
        const loss = 0.012 + speed * speed * 0.30 * weather.windScale + (ch.trickActive ? 0.45 : 0);
        const shock = clamp((ch.landImpact - 4) / 12) * 0.38 + (fig.crash.active && fig.crash.first ? 0.28 : 0);
        let budget = 4;
        for (let i = 0; i < 9; i++) {
            const bone = ANCHOR[i];
            let pressure = load ? load[bone] : 0;
            if (load && (i === 2 || i === 3)) pressure = Math.max(pressure, load[bone - 1], load[bone + 1]);
            if (i === 4 || i === 5) pressure *= i === 4 ? front : 1 - front;
            const pickup = i < 2 ? plume
                : i < 4 ? plume * carve * 0.45 * (i === 2 ? lowLeft : 1 - lowLeft)
                : i === 6 ? plume * 0.15 : i === 8 ? weather.snowfall * 0.11 : 0;
            // Exact solution of dC/dt = pickup*(1-C) - loss*C between shocks.
            const gain = pickup + pressure * (0.12 + 0.18 * loose);
            const rate = gain + loss;
            const old = this.pos[i];
            const kept = old * (1 - shock);
            this.pos[i] = kept + (gain / rate - kept) * -Math.expm1(-rate * h);

            // Small flecks only, sharing the existing spray pool and draw.
            if (!spray || old < 0.08) continue;
            this.pending[i] += (old - kept + loss * kept * h) * 8;
            if (this.pending[i] >= 1 && budget > 0) {
                this.pending[i]--;
                budget--;
                const k = bone * 3, v = ch.velocity;
                spray.emit(j[k], j[k + 1], j[k + 2],
                    v.x * 0.6 + Math.random() * 2 - 1, 0.25 + Math.random(), v.z * 0.6 + Math.random() * 2 - 1,
                    0.034 + Math.random() * 0.04, 0.48, 0, 3, 0.75);
            }
        }
    }
}
