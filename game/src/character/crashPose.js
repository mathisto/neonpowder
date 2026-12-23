/**
 * A powered ragdoll for ordinary wipeouts. The ride owns the board's
 * trajectory, the two bound feet and the time at which control returns.
 * Simulate angles about the existing rig's joints in world space, carrying
 * all children rigidly. This preserves lengths without iterative stitching.
 * Impact and gravity load a softer joint more than a braced one. The final
 * support correction moves the board and skeleton together for drawing.
 */
import { boardAxes } from "./stance.js";

// Parent axis (matrix column), subtree [first,last], load point,
// angular spring frequency, travel, inertia scale. A second shoulder
// axis lets a trailing arm swing back as well as out to the side.
const DOF = [
    [0, 0, 1, 11, 4, 12, 0.47, 1.3],
    [0, 8, 1, 11, 4, 13, 0.38, 1.1],
    [2, 0, 3, 5, 4, 17, 0.29, 2.6],
    [2, 0, 6, 8, 8, 9, 0.84, 1.9],
    [2, 8, 6, 8, 8, 10, 0.65, 1.6],
    [6, 0, 7, 8, 8, 12, 0.56, 2.9],
    [2, 0, 9, 11, 11, 9, 0.84, 1.9],
    [2, 8, 9, 11, 11, 10, 0.65, 1.6],
    [9, 0, 10, 11, 11, 12, 0.56, 2.9],
];

// Contact spheres along the posed rig. Head and gloves extend beyond
// their joints. Board base and tips are sampled separately below.
const CONTACTS = [
    [0, 0, 0.15], [2, 0.06, 0.17], [4, 0.105, 0.145],
    [6, 0, 0.1], [7, 0, 0.081], [8, 0.075, 0.075],
    [9, 0, 0.1], [10, 0, 0.081], [11, 0.075, 0.075],
    [13, 0, 0.089], [16, 0, 0.089], [14, 0, 0.08], [17, 0, 0.08],
];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function rotate(w, first, last, ax, ay, az, angle) {
    const p = first * 16 + 12, px = w[p], py = w[p + 1], pz = w[p + 2];
    const s = Math.sin(angle), c = Math.cos(angle);
    for (let i = first * 16; i < (last + 1) * 16; i += 4) {
        const point = (i & 15) === 12;
        const x = w[i] - (point ? px : 0), y = w[i + 1] - (point ? py : 0), z = w[i + 2] - (point ? pz : 0);
        const d = (ax * x + ay * y + az * z) * (1 - c);
        w[i] = c * x + s * (ay * z - az * y) + d * ax + (point ? px : 0);
        w[i + 1] = c * y + s * (az * x - ax * z) + d * ay + (point ? py : 0);
        w[i + 2] = c * z + s * (ax * y - ay * x) + d * az + (point ? pz : 0);
    }
}

// Board support in the same transform as Board.update, including the
// nose/tail upturn. A broadside roll can touch on either steel edge.
function boardSupport(terrain, ch, lift) {
    const a = boardAxes(ch), p = ch.position, n = ch.boardNormal;
    const m = ch.trickActive && ch.trickMatrix.m, q = ch.trickPivot;
    let max = -Infinity;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i += 2) {
        const side = i * (ch.ski ? 0.18 : 0.13), along = j * (ch.ski ? 0.86 : 0.72), rise = Math.abs(j) * 0.04;
        let x = p.x + n.x * lift + a[0] * side + a[3] * rise + a[6] * along;
        let y = p.y + n.y * lift + a[1] * side + a[4] * rise + a[7] * along;
        let z = p.z + n.z * lift + a[2] * side + a[5] * rise + a[8] * along;
        if (m) {
            const u = x - q.x, v = y - q.y, t = z - q.z;
            x = q.x + u * m[0] + v * m[4] + t * m[8];
            y = q.y + u * m[1] + v * m[5] + t * m[9];
            z = q.z + u * m[2] + v * m[6] + t * m[10];
        }
        max = Math.max(max, terrain.heightAt(x, z) - y);
    }
    return max;
}

export class CrashPose {
    constructor() {
        this.angle = new Float64Array(DOF.length);
        this.rate = new Float64Array(DOF.length);
        this.load = new Float64Array(18);
        this.active = false;
    }

    step(fig, ch, dt) {
        const w = fig.world, terrain = fig.terrain;
        if (!this.active) {
            this.angle.fill(0);
            this.rate.fill(0);
            this.load.fill(0);
            this.active = true;
        }
        const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n;
        const u = clamp(ch.bail / 0.38, 0, 1);
        const weight = u * u * (3 - 2 * u);
        // Relative acceleration at the moving base. The jolt is a change
        // of speed, so apply it once, not as a force over a variable tick.
        const fx = -fig._ax, fz = -fig._az;
        const fy = fig._fly ? 0 : -17;
        const dv = dt > 0 ? clamp(fig._jolt || 0, -6, 6) : 0;
        for (let j = 0; j < DOF.length; j++) {
            const [parent, col, first, last, end, freq, limit, scale] = DOF[j];
            const a = parent * 16 + col, b = first * 16 + 12, e = end * 16 + 12;
            const ax = w[a], ay = w[a + 1], az = w[a + 2];
            const dx = w[e] - w[b], dy = w[e + 1] - w[b + 1], dz = w[e + 2] - w[b + 2];
            // Component of force along the angular tangent (axis x lever).
            const inv = scale / Math.max(0.09, Math.hypot(dx, dy, dz));
            const tx = (ay * dz - az * dy) * inv, ty = (az * dx - ax * dz) * inv, tz = (ax * dy - ay * dx) * inv;
            const torque = tx * fx + ty * (fy + this.load[end]) + tz * fz;
            let x = this.angle[j], v = this.rate[j] - ty * dv * 0.48;
            // Elbow flexion is a hinge. Stay inside the playable range of
            // the two-bone solution even when the target arm is straight.
            let lo = -limit, hi = limit;
            if (first === 7 || first === 10) {
                const upper = parent * 16 + 4, fore = first * 16 + 4;
                const dot = w[upper] * w[fore] + w[upper + 1] * w[fore + 1] + w[upper + 2] * w[fore + 2];
                const bend = Math.acos(clamp(dot, -1, 1));
                const sign = w[upper + 4] * w[fore] + w[upper + 5] * w[fore + 1] + w[upper + 6] * w[fore + 2] < 0 ? -1 : 1;
                lo = Math.max(lo, sign > 0 ? 0.1 - bend : bend - 2.55);
                hi = Math.min(hi, sign > 0 ? 2.55 - bend : bend - 0.1);
            }
            for (let i = 0; h > 0 && i < n; i++) {
                v = clamp((v + (torque - freq * freq * x) * h) / (1 + 1.18 * freq * h), -6, 6);
                x += v * h;
                if (x < lo || x > hi) {
                    x = clamp(x, lo, hi);
                    v *= -0.1;
                }
            }
            this.angle[j] = x;
            this.rate[j] = v;
            rotate(w, first, last, ax, ay, az, x * weight);
        }

        // Support the deepest contacting sphere or edge. A positive
        // displacement depenetrates immediately. Lower a suspended body
        // only while grounded, preserving the controller's bounce.
        let lift = boardSupport(terrain, ch, -fig.sink - 0.06);
        this.load.fill(0);
        for (const [bone, along, radius] of CONTACTS) {
            const b = bone * 16;
            const x = w[b + 12] + w[b + 4] * along;
            const y = w[b + 13] + w[b + 5] * along;
            const z = w[b + 14] + w[b + 6] * along;
            const depth = terrain.heightAt(x, z) + radius - y;
            lift = Math.max(lift, depth);
            this.load[bone] = depth;
        }
        const airborne = fig._fly || ch.grounded === false;
        const bounce = Math.max(0, ch._tumbleLift || 0);
        lift = clamp(lift + (airborne ? 0 : bounce), airborne ? 0 : -0.9, 0.8);
        for (const [bone] of CONTACTS) this.load[bone] = clamp((this.load[bone] - lift + 0.055) * 640, 0, 56);
        ch.crashLift = lift * weight;
        for (let i = 13; i < w.length; i += 16) w[i] += ch.crashLift;
    }
}
