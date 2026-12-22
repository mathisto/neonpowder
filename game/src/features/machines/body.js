/**
 * Moving solids and the rails on them.
 *
 * A `Body` is a rigid frame (position, right, up, forward) that keeps last
 * frame's frame beside this one, so the speed of any point on it is the
 * distance that point just moved over the time it took. A `BodyRail` is a line
 * drawn in that frame with the controller's rail contract plus `moving` (see
 * `STILL` in character/controller.js), and `pushOut` keeps a rider out of the
 * body's boxes.
 */

/** Collision reach around a solid part, as for the lift towers. */
const REACH = 0.32;
/** Height of a standing rider, m. */
const RIDER_H = 1.7;
/** How fast a landing's sideways offset from the rail's line closes, 1/s. */
const SETTLE = 7;
/** How near above the line a falling board is taken onto it, and how much of the line must be left ahead, m. */
const ABOVE = 0.16;
const END = 0.5;

export class Body {
    constructor() {
        /** Right, up, forward, origin: rows of a rigid 4x4, as the renderer wants it. */
        this.m = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        this.p = new Float32Array(this.m);
        this.dt = 0;
        this.fresh = true;
    }

    /** Start a frame `dt` long: this frame's pose becomes the last one. */
    begin(dt) {
        if (!(dt > 0)) return;
        this.p.set(this.m);
        this.dt = dt;
    }

    /** Set the pose: origin, heading, then an up vector (unit, near vertical). */
    set(x, y, z, yaw, ux = 0, uy = 1, uz = 0) {
        const m = this.m;
        let fx = Math.sin(yaw), fy = 0, fz = Math.cos(yaw);
        const d = fx * ux + fz * uz;
        fx -= ux * d; fy = -uy * d; fz -= uz * d;
        const l = Math.hypot(fx, fy, fz) || 1;
        fx /= l; fy /= l; fz /= l;
        m[0] = uy * fz - uz * fy; m[1] = uz * fx - ux * fz; m[2] = ux * fy - uy * fx;
        m[4] = ux; m[5] = uy; m[6] = uz;
        m[8] = fx; m[9] = fy; m[10] = fz;
        m[12] = x; m[13] = y; m[14] = z;
        this._settle();
    }

    /** Set the pose from heading, nose-down pitch and roll to the right (radians). */
    setEuler(x, y, z, yaw, pitch, roll) {
        const m = this.m;
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
        const cr = Math.cos(roll), sr = Math.sin(roll);
        // Pitched frame: forward tips down, up tips forward.
        const fx = sy * cp, fy = -sp, fz = cy * cp;
        const ux = sy * sp, uy = cp, uz = cy * sp;
        const rx = cy, rz = -sy;
        m[0] = rx * cr - ux * sr; m[1] = -uy * sr; m[2] = rz * cr - uz * sr;
        m[4] = ux * cr + rx * sr; m[5] = uy * cr; m[6] = uz * cr + rz * sr;
        m[8] = fx; m[9] = fy; m[10] = fz;
        m[12] = x; m[13] = y; m[14] = z;
        this._settle();
    }

    /** Just appeared: no speed from wherever it was before. */
    _settle() {
        if (!this.fresh) return;
        this.fresh = false;
        this.p.set(this.m);
    }

    /** A local point in the world, now, or a frame ago with `m = this.p`. */
    out(x, y, z, o, m = this.m) {
        o.x = m[0] * x + m[4] * y + m[8] * z + m[12];
        o.y = m[1] * x + m[5] * y + m[9] * z + m[13];
        o.z = m[2] * x + m[6] * y + m[10] * z + m[14];
        return o;
    }

    /** A world point in this frame, now, or in last frame's with `m = this.p`. */
    into(x, y, z, o, m = this.m) {
        const dx = x - m[12], dy = y - m[13], dz = z - m[14];
        o.x = m[0] * dx + m[1] * dy + m[2] * dz;
        o.y = m[4] * dx + m[5] * dy + m[6] * dz;
        o.z = m[8] * dx + m[9] * dy + m[10] * dz;
        return o;
    }

    /** World velocity of a local point. */
    vel(x, y, z, o) {
        const m = this.m, p = this.p, k = this.dt > 0 ? 1 / this.dt : 0;
        o.x = ((m[0] - p[0]) * x + (m[4] - p[4]) * y + (m[8] - p[8]) * z + m[12] - p[12]) * k;
        o.y = ((m[1] - p[1]) * x + (m[5] - p[5]) * y + (m[9] - p[9]) * z + m[13] - p[13]) * k;
        o.z = ((m[2] - p[2]) * x + (m[6] - p[6]) * y + (m[10] - p[10]) * z + m[14] - p[14]) * k;
        return o;
    }
}

const _a = { x: 0, y: 0, z: 0 }, _b = { x: 0, y: 0, z: 0 }, _v = { x: 0, y: 0, z: 0 };

export class BodyRail {
    /**
     * @param {Body} body
     * @param {number[][]} pts the line, local [x, y, z] points
     * @param {object} [o] how it rides and pays (see `STILL` in controller.js), its `styleTag`,
     *   `reach` (sideways, m), `above` and `below` (the most a landing may be moved, m)
     */
    constructor(body, pts, o = {}) {
        this.body = body;
        this.moving = true;
        this.reach = 0.9; this.above = 0.9; this.below = 0.6;
        this.vx = this.vy = this.vz = 0;
        this.dx = 0; this.dy = 0; this.dz = 1;
        /** The rider's sideways distance from the line, closing after a landing. */
        this.off = 0;
        Object.assign(this, o);
        this.shape(pts);
    }

    shape(pts) {
        this.pts = pts;
        this.cum = [0];
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1], b = pts[i];
            this.cum.push(this.cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
        }
        this.length = this.cum[pts.length - 1];
    }

    /** Local point at arc length s, and its segment. */
    _local(s, o) {
        const c = this.cum, n = c.length - 1;
        let i = 0;
        while (i < n - 1 && s > c[i + 1]) i++;
        const f = Math.min(1, Math.max(0, (s - c[i]) / (c[i + 1] - c[i])));
        const a = this.pts[i], b = this.pts[i + 1];
        o.x = a[0] + (b[0] - a[0]) * f + this.off;
        o.y = a[1] + (b[1] - a[1]) * f;
        o.z = a[2] + (b[2] - a[2]) * f;
        return i;
    }

    pointAt(s, out) {
        const i = this._local(s, _a), m = this.body.m, l = this.cum[i + 1] - this.cum[i];
        const a = this.pts[i], b = this.pts[i + 1];
        const x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l, z = (b[2] - a[2]) / l;
        this.dx = m[0] * x + m[4] * y + m[8] * z;
        this.dy = m[1] * x + m[5] * y + m[9] * z;
        this.dz = m[2] * x + m[6] * y + m[10] * z;
        this.body.vel(_a.x, _a.y, _a.z, _v);
        this.vx = _v.x; this.vy = _v.y; this.vz = _v.z;
        return this.body.out(_a.x, _a.y, _a.z, out);
    }

    /** Close the sideways offset; call once a frame while it is ridden. */
    settle(dt) {
        this.off *= Math.exp(-SETTLE * dt);
    }

    /**
     * Does the board come down onto the line this frame? The path is taken in
     * the body's own frame, so its motion and the frame rate drop out. With
     * `mouth` set, riding on the snow into either end within `mouth.half` of
     * the line gets on as well.
     */
    contact(px, py, pz, pos, vel, vy, grounded) {
        const B = this.body;
        const a = B.into(px, py, pz, _a, B.p), b = B.into(pos.x, pos.y, pos.z, _b);
        const pts = this.pts, z0 = pts[0][2], z1 = pts[pts.length - 1][2];
        const lo = Math.min(z0, z1), hi = Math.max(z0, z1);
        if (b.z < lo - 1 && a.z < lo - 1 || b.z > hi + 1 && a.z > hi + 1) return null;
        const x0 = pts[0][0];
        const mouth = this.mouth;
        if (grounded) {
            if (!mouth || Math.abs(b.x - x0) > mouth.half) return null;
            const goes = b.z - a.z;
            for (const end of [lo, hi]) {
                const inward = end === lo ? 1 : -1;
                const da = (a.z - end) * inward, db = (b.z - end) * inward;
                if (goes * inward <= 0 || db < 0 || da > mouth.depth) continue;
                if (Math.abs(b.x - a.x) > Math.abs(goes) * 0.85) return null;
                return this._hit(b, Math.min(hi, Math.max(lo, b.z)));
            }
            return null;
        }
        const zc = Math.min(hi, Math.max(lo, b.z));
        if (b.z !== zc) return null;
        // Too near the end it is heading for: it is leaving, or would at once.
        const goes = b.z - a.z;
        if ((goes > 0 ? hi - zc : zc - lo) < END) return null;
        const wide = mouth && this._y(zc) < mouth.top ? mouth.half : this.reach;
        if (Math.abs(b.x - x0) > wide) return null;
        const now = b.y - this._y(zc);
        // Down to within a hand of it, or as far as this frame's fall.
        const was = a.y - this._y(Math.min(hi, Math.max(lo, a.z)));
        if (now > Math.min(this.above, Math.max(ABOVE, was - now)) || now < -this.below) return null;
        // From above, and not rising away from it.
        if (was < -0.25 || now > was + 1e-4) return null;
        return this._hit(b, zc);
    }

    /** The line's height at local z. */
    _y(z) {
        const i = this._at(z), a = this.pts[i], b = this.pts[i + 1];
        return a[1] + (b[1] - a[1]) * ((z - a[2]) / (b[2] - a[2]));
    }

    _at(z) {
        const p = this.pts, up = p[p.length - 1][2] > p[0][2];
        let i = 0;
        while (i < p.length - 2 && (up ? z > p[i + 1][2] : z < p[i + 1][2])) i++;
        return i;
    }

    /** Lock on at local z: which way the rider goes comes from the motion in the body's frame. */
    _hit(b, z) {
        const i = this._at(z), p = this.pts;
        const f = (z - p[i][2]) / (p[i + 1][2] - p[i][2]);
        const s = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * f;
        this.off = b.x - p[0][0];
        this.pointAt(s, _b);
        return { rail: this, s, dir: 1 };
    }
}

/** Which way along the rail a rider at this velocity slides: +1 or -1. */
export function slideDir(r, vel, vy) {
    return (vel.x - r.vx) * r.dx + (vy - r.vy) * r.dy + (vel.z - r.vz) * r.dz >= 0 ? 1 : -1;
}

/**
 * Keep a rider out of a body's boxes ({ x0, x1, y0, y1, z0, z1 } in its frame).
 * A hit at 4 m/s or more, relative to the body, is a crash (the light towers'
 * rule); slower contact is a push that carries the rider along.
 * @returns {boolean} touched
 */
export function pushOut(body, boxes, ch, rig, what) {
    const p = ch.position;
    const q = body.into(p.x, p.y, p.z, _a);
    for (const o of boxes) {
        if (q.y + RIDER_H < o.y0 || q.y > o.y1) continue;
        const cx = Math.min(o.x1, Math.max(o.x0, q.x)), cz = Math.min(o.z1, Math.max(o.z0, q.z));
        let nx = q.x - cx, nz = q.z - cz;
        const d = Math.hypot(nx, nz);
        if (d > REACH) continue;
        let tx, tz;
        if (d < 1e-4) {
            // Inside: out through the nearest face.
            const ex = [q.x - o.x0, o.x1 - q.x, q.z - o.z0, o.z1 - q.z];
            const f = ex.indexOf(Math.min(...ex));
            nx = [-1, 1, 0, 0][f]; nz = [0, 0, -1, 1][f];
            tx = nx ? (nx < 0 ? o.x0 : o.x1) + nx * REACH : q.x;
            tz = nz ? (nz < 0 ? o.z0 : o.z1) + nz * REACH : q.z;
        } else {
            nx /= d; nz /= d;
            tx = cx + nx * REACH; tz = cz + nz * REACH;
        }
        body.vel(q.x, q.y, q.z, _v);
        const m = body.m;
        const wx = m[0] * nx + m[8] * nz, wz = m[2] * nx + m[10] * nz;
        const l = Math.hypot(wx, wz) || 1;
        body.out(tx, q.y, tz, _b);
        p.x = _b.x; p.z = _b.z;
        const into = ((ch.velocity.x - _v.x) * wx + (ch.velocity.z - _v.z) * wz) / l;
        if (into >= 0) return true;
        if (-into < 4 || ch.bail > 0 || !rig) {
            ch.velocity.x -= (wx / l) * into;
            ch.velocity.z -= (wz / l) * into;
            return true;
        }
        ch.crash(what, wx / l, wz / l, rig);
        const side = (Math.sin(ch.facing) * wz - Math.cos(ch.facing) * wx) >= 0 ? 1 : -1;
        ch.facing += side * 0.9;
        p.x += (wx / l) * 0.5;
        p.z += (wz / l) * 0.5;
        return true;
    }
    return false;
}
