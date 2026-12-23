/**
 * A powered ragdoll for ordinary wipeouts. The ride owns the board's
 * trajectory, the two bound feet and the time at which control returns.
 * Inertial endpoints solve pelvis and glove positions *before* two-bone
 * IK. The spine, neck and elbow hinges then react around those joints.
 * Impact and gravity load a softer joint more than a braced one. The final
 * support correction moves the board and skeleton together for drawing.
 */
import { boardAxes } from "./stance.js";

// Parent axis (matrix column), subtree [first,last], load point,
// angular spring frequency, travel, inertia scale. Rotate the spine
// around all three axes and allow the head to trail the shoulders.
const DOF = [
    [0, 0, 1, 11, 4, 9, 0.66, 1.55],
    [0, 8, 1, 11, 4, 9, 0.56, 1.35],
    [0, 4, 1, 11, 6, 8, 0.48, 1.4],
    [2, 0, 3, 5, 4, 13, 0.36, 2.1],
    [2, 8, 3, 5, 4, 14, 0.29, 2],
    [6, 0, 7, 8, 8, 11, 0.56, 2.5],
    [9, 0, 10, 11, 11, 11, 0.56, 2.5],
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
        // World-space displacement from the ankles or shoulder, and
        // relative velocity. A rotating board cannot rotate these rigidly.
        this.offset = new Float64Array(9);
        this.velocity = new Float64Array(9);
        this.local = new Float64Array(3);
        this.wrist = new Float64Array(6);
        this.active = false;
    }

    begin(fig, ch, dt, oldX, oldZ) {
        this.first = !this.active;
        if (this.first) {
            this.angle.fill(0);
            this.rate.fill(0);
            this.load.fill(0);
            this.velocity.fill(0);
            this.active = true;
        }
        // Sample before the ordinary stance springs consume the landing.
        // Avoid integrating the same kick while paused.
        this.jolt = dt > 0 ? clamp(fig._jolt || 0, -7, 7) : 0;
        this.kickX = this.first ? clamp(oldX - ch.velocity.x, -9, 9) : 0;
        this.kickZ = this.first ? clamp(oldZ - ch.velocity.z, -9, 9) : 0;
        // Load the joints over the first few frames, then give the rider
        // enough time to draw the arms back in before control returns.
        this.elapsed = (this.first ? 0 : this.elapsed) + dt;
        const u = Math.min(1, this.elapsed / 0.09, ch.bail / 0.55);
        this.weight = u * u * (3 - 2 * u);
    }

    /**
     * Offset in the unrotated rig, returned in scratch storage. Integrate a
     * loose spring in the world frame. Apply the previous support force at
     * the contacting arm or leg, then project into the anatomical workspace.
     * Store the projected state so a joint stop cannot accumulate wind-up.
     */
    drift(fig, ch, dt, side, basis, x, y, z) {
        const hip = side === 0, k = hip ? 0 : side < 0 ? 3 : 6;
        const p = this.offset, v = this.velocity, out = this.local;
        const m = ch.trickActive ? ch.trickMatrix.m : null;
        const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n;
        const freq = hip ? 11 : 6.7, damp = 1 / (1 + freq * 0.98 * h);
        const pressure = hip ? this.load[0] + 0.4 * (this.load[13] + this.load[16])
            : side < 0 ? this.load[8] + 0.6 * this.load[7] : this.load[11] + 0.6 * this.load[10];
        const gravity = fig._fly || ch._tumbleLift > 0 ? 0 : -17;
        for (let i = 0; i < 3; i++) {
            const goal = m ? m[i] * x + m[i + 4] * y + m[i + 8] * z : i === 0 ? x : i === 1 ? y : z;
            const kick = i === 0 ? this.kickX : i === 1 ? -this.jolt : this.kickZ;
            const a = i === 0 ? -fig._ax : i === 1 ? gravity + pressure : -fig._az;
            let pos = this.first ? goal : p[k + i], speed = v[k + i] + kick * (hip ? 0.29 : 0.63);
            for (let t = 0; t < n; t++) {
                speed = clamp((speed + ((goal - pos) * freq * freq + a * (hip ? 0.7 : 1)) * h) * damp, -8, 8);
                pos += h * speed;
            }
            v[k + i] = speed;
            p[k + i] = pos;
        }

        // Inverse rigid rotation. The hip may buckle and shift toward one
        // binding, but neither arm may swing through the rib cage.
        for (let i = 0; i < 3; i++) {
            const a = i * 4;
            out[i] = m ? p[k] * m[a] + p[k + 1] * m[a + 1] + p[k + 2] * m[a + 2] : p[k + i];
        }
        const project = (axis) => out[0] * basis[axis] + out[1] * basis[axis + 1] + out[2] * basis[axis + 2];
        let right = hip ? clamp(project(0), -0.24, 0.24) : side * clamp(side * project(0), 0.025, 0.53);
        let up = hip ? clamp(project(3), 0.285, 0.75) : clamp(project(3), -0.52, 0.43);
        let front = hip ? clamp(project(6), -0.31, 0.22) : clamp(project(6), -0.32, 0.52);
        if (!hip) {
            // The world-space hand may hit a joint stop as the board rolls.
            // Limit the correction in shoulder space before solving the elbow.
            const q = k - 3, last = this.wrist;
            if (!this.first) {
                const dx = right - last[q], dy = up - last[q + 1], dz = front - last[q + 2];
                const factor = Math.min(1, 2.15 * dt / Math.max(1e-6, Math.hypot(dx, dy, dz)));
                right = last[q] + factor * dx;
                up = last[q + 1] + factor * dy;
                front = last[q + 2] + factor * dz;
            }
            last[q] = right; last[q + 1] = up; last[q + 2] = front;
        }
        const reach = hip ? 1 : Math.min(1, 0.529 / Math.hypot(right, up, front));
        for (let i = 0; i < 3; i++) out[i] = reach * (basis[i] * right + basis[i + 3] * up + basis[i + 6] * front);
        for (let i = 0; i < 3; i++) {
            const next = m ? m[i] * out[0] + m[i + 4] * out[1] + m[i + 8] * out[2] : out[i];
            const diff = next - p[k + i];
            if (diff * v[k + i] < 0) v[k + i] *= Math.exp(-55 * Math.min(0.03, Math.abs(diff)));
            p[k + i] = next;
        }
        out[0] = x + (out[0] - x) * this.weight;
        out[1] = y + (out[1] - y) * this.weight;
        out[2] = z + (out[2] - z) * this.weight;
        return out;
    }

    step(fig, ch, dt) {
        const w = fig.world, terrain = fig.terrain;
        const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n;
        const weight = this.weight;
        // Relative acceleration at the moving base. The jolt is a change
        // of speed, so apply it once, not as a force over a variable tick.
        const fx = -fig._ax, fz = -fig._az;
        const fy = fig._fly || ch._tumbleLift > 0 ? 0 : -17;
        for (let j = 0; j < DOF.length; j++) {
            const [parent, col, first, last, end, freq, limit, scale] = DOF[j];
            const a = parent * 16 + col, b = first * 16 + 12, e = end * 16 + 12;
            const ax = w[a], ay = w[a + 1], az = w[a + 2];
            const dx = w[e] - w[b], dy = w[e + 1] - w[b + 1], dz = w[e + 2] - w[b + 2];
            // Component of force along the angular tangent (axis x lever).
            const inv = scale / Math.max(0.09, Math.hypot(dx, dy, dz));
            const tx = (ay * dz - az * dy) * inv, ty = (az * dx - ax * dz) * inv, tz = (ax * dy - ay * dx) * inv;
            const pressure = first === 1 ? this.load[4] + this.load[2] + 0.5 * (this.load[6] + this.load[9]) : this.load[end];
            const torque = tx * fx + ty * (fy + pressure) + tz * fz;
            const impulse = tx * this.kickX + tz * this.kickZ - ty * this.jolt;
            let x = this.angle[j], v = this.rate[j] + impulse * 0.63;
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
                v = clamp((v + (torque - freq * freq * x) * h) / (1 + 0.97 * freq * h), -5.5, 5.5);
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
