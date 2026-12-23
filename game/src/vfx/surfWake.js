import { throwBias } from "../terrain/contact.js";
import { powderDepth } from "../terrain/drifts.js";
import { S } from "../core/settings.js";

/** Ballistic snow only. The swept board path itself lives in the terrain. */
export class SurfWake {
    constructor(character, spray, terrain) {
        this.controller = character;
        this.spray = spray;
        this.terrain = terrain;
        this._owed = [0, 0, 0];
        this._packed = 0;
    }

    update(dt) {
        if (dt > 0) this._edgeSpray(dt);
    }

    /**
     * Snow thrown off the board, from the loaded edge.
     *
     * Following docs/research/10-snow-spray.md: one-sided, from the edge on
     * the outside of the turn plus a smaller stream off the tail, scaled by
     * edge angle and speed, and a burst when the board slashes sideways. Three
     * populations, all ballistic with drag:
     *
     *   throw   small clumps flung out and up, 0.3 to 0.8 s
     *   plume   powder puffs that rise and fall back, about a second
     *   haze    large faint puffs that hang over the track and drift
     *
     * Packed snow (an old track) throws fewer, flatter chunks and almost no
     * plume or haze; powder throws all three. Rates are per second at full
     * drive and scale with `S.wakeSpray`.
     */
    _edgeSpray(dt) {
        const ch = this.controller;
        const sp = this.spray;
        const px = ch.position.x, pz = ch.position.z;
        const packedNow = ch.pipeRide?.active || ch.surface === "groomed" || ch.surface === "track" ? 1
            : Math.max(ch.crust || 0, this.terrain.deform?.snowpack?.packed?.(px,pz) || 0);
        this._packed += (packedNow - this._packed) * (1 - Math.exp(-dt * 12));
        if (!S.showWake || !ch.grounded || ch.rail || ch.onWater || ch.captor || ch.speed < 2.5) {
            this._owed.fill(0);
            return;
        }
        const owed = this._owed;
        const packed = this._packed;

        const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
        const rx = Math.cos(ch.facing), rz = -Math.sin(ch.facing);
        const vx = ch.velocity.x, vz = ch.velocity.z;
        const speed = ch.speed;
        const speed01 = clamp01((speed - 3) / 16);
        const edge01 = smoothstep01(((ch.edgeLoad ?? Math.abs(ch.carve)) - 0.1) / 0.6);
        // Sideways slide: 20 degrees off the heading starts a slash.
        const lateral = (vx * rx + vz * rz) / speed;
        const slip = Math.abs(lateral);
        const slash = smoothstep01((slip - 0.34) / 0.36);
        const drive = (0.12 + 0.88 * edge01) * speed01 + slash * 0.8 * clamp01(speed / 8);
        if (drive < 0.01) return;

        // Outside of the turn: carve is positive turning right, and the
        // outside of a right turn is the left.
        const bias = throwBias(lateral,ch.carve);
        const out = Math.abs(bias) > 0.02 ? Math.sign(bias) : (Math.random() < 0.5 ? -1 : 1);
        const ox = rx * out, oz = rz * out;
        // A scoured patch cannot feed the same plume as a full lee pocket.
        // Keep the previous maximum emission budget and the hardpack tail.
        const available = packedNow === 1 ? 1 : 0.54 + 0.46*powderDepth(px,pz);
        const k = S.wakeSpray * (1 - 0.42 * slash) * available;
        // Four to five times the research's starting rates: at our sizes the
        // starting rates read as a few stray dots, not a spray.
        owed[0] += 520 * (1 - 0.6 * packed) * drive * k * dt;
        owed[1] += 355 * (1 - 0.94 * packed) * drive * k * dt;
        owed[2] += 108 * (1 - 0.96 * packed) * drive * k * dt;

        // Reuse coordinates instead of building a temporary array per
        // grain. Airborne haze uses the rider's height once for the batch.
        let x, z;
        const at = (along, side) => {
            x = px + fx * along + ox * side;
            z = pz + fz * along + oz * side;
        };

        // ---- throw: clumps off the edge and the tail --------------------
        let n = Math.min(40, owed[0] | 0);
        owed[0] -= n;
        for (let i = 0; i < n; i++) {
            const tail = Math.random() < 0.25;
            if (tail) at(-0.75, (Math.random() - 0.5) * 0.25);
            else at(-0.6 + Math.random() * 0.9, 0.14);
            const y = this.terrain.heightAt(x,z) + 0.04;
            const s = Math.min(9, speed * (0.2 + Math.random() * 0.3)) * (1 - 0.35 * packed);
            const el = (packed > 0.5 ? 0.12 + Math.random() * 0.14 : 0.35 + Math.random() * 0.35);
            const spread = (Math.random() - 0.5) * 0.7;
            const hx = ox * 0.85 + fx * (0.3 + spread), hz = oz * 0.85 + fz * (0.3 + spread);
            const hl = Math.hypot(hx, hz) || 1;
            const hs = s * Math.cos(el);
            const clod = Math.random() < 0.15 + 0.5 * packed ? 1 : 0;
            sp.emit(
                x, y, z,
                (hx / hl) * hs + vx * 0.25, s * Math.sin(el) + 0.4, (hz / hl) * hs + vz * 0.25,
                clod ? 0.018 + Math.random() * 0.022 : 0.04 + Math.random() * 0.05,
                0.3 + Math.random() * 0.5, clod, clod ? 0.5 : 1.2, 0.9
            );
        }

        // Running straight there is no edge to throw from, and the chase camera
        // looks through all of it at the board: thinner, and from behind the tail.
        const run = 1 - Math.max(edge01, slash);

        // ---- plume: puffs that rise off the edge and fall back -----------
        n = Math.min(30, owed[1] | 0);
        owed[1] -= n;
        for (let i = 0; i < n; i++) {
            at(-0.7 - 0.45 * run + Math.random() * (1 - 0.4 * run), 0.1 + Math.random() * 0.2);
            const y = this.terrain.heightAt(x,z) + 0.04;
            const s = 1.6 + Math.random() * 3.0;
            sp.emit(
                x, y + Math.random() * 0.15, z,
                ox * s * 0.55 + vx * 0.4 + (Math.random() - 0.5) * 0.8,
                s * 0.8,
                oz * s * 0.55 + vz * 0.4 + (Math.random() - 0.5) * 0.8,
                0.12 + Math.random() * 0.16, 0.8 + Math.random() * 0.7, 0, 2.0, 1 - 0.5 * run
            );
        }

        // ---- haze: the cloud that hangs over the line ----------------------
        n = Math.min(16, owed[2] | 0);
        owed[2] -= n;
        const gy = n ? this.terrain.heightAt(px,pz) : 0;
        for (let i = 0; i < n; i++) {
            at(-0.9 - Math.random() * 0.6, (Math.random() - 0.2) * 0.6);
            sp.emit(
                x, gy + 0.15 + Math.random() * 0.45, z,
                vx * 0.25 + (Math.random() - 0.5) * 0.6,
                0.3 + Math.random() * 0.8,
                vz * 0.25 + (Math.random() - 0.5) * 0.6,
                0.22 + Math.random() * 0.3, 1.5 + Math.random() * 1.5, 0, 4.0, 0.32 - 0.12 * run
            );
        }
    }

}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(t) {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
}
