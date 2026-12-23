/**
 * Break-away slalom flags: two flex poles with a cloth panel between them.
 *
 * Real giant-slalom gates are pairs of plastic poles on spring hinges, with a
 * fabric panel sleeved over both poles. A racer clears the inside pole with a
 * shin, a hand or a shoulder; it folds over, springs back and wobbles. Ours
 * copy that, built from three small pieces of physics:
 *
 *   pole    a rigid shaft on a damped angular spring at a hinge 10 cm above
 *           the snow. Its state is a tilt vector (radians, toward x and z).
 *           The rider pushes it by "pointing" the shaft at the pushed-out
 *           contact point, so it can fold almost flat and slides off the body.
 *   cloth   a 10 by 6 particle grid, position based (Verlet plus distance
 *           constraints: structure, shear and bend). Both side columns ride
 *           the poles, as a sleeved panel does, so the panel follows the
 *           poles when they flex; the sleeves also give a little under the
 *           panel's pull and turn the poles, so riding through the panel
 *           folds both poles. Gravity, the game's wind with gusts and a
 *           ripple traveling downwind, the rider's air wake, and the rider's
 *           body and board as capsules that push the fabric aside.
 *   tether  the panel holds the two poles together: when a hit pole pulls the
 *           panel taut, it drags its partner along, so the outside pole of a
 *           hit gate wobbles too.
 *
 * Nothing here ever touches the rider: the gates are break-away. Judging and
 * scoring live in slalom.js and do not read any of this.
 *
 * Geometry is written straight into the caller's position and normal arrays,
 * so a course is one mesh; only flags within reach of the rider are stepped.
 */

/** Pole height above the snow, meters. */
export const POLE_H = 1.85;
/** The hinge pivot above the snow. */
const PIVOT = 0.1;
const SHAFT = POLE_H - PIVOT;
/** Shaft radius: a 3 cm pole. */
const POLE_R = 0.015;
/** Panel: width between the two pole centers, top and bottom above the snow. */
export const PANEL_W = 1.0;
const PANEL_TOP = 1.7;
const PANEL_BOT = 0.98;
export const PANEL_H = PANEL_TOP - PANEL_BOT;
/** Cloth particles across and down. */
const NX = 10;
const NY = 6;
const NP = NX * NY;
/** Horizontal slack, so the panel can billow between its poles. */
const SLACK = 1.06;
/**
 * The sleeves' share of a constraint correction, against 1 for free cloth,
 * and how much of the sleeves' drag turns the pole: the panel pulls back on
 * its poles, so riding through a panel folds them.
 */
const PIN_W = 0.3;
const SLEEVE_GAIN = 1;

/** Pole spring: natural frequency (rad/s, about 1.8 Hz), damping ratio. */
const OMEGA = 11.5;
const ZETA = 0.17;
/** Furthest a hinge folds, radians (80 degrees). */
const MAX_TILT = 1.4;
const MAX_RATE = 28;
/** Where along the shaft the rider is tested, meters from the pivot. */
const SAMPLES = [0.12, 0.4, 0.75, 1.1, 1.45, SHAFT];

/** The rider as two capsules: the body, and the board under it. */
const BODY_R = 0.3;
const BODY_LO = 0.3;
const BODY_LEN = 1.2;
const BOARD_HALF = 0.76;
const BOARD_R = 0.12;
/** Cloth thickness for contact. */
const SKIN = 0.025;

const GRAVITY = -9.81;
/** Air damping of the cloth, 1/s. */
const CLOTH_DAMP = 1.1;

const DARK = [0.035, 0.036, 0.042];
const CAP = [0.9, 0.92, 0.95];
const PACKED = [0.80, 0.84, 0.92];
const SPRING = [0.30, 0.31, 0.34];

// ------------------------------------------------------------ pole template

/**
 * The pole as one template in its own frame: pivot at the origin, shaft up +y.
 * `rot` marks vertices that turn with the hinge; the hinge housing stays put.
 */
function poleTemplate() {
    const T = { pos: [], nrm: [], rot: [], part: [], idx: [] };
    const SIDES = 8;
    const ring = (r, y, ny, rot, part) => {
        const base = T.pos.length / 3;
        const k = Math.sqrt(1 - ny * ny);
        for (let i = 0; i < SIDES; i++) {
            const a = (i / SIDES) * Math.PI * 2;
            const c = Math.cos(a), s = Math.sin(a);
            T.pos.push(r * c, y, r * s);
            T.nrm.push(c * k, ny, s * k);
            T.rot.push(rot);
            T.part.push(part);
        }
        return base;
    };
    const band = (a, b) => {
        for (let i = 0; i < SIDES; i++) {
            const j = (i + 1) % SIDES;
            T.idx.push(a + i, b + i, b + j, a + i, b + j, a + j);
        }
    };
    const tube = (r, y0, y1, rot, part) => band(ring(r, y0, 0, rot, part), ring(r, y1, 0, rot, part));
    // Part 3: snow packed round the hole it was drilled in, its foot under the surface.
    const lathe = (rot, part, pts) => {
        let at = -1;
        for (const [r, y, ny] of pts) { const b = ring(r, y, ny, rot, part); if (at >= 0) band(at, b); at = b; }
    };
    lathe(0, 3, [[0.21, -PIVOT - 0.06, 0.75], [0.12, -PIVOT + 0.012, 0.92], [0.052, -PIVOT + 0.042, 0.8], [0.024, -PIVOT + 0.030, 0.9]]);
    // Part 0: the hinge housing, a black screw-in base standing out of it.
    lathe(0, 0, [[0.029, -PIVOT - 0.05, 0], [0.029, -0.036, 0], [0.034, -0.034, 0.3], [0.034, -0.022, 0.3], [0.023, -0.020, 0.6]]);
    // Part 4: the spring it folds on, a stack of coils.
    const coils = [];
    for (let i = 0; i < 3; i++) coils.push([0.0165, -0.022 + i * 0.017, 0], [0.0225, -0.0135 + i * 0.017, 0]);
    lathe(0, 4, coils);
    // The ferrule the shaft stands in.
    lathe(1, 0, [[0.022, 0.020, -0.4], [0.022, 0.085, 0], [0.0155, 0.095, 0.7]]);
    // Part 1: the shaft, in the gate color.
    tube(POLE_R, -0.02, SHAFT - 0.06, 1, 1);
    // Part 2: a collar under the cap.
    tube(0.0195, SHAFT - 0.075, SHAFT - 0.012, 1, 0);
    // Part 3: the cap, a pale dome.
    const r0 = ring(0.0195, SHAFT - 0.012, 0.25, 1, 2);
    const r1 = ring(0.015, SHAFT + 0.008, 0.75, 1, 2);
    band(r0, r1);
    const apex = T.pos.length / 3;
    T.pos.push(0, SHAFT + 0.017, 0);
    T.nrm.push(0, 1, 0);
    T.rot.push(1);
    T.part.push(2);
    for (let i = 0; i < SIDES; i++) T.idx.push(r1 + i, apex, r1 + ((i + 1) % SIDES));
    return {
        pos: new Float32Array(T.pos), nrm: new Float32Array(T.nrm),
        rot: Uint8Array.from(T.rot), part: Uint8Array.from(T.part),
        idx: T.idx, n: T.pos.length / 3,
    };
}

const POLE = poleTemplate();

// ------------------------------------------------------------ cloth topology

/**
 * Pairs, kind and stiffness: the same grid for every panel. Bend pairs come
 * last, so a cheap far step can solve only the structure and shear before them.
 */
const CLOTH = (() => {
    const pairs = [], kind = [], bend = [];
    const id = (i, j) => j * NX + i;
    for (let j = 0; j < NY; j++) {
        for (let i = 0; i < NX; i++) {
            if (i + 1 < NX) { pairs.push(id(i, j), id(i + 1, j)); kind.push(0); }
            if (j + 1 < NY) { pairs.push(id(i, j), id(i, j + 1)); kind.push(1); }
            if (i + 1 < NX && j + 1 < NY) {
                pairs.push(id(i, j), id(i + 1, j + 1)); kind.push(2);
                pairs.push(id(i + 1, j), id(i, j + 1)); kind.push(2);
            }
            if (i + 2 < NX) bend.push(id(i, j), id(i + 2, j));
            if (j + 2 < NY) bend.push(id(i, j), id(i, j + 2));
        }
    }
    const nFirm = kind.length;
    pairs.push(...bend);
    for (let c = 0; c < bend.length / 2; c++) kind.push(3);
    const stiff = [1, 1, 0.6, 0.18];
    const k = new Float32Array(kind.length);
    for (let c = 0; c < kind.length; c++) k[c] = stiff[kind[c]];
    const idx = [];
    for (let j = 0; j + 1 < NY; j++) {
        for (let i = 0; i + 1 < NX; i++) {
            const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
            idx.push(a, d, c, a, c, b);
        }
    }
    return { pairs: Uint16Array.from(pairs), k, kind: Uint8Array.from(kind), idx, nFirm };
})();

/** Vertices one flag writes: two poles and the panel. */
export const FLAG_VERTS = POLE.n * 2 + NP;

// ------------------------------------------------------------- rider shapes

/**
 * The rider for one sim substep: body capsule (board to shoulders, leaning
 * into the turn) and the board along the travel direction. Filled by
 * `riderShapes`.
 */
export function makeRider() {
    return {
        ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0,      // body segment
        cx: 0, cy: 0, cz: 0, fx: 0, fz: 0,            // board center, half-length vector
        vx: 0, vy: 0, vz: 0, x: 0, z: 0,
    };
}

/**
 * @param {object} R from makeRider
 * @param {{x:number,y:number,z:number}} p rider reference point (board on the snow)
 * @param {import("../character/controller.js").CharacterController} ch
 * @param {number} lx body lean, as the top's horizontal offset per meter up
 * @param {number} lz
 */
export function riderShapes(R, p, ch, lx, lz) {
    const v = ch.velocity;
    R.x = p.x; R.z = p.z;
    R.vx = v.x; R.vy = v.y; R.vz = v.z;
    const tall = BODY_LEN * (1 - 0.3 * (ch.crouch01 || 0));
    const inv = 1 / Math.sqrt(1 + lx * lx + lz * lz);
    R.ax = p.x; R.ay = p.y + BODY_LO; R.az = p.z;
    R.bx = p.x + lx * inv * tall; R.by = R.ay + inv * tall; R.bz = p.z + lz * inv * tall;
    const f = ch.facing;
    R.cx = p.x; R.cy = p.y + 0.06; R.cz = p.z;
    R.fx = Math.sin(f) * BOARD_HALF; R.fz = Math.cos(f) * BOARD_HALF;
}

const _n = [0, 0, 0];

/** Depth of (x, y, z) inside one capsule, and the outward normal into `_n`. */
function capsule(x, y, z, ax, ay, az, bx, by, bz, r) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const px = x - ax, py = y - ay, pz = z - az;
    const dd = dx * dx + dy * dy + dz * dz;
    let t = dd > 0 ? (px * dx + py * dy + pz * dz) / dd : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t, ey = py - dy * t, ez = pz - dz * t;
    const e2 = ex * ex + ey * ey + ez * ez;
    if (e2 >= r * r) return 0;
    const e = Math.sqrt(e2);
    if (e < 1e-5) { _n[0] = 1; _n[1] = 0; _n[2] = 0; } else { _n[0] = ex / e; _n[1] = ey / e; _n[2] = ez / e; }
    return r - e;
}

/** Deepest overlap of a point with the rider, normal in `_n`; 0 when clear. */
function riderDepth(R, x, y, z, skin) {
    // Cheap reject: well clear of both shapes.
    const hx = x - R.x, hz = z - R.z;
    if (hx * hx + hz * hz > 4) return 0;
    let d = capsule(x, y, z, R.ax, R.ay, R.az, R.bx, R.by, R.bz, BODY_R + skin);
    const nx = _n[0], ny = _n[1], nz = _n[2];
    const b = capsule(x, y, z, R.cx - R.fx, R.cy, R.cz - R.fz, R.cx + R.fx, R.cy, R.cz + R.fz, BOARD_R + skin);
    if (b > d) return b;
    _n[0] = nx; _n[1] = ny; _n[2] = nz;
    return d;
}

// ------------------------------------------------------------------- a flag

export class GateFlag {
    /**
     * @param {number} xl left pole x
     * @param {number} xr right pole x
     * @param {number} z
     * @param {(x:number, z:number) => number} ground
     * @param {number} digit gate number shown on the panel
     * @param {number[]} color linear RGB
     */
    constructor(xl, xr, z, ground, digit, color) {
        this.digit = digit;
        this.color = color;
        this.cx = (xl + xr) * 0.5;
        this.cz = z;
        /** Per-flag phase, so a row of flags does not flutter in step. */
        this.phase = (Math.sin(xl * 12.9898 + z * 78.233) * 43758.5453) % 1 * Math.PI * 2;
        this.poles = [xl, xr].map((x) => ({
            bx: x, by: ground(x, z) + PIVOT, bz: z,
            tx: 0, tz: 0, vx: 0, vz: 0, touching: false, wasTouching: false,
        }));
        /** Rise of the snow per meter down the fall line, at this flag. */
        this.slope = (ground(this.cx, z + 1.5) - ground(this.cx, z - 1.5)) / 3;
        this.p = new Float32Array(NP * 3);
        this.q = new Float32Array(NP * 3);
        this.n = new Float32Array(NP * 3);
        this.w = new Float32Array(NP);
        this.free = new Uint8Array(NP);
        for (let j = 0; j < NY; j++) {
            for (let i = 0; i < NX; i++) {
                const k = j * NX + i;
                const u = i / (NX - 1);
                const gy = this.poles[0].by + (this.poles[1].by - this.poles[0].by) * u;
                this.p[k * 3] = xl + (xr - xl) * u;
                this.p[k * 3 + 1] = gy + (PANEL_TOP - PIVOT) - (PANEL_TOP - PANEL_BOT) * (j / (NY - 1));
                this.p[k * 3 + 2] = z;
                this.n[k * 3 + 2] = -1;
                const pin = i === 0 || i === NX - 1;
                this.free[k] = pin ? 0 : 1;
                this.w[k] = pin ? PIN_W : 1;
            }
        }
        this.q.set(this.p);
        const pr = CLOTH.pairs;
        this.rest = new Float32Array(CLOTH.k.length);
        for (let c = 0; c < this.rest.length; c++) {
            const a = pr[c * 2] * 3, b = pr[c * 2 + 1] * 3;
            const ex = this.p[b] - this.p[a], ey = this.p[b + 1] - this.p[a + 1], ez = this.p[b + 2] - this.p[a + 2];
            const l = Math.sqrt(ex * ex + ey * ey + ez * ez);
            const kind = CLOTH.kind[c];
            this.rest[c] = l * (kind === 0 || kind === 3 ? SLACK : kind === 2 ? Math.sqrt(SLACK) : 1);
        }
        /** Seconds since a pole or the panel last made a sound. */
        this.quiet = 1;
        /** The rider is inside the panel this frame. */
        this.clothTouch = false;
    }

    /** Re-seat on new ground heights: the CPU terrain mirror moved. */
    reground(ground) {
        let moved = false;
        this.slope = (ground(this.cx, this.cz + 1.5) - ground(this.cx, this.cz - 1.5)) / 3;
        for (const [i, P] of this.poles.entries()) {
            const dy = ground(P.bx, P.bz) + PIVOT - P.by;
            if (Math.abs(dy) < 1e-4) continue;
            moved = true;
            P.by += dy;
            // Shift that side of the panel with it, fading across.
            for (let j = 0; j < NY; j++) {
                for (let c = 0; c < NX; c++) {
                    const u = c / (NX - 1);
                    const k = (j * NX + c) * 3 + 1;
                    const s = dy * (i === 0 ? 1 - u : u);
                    this.p[k] += s;
                    this.q[k] += s;
                }
            }
        }
        return moved;
    }

    /**
     * Let the panel hang and settle in the wind. Returns the settled shape as
     * offsets from the flat layout, for `adopt`.
     */
    settle(wind, time) {
        const flat = this.p.slice();
        for (let i = 0; i < 60; i++) this.step(1 / 60, 4, null, wind, time - (60 - i) / 60, null);
        for (let k = 0; k < flat.length; k++) flat[k] = this.p[k] - flat[k];
        return flat;
    }

    /** Start from a settled shape (offsets from the flat layout) instead of flat. */
    adopt(dp) {
        for (let k = 0; k < NP; k++) {
            if (!this.free[k]) continue;
            const i3 = k * 3;
            this.p[i3] += dp[i3]; this.p[i3 + 1] += dp[i3 + 1]; this.p[i3 + 2] += dp[i3 + 2];
        }
        this.q.set(this.p);
        this._normals();
    }

    /**
     * One substep.
     * @param {number} h seconds
     * @param {number} iters constraint iterations
     * @param {object|null} R rider shapes, or null when far
     * @param {{x:number, z:number, s:number, dx:number, dz:number}} wind
     * @param {number} time
     * @param {Array|null} hits sound events out
     */
    step(h, iters, R, wind, time, hits) {
        const P0 = this.poles[0], P1 = this.poles[1];
        this.quiet += h;
        stepPole(P0, h, R);
        stepPole(P1, h, R);
        this._tether(h);
        if (hits && this.quiet > 0.18) {
            for (const P of this.poles) {
                if (P.touching && !P.wasTouching) {
                    const rate = Math.hypot(P.vx, P.vz);
                    if (rate > 1) {
                        hits.push({ kind: "pole", strength: Math.min(1, rate / 14) });
                        this.quiet = 0;
                    }
                }
            }
        }
        P0.wasTouching = P0.touching;
        P1.wasTouching = P1.touching;
        this._cloth(h, iters, R, wind, time, hits);
    }

    /** The panel holds the poles together: a taut panel drags the free pole. */
    _tether(h) {
        const [A, B] = this.poles;
        const sa = PANEL_TOP - PIVOT;
        pole(A, sa, _a);
        pole(B, sa, _b);
        const dx = _b[0] - _a[0], dy = _b[1] - _a[1], dz = _b[2] - _a[2];
        const d = Math.hypot(dx, dy, dz);
        const max = PANEL_W * 1.3;
        if (d <= max) return;
        // Half the overshoot per substep: the fabric stretches, so the tug is springy.
        const wa = A.touching ? 0.15 : 1, wb = B.touching ? 0.15 : 1;
        const e = (0.5 * (d - max)) / d / (wa + wb);
        const ox = A.tx, oz = A.tz, px = B.tx, pz = B.tz;
        pointAt(A, _a[0] + dx * e * wa, _a[1] + dy * e * wa, _a[2] + dz * e * wa);
        pointAt(B, _b[0] - dx * e * wb, _b[1] - dy * e * wb, _b[2] - dz * e * wb);
        A.vx += (A.tx - ox) / h; A.vz += (A.tz - oz) / h;
        B.vx += (B.tx - px) / h; B.vz += (B.tz - pz) / h;
    }

    _cloth(h, iters, R, wind, time, hits) {
        const p = this.p, q = this.q, n = this.n, w = this.w, free = this.free;
        const [A, B] = this.poles;
        this._pin();
        // Integrate: gravity, wind on the panel's face, and the rider's wake.
        const damp = Math.max(0, 1 - CLOTH_DAMP * h);
        const h2 = h * h, ih = 1 / h;
        const ws = wind.s;
        const near = R && Math.hypot(R.x - this.cx, R.z - this.cz) < 3;
        const rsp = R ? Math.hypot(R.vx, R.vz) : 0;
        for (let k = 0; k < NP; k++) {
            if (!free[k]) continue;
            const i3 = k * 3;
            const x = p[i3], y = p[i3 + 1], z = p[i3 + 2];
            const vx = (x - q[i3]) * damp, vy = (y - q[i3 + 1]) * damp, vz = (z - q[i3 + 2]) * damp;
            const u = (k % NX) / (NX - 1);
            const loose = Math.sin(Math.PI * u);
            // A gust front and a ripple both traveling downwind.
            const along = x * wind.dx + z * wind.dz;
            const gust = 1 + 0.35 * Math.sin(time * 0.9 - along * 0.15 + this.phase) + 0.2 * Math.sin(time * 2.3 - along * 0.6);
            const wx = wind.x * gust, wz = wind.z * gust;
            const nx = n[i3], ny = n[i3 + 1], nz = n[i3 + 2];
            const rx = wx - vx * ih, ry = -vy * ih, rz = wz - vz * ih;
            const dn = rx * nx + ry * ny + rz * nz;
            let an = dn * (0.9 + 0.3 * Math.abs(dn));
            an += ws * loose * 3.2 * Math.sin(time * 10 - along * 3.1 + u * 4 + this.phase);
            let ax = nx * an + (rx - nx * dn) * 0.08;
            let ay = GRAVITY + ny * an + (ry - ny * dn) * 0.08;
            let az = nz * an + (rz - nz * dn) * 0.08;
            if (near) {
                const ex = x - R.x, ez = z - R.z;
                const e = Math.sqrt(ex * ex + ez * ez);
                if (e < 1.6 && y < R.by + 0.4) {
                    const f = (1 - e / 1.6) * 1.8;
                    ax += R.vx * f + (ex / (e + 0.1)) * rsp * f * 0.4;
                    az += R.vz * f + (ez / (e + 0.1)) * rsp * f * 0.4;
                }
            }
            q[i3] = x; q[i3 + 1] = y; q[i3 + 2] = z;
            p[i3] = x + vx + ax * h2;
            p[i3 + 1] = y + vy + ay * h2;
            p[i3 + 2] = z + vz + az * h2;
        }
        // Constraints.
        // Far flags (two iterations or fewer) skip the bend pairs.
        const pr = CLOTH.pairs, K = CLOTH.k, rest = this.rest, nc = iters > 2 ? rest.length : CLOTH.nFirm;
        for (let it = 0; it < iters; it++) {
            for (let c = 0; c < nc; c++) {
                const ia = pr[c * 2], ib = pr[c * 2 + 1];
                const wa = w[ia], wb = w[ib];
                const sw = wa + wb;
                if (!sw) continue;
                const a = ia * 3, b = ib * 3;
                const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
                const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (d < 1e-6) continue;
                const s = ((d - rest[c]) / (d * sw)) * K[c];
                p[a] += dx * s * wa; p[a + 1] += dy * s * wa; p[a + 2] += dz * s * wa;
                p[b] -= dx * s * wb; p[b + 1] -= dy * s * wb; p[b + 2] -= dz * s * wb;
            }
        }
        // The rider pushes the fabric aside, and drags it along a little.
        let touch = false;
        if (near) {
            for (let k = 0; k < NP; k++) {
                if (!free[k]) continue;
                const i3 = k * 3;
                const d = riderDepth(R, p[i3], p[i3 + 1], p[i3 + 2], SKIN);
                if (d <= 0) continue;
                touch = true;
                p[i3] += _n[0] * d; p[i3 + 1] += _n[1] * d; p[i3 + 2] += _n[2] * d;
                q[i3] += (p[i3] - R.vx * h - q[i3]) * 0.35;
                q[i3 + 1] += (p[i3 + 1] - R.vy * h - q[i3 + 1]) * 0.35;
                q[i3 + 2] += (p[i3 + 2] - R.vz * h - q[i3 + 2]) * 0.35;
            }
        }
        if (touch && !this.clothTouch && hits && this.quiet > 0.18) {
            hits.push({ kind: "cloth", strength: Math.min(1, rsp / 16) });
            this.quiet = 0;
        }
        this.clothTouch = touch;
        // Never under the snow (only a folded-flat panel gets near it).
        // The snow here is a plane through the two pole feet, tilted down the
        // fall line, which is all a fallen panel can reach.
        {
            const low = Math.min(A.by, B.by) - PIVOT + 0.6;
            const iw = 1 / (B.bx - A.bx);
            for (let k = 0; k < NP; k++) {
                const i3 = k * 3;
                if (!free[k] || p[i3 + 1] > low) continue;
                const u = Math.min(1.5, Math.max(-0.5, (p[i3] - A.bx) * iw));
                const g = A.by + (B.by - A.by) * u - PIVOT + (p[i3 + 2] - this.cz) * this.slope + 0.02;
                if (p[i3 + 1] < g) {
                    p[i3 + 1] = g;
                    q[i3] += (p[i3] - q[i3]) * 0.5; // friction on the snow
                    q[i3 + 2] += (p[i3 + 2] - q[i3 + 2]) * 0.5;
                }
            }
        }
        // Two-way: the sleeves gave a little under the panel's pull. That
        // pull turns the poles, and then the sleeves go back on them.
        this._sleeve(A, 0, h);
        this._sleeve(B, NX - 1, h);
        this._pin();
        this._normals();
    }

    /** Both side columns onto their pole's sleeve. */
    _pin() {
        const p = this.p, q = this.q;
        const [A, B] = this.poles;
        const s0 = PANEL_TOP - PIVOT, s1 = PANEL_BOT - PIVOT;
        for (let j = 0; j < NY; j++) {
            const s = s0 + (s1 - s0) * (j / (NY - 1));
            pole(A, s, _a);
            pole(B, s, _b);
            const ka = j * NX * 3, kb = (j * NX + NX - 1) * 3;
            p[ka] = q[ka] = _a[0]; p[ka + 1] = q[ka + 1] = _a[1]; p[ka + 2] = q[ka + 2] = _a[2];
            p[kb] = q[kb] = _b[0]; p[kb + 1] = q[kb + 1] = _b[1]; p[kb + 2] = q[kb + 2] = _b[2];
        }
    }

    /** Turn a pole by how far the panel dragged its sleeve this substep. */
    _sleeve(P, col, h) {
        const p = this.p;
        const s0 = PANEL_TOP - PIVOT, s1 = PANEL_BOT - PIVOT;
        let sx = 0, sz = 0;
        for (let j = 0; j < NY; j++) {
            pole(P, s0 + (s1 - s0) * (j / (NY - 1)), _a);
            const k = (j * NX + col) * 3;
            sx += p[k] - _a[0];
            sz += p[k + 2] - _a[2];
        }
        sx *= SLEEVE_GAIN / NY;
        sz *= SLEEVE_GAIN / NY;
        if (sx * sx + sz * sz < 1e-10) return;
        pole(P, (s0 + s1) * 0.5, _a);
        const ox = P.tx, oz = P.tz;
        pointAt(P, _a[0] + sx, _a[1], _a[2] + sz);
        P.vx += (P.tx - ox) / h;
        P.vz += (P.tz - oz) / h;
        const r = Math.hypot(P.vx, P.vz);
        if (r > MAX_RATE) {
            P.vx *= MAX_RATE / r;
            P.vz *= MAX_RATE / r;
        }
    }

    _normals() {
        const p = this.p, n = this.n;
        for (let j = 0; j < NY; j++) {
            const ju = j > 0 ? j - 1 : j, jd = j < NY - 1 ? j + 1 : j;
            for (let i = 0; i < NX; i++) {
                const il = i > 0 ? i - 1 : i, ir = i < NX - 1 ? i + 1 : i;
                const L = (j * NX + il) * 3, Rr = (j * NX + ir) * 3, U = (ju * NX + i) * 3, D = (jd * NX + i) * 3;
                // Up the panel crossed with across it: the front faces uphill (-z).
                const ux = p[U] - p[D], uy = p[U + 1] - p[D + 1], uz = p[U + 2] - p[D + 2];
                const ax = p[Rr] - p[L], ay = p[Rr + 1] - p[L + 1], az = p[Rr + 2] - p[L + 2];
                let nx = uy * az - uz * ay, ny = uz * ax - ux * az, nz = ux * ay - uy * ax;
                const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
                const k = (j * NX + i) * 3;
                n[k] = nx / l; n[k + 1] = ny / l; n[k + 2] = nz / l;
            }
        }
    }

    /**
     * Static attributes for this flag at vertex `base`: colors, uvs, indices.
     * Pole vertices carry uv.y = -1; panel uv.x carries the gate number as
     * u + 2 * digit, which the shader unpacks.
     */
    writeStatic(col, uv, idx, base) {
        let v = base;
        for (let s = 0; s < 2; s++) {
            for (let i = 0; i < POLE.n; i++, v++) {
                const part = POLE.part[i];
                const c = part === 1 ? this.color : part === 2 ? CAP : part === 3 ? PACKED : part === 4 ? SPRING : DARK;
                col[v * 4] = c[0]; col[v * 4 + 1] = c[1]; col[v * 4 + 2] = c[2]; col[v * 4 + 3] = 1;
                uv[v * 2] = 0; uv[v * 2 + 1] = -1;
            }
            for (const t of POLE.idx) idx.push(base + s * POLE.n + t);
        }
        const cb = v;
        for (let k = 0; k < NP; k++, v++) {
            const c = this.color;
            col[v * 4] = c[0]; col[v * 4 + 1] = c[1]; col[v * 4 + 2] = c[2]; col[v * 4 + 3] = 1;
            uv[v * 2] = (k % NX) / (NX - 1) + 2 * this.digit;
            uv[v * 2 + 1] = Math.floor(k / NX) / (NY - 1);
        }
        for (const t of CLOTH.idx) idx.push(cb + t);
    }

    /** Current positions and normals into the mesh arrays at vertex `base`. */
    writeDynamic(pos, nrm, base) {
        let o = base * 3;
        for (const P of this.poles) o = writePole(P, pos, nrm, o);
        pos.set(this.p, o);
        nrm.set(this.n, o);
    }

    /** Both poles upright and at rest, so the flag can sleep out of sight. */
    get still() {
        for (const P of this.poles) {
            if (Math.abs(P.tx) + Math.abs(P.tz) > 0.01 || Math.abs(P.vx) + Math.abs(P.vz) > 0.05) return false;
        }
        return true;
    }

    /** Largest pole tilt, radians: for tests and the debug global. */
    get tilt() {
        return Math.max(Math.hypot(this.poles[0].tx, this.poles[0].tz), Math.hypot(this.poles[1].tx, this.poles[1].tz));
    }
}

const _a = [0, 0, 0];
const _b = [0, 0, 0];

/** The point `s` meters up a pole's shaft, into `out`. */
function pole(P, s, out) {
    const a = Math.hypot(P.tx, P.tz);
    if (a < 1e-6) {
        out[0] = P.bx; out[1] = P.by + s; out[2] = P.bz;
        return;
    }
    const sa = Math.sin(a) / a;
    out[0] = P.bx + P.tx * sa * s;
    out[1] = P.by + Math.cos(a) * s;
    out[2] = P.bz + P.tz * sa * s;
}

/** Turn a pole on its hinge so the shaft points at (x, y, z). */
function pointAt(P, x, y, z) {
    const rx = x - P.bx, ry = y - P.by, rz = z - P.bz;
    const l = Math.hypot(rx, rz);
    if (l < 1e-6) return;
    const a = Math.min(MAX_TILT, Math.atan2(l, ry));
    P.tx = (rx / l) * a;
    P.tz = (rz / l) * a;
}

/** Spring the pole back toward upright, then let the rider push it over. */
function stepPole(P, h, R) {
    const ox = P.tx, oz = P.tz;
    const k = OMEGA * OMEGA, c = 2 * ZETA * OMEGA;
    // A real hinge spring stiffens as it folds: a little extra past 45 degrees.
    const a0 = Math.hypot(P.tx, P.tz);
    const stiff = 1 + Math.max(0, a0 - 0.8) * 1.5;
    P.vx += (-k * stiff * P.tx - c * P.vx) * h;
    P.vz += (-k * stiff * P.tz - c * P.vz) * h;
    P.tx += P.vx * h;
    P.tz += P.vz * h;
    const a = Math.hypot(P.tx, P.tz);
    if (a > MAX_TILT) {
        P.tx *= MAX_TILT / a;
        P.tz *= MAX_TILT / a;
    }
    let touching = false;
    if (R) {
        const hx = P.bx - R.x, hz = P.bz - R.z;
        if (hx * hx + hz * hz < 9) {
            for (let it = 0; it < 3; it++) {
                let best = 0, bx = 0, by = 0, bz = 0, nx = 0, ny = 0, nz = 0;
                for (const s of SAMPLES) {
                    pole(P, s, _a);
                    const d = riderDepth(R, _a[0], _a[1], _a[2], POLE_R);
                    if (d > best) {
                        best = d;
                        bx = _a[0]; by = _a[1]; bz = _a[2];
                        nx = _n[0]; ny = _n[1]; nz = _n[2];
                    }
                }
                if (best <= 0) break;
                touching = true;
                // Out of the body, and dragged along by it (friction).
                let x = bx + nx * (best + 0.004), y = by + ny * (best + 0.004), z = bz + nz * (best + 0.004);
                if (it === 0) {
                    x += R.vx * h * 0.3;
                    z += R.vz * h * 0.3;
                }
                pointAt(P, x, y, z);
            }
        }
    }
    P.touching = touching;
    // Position based: the velocity is what the step actually moved, so a push
    // carries on as a swing and the fold stop at MAX_TILT absorbs it.
    P.vx = (P.tx - ox) / h;
    P.vz = (P.tz - oz) / h;
    const r = Math.hypot(P.vx, P.vz);
    if (r > MAX_RATE) {
        P.vx *= MAX_RATE / r;
        P.vz *= MAX_RATE / r;
    }
}

/** One pole's template, turned by its hinge, into the arrays at float offset `o`. */
function writePole(P, pos, nrm, o) {
    const a = Math.hypot(P.tx, P.tz);
    let kx = 0, kz = 0;
    const c = Math.cos(a), s = Math.sin(a);
    if (a > 1e-6) {
        // Axis: up crossed with the tilt direction, so +y turns toward it.
        kx = P.tz / a;
        kz = -P.tx / a;
    }
    const T = POLE;
    for (let i = 0; i < T.n; i++, o += 3) {
        const i3 = i * 3;
        let x = T.pos[i3], y = T.pos[i3 + 1], z = T.pos[i3 + 2];
        let nx = T.nrm[i3], ny = T.nrm[i3 + 1], nz = T.nrm[i3 + 2];
        if (T.rot[i] && a > 1e-6) {
            // Rodrigues about the horizontal unit axis (kx, 0, kz), inlined.
            let cx = -kz * y, cy = kz * x - kx * z, cz = kx * y;
            let kd = (kx * x + kz * z) * (1 - c);
            x = x * c + cx * s + kx * kd; y = y * c + cy * s; z = z * c + cz * s + kz * kd;
            cx = -kz * ny; cy = kz * nx - kx * nz; cz = kx * ny;
            kd = (kx * nx + kz * nz) * (1 - c);
            nx = nx * c + cx * s + kx * kd; ny = ny * c + cy * s; nz = nz * c + cz * s + kz * kd;
        }
        pos[o] = P.bx + x; pos[o + 1] = P.by + y; pos[o + 2] = P.bz + z;
        nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz;
    }
    return o;
}
