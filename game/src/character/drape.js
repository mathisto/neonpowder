/**
 * What hangs loose on the rider: the jacket's hem, the hood, both pant legs,
 * the drawcords and the two tails of the bandana.
 *
 * The model carries (node, amount) per vertex, and this moves the nodes. Four
 * are plain springs, an offset that wind and the body's own acceleration push
 * about. The tails are chains of four links that keep their length, so they
 * hang at a standstill and stream at speed. The vertex shaders add the offsets
 * after skinning (shaders/lib/charSkin.wgsl), with a flutter that grows with
 * the wind.
 *
 * `panels` holds the nodes under the names the clip recorder and player use.
 */

import { weather } from "../core/weather.js";
import { S } from "../core/settings.js";
import {
    B_HEAD as HEAD, B_CHEST as CHEST, B_SPINE as SPINE, B_HOOD as HOOD, B_SHIN_L as SHIN_L, B_SHIN_R as SHIN_R,
} from "./figure.js";

export const NODES = 13;
/** Texel of the drape row that holds the flutter's phase and depth. */
export const WIND_TEXEL = 13;

// bone, bind point, stiffness 1/s², damping 1/s, wind (meters of offset at 10 m/s, squared from there), longest offset
const SPRINGS = [
    [SPINE, [0, 0.8, 0], 210, 9, 0.016, 0.055],
    [HOOD, [0, 1.3, -0.2], 160, 7, 0.018, 0.06],
    [SHIN_L, [-0.12, 0.2, 0], 260, 9, 0.013, 0.04],
    [SHIN_R, [0.12, 0.2, 0], 260, 9, 0.013, 0.04],
    [CHEST, [0, 1.25, 0.2], 60, 3, 0.05, 0.1],
];
const LINKS = 4;

export class Drape {
    /** @param {number[][]} tails bind points of each tail: the root, then its four links; from the model's file */
    constructor(tails) {
        /** Offsets from where the skeleton alone would put each node, world meters; and the same a step before. */
        this.nodes = { count: NODES, pos: new Float32Array(NODES * 3), prev: new Float32Array(NODES * 3) };
        this.phase = 0;
        this.depth = 0;
        this._vel = new Float32Array(NODES * 3);
        this._at = new Float32Array(NODES * 3);      // rest points, last step
        this._atVel = new Float32Array(NODES * 3);
        this._tails = tails;
        this._chain = new Float32Array(NODES * 3);   // tail links, world
        this._chainVel = new Float32Array(NODES * 3);
        this._len = tails.map((t) => t.slice(1).map((p, i) => Math.hypot(p[0] - t[i][0], p[1] - t[i][1], p[2] - t[i][2])));
        this._p = [0, 0, 0];
        this._v = [0, 0, 0];
        this._air = [0, 0, 0];
        this._fresh = true;
    }

    /** Hang straight, at once: after a spawn or a teleport. */
    settle() {
        this._fresh = true;
    }

    _point(skin, bone, b) {
        const m = bone * 16, p = this._p;
        for (let i = 0; i < 3; i++) p[i] = skin[m + i] * b[0] + skin[m + 4 + i] * b[1] + skin[m + 8 + i] * b[2] + skin[m + 12 + i];
        return p;
    }

    /** @param {Float32Array} skin the figure's bone matrices  @param {any} ch the controller, for its position */
    update(dt, skin, ch) {
        const { pos, prev } = this.nodes;
        if (dt <= 0) return;
        prev.set(pos);
        const h = Math.min(dt, 0.1);
        const dir = (S.windDirection * Math.PI) / 180, gust = 2.2 * S.windStrength * weather.windScale * (1 + 0.5 * Math.sin(this.phase * 0.11));
        const wx = Math.sin(dir) * gust, wz = Math.cos(dir) * gust;

        for (let n = 0; n < SPRINGS.length; n++) {
            const [bone, bind, k, c, drag, most] = SPRINGS[n];
            // Closed-form damped spring under a constant force. The old Euler
            // step changed both the lag and the rebound with the frame rate.
            const decay = Math.exp(-c * h * 0.5), frequency = Math.sqrt(k - c * c * 0.25);
            const cosine = Math.cos(frequency * h), sine = Math.sin(frequency * h) / frequency;
            const p = this._point(skin, bone, bind);
            const o = n * 3;
            let far = 0;
            for (let i = 0; i < 3; i++) far += Math.abs(p[i] - this._at[o + i]);
            const jump = this._fresh || far > 4;
            const v = this._v, air = this._air;
            for (let i = 0; i < 3; i++) v[i] = jump ? 0 : (p[i] - this._at[o + i]) / dt;
            const ax = v[0] - wx, ay = v[1], az = v[2] - wz, sp = Math.hypot(ax, ay, az);
            const push = (drag * k * Math.min(sp, 34)) / 100;
            air[0] = -ax * push; air[1] = -ay * push; air[2] = -az * push;
            let l = 0;
            for (let i = 0; i < 3; i++) {
                const a = jump ? 0 : Math.max(-60, Math.min(60, (v[i] - this._atVel[o + i]) / dt));
                this._at[o + i] = p[i];
                this._atVel[o + i] = v[i];
                if (jump) { this._vel[o + i] = 0; pos[o + i] = 0; }
                const equilibrium = (air[i] - 0.45 * a) / k;
                const x = pos[o + i] - equilibrium, v0 = this._vel[o + i];
                pos[o + i] = equilibrium + decay * (x * (cosine + c * 0.5 * sine) + v0 * sine);
                this._vel[o + i] = decay * (v0 * (cosine - c * 0.5 * sine) - x * k * sine);
                l += pos[o + i] * pos[o + i];
            }
            l = Math.sqrt(l);
            if (l > most) for (let i = 0; i < 3; i++) { pos[o + i] *= most / l; this._vel[o + i] *= 0.6; }
        }

        for (let t = 0; t < this._tails.length; t++) this._tail(t, Math.min(h, 1 / 30), skin, wx, wz);

        const speed = Math.hypot(ch.velocity.x - wx, ch.velocity.y, ch.velocity.z - wz);
        this.phase = (this.phase + dt * (5 + speed * 1.5)) % 6283.1853;
        this.depth = 0.0065 * Math.min(1, speed / 26) ** 1.5;
        this._fresh = false;
    }

    /** Verlet links that keep their length, blown by the air and kept off the back. */
    _tail(t, h, skin, wx, wz) {
        const bind = this._tails[t], c = this._chain, u = this._chainVel, pos = this.nodes.pos;
        const base = (SPRINGS.length + t * LINKS) * 3;
        const r = this._point(skin, HEAD, bind[0]);
        let px = r[0], py = r[1], pz = r[2];
        // The shoulders, as a bar the tails lie on: the head turns, so the nape can be over any of it.
        // Its middle is set forward, which sends them down the back.
        const s = this._point(skin, CHEST, [-0.17, 1.3, 0.035]), sx = s[0], sy = s[1], sz = s[2];
        const b = this._point(skin, CHEST, [0.17, 1.3, 0.035]);
        const lx = b[0] - sx, ly = b[1] - sy, lz = b[2] - sz, ll = lx * lx + ly * ly + lz * lz, R = 0.23;
        // And the neck, which they go around.
        const n = this._point(skin, HEAD, [0, 1.52, 0]), nx = n[0], ny = n[1], nz = n[2], NECK = 0.135;
        // Cloth resists a sharp bend: each link is drawn toward the way the one before it goes.
        const bend = 1 - Math.exp(-24 * h);
        let gx = 0, gy = 0, gz = 0;
        for (let i = 0; i < LINKS; i++) {
            const o = base + i * 3;
            const q = this._point(skin, HEAD, bind[i + 1]);
            if (this._fresh || Math.abs(c[o] - q[0]) + Math.abs(c[o + 2] - q[2]) > 4) {
                for (let k = 0; k < 3; k++) { c[o + k] = q[k]; u[o + k] = 0; }
            }
            const x0 = c[o], y0 = c[o + 1], z0 = c[o + 2];
            // Drag toward the air's speed; a ripple travels down the cloth across the wind.
            const ax = wx - u[o], ay = -u[o + 1], az = wz - u[o + 2], sp = Math.hypot(ax, ay, az);
            const k = Math.min(0.9, (0.53 * sp + 1.2) * h);
            const lift = Math.sin(this.phase * 0.55 - i * 0.85 + t * 1.9) * sp * 0.9 + sp * 0.32;
            const side = Math.cos(this.phase * 0.43 - i * 0.8 + t * 2.3) * sp * 0.6;
            const il = 1 / Math.max(sp, 1);
            u[o] += ax * k + az * il * side * h;
            u[o + 1] += ay * k + (lift - 9.8) * h;
            u[o + 2] += az * k - ax * il * side * h;
            let x = x0 + u[o] * h, y = y0 + u[o + 1] * h, z = z0 + u[o + 2] * h;
            const l = this._len[t][i];
            if (i) {
                x += (px + gx * l - x) * bend; y += (py + gy * l - y) * bend; z += (pz + gz * l - z) * bend;
            }
            for (let turn = 0; turn < 3; turn++) {
                const m = Math.max(0, Math.min(1, ((x - sx) * lx + (y - sy) * ly + (z - sz) * lz) / ll));
                const bx = sx + lx * m, by = sy + ly * m, bz = sz + lz * m;
                const ex = x - bx, ey = y - by, ez = z - bz, e = Math.hypot(ex, ey, ez);
                if (e < R && e > 1e-4) { x = bx + (ex * R) / e; y = by + (ey * R) / e; z = bz + (ez * R) / e; }
                const vx = x - nx, vy = y - ny, vz = z - nz, v = Math.hypot(vx, vy, vz);
                if (v < NECK && v > 1e-4) { x = nx + (vx * NECK) / v; y = ny + (vy * NECK) / v; z = nz + (vz * NECK) / v; }
                const dx = x - px, dy = y - py, dz = z - pz, d = 1 / Math.max(Math.hypot(dx, dy, dz), 1e-4);
                gx = dx * d; gy = dy * d; gz = dz * d;
                x = px + gx * l; y = py + gy * l; z = pz + gz * l;
            }
            u[o] = (x - x0) / h; u[o + 1] = (y - y0) / h; u[o + 2] = (z - z0) / h;
            c[o] = px = x; c[o + 1] = py = y; c[o + 2] = pz = z;
            // The offset is from where the head alone would carry this link.
            const w = this._point(skin, HEAD, bind[i + 1]);
            pos[o] = x - w[0]; pos[o + 1] = y - w[1]; pos[o + 2] = z - w[2];
        }
    }
}
