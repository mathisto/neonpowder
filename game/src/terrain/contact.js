import { powderDepth } from "./drifts.js";

// The outside edge sheds snow in a carve. A broad skid plows the
// advancing side instead. Sign is relative to the board, even in switch.
export function throwBias(slip, lean) {
    return Math.abs(slip) > 0.28 ? Math.sign(slip) : -lean;
}

/** The controller tests the same edge load used to cut the snow. */
export function boardPressure(edge, skid, load, body) {
    return body ? 1.8 : 0.52 + 0.42 * edge + 0.28 * skid + 0.85 * load;
}

/**
 * Board contact in meters on the unrolled slope. A stroke stores two
 * endpoints, not a rate. Drawing it again asks for the same indentation.
 * Positive side is the right of the path. The pipe runs along world Z.
 */
export function cutTrack(field, x0, z0, x, z, yaw, lean, load, packed, scale, age = 1, ski = false, body = false, pack = null, history = null) {
    const dx = (x - x0) * scale, dz = z - z0;
    const length = Math.hypot(dx, dz);
    if (length < 0.0001 || length > 5) return 0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const slip = (dx * fz - dz * fx) / length;
    const skid = Math.min(1, Math.abs(slip));
    const edge = Math.min(1, Math.abs(lean));
    // Project half the board's running length across the direction of
    // motion. A skidding board sweeps more snow than the loaded edge.
    const half = body ? 0.46 : ski ? 0.085 : 0.205 - 0.083 * edge + 0.56 * skid + 0.065 * load;
    const radius = Math.max(half, field.texel * 1.45);
    const offset = body || ski ? 0 : 0.09 * lean;
    const rightX = offset * fz / scale, rightZ = -offset * fx;
    const pressure = boardPressure(edge, skid, load, body);
    // Use the same settled depth for a live pass and a re-stamped old track.
    const yielding = packed ? 0.024 : 0.046 + 0.10 * powderDepth(x, z);
    const depth = yielding * pressure * age * (1 - 0.8 * (pack?.intact || 0));
    const along = (dx * fx + dz * fz) / length;
    const bias = throwBias(slip, lean);
    const side = Math.max(-1, Math.min(1, bias * Math.sign(along || 1)));
    // Cross-section integrals: floor 1.48 radii, both shoulders 1.10.
    // Lose volume to compaction and airborne grains, then fluff the rest.
    const loose = (packed ? 0.14 : 0.42) * (1 - 0.26 * skid) * 1.18;
    // A broad skid transports more of the cut to the leading shoulder.
    // Spend part of the spray allowance, without exceeding the swept volume.
    const displaced = depth * (loose + (pack ? 0.22 * skid : 0)) * (1.48 / 1.10);
    // Relax the pile as it approaches the CPU contact ceiling. Apply this
    // to both paths before quantizing, so the crest remains variable in a
    // deep pocket and a GPU-only wall never towers over the ridden berm.
    const peak = displaced * (1 + 0.84 * Math.abs(side));
    const ridge = displaced / Math.sqrt(1 + (peak / 0.085) ** 2);
    const compression = age * (0.68 + 0.3 * edge) * (1 - 0.8 * (pack?.intact || 0));
    const wrote = field.stroke(x0 + rightX, z0 + rightZ, x + rightX, z + rightZ,
        radius, depth, ridge, compression, side, scale, body);
    if (wrote !== false) {
        pack?.sweep(x0 + rightX, z0 + rightZ, x + rightX, z + rightZ, radius, ridge, side, compression);
        history?.record(x0 + rightX, z0 + rightZ, x + rightX, z + rightZ,
            radius, depth, ridge, compression, side, scale, body, pack?.fracture ?? -1);
    }
    return depth;
}

/** Up to eight non-overlapping bowls. Keep a full-strength floor until
 * the last four seconds. Never evict a visible floor from under a rider.
 * See snowDeform for the identical radial polynomial and its derivative.
 */
export class ImpactBowls {
    constructor() {
        this.data = new Float32Array(8 * 4);
        this.life = new Float32Array(8);
        this.count = 0;
    }

    add(x, z, radius = 2.35, depth = 0.32) {
        if (this.count >= this.life.length) return false;
        for (let i = 0; i < this.count * 4; i += 4) {
            if (Math.hypot(x - this.data[i], z - this.data[i + 1]) < radius + this.data[i + 2]) return false;
        }
        const p = this.count * 4;
        this.data[p] = x;
        this.data[p + 1] = z;
        this.data[p + 2] = radius;
        this.data[p + 3] = depth;
        this.life[this.count++] = 24;
        return true;
    }

    update(dt) {
        if (dt <= 0) return;
        for (let i = this.count - 1; i >= 0; i--) {
            const left = this.life[i], next = left - dt;
            if (next > 0) {
                this.life[i] = next;
                this.data[i * 4 + 3] *= Math.min(4, next) / Math.min(4, left);
            } else {
                const last = --this.count;
                this.data.copyWithin(i * 4, last * 4, last * 4 + 4);
                this.life[i] = this.life[last];
            }
        }
    }

    height(x, z) {
        for (let i = 0; i < this.count * 4; i += 4) {
            const a = this.data;
            const t = ((x - a[i]) ** 2 + (z - a[i + 1]) ** 2) / (a[i + 2] ** 2);
            if (t < 1) return a[i + 3] * (3.4 * t - 1) * (1 - t) ** 2;
        }
        return 0;
    }
}
