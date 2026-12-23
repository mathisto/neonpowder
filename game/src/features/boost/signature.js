/**
 * Signature tricks: a full tank spent in the air on one long, showy trick with
 * the board off the feet. Landing before the feet are back on it is a bail.
 *
 * Each trick is a pose written in the rider's travel frame (x right, y up,
 * z ahead, origin at the rider's center) plus where the board goes. The rig is
 * solved to it with the figure's own two-bone IK, eased in from whatever the
 * rider was doing and eased back out onto the board.
 *
 * Time runs in three parts: the board comes off (OUT), the trick itself (the
 * trick's own `hold`, longer for as long as the button stays down, for more
 * points), and the feet go back on (IN).
 */

import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math";
import { setFrameFromDir } from "../../core/mat4.js";
import {
    solveTwoBone, BONE_COUNT,
    B_ROOT, B_SPINE, B_CHEST, B_NECK, B_HEAD, B_HOOD,
    B_UPPER_L, B_FORE_L, B_HAND_L, B_UPPER_R, B_FORE_R, B_HAND_R,
    B_THIGH_L, B_SHIN_L, B_FOOT_L, B_THIGH_R, B_SHIN_R, B_FOOT_R,
} from "../../character/figure.js";
import { CYAN, MAGENTA, ACID } from "./fx.js";

/** Seconds to get the board off, and to get back on it. */
export const OUT = 0.2;
export const IN = 0.26;
/** This much of the way back on, the feet are home and a landing counts. */
export const HOME = 0.7;
/** Extra seconds a held button can add, and points per second of it. */
export const EXTRA_MAX = 1.6;
export const EXTRA_POINTS = 2500;
/** Rider's center above the board, as the controller's PIVOT_H. */
const PIVOT = 0.85;

const THIGH = 0.44, SHIN = 0.37, UPPER = 0.28, FORE = 0.26;
const TAU = Math.PI * 2;

// ------------------------------------------------------------------ the pose
// Offsets of each vector in a pose array: places, then directions.
const ROOT = 0, HAND_L = 3, HAND_R = 6, ANKLE_L = 9, ANKLE_R = 12, BOARD = 15;
const PLACES = 18;
const UP = 18, FRONT = 21, C_UP = 24, C_FRONT = 27, H_UP = 30, H_FRONT = 33, TOE_L = 36, TOE_R = 39;
const ELBOW_L = 42, ELBOW_R = 45, B_UP = 48, B_LONG = 51;
const SIZE = 54;

const set = (o, k, x, y, z) => { o[k] = x; o[k + 1] = y; o[k + 2] = z; };

/** Turn everything in a pose about the axis `i` (0 x, 1 y, 2 z) through the center. */
function turn(o, i, angle, board = true) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const u = (i + 1) % 3, v = (i + 2) % 3;
    for (let k = 0; k < SIZE; k += 3) {
        if (!board && (k === BOARD || k >= B_UP)) continue;
        const a = o[k + u], b = o[k + v];
        o[k + u] = a * c - b * s;
        o[k + v] = a * s + b * c;
    }
}

const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

/** Upright, facing back up the hill at the camera: right hand on screen left. */
function stand(o, y = 0) {
    set(o, ROOT, 0, y, 0);
    set(o, UP, 0, 1, 0); set(o, FRONT, 0, 0, -1);
    set(o, C_UP, 0, 1, 0); set(o, C_FRONT, 0, 0, -1);
    set(o, H_UP, 0, 1, 0); set(o, H_FRONT, 0, 0, -1);
    set(o, TOE_L, 0.3, -0.7, -0.6); set(o, TOE_R, -0.3, -0.7, -0.6);
    set(o, ELBOW_L, 0.6, -0.3, 0.7); set(o, ELBOW_R, -0.6, -0.3, 0.7);
}

/**
 * `q` runs 0 to 1 through the trick's hold and on past 1 while the button is
 * held. `points` before the landing, the chain and the style rank.
 */
export const TRICKS = {
    // Board held flat overhead in both hands, legs split: a lamp carried high.
    lantern: {
        name: "Lantern", points: 5000, hold: 0.62, color: ACID,
        pose(o, q) {
            const rock = Math.sin(q * 5) * 0.1;
            stand(o, 0.02);
            set(o, C_UP, 0, 1, 0.12);
            set(o, H_UP, 0, 0.92, 0.38); set(o, H_FRONT, 0, 0.38, -0.92);
            set(o, HAND_L, 0.33, 0.93 + 0.33 * Math.sin(rock), -0.02);
            set(o, HAND_R, -0.33, 0.93 - 0.33 * Math.sin(rock), -0.02);
            set(o, ANKLE_L, 0.5, -0.6, 0.02);
            set(o, ANKLE_R, -0.2, -0.42, 0.3);
            set(o, BOARD, 0, 0.99, -0.02);
            set(o, B_LONG, Math.cos(rock), Math.sin(rock), 0);
            set(o, B_UP, -Math.sin(rock) * 0.8, 0.8, -0.6);
            turn(o, 1, 0.35 * Math.sin(q * 3));
        },
    },
    // Flat out on the belly, the board across the shoulders for wings, one slow roll.
    redeye: {
        name: "Red-Eye", points: 6000, hold: 0.8, color: MAGENTA,
        pose(o, q) {
            set(o, ROOT, 0, 0, -0.22);
            set(o, UP, 0, 0.1, 1); set(o, FRONT, 0, -1, 0.1);
            set(o, C_UP, 0, 0.26, 0.97); set(o, C_FRONT, 0, -0.97, 0.26);
            set(o, H_UP, 0, 0.75, 0.66); set(o, H_FRONT, 0, -0.66, 0.75);
            set(o, HAND_L, -0.62, 0.17, 0.2); set(o, HAND_R, 0.62, 0.17, 0.2);
            set(o, ELBOW_L, -0.2, -0.8, -0.5); set(o, ELBOW_R, 0.2, -0.8, -0.5);
            set(o, ANKLE_L, -0.16, 0.1, -0.98); set(o, ANKLE_R, 0.16, 0.02, -1.0);
            set(o, TOE_L, 0, -0.2, -1); set(o, TOE_R, 0, -0.2, -1);
            set(o, BOARD, 0, 0.24, 0.16);
            set(o, B_LONG, 1, 0, 0); set(o, B_UP, 0, 1, 0);
            turn(o, 0, 0.18);
            turn(o, 2, q < 1 ? TAU * ease(q) : 0.35 * Math.sin((q - 1) * 4));
        },
    },
    // Lying back with hands behind the head, the board tumbling end over end above.
    snowday: {
        name: "Snow Day", points: 5500, hold: 0.74, color: CYAN,
        pose(o, q) {
            const a = TAU * 2.25 * q, up = 0.82 + 0.3 * Math.sin(Math.PI * Math.min(1, q));
            set(o, ROOT, 0.14, -0.3, 0);
            set(o, UP, -0.94, 0.34, 0); set(o, FRONT, 0.34, 0.94, 0);
            set(o, C_UP, -0.86, 0.5, 0); set(o, C_FRONT, 0.5, 0.86, 0);
            set(o, H_UP, -0.7, 0.71, 0); set(o, H_FRONT, 0.71, 0.7, 0);
            // The left side is ahead of the rider, the right side toward the camera.
            set(o, HAND_L, -0.52, 0.0, 0.1); set(o, HAND_R, -0.52, 0.0, -0.1);
            set(o, ELBOW_L, -0.2, 0.3, 1); set(o, ELBOW_R, -0.2, 0.3, -1);
            set(o, ANKLE_L, 0.88, -0.3, 0.04); set(o, ANKLE_R, 0.74, -0.02, 0.06);
            set(o, TOE_L, 0.3, 1, 0); set(o, TOE_R, 0.5, 0.9, 0);
            set(o, BOARD, 0.1, up, 0);
            set(o, B_LONG, Math.cos(a), Math.sin(a), 0); set(o, B_UP, -Math.sin(a), Math.cos(a), 0);
            turn(o, 1, -0.35);
        },
    },
    // Leaning out, the board swung round and round by its nose at arm's length.
    pocketwatch: {
        name: "Pocket Watch", points: 5500, hold: 0.76, color: CYAN,
        pose(o, q) {
            const a = -TAU * 2.5 * q - 1.2, dx = Math.cos(a), dy = Math.sin(a);
            stand(o, 0);
            set(o, ROOT, 0.12, 0, 0.1);
            set(o, UP, 0.24, 0.97, 0); set(o, C_UP, 0.34, 0.94, 0);
            set(o, H_UP, 0.1, 1, 0); set(o, H_FRONT, -0.5, 0.1, -0.86);
            set(o, HAND_R, -0.32, 0.5, -0.3);
            set(o, HAND_L, 0.42, 0.06, 0.02);
            set(o, ELBOW_L, 1, 0.1, 0.4);
            set(o, ANKLE_L, 0.12, -0.68, 0.12); set(o, ANKLE_R, -0.38, -0.5, 0.3);
            set(o, BOARD, -0.32 + dx * 0.6, 0.5 + dy * 0.6, -0.4);
            set(o, B_LONG, -dx, -dy, 0); set(o, B_UP, 0, 0, -1);
        },
    },
    // Cross-legged in mid air under a board spinning flat on one finger.
    ceilingfan: {
        name: "Ceiling Fan", points: 5000, hold: 0.66, color: ACID,
        pose(o, q) {
            const a = TAU * 2.5 * q, c = Math.cos(a), s = Math.sin(a);
            stand(o, -0.2);
            set(o, H_UP, 0, 0.9, 0.42); set(o, H_FRONT, 0.1, 0.42, -0.9);
            set(o, HAND_L, 0.12, 0.76, -0.04);
            set(o, HAND_R, -0.36, -0.06, -0.26);
            set(o, ANKLE_L, -0.17, -0.42, -0.24); set(o, ANKLE_R, 0.17, -0.44, -0.3);
            set(o, TOE_L, -0.8, -0.3, -0.4); set(o, TOE_R, 0.8, -0.3, -0.4);
            set(o, BOARD, 0.12, 0.84, -0.04);
            // Tipped toward the camera, so the spin shows.
            set(o, B_LONG, c, 0.42 * s, 0.91 * s); set(o, B_UP, 0, 0.91, -0.42);
            turn(o, 1, -0.5 * ease(q), false);
        },
    },
    // Arms and legs thrown wide in a cartwheel while the board circles the rider.
    moonlighter: {
        name: "Moonlighter", points: 7000, hold: 0.9, color: MAGENTA,
        pose(o, q) {
            stand(o, -0.08);
            set(o, HAND_L, 0.55, 0.66, -0.06); set(o, HAND_R, -0.55, 0.66, -0.06);
            set(o, ANKLE_L, 0.48, -0.72, 0); set(o, ANKLE_R, -0.48, -0.72, 0);
            set(o, TOE_L, 0.7, -0.7, 0); set(o, TOE_R, -0.7, -0.7, 0);
            turn(o, 2, -TAU * ease(q));
            const b = TAU * 1.5 * q - Math.PI / 2, c = Math.cos(b), s = Math.sin(b);
            set(o, BOARD, c * 1.35, s * 0.62, s * 1.05);
            set(o, B_LONG, -s, c * 0.46, c * 0.78); set(o, B_UP, 0.2, 0.86, -0.5);
        },
    },
};

/** Which trick the stick asks for; with the stick at rest, the rotation under way. */
export function pick(input, ch) {
    let x = (input.airX ?? input.moveX) + input.spinAxis, z = input.moveZ + input.flipAxis;
    if (Math.abs(x) < 0.4 && Math.abs(z) < 0.4) {
        x = Math.abs(ch.spinRate) > 2 ? Math.sign(ch.spinRate) : 0;
        z = Math.abs(ch.flipRate) > 2 ? -Math.sign(ch.flipRate) : 0;
    }
    const sx = Math.abs(x) >= 0.4, sz = Math.abs(z) >= 0.4;
    if (sx && sz) return TRICKS.moonlighter;
    if (sz) return z > 0 ? TRICKS.redeye : TRICKS.snowday;
    if (sx) return x < 0 ? TRICKS.pocketwatch : TRICKS.ceilingfan;
    return TRICKS.lantern;
}

// ------------------------------------------------------------------- the rider

const _o = new Float32Array(SIZE);
const _c = new Float32Array(SIZE);
const _j = new Float32Array(3);
const _m = new Matrix();
const _v = new Vector3();
const _qa = new Quaternion();

/** The trick under way: its clock, the rider's pose and the board's place. */
export class Signature {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.ch = game.character;
        /** @type {typeof TRICKS.lantern | null} */
        this.trick = null;
        this.t = 0;
        /** Weight of the pose, 0..1. */
        this.w = 0;
        this.q = 0;
        /** Seconds since the feet started back, or -1. */
        this.back = -1;
        this.extra = 0;
        /** Feet home before the landing: { name, points }, until the snow. */
        this.done = null;
        /** Feet back on the board: a landing counts from here. */
        this.home = false;
        /** After a crash: the board flying off by itself. */
        this.loose = 0;
        this._lp = new Vector3();
        this._lv = new Vector3();
        this._lq = new Quaternion();
        this._ls = 0;
        this._pose = (fig) => this.solve(fig);
    }

    /** The board is off the feet. */
    get open() {
        return !!this.trick && !this.home;
    }

    start(trick) {
        this.trick = trick;
        this.t = this.q = this.w = this.extra = 0;
        this.back = -1;
        this.done = null;
        this.home = false;
        this.ch.unfinished = true;
        this.ch.pose = this._pose;
    }

    /** Points for the trick with the hold so far. */
    get points() {
        return this.trick ? this.trick.points + Math.round((this.extra * EXTRA_POINTS) / 10) * 10 : 0;
    }

    /** @param {number} h seconds of ride @param {boolean} held the button is still down */
    advance(h, held) {
        const T = this.trick;
        if (!T || !(h > 0)) return;
        this.t += h;
        this.q = Math.max(0, this.t - OUT * 0.5) / T.hold;
        const end = OUT + T.hold;
        if (this.back < 0) {
            this.w = ease(this.t / OUT);
            if (this.t >= end) {
                if (held && this.extra < EXTRA_MAX) this.extra += h;
                else this.back = 0;
            }
        } else {
            this.back += h;
            const k = this.back / IN;
            this.w = 1 - ease(k);
            if (k >= HOME && !this.home) {
                this.home = true;
                this.done = { name: T.name, points: this.points };
                this.ch.unfinished = false;
            }
            if (k >= 1) this._release();
        }
    }

    _release() {
        this.trick = null;
        this.w = 0;
        this.ch.pose = null;
        this.ch.unfinished = false;
    }

    /** Over without a landing: back on the board at once (a teleport, a lift). */
    cancel() {
        this._release();
        this.done = null;
    }

    /** Slammed before the feet were back: the board goes its own way. */
    fail() {
        const b = this.game.board.mesh, v = this.ch.velocity;
        this._lp.copyFrom(b.position);
        this._lq.copyFrom(b.rotationQuaternion);
        this._lv.set(v.x * 1.5 + (Math.random() - 0.5) * 5, 4.5 + Math.random() * 2, v.z * 1.5 + 3);
        this._ls = 9 + Math.random() * 6;
        this.loose = this.ch.bail || 1;
        this.cancel();
    }

    // ------------------------------------------------------------------ pose

    /** Travel frame to world: axes right (cos f, 0, -sin f), up, ahead (sin f, 0, cos f). */
    _toWorld(o) {
        const ch = this.ch, f = ch.facing, c = Math.cos(f), s = Math.sin(f);
        const n = ch.boardNormal, p = ch.position;
        const cx = p.x + n.x * PIVOT, cy = p.y + n.y * PIVOT, cz = p.z + n.z * PIVOT;
        for (let k = 0; k < SIZE; k += 3) {
            const x = o[k], y = o[k + 1], z = o[k + 2], at = k < PLACES;
            o[k] = c * x + s * z + (at ? cx : 0);
            o[k + 1] = y + (at ? cy : 0);
            o[k + 2] = -s * x + c * z + (at ? cz : 0);
        }
    }

    /** Called by the figure after its own pose, before the trick rotation. */
    solve(fig) {
        const T = this.trick;
        if (!T) return;
        const w = this.w, W = fig.world, o = _o, c = _c;
        T.pose(o, this.q);
        this._toWorld(o);
        // What the figure is doing now, in the same terms.
        const place = (k, b) => { c[k] = W[b * 16 + 12]; c[k + 1] = W[b * 16 + 13]; c[k + 2] = W[b * 16 + 14]; };
        const axis = (k, b, a) => { c[k] = W[b * 16 + a]; c[k + 1] = W[b * 16 + a + 1]; c[k + 2] = W[b * 16 + a + 2]; };
        place(ROOT, B_ROOT); place(HAND_L, B_HAND_L); place(HAND_R, B_HAND_R);
        place(ANKLE_L, B_FOOT_L); place(ANKLE_R, B_FOOT_R);
        axis(UP, B_ROOT, 4); axis(FRONT, B_ROOT, 8);
        axis(C_UP, B_CHEST, 4); axis(C_FRONT, B_CHEST, 8);
        axis(H_UP, B_HEAD, 4); axis(H_FRONT, B_HEAD, 8);
        axis(TOE_L, B_FOOT_L, 4); axis(TOE_R, B_FOOT_R, 4);
        // Elbows as the figure bends them: back and out.
        for (let i = 0; i < 3; i++) {
            const r = W[B_CHEST * 16 + i], fr = c[C_FRONT + i];
            c[ELBOW_L + i] = -fr - r * 0.55;
            c[ELBOW_R + i] = -fr + r * 0.55;
        }
        for (let k = 0; k < BOARD; k++) o[k] = c[k] + (o[k] - c[k]) * w;
        for (let k = UP; k < B_UP; k += 3) blend(o, c, k, w);

        this._bones(W, o);
    }

    _bones(W, o) {
        const bone = (b, x, y, z, dx, dy, dz, fx, fy, fz) => setFrameFromDir(W, b * 16, x, y, z, dx, dy, dz, fx, fy, fz);
        const x = o[ROOT], y = o[ROOT + 1], z = o[ROOT + 2];
        const ux = o[UP], uy = o[UP + 1], uz = o[UP + 2];
        const fx = o[FRONT], fy = o[FRONT + 1], fz = o[FRONT + 2];
        const kx = o[C_UP], ky = o[C_UP + 1], kz = o[C_UP + 2];
        const gx = o[C_FRONT], gy = o[C_FRONT + 1], gz = o[C_FRONT + 2];
        bone(B_ROOT, x, y, z, ux, uy, uz, fx, fy, fz);
        bone(B_SPINE, x + ux * 0.11, y + uy * 0.11, z + uz * 0.11, ux + kx, uy + ky, uz + kz, fx, fy, fz);
        const cx = x + ux * 0.21 + kx * 0.1, cy = y + uy * 0.21 + ky * 0.1, cz = z + uz * 0.21 + kz * 0.1;
        bone(B_CHEST, cx, cy, cz, kx, ky, kz, gx, gy, gz);
        const nx = cx + kx * 0.2, ny = cy + ky * 0.2, nz = cz + kz * 0.2;
        const hx = o[H_UP], hy = o[H_UP + 1], hz = o[H_UP + 2];
        const lx = o[H_FRONT], ly = o[H_FRONT + 1], lz = o[H_FRONT + 2];
        bone(B_NECK, nx, ny, nz, kx + hx, ky + hy, kz + hz, gx, gy, gz);
        const mx = nx + kx * 0.09, my = ny + ky * 0.09, mz = nz + kz * 0.09;
        bone(B_HEAD, mx, my, mz, hx, hy, hz, lx, ly, lz);
        bone(B_HOOD, mx, my, mz, hx, hy, hz, lx, ly, lz);

        const C = B_CHEST * 16, R = B_ROOT * 16;
        for (let a = 0; a < 2; a++) {
            const s = a ? 1 : -1;
            // Arm.
            const sx = cx + W[C] * s * 0.185 + kx * 0.14, sy = cy + W[C + 1] * s * 0.185 + ky * 0.14, sz = cz + W[C + 2] * s * 0.185 + kz * 0.14;
            const H = a ? HAND_R : HAND_L, E = a ? ELBOW_R : ELBOW_L;
            // Inside the arm's reach, so the hand stays joined to it.
            let tx = o[H] - sx, ty = o[H + 1] - sy, tz = o[H + 2] - sz;
            const tl = Math.hypot(tx, ty, tz), cap = (UPPER + FORE) * 0.985;
            if (tl > cap) { tx *= cap / tl; ty *= cap / tl; tz *= cap / tl; }
            tx += sx; ty += sy; tz += sz;
            solveTwoBone(sx, sy, sz, tx, ty, tz, o[E], o[E + 1], o[E + 2], UPPER, FORE, _j);
            bone(a ? B_UPPER_R : B_UPPER_L, sx, sy, sz, _j[0] - sx, _j[1] - sy, _j[2] - sz, gx, gy, gz);
            bone(a ? B_FORE_R : B_FORE_L, _j[0], _j[1], _j[2], tx - _j[0], ty - _j[1], tz - _j[2], gx, gy, gz);
            bone(a ? B_HAND_R : B_HAND_L, tx, ty, tz, tx - _j[0], ty - _j[1], tz - _j[2], gx, gy, gz);
            // Leg: the knee bends to the front and a little out.
            const px = x + W[R] * s * 0.1 - ux * 0.05, py = y + W[R + 1] * s * 0.1 - uy * 0.05, pz = z + W[R + 2] * s * 0.1 - uz * 0.05;
            const A = a ? ANKLE_R : ANKLE_L, T = a ? TOE_R : TOE_L;
            let ax = o[A] - px, ay = o[A + 1] - py, az = o[A + 2] - pz;
            const al = Math.hypot(ax, ay, az), reach = (THIGH + SHIN) * 0.99;
            if (al > reach) { ax *= reach / al; ay *= reach / al; az *= reach / al; }
            ax += px; ay += py; az += pz;
            solveTwoBone(px, py, pz, ax, ay, az,
                fx + W[R] * s * 0.3, fy + W[R + 1] * s * 0.3, fz + W[R + 2] * s * 0.3, THIGH, SHIN, _j);
            bone(a ? B_THIGH_R : B_THIGH_L, px, py, pz, _j[0] - px, _j[1] - py, _j[2] - pz, fx, fy, fz);
            bone(a ? B_SHIN_R : B_SHIN_L, _j[0], _j[1], _j[2], ax - _j[0], ay - _j[1], az - _j[2], fx, fy, fz);
            // The sole faces away from the shin; near the board, where the board holds it.
            const F = a ? B_FOOT_R : B_FOOT_L, u = F * 16 + 8, w = this.w;
            bone(F, ax, ay, az, o[T], o[T + 1], o[T + 2],
                (_j[0] - ax) / SHIN * w + W[u] * (1 - w), (_j[1] - ay) / SHIN * w + W[u + 1] * (1 - w), (_j[2] - az) / SHIN * w + W[u + 2] * (1 - w));
        }
    }

    // ----------------------------------------------------------------- board

    /** After Board.update has put it under the feet: where the trick has it. */
    placeBoard(dt) {
        const mesh = this.game.board.mesh, ch = this.ch;
        if (this.loose > 0) {
            this._flyLoose(dt, mesh);
            return;
        }
        const T = this.trick;
        if (!T) return;
        const o = _o;
        T.pose(o, this.q);
        this._toWorld(o);
        const z = _z.set(o[B_LONG], o[B_LONG + 1], o[B_LONG + 2]).normalize();
        const y = _y.set(o[B_UP], o[B_UP + 1], o[B_UP + 2]);
        const x = _x;
        Vector3.CrossToRef(y, z, x);
        x.normalize();
        Vector3.CrossToRef(z, x, y);
        // Riding switch the board is turned round (character/board.js).
        if (ch.switch) { x.scaleInPlace(-1); z.scaleInPlace(-1); }
        _v.set(o[BOARD], o[BOARD + 1], o[BOARD + 2]);
        if (ch.trickActive) {
            // The same rigid turn the rider gets.
            const m = ch.trickMatrix, p = ch.trickPivot;
            for (const a of [x, y, z]) Vector3.TransformNormalToRef(a, m, a);
            _v.subtractInPlace(p);
            Vector3.TransformNormalToRef(_v, m, _v);
            _v.addInPlace(p);
        }
        Matrix.FromValuesToRef(x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, 0, 0, 0, 1, _m);
        Quaternion.FromRotationMatrixToRef(_m, _qa);
        const q = mesh.rotationQuaternion;
        Quaternion.SlerpToRef(q, _qa, this.w, q);
        Vector3.LerpToRef(mesh.position, _v, this.w, mesh.position);
    }

    /** The lost board tumbles down the hill, then is back underfoot as the rider gets up. */
    _flyLoose(dt, mesh) {
        this.loose = Math.max(0, this.loose - dt);
        const p = this._lp, v = this._lv;
        v.y -= 17 * dt;
        p.addInPlaceFromFloats(v.x * dt, v.y * dt, v.z * dt);
        const g = this.game.terrain.heightAt(p.x, p.z) + 0.06;
        if (p.y < g) {
            p.y = g;
            v.y = Math.abs(v.y) * 0.45 + 0.8;
            v.x *= 0.7;
            v.z *= 0.7;
            this._ls *= 0.75;
        }
        Quaternion.RotationYawPitchRollToRef(this._ls * dt * 0.4, this._ls * dt, 0, _qa);
        this._lq.multiplyToRef(_qa, this._lq);
        const w = ease(this.loose / 0.3);
        Vector3.LerpToRef(mesh.position, p, w, mesh.position);
        Quaternion.SlerpToRef(mesh.rotationQuaternion, this._lq, w, mesh.rotationQuaternion);
    }
}

const _x = new Vector3(), _y = new Vector3(), _z = new Vector3();

/** Ease a direction from `c` to `o` and keep it a unit vector. */
function blend(o, c, k, w) {
    let l = Math.hypot(o[k], o[k + 1], o[k + 2]) || 1;
    const x = c[k] + (o[k] / l - c[k]) * w, y = c[k + 1] + (o[k + 1] / l - c[k + 1]) * w, z = c[k + 2] + (o[k + 2] / l - c[k + 2]) * w;
    l = Math.hypot(x, y, z) || 1;
    o[k] = x / l; o[k + 1] = y / l; o[k + 2] = z / l;
}

if (B_FOOT_R !== BONE_COUNT - 1) throw new Error("signature tricks: the figure's bones changed");
