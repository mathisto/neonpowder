/**
 * Rigid bodies on ball joints over a snow slope, solved by position (Müller et
 * al. 2020, "Detailed Rigid Body Simulation with Extended Position Based
 * Dynamics"). Small on purpose: a dozen body parts, some scraps and a board.
 * Every step is split so that SUB is never exceeded, which keeps the motion the
 * same at 30 and at 144 frames a second.
 */

/** The fastest a piece goes up, m/s. */
const RISE = 8;
const SUB = 1 / 300;
export const GRAVITY = 13;

const tmp = new Float64Array(3), tm2 = new Float64Array(3), tm3 = new Float64Array(3);

/** v rotated by quaternion q (or its inverse). */
export function rot(q, x, y, z, o, inv = false) {
    const qx = inv ? -q[0] : q[0], qy = inv ? -q[1] : q[1], qz = inv ? -q[2] : q[2], qw = q[3];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    o[0] = x + qw * tx + qy * tz - qz * ty;
    o[1] = y + qw * ty + qz * tx - qx * tz;
    o[2] = z + qw * tz + qx * ty - qy * tx;
    return o;
}

export class Body {
    /**
     * @param {string} name
     * @param {number} mass kg
     * @param {number[]} half half extents, m, in its own frame
     */
    constructor(name, mass, half) {
        this.name = name;
        this.im = 1 / mass;
        const [a, b, c] = half.map((h) => Math.max(h, 0.05));
        this.half = half;
        this.ii = [3 / (mass * (b * b + c * c)), 3 / (mass * (a * a + c * c)), 3 / (mass * (a * a + b * b))];
        this.x = new Float64Array(3); this.v = new Float64Array(3);
        this.q = new Float64Array([0, 0, 0, 1]); this.w = new Float64Array(3);
        this.px = new Float64Array(3); this.pq = new Float64Array([0, 0, 0, 1]);
        /** Points that touch the snow, in its own frame. */
        this.pts = [];
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) this.pts.push([sx * half[0] * 0.72, sy * half[1] * 0.86, sz * half[2] * 0.72]);
        this.friction = 0.85;
        /** The fastest it goes, m/s: a joint under load can throw a light piece. */
        this.limit = 60;
        this.on = false;
        /** Hardest landing since it was last read, m/s, and whether it touches now. */
        this.hit = 0;
        this.touch = false;
        this.asleep = 0;
        this._g = new Float64Array(4);
    }

    /** World position of a point in its frame. */
    at(p, o) {
        rot(this.q, p[0], p[1], p[2], o);
        o[0] += this.x[0]; o[1] += this.x[1]; o[2] += this.x[2];
        return o;
    }

    /** Velocity there. */
    velAt(o3, o) {
        const rx = o3[0] - this.x[0], ry = o3[1] - this.x[1], rz = o3[2] - this.x[2], w = this.w, v = this.v;
        o[0] = v[0] + w[1] * rz - w[2] * ry;
        o[1] = v[1] + w[2] * rx - w[0] * rz;
        o[2] = v[2] + w[0] * ry - w[1] * rx;
        return o;
    }

    /** Inverse inertia times a world vector. */
    _ii(x, y, z, o) {
        rot(this.q, x, y, z, o, true);
        return rot(this.q, o[0] * this.ii[0], o[1] * this.ii[1], o[2] * this.ii[2], o);
    }

    /** Push by a positional impulse p at world offset r. */
    _push(px, py, pz, rx, ry, rz) {
        this.x[0] += px * this.im; this.x[1] += py * this.im; this.x[2] += pz * this.im;
        this._ii(ry * pz - rz * py, rz * px - rx * pz, rx * py - ry * px, tm3);
        this._turn(tm3[0], tm3[1], tm3[2]);
    }

    _turn(x, y, z) {
        const q = this.q, [a, b, c, d] = q;
        q[0] += 0.5 * (x * d + y * c - z * b);
        q[1] += 0.5 * (y * d + z * a - x * c);
        q[2] += 0.5 * (z * d + x * b - y * a);
        q[3] += 0.5 * (-x * a - y * b - z * c);
        const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]);
        q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l;
    }

    /** How easily a pull along n at offset r moves it. */
    _give(nx, ny, nz, rx, ry, rz) {
        const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx;
        this._ii(cx, cy, cz, tm3);
        return this.im + cx * tm3[0] + cy * tm3[1] + cz * tm3[2];
    }
}

const pa = new Float64Array(3), pb = new Float64Array(3), aa = new Float64Array(3), ab = new Float64Array(3);

export class Ragdoll {
    /** @param {any} terrain heightAt, normalAt */
    constructor(terrain, normal) {
        this.terrain = terrain;
        this._n = normal;
        /** @type {Body[]} */
        this.bodies = [];
        /** { a, b, pa, pb, da, db, max, on }: a point shared, and a cone between two directions. */
        this.joints = [];
        /** Points held by the world: { body, p, to: [x, y, z], soft, on }. */
        this.holds = [];
        this._owed = 0;
    }

    step(dt) {
        if (dt <= 0) return;
        const n = Math.max(1, Math.ceil(dt / SUB - 1e-6)), h = dt / n;
        for (const b of this.bodies) {
            if (!b.on) continue;
            // The snow under it, as a plane for this frame.
            const g = b._g;
            g[3] = this.terrain.heightAt(b.x[0], b.x[2]);
            const nn = this.terrain.normalAt(b.x[0], b.x[2], this._n) || this._n;
            const l = Math.hypot(nn.x, nn.y, nn.z) || 1;
            g[0] = nn.x / l; g[1] = nn.y / l; g[2] = nn.z / l;
            b._gx = b.x[0]; b._gz = b.x[2];
        }
        for (const k of this.holds) { if (k.on) { k.from = k.from || [...k.to]; } }
        for (let i = 0; i < n; i++) this._sub(h, (i + 1) / n);
        for (const k of this.holds) { if (k.on) { k.from[0] = k.to[0]; k.from[1] = k.to[1]; k.from[2] = k.to[2]; } else k.from = null; }
    }

    _sub(h, t) {
        for (const b of this.bodies) {
            if (!b.on || b.asleep > 0.6) continue;
            b.px.set(b.x); b.pq.set(b.q);
            b.up = b.v[0] * b._g[0] + b.v[1] * b._g[1] + b.v[2] * b._g[2];
            b.v[1] -= GRAVITY * h;
            for (let k = 0; k < 3; k++) b.x[k] += b.v[k] * h;
            b._turn(b.w[0] * h, b.w[1] * h, b.w[2] * h);
        }
        for (const k of this.holds) {
            if (!k.on) continue;
            const b = k.body;
            b.asleep = 0;
            b.at(k.p, pa);
            const dx = k.from[0] + (k.to[0] - k.from[0]) * t - pa[0], dy = k.from[1] + (k.to[1] - k.from[1]) * t - pa[1], dz = k.from[2] + (k.to[2] - k.from[2]) * t - pa[2];
            const c = Math.hypot(dx, dy, dz);
            if (c < 1e-7) continue;
            const nx = dx / c, ny = dy / c, nz = dz / c, rx = pa[0] - b.x[0], ry = pa[1] - b.x[1], rz = pa[2] - b.x[2];
            const l = (c * (k.soft ?? 1)) / b._give(nx, ny, nz, rx, ry, rz);
            b._push(nx * l, ny * l, nz * l, rx, ry, rz);
        }
        for (const j of this.joints) if (j.on) this._joint(j);
        for (const b of this.bodies) {
            if (!b.on || b.asleep > 0.6) continue;
            this._ground(b);
            const ih = 1 / h;
            for (let k = 0; k < 3; k++) b.v[k] = (b.x[k] - b.px[k]) * ih;
            const [a1, a2, a3, a4] = b.q, [c1, c2, c3, c4] = [-b.pq[0], -b.pq[1], -b.pq[2], b.pq[3]];
            const w = a4 * c4 - a1 * c1 - a2 * c2 - a3 * c3, s = (w < 0 ? -2 : 2) * ih;
            b.w[0] = (a4 * c1 + a1 * c4 + a2 * c3 - a3 * c2) * s;
            b.w[1] = (a4 * c2 - a1 * c3 + a2 * c4 + a3 * c1) * s;
            b.w[2] = (a4 * c3 + a1 * c2 - a2 * c1 + a3 * c4) * s;
            // Pushed out of the snow it surfaces, it does not leap.
            if (b.touch) {
                const g = b._g, over = b.v[0] * g[0] + b.v[1] * g[1] + b.v[2] * g[2] - Math.max(b.up, 0.5);
                if (over > 0) for (let k = 0; k < 3; k++) b.v[k] -= over * g[k];
            }
            // A piece torn loose goes a couple of meters up, however hard the tear pulled.
            b.v[1] = Math.min(b.v[1], RISE);
            const fast = Math.hypot(b.v[0], b.v[1], b.v[2]);
            if (fast > b.limit) for (let k = 0; k < 3; k++) b.v[k] *= b.limit / fast;
            const d = Math.exp(-(b.touch ? 8 : 0.35) * h), dv = Math.exp(-(b.touch ? 1.2 : 0.05) * h);
            for (let k = 0; k < 3; k++) { b.w[k] = Math.max(-40, Math.min(40, b.w[k] * d)); b.v[k] *= dv; }
            const still = b.touch && Math.hypot(...b.v) < 0.12 && Math.hypot(...b.w) < 0.4;
            b.asleep = still ? b.asleep + h : 0;
        }
    }

    _joint(j) {
        const A = j.a, B = j.b;
        A.asleep = B.asleep = Math.min(A.asleep, B.asleep);
        if (A.asleep > 0.6) return;
        // Cone: how far apart the two directions may swing.
        rot(A.q, j.da[0], j.da[1], j.da[2], aa);
        rot(B.q, j.db[0], j.db[1], j.db[2], ab);
        const dot = Math.max(-1, Math.min(1, aa[0] * ab[0] + aa[1] * ab[1] + aa[2] * ab[2]));
        const ang = Math.acos(dot) - j.max;
        if (ang > 0) {
            let nx = aa[1] * ab[2] - aa[2] * ab[1], ny = aa[2] * ab[0] - aa[0] * ab[2], nz = aa[0] * ab[1] - aa[1] * ab[0];
            const l = Math.hypot(nx, ny, nz);
            if (l > 1e-5) {
                nx /= l; ny /= l; nz /= l;
                A._ii(nx, ny, nz, tmp); B._ii(nx, ny, nz, tm2);
                const wa = nx * tmp[0] + ny * tmp[1] + nz * tmp[2], wb = nx * tm2[0] + ny * tm2[1] + nz * tm2[2];
                const k = (Math.min(ang, 0.3) * 0.35) / (wa + wb);
                A._turn(tmp[0] * k, tmp[1] * k, tmp[2] * k);
                B._turn(-tm2[0] * k, -tm2[1] * k, -tm2[2] * k);
            }
        }
        A.at(j.pa, pa); B.at(j.pb, pb);
        const dx = pb[0] - pa[0], dy = pb[1] - pa[1], dz = pb[2] - pa[2], c = Math.hypot(dx, dy, dz);
        if (c < 1e-7) return;
        const nx = dx / c, ny = dy / c, nz = dz / c;
        const ax = pa[0] - A.x[0], ay = pa[1] - A.x[1], az = pa[2] - A.x[2], bx = pb[0] - B.x[0], by = pb[1] - B.x[1], bz = pb[2] - B.x[2];
        const l = c / (A._give(nx, ny, nz, ax, ay, az) + B._give(nx, ny, nz, bx, by, bz));
        A._push(nx * l, ny * l, nz * l, ax, ay, az);
        B._push(-nx * l, -ny * l, -nz * l, bx, by, bz);
    }

    _ground(b) {
        const g = b._g;
        b.touch = false;
        for (const p of b.pts) {
            b.at(p, pa);
            const lvl = g[3] - (g[0] * (pa[0] - b._gx) + g[2] * (pa[2] - b._gz)) / g[1];
            const pen = (lvl - pa[1]) * g[1] - 0.03;
            if (pen <= 0) continue;
            const vn = b.v[0] * g[0] + b.v[1] * g[1] + b.v[2] * g[2];
            if (!b.touch) b.hit = Math.max(b.hit, -vn);
            b.touch = true;
            const rx = pa[0] - b.x[0], ry = pa[1] - b.x[1], rz = pa[2] - b.x[2];
            const l = (pen * 0.6) / b._give(g[0], g[1], g[2], rx, ry, rz);
            b._push(g[0] * l, g[1] * l, g[2] * l, rx, ry, rz);
            // Friction: take back the slide since the last step, up to the load on it.
            b.at(p, pa);
            rot(b.pq, p[0], p[1], p[2], pb);
            let sx = pa[0] - pb[0] - b.px[0], sy = pa[1] - pb[1] - b.px[1], sz = pa[2] - pb[2] - b.px[2];
            const sn = sx * g[0] + sy * g[1] + sz * g[2];
            sx -= sn * g[0]; sy -= sn * g[1]; sz -= sn * g[2];
            const s = Math.hypot(sx, sy, sz);
            if (s < 1e-8) continue;
            const ox = pa[0] - b.x[0], oy = pa[1] - b.x[1], oz = pa[2] - b.x[2];
            const f = Math.min(s / b._give(sx / s, sy / s, sz / s, ox, oy, oz), l * b.friction) / s;
            b._push(-sx * f, -sy * f, -sz * f, ox, oy, oz);
        }
    }
}
