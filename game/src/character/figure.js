/**
 * The figure: skeleton, bind pose, and the way a rider stands and moves.
 *
 * There is no rig file and no animation data. Everything here is solved each
 * frame from the motion state the controller already produces, in four steps:
 *
 *   read     what the ride is doing: vertical speed and its jolts, carve,
 *            braking, spin and flip rates, how long until the snow. All of it
 *            comes from the position, velocity and angles that a crowd rider,
 *            a friend on the network and a ghost have too, so they move alike.
 *   aim      a target for each of some twenty numbers that make a stance: hip
 *            height and offset, lean, twist, where each hand wants to be.
 *   settle   every number is a damped spring with its own weight. Hips are
 *            quick, the chest follows, hands come last and overshoot.
 *   solve    boots go where the bindings are (stance.js), the pelvis where the
 *            stance has it, and two-bone IK fills in knees and elbows.
 *
 * Bone convention: a bone's local +Y runs from its own joint toward its child,
 * so a hanging arm has +Y pointing at the floor. Geometry is authored in
 * bind-pose world space and skinned by `world * inverseBind`.
 *
 * Allocation: no objects per frame. Everything lives in flat arrays sized at
 * construction.
 */

import { setFrameFromDir, invertRigid, mul, xformPoint } from "../core/mat4.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import { CrashPose } from "./crashPose.js";
import { plantFoot, boardAxes, supportedLift, SKI_HALF } from "./stance.js";

const _tv = new Vector3();

// --------------------------------------------------------------- bone indices
export const B_ROOT = 0;
export const B_SPINE = 1;
export const B_CHEST = 2;
export const B_NECK = 3;
export const B_HEAD = 4;
export const B_HOOD = 5;
export const B_UPPER_L = 6;
export const B_FORE_L = 7;
export const B_HAND_L = 8;
export const B_UPPER_R = 9;
export const B_FORE_R = 10;
export const B_HAND_R = 11;
export const B_THIGH_L = 12;
export const B_SHIN_L = 13;
export const B_FOOT_L = 14;
export const B_THIGH_R = 15;
export const B_SHIN_R = 16;
export const B_FOOT_R = 17;
export const BONE_COUNT = 18;

/**
 * Bind pose, nine floats per bone: joint position, bone direction, front
 * reference. A 1.79 m figure with the pelvis at 0.95 — deliberately a little
 * long in the leg and narrow in the shoulder, because the silhouette is read at
 * fifteen metres through a robe and slightly heroic proportions survive that
 * better than accurate ones.
 */
export const BIND = new Float32Array([
    /* ROOT    */ 0, 0.95, 0, 0, 1, 0, 0, 0, 1,
    /* SPINE   */ 0, 1.06, 0, 0, 1, 0, 0, 0, 1,
    /* CHEST   */ 0, 1.26, 0, 0, 1, 0, 0, 0, 1,
    /* NECK    */ 0, 1.46, 0, 0, 1, 0, 0, 0, 1,
    /* HEAD    */ 0, 1.55, 0, 0, 1, 0, 0, 0, 1,
    /* HOOD    */ 0, 1.55, 0, 0, 1, 0, 0, 0, 1,

    /* UPPER_L */ -0.185, 1.400, 0.000, -0.16, -0.987, 0, 0, 0, 1,
    /* FORE_L  */ -0.230, 1.123, 0.000, -0.05, -0.997, 0.06, 0, 0, 1,
    /* HAND_L  */ -0.243, 0.866, 0.016, -0.02, -0.992, 0.12, 0, 0, 1,
    /* UPPER_R */ 0.185, 1.400, 0.000, 0.16, -0.987, 0, 0, 0, 1,
    /* FORE_R  */ 0.230, 1.123, 0.000, 0.05, -0.997, 0.06, 0, 0, 1,
    /* HAND_R  */ 0.243, 0.866, 0.016, 0.02, -0.992, 0.12, 0, 0, 1,

    /* THIGH_L */ -0.100, 0.900, 0, 0, -1, 0, 0, 0, 1,
    /* SHIN_L  */ -0.100, 0.460, 0, 0, -1, 0, 0, 0, 1,
    /* FOOT_L  */ -0.100, 0.090, 0, 0, 0, 1, 0, 1, 0,
    /* THIGH_R */ 0.100, 0.900, 0, 0, -1, 0, 0, 0, 1,
    /* SHIN_R  */ 0.100, 0.460, 0, 0, -1, 0, 0, 0, 1,
    /* FOOT_R  */ 0.100, 0.090, 0, 0, 0, 1, 0, 1, 0,
]);

/** Segment lengths implied by the bind table, metres. */
const THIGH_LEN = 0.44;
const SHIN_LEN = 0.37;
const UPPER_LEN = 0.28;
const FORE_LEN = 0.26;

const ARM_LEN = UPPER_LEN + FORE_LEN;

/** Hips to snow standing straight; what the stance numbers below are measured against. */
const HIP_HEIGHT = 0.95;

/** Hanging by the hands (`ch.hang01`): the bar's height over the rider's reference point, and half the gap between them. */
export const HANG_HANDS = 1.93;
const HANG_GRIP = 0.24;
/** Where a closed hand has what it holds: this far down the hand from the wrist, and out from it on the palm's side, m. */
const DOWN = 0.088;
const PALM = 0.036;
/** Sine of the furthest a wrist bends to line a fist up with what it holds. */
const WRIST = 0.75;

/** The ride's own gravity (controller.js), for guessing when the snow comes. */
const GRAVITY = 17;
/** Nearest and furthest a hip gets to its ankle: a knee folded to 40 degrees, and one short of locked. */
const LEG_MIN = 0.285, LEG_MAX = 0.795;

// ------------------------------------------------------------- the stance
//
// The numbers a pose is made of. Lengths in meters, angles in radians. Body
// directions: F the way the hips face (a snowboarder's toe side), R the body's
// right, U up out of the snow.

const HH = 0;       // hips over the ankles, along the legs' lean
const FO = 1;       // hips toward F
const AL = 2;       // hips toward the travel direction (skis: toward R)
const LEAN = 3;     // the legs' lean toward F (skis: toward R)
const PP = 4;       // pelvis: pitch, yaw, roll
const PY = 5;
const CP = 6;       // chest: pitch, yaw, roll, off the stance and not off the pelvis
const CY = 7;
const CR = 8;
const KNEE = 9;     // knees apart
const NY = 10;      // head: yaw off the chest, pitch off level
const NP = 11;
const HANDS = 12;   // each hand off the middle of the shoulders: out, up, forward
const N = 18;

/** Spring rate (1/s) and damping of each number. Hips lead, the chest follows, hands are loose. */
const RATE = [15, 12, 10, 14, 12, 9, 10.5, 8.5, 9, 10, 11, 12, 8.5, 9.5, 8.5, 8.5, 9.5, 8.5];
const DAMP = [0.68, 0.75, 0.8, 0.85, 0.8, 0.75, 0.7, 0.62, 0.72, 0.9, 0.8, 0.85, 0.6, 0.55, 0.6, 0.6, 0.55, 0.6];

// ------------------------------------------------------- module-scope scratch
const _knee = new Float32Array(3);
const _elbow = new Float32Array(3);
const _pole = new Float64Array(3);
const _want = new Float64Array(N);
const _rate = new Float64Array(N);
const _out = [0, 0];
/** Frames, nine numbers each: right, up, front. */
const _stance = new Float64Array(9);
const _pelvis = new Float64Array(9);
const _spine = new Float64Array(9);
const _chest = new Float64Array(9);
const _head = new Float64Array(9);
const _girdle = new Float64Array(9);

/**
 * Turn frame `a` by yaw about its up, then pitch about its own right, then
 * roll about its own front, into `o`. Positive yaw turns to the right,
 * positive pitch leans forward, positive roll tips the head to the right.
 */
function turned(o, a, yaw, pitch, roll) {
    let c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < 3; i++) {
        const r = a[i], f = a[6 + i];
        o[i] = r * c - f * s; o[3 + i] = a[3 + i]; o[6 + i] = f * c + r * s;
    }
    c = Math.cos(pitch); s = Math.sin(pitch);
    for (let i = 0; i < 3; i++) {
        const u = o[3 + i], f = o[6 + i];
        o[3 + i] = u * c + f * s; o[6 + i] = f * c - u * s;
    }
    c = Math.cos(roll); s = Math.sin(roll);
    for (let i = 0; i < 3; i++) {
        const r = o[i], u = o[3 + i];
        o[i] = r * c - u * s; o[3 + i] = u * c + r * s;
    }
    return o;
}

/** A frame from an up direction and a front that need not be square to it. */
function squared(o, ux, uy, uz, fx, fy, fz) {
    let l = 1 / (Math.hypot(ux, uy, uz) || 1);
    ux *= l; uy *= l; uz *= l;
    const d = ux * fx + uy * fy + uz * fz;
    fx -= ux * d; fy -= uy * d; fz -= uz * d;
    l = 1 / (Math.hypot(fx, fy, fz) || 1);
    fx *= l; fy *= l; fz *= l;
    o[0] = uy * fz - uz * fy; o[1] = uz * fx - ux * fz; o[2] = ux * fy - uy * fx;
    o[3] = ux; o[4] = uy; o[5] = uz;
    o[6] = fx; o[7] = fy; o[8] = fz;
    return o;
}

/**
 * Two-bone IK. Given a root joint, an end target and a pole direction, writes
 * the middle joint's world position into `out`.
 *
 * The target is pulled inside reach rather than clamped at it: a fully extended
 * leg reads as a stiff peg, and the last centimetre of reach is where all the
 * knee-lock artefacts live.
 */
export function solveTwoBone(rx, ry, rz, tx, ty, tz, px, py, pz, l1, l2, out) {
    let dx = tx - rx, dy = ty - ry, dz = tz - rz;
    let dist = Math.hypot(dx, dy, dz);
    const maxReach = (l1 + l2) * 0.995;
    if (dist < 1e-4) { dx = 0; dy = -1; dz = 0; dist = 1e-4; }
    if (dist > maxReach) dist = maxReach;
    const inv = 1 / Math.hypot(dx, dy, dz);
    dx *= inv; dy *= inv; dz *= inv;

    // Cosine rule: how far along the root→target axis the middle joint projects.
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));

    // Pole, orthogonalised against the axis — this is what decides which way the
    // knee or elbow bends, and it has to be re-derived every frame because the
    // axis swings through it during a stride.
    const d = px * dx + py * dy + pz * dz;
    let ox = px - dx * d, oy = py - dy * d, oz = pz - dz * d;
    let ol = Math.hypot(ox, oy, oz);
    if (ol < 1e-5) { ox = 0; oy = 0; oz = 1; ol = 1; }
    ox /= ol; oy /= ol; oz /= ol;

    out[0] = rx + dx * a + ox * h;
    out[1] = ry + dy * a + oy * h;
    out[2] = rz + dz * a + oz * h;
}

/** Framerate-independent exponential approach. */
function damp(cur, target, rate, dt) {
    return target + (cur - target) * Math.exp(-rate * dt);
}

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

/** 0 at `a`, 1 at `b`, eased; `a` may be the larger. */
function ramp(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
}

/** Left and right, and where each one's hand starts in the stance. */
const SIDES = [-1, 1], ARMS = [HANDS, HANDS + 3];

/** Aim hand `s` (-1 left, 1 right): out, up and forward of the shoulders. */
function setHand(s, out, up, fwd) {
    const o = s < 0 ? HANDS : HANDS + 3;
    _want[o] = out; _want[o + 1] = up; _want[o + 2] = fwd;
}

/** `a` for the leading arm (q = 1), `b` for the trailing one (-1). */
function mix(q, a, b) {
    return b + (a - b) * (0.5 + 0.5 * q);
}

/** Aim number `i` of the stance `k` of the way to `v`. */
function toward(i, v, k) {
    _want[i] += (v - _want[i]) * k;
}

/** Everyone who is not told otherwise, the player among them. */
const PLAIN = { low: 0, loose: 0, open: 0, wide: 0, arms: 0, green: 0, beat: 0 };

/**
 * How one rider stands, out of a seed: each number -1 to 1, but for `green`,
 * 1 for someone on their first day (straight legs, bent waist, arms out wide),
 * and `beat`, where in their own small movements they are.
 */
export function riderStyle(seed, skill = 1) {
    let s = (seed >>> 0) || 1;
    const next = () => {
        s = Math.imul(s ^ (s >>> 15), 2246822519) >>> 0;
        s = Math.imul(s ^ (s >>> 13), 3266489917) >>> 0;
        s = (s ^ (s >>> 16)) >>> 0;
        return s / 2147483648 - 1;
    };
    return { low: next(), loose: next(), open: next(), wide: next(), arms: next(), green: ramp(0.45, 0.15, skill), beat: next() * 20 };
}

export class Figure {
    /**
     * @param {{heightAt(x:number,z:number):number, normalAt(x:number,z:number,out:any):any}} terrain
     */
    constructor(terrain) {
        this.terrain = terrain;
        this.crash = new CrashPose();

        /** World matrix per bone. */
        this.world = new Float32Array(BONE_COUNT * 16);
        /** Bind-pose world matrix per bone. */
        this.bind = new Float32Array(BONE_COUNT * 16);
        /** Inverse of the above. */
        this.invBind = new Float32Array(BONE_COUNT * 16);
        /** `world * invBind`: the matrix geometry is actually skinned by. */
        this.skin = new Float32Array(BONE_COUNT * 16);

        /** World joint positions, three floats per bone. Cloth collision reads these. */
        this.joint = new Float32Array(BONE_COUNT * 3);

        for (let b = 0; b < BONE_COUNT; b++) {
            const o = b * 9;
            setFrameFromDir(
                this.bind, b * 16,
                BIND[o], BIND[o + 1], BIND[o + 2],
                BIND[o + 3], BIND[o + 4], BIND[o + 5],
                BIND[o + 6], BIND[o + 7], BIND[o + 8]
            );
            invertRigid(this.invBind, b * 16, this.bind, b * 16);
        }

        /** How closed each hand is, left and right: 0 open, 1 a fist around something. */
        this.grip = new Float32Array(2);
        /** How far a skier's poles are swept back along the skis, 0..1. */
        this._poleBack = 0;
        this._shaft = new Float64Array(3);
        this.style = PLAIN;

        // The boots never leave the board, so nothing here steps; the contact
        // system asks all the same.
        this.plant = new Float32Array(6);
        this.touchdown = [false, false];

        /** How far the figure has settled into the snow, meters. */
        this.sink = -0.11;

        /** Each foot's ankle, toes and up, from its binding. */
        this._feet = [new Float64Array(9), new Float64Array(9)];
        /** The stance and its speed. */
        this._x = new Float64Array(N);
        this._v = new Float64Array(N);
        /** The body's height against where the board would carry it, and its speed. */
        this._sag = 0;
        this._sagV = 0;
        /** Each hand's hold on the board, 0..1, and the grab it is for. */
        this._hold = new Float64Array(2);
        this._holdV = new Float64Array(2);
        this._grab = 0;

        this._t = 0;
        this._fresh = true;
        this._lead = -1;
        this._px = this._py = this._pz = 0;
        this._vy = 0;
        this._ax = this._az = 0;
        this._air = 0;
        this._fly = false;
        this._time = 9;
        this._soon = 0;
        this._spin = this._flip = 0;
        this._spinV = this._flipV = 0;
        this._pop = 0;
        this._brake = 0;
        this._turnV = 0;
        this._lean = 0;
        this._rail = 0;
        this._down = 0;
        this._jolt = 0;
        /** How level the head keeps, 0..1, and what it takes for up. */
        this._level = 0.75;
        this._up = new Float64Array([0, 1, 0]);
        this._first = true;
        /** Which way each elbow, knee and hand points (see _swivel), and whether that is known yet. */
        this._turns = [0, 1, 2, 3, 4, 5].map(() => new Float64Array(3));
        this._settled = false;
        /** The travel direction in the frame the pose is solved in. */
        this._tx = this._ty = 0;
        this._tz = 1;
        /** Pelvis and chest joints; what each hand has hold of, the way its fingers go, the way its palm faces. */
        this._root = new Float64Array(3);
        this._at = new Float64Array(3);
        this._mark = new Float64Array(6);
        this._give = new Float64Array(3);
        this._way = new Float64Array(6);
        this._palm = new Float64Array(6);
    }

    /** Forget the last pose: this body is someone else now, or somewhere else. */
    reset() {
        this._fresh = true;
    }

    /**
     * Pose the skeleton for this frame.
     * @param {number} dt
     * @param {import("./controller.js").CharacterController} ch
     */
    update(dt, ch) {
        const h = Math.min(dt, 0.1);
        this._t += h;
        // Follow the filtered board track without feeding cosmetic snow
        // depth back into jumps, friction or the rideable terrain.
        const cut = ch.grounded && !ch.rail ? ch.trackSink || 0 : 0;
        this.sink = damp(this.sink, -0.08 + cut, 24, h);

        this._read(h, ch);
        // The player's board and ankle targets use this same lift, including
        // the correction for sidecut, roll and a concave transition.
        if (ch.trackSink !== undefined && ch.grounded && !ch.rail && !ch.bail && !ch.captor) {
            this.sink = -0.06 - supportedLift(this.terrain, ch, -this.sink - 0.06);
        }
        ch.crashLift = 0;
        const fall = ch.bail > 0 && !ch.captor && !ch.pose;
        if (this._fresh || !fall) this.crash.active = false;
        if (fall) this.crash.begin(this, ch, h, this._fresh ? ch.velocity.x : this._lastVX, this._fresh ? ch.velocity.z : this._lastVZ);
        this._lastVX = ch.velocity?.x || 0;
        this._lastVZ = ch.velocity?.z || 0;
        for (let f = 0; f < 2; f++) {
            const q = plantFoot(ch, f, -this.sink - 0.06, this._feet[f]);
            for (let i = 0; i < 3; i++) this.plant[f * 3 + i] = q[i];
        }
        this._aim(ch);
        this._settle(h, ch);
        this._torso(h, ch);
        for (let a = 0; a < 2; a++) this._arm(a, h, ch);
        for (let f = 0; f < 2; f++) this._leg(f, h);

        this._settled = true;

        // A feature's own pose (features/boost: the signature tricks).
        ch.pose?.(this, h);

        // ----------------------------------------------------------- tricks
        // Spins and flips rotate the whole posed rider rigidly about the
        // center of mass; the board gets the same rotation (see Board).
        if (ch.trickActive) {
            const m = ch.trickMatrix, p = ch.trickPivot, w = this.world;
            for (let b = 0; b < BONE_COUNT; b++) {
                const o = b * 16;
                for (let k = 0; k < 12; k += 4) {
                    Vector3.TransformNormalFromFloatsToRef(w[o + k], w[o + k + 1], w[o + k + 2], m, _tv);
                    w[o + k] = _tv.x; w[o + k + 1] = _tv.y; w[o + k + 2] = _tv.z;
                }
                Vector3.TransformNormalFromFloatsToRef(w[o + 12] - p.x, w[o + 13] - p.y, w[o + 14] - p.z, m, _tv);
                w[o + 12] = p.x + _tv.x; w[o + 13] = p.y + _tv.y; w[o + 14] = p.z + _tv.z;
            }
        }

        // The same final pose feeds skin, cloth, carried objects and clips.
        if (this.crash.active) this.crash.step(this, ch, h);

        // ------------------------------------------------------------- skin
        for (let b = 0; b < BONE_COUNT; b++) {
            mul(this.skin, b * 16, this.world, b * 16, this.invBind, b * 16);
            this.joint[b * 3] = this.world[b * 16 + 12];
            this.joint[b * 3 + 1] = this.world[b * 16 + 13];
            this.joint[b * 3 + 2] = this.world[b * 16 + 14];
        }
    }

    // ----------------------------------------------------------------- read

    /** What the ride is doing, from what every kind of rider has. */
    _read(h, ch) {
        const p = ch.position, air = ch.air01 || 0;
        const jump = Math.hypot(p.x - this._px, p.z - this._pz) + Math.abs(p.y - this._py);
        if (this._fresh || jump > 5 + (ch.speed || 0) * 0.2) {
            this._fresh = true;
            this._vy = this._ax = this._az = this._spinV = this._flipV = this._sag = this._sagV = 0;
            this._fly = air > 0.5;
            this.sink = -0.08;
            this._level = 0.75;
            this._up[0] = this._up[2] = 0; this._up[1] = 1;
            this._air = air;
            this._time = 9;
            this._lead = ch.switch ? 1 : -1;
            this._px = p.x; this._py = p.y; this._pz = p.z;
            this._spin = ch.spin || 0; this._flip = ch.flip || 0;
            this._tricks(ch);
        }
        if (h < 1e-3) return;

        // Rising, `air01` means the board is off the snow; falling, that it is back.
        const was = this._fly;
        if (air > this._air + 1e-7) this._fly = true;
        else if (air < this._air - 1e-7) this._fly = false;
        this._air = air;
        this._time = was === this._fly ? this._time + h : 0;
        const fly = this._fly, bail = ch.bail > 0;

        // Vertical: the board's jolts are what the legs take up. In the air
        // rider and board fall together.
        const vy = (p.y - this._py) / h, dv = clamp(vy - this._vy, -24, 24);
        this._vy = vy;
        if (!fly) this._sagV -= 6 * Math.tanh(dv / 6) * (bail ? 0.3 : 0.9);
        else if (!was) this._sagV += (this._pop = Math.max(0, dv)) * 0.16;
        this._pop *= Math.exp(-5 * h);
        const w = fly ? 8 : 7;
        this._sag = spring(this._sag, this._sagV, 0, w, fly ? 0.85 : 0.6, h);
        this._sagV = _out[1];
        if (this._sag < -0.55) { this._sag = -0.55; this._sagV = Math.max(0, this._sagV); }
        this._jolt = fly && was ? 0 : dv;

        // Push and pull along the hill, without the spikes a landing makes.
        const a = ch.acceleration, k = 1 - Math.exp(-9 * h);
        this._ax += (clamp(a.x, -45, 45) - this._ax) * k;
        this._az += (clamp(a.z, -45, 45) - this._az) * k;

        this._tricks(ch, h);

        const sf = Math.sin(ch.facing), cf = Math.cos(ch.facing);
        const pull = -(this._ax * sf + this._az * cf);
        this._brake = damp(this._brake, fly || bail || ch.speed < 1 ? 0 : ramp(4, 10, pull), 7, h);
        const lean = ch.lean || 0;
        this._turnV = damp(this._turnV, (lean - this._lean) / h, 10, h);
        this._lean = lean;

        // Over the snow without being in the air: a rail, a rope, a machine's back.
        const over = p.y - this.terrain.heightAt(p.x, p.z);
        this._rail = damp(this._rail, !fly && !bail && (ch.rail || over > 0.35) ? 1 : 0, 9, h);
        // Seconds until the snow, as falling goes: 1 when it is about to arrive.
        const t = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * GRAVITY * Math.max(0, over)))) / GRAVITY;
        this._soon = fly && !bail && this._time > 0.12 ? ramp(0.34, 0.1, t) : 0;
        // Fallen and not tumbling: sitting or kneeling in the snow, then getting up.
        const still = bail && !fly && Math.abs(this._spinV) + Math.abs(this._flipV) < 3 && ch.speed < 4;
        this._down = damp(this._down, still ? 1 : 0, still ? 5 : 9, h);
        this._px = p.x; this._py = p.y; this._pz = p.z;
    }

    /** Spin and flip rates, and which way the ride goes past the body. */
    _tricks(ch, h = 0) {
        if (h > 0) {
            const ds = (ch.spin || 0) - this._spin, df = (ch.flip || 0) - this._flip, k = 1 - Math.exp(-22 * h);
            // A landing takes whole turns off at once; that is no motion.
            if (Math.abs(ds) < 1.3) this._spinV += (ds / h - this._spinV) * k;
            if (Math.abs(df) < 1.3) this._flipV += (df / h - this._flipV) * k;
            this._spin = ch.spin || 0; this._flip = ch.flip || 0;
        }
        // The travel direction as the body sees it: which shoulder leads. It
        // holds through a spin and is right again as the spin ends.
        const yaw = ch.bodyYaw, sf = Math.sin(ch.facing), cf = Math.cos(ch.facing);
        let x = sf, y = 0, z = cf;
        if (ch.trickActive) {
            const m = ch.trickMatrix.m;
            x = sf * m[0] + cf * m[2]; y = sf * m[4] + cf * m[6]; z = sf * m[8] + cf * m[10];
        }
        this._tx = x; this._ty = y; this._tz = z;
        if (ch.ski) this._lead = 0;
        else if (h === 0) this._lead = ch.switch ? 1 : -1;
        else if (Math.abs(this._spinV) < 5 && !(ch.bail > 0)) {
            const r = x * Math.cos(yaw) - z * Math.sin(yaw);
            if (Math.abs(r) > 0.5) this._lead = damp(this._lead, Math.sign(r), 7, h);
        }
    }

    // ------------------------------------------------------------------ aim

    /** Where every number of the stance wants to be. */
    _aim(ch) {
        const w = _want, st = this.style, fly = this._fly, bail = ch.bail > 0;
        for (let i = 0; i < N; i++) _rate[i] = RATE[i];
        const speed = ch.speed || 0, lead = this._lead, t = this._t + st.beat;
        const idle = 1 - ramp(0.6, 5, speed);
        const ground = fly || bail ? 0 : 1 - this._rail;
        const charge = ch.crouch01 || 0;
        // Toe side is +, whichever way round the rider stands.
        const lean = (ch.lean || 0) * (fly ? 0.3 : 1);
        const L = ch.ski ? lean : lean * (ch.switch ? -1 : 1);
        const toe = Math.max(0, L), heel = Math.max(0, -L), turn = Math.abs(L);
        const tuck = ground * ramp(17, 26, speed) * (1 - Math.min(1, turn * 1.6)) * (1 - this._brake) * (1 - charge);
        const breath = Math.sin(t * 1.5) * 0.012, sway = Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.37 + 1);
        this._poleBack = tuck;

        if (ch.ski) {
            // Hips over the boots, shins on the tongues, hands ahead where they can be seen.
            w[HH] = 0.68 + 0.05 * idle - 0.16 * tuck - 0.05 * turn - 0.08 * this._brake + breath * idle;
            w[FO] = -0.10 - 0.07 * tuck - 0.05 * this._brake;
            w[AL] = -0.05 * L;
            w[LEAN] = 0.46 * L;
            w[PP] = 0.32 + 0.35 * tuck;
            w[PY] = -0.12 * L;
            w[CP] = 0.62 - 0.22 * idle + 0.62 * tuck + 0.12 * turn - 0.2 * this._brake;
            // The chest faces down the hill and stays over the outside ski.
            w[CY] = -0.3 * L;
            w[CR] = 0.1 * L;
            w[KNEE] = 0.1 + 0.08 * st.wide;
            const plantL = Math.max(0, -this._turnV) * 0.035, plantR = Math.max(0, this._turnV) * 0.035;
            for (const s of SIDES) {
                const inside = s * L;
                setHand(s,
                    0.33 + 0.03 * st.arms - 0.2 * tuck - 0.02 * s * sway,
                    -0.27 - 0.05 * idle + 0.12 * tuck + 0.07 * inside + 0.012 * sway * s + (s < 0 ? plantL : plantR) * 0.6,
                    0.33 - 0.06 * idle + 0.1 * tuck + (s < 0 ? plantL : plantR) - 0.05 * Math.max(0, -inside) + 0.03 * s * st.loose);
            }
        } else {
            // Hips back over the heels, chest folded over the thighs, shoulders open to the nose.
            w[HH] = 0.65 + 0.07 * idle - 0.10 * heel - 0.13 * tuck - 0.09 * this._brake + breath * idle;
            w[FO] = -0.13 + 0.05 * idle + 0.15 * toe - 0.05 * heel - 0.04 * tuck - 0.04 * this._brake;
            w[AL] = 0.02 + 0.05 * tuck - 0.13 * this._brake;
            w[LEAN] = (0.48 - 0.04 * toe) * L;
            w[PP] = 0.32 - 0.18 * toe + 0.12 * heel + 0.2 * tuck - 0.1 * idle;
            w[PY] = lead * (0.22 + 0.1 * tuck) + 0.10 * lead * (heel - toe);
            // Toe side the chest stays up over driving knees; heel side it folds over a seat.
            w[CP] = 0.60 - 0.18 * idle - 0.16 * toe + 0.26 * heel + 0.42 * tuck - 0.1 * this._brake;
            w[CY] = lead * (0.50 + 0.1 * st.open + 0.22 * tuck + 0.22 * heel - 0.34 * toe);
            w[CR] = lead * (0.02 - 0.1 * this._brake);
            w[KNEE] = 0.34 + 0.12 * st.wide + 0.1 * heel;
            for (const s of SIDES) {
                const beat = 0.012 * (sway * s + st.loose * Math.sin(t * 2.3 + s));
                setHand(s,
                    mix(s * lead, 0.34, 0.36) + 0.05 * st.arms - 0.08 * tuck - mix(s * lead, 0.05, 0.02) * heel + mix(s * lead, 0, 0.05) * toe,
                    mix(s * lead, -0.41, -0.38) + 0.03 * st.arms + beat + mix(s * lead, -0.04, 0.17) * toe + mix(s * lead, 0.16, 0.04) * heel
                        + 0.09 * this._brake + 0.04 * tuck - 0.05 * idle,
                    mix(s * lead, 0.22, 0.17) + beat + mix(s * lead, 0.07, -0.16) * toe + mix(s * lead, 0.13, 0.19) * heel + mix(s * lead, 0.1, -0.22) * tuck - 0.06 * idle);
            }
        }

        // Loading a jump: down, chest over the knees, arms back; a held turn coils the shoulders against it.
        if (charge > 0.01) {
            const c = charge * (1 - 0.6 * (fly ? 1 : 0));
            w[HH] -= 0.20 * c; w[FO] -= 0.05 * c; w[CP] += 0.24 * c; w[PP] += 0.12 * c;
            w[CY] -= 0.55 * lean * c; w[PY] -= 0.15 * lean * c;
            for (const s of SIDES) {
                const o = s < 0 ? HANDS : HANDS + 3;
                w[o + 1] -= 0.05 * c; w[o + 2] -= mix(s * lead, 0.12, 0.30) * c;
            }
        }
        if (this._rail > 0.01) this._aimRail(ch, this._rail);
        if (ch.press01) this._aimPress(ch, ch.press01);
        if (fly && !bail) this._aimAir(ch);
        if (this._hold[0] + this._hold[1] > 0.001 || ch.grab) this._aimGrab(ch, clamp(ch.grab01 || 0, 0, 1));
        if (bail) this._aimBail(ch);
        const hang = ch.hang01 || 0;
        if (hang > 0.001) this._aimHang(hang);

        w[HH] -= 0.035 * st.low * (1 - idle);
        if (st.green > 0 && ground > 0.5) {
            const g = st.green;
            w[HH] += 0.08 * g; w[FO] -= 0.05 * g; w[CP] += 0.12 * g; w[KNEE] -= 0.12 * g;
            for (const o of ARMS) { w[o] += 0.07 * g; w[o + 1] += 0.15 * g; }
        }
        // Sagging legs send the hips back and fold the chest, as squatting does.
        const sag = soft(this._sag);
        if (sag < 0) { w[FO] += 0.22 * sag; w[CP] -= 1.1 * sag; w[PP] -= 0.5 * sag; }
    }

    /** Low and loose over a rail, arms out, giving way to the side the balance falls to. */
    _aimRail(ch, k) {
        const w = _want, lead = this._lead, b = (ch.railBal || 0) * (ch.switch ? -1 : 1), t = this._t * 3.1 + this.style.beat;
        const wob = b + 0.12 * Math.sin(t) + 0.08 * Math.sin(t * 1.7 + 1);
        w[HH] -= 0.07 * k; w[LEAN] += 0.12 * b * k; w[FO] -= 0.05 * b * k;
        w[CP] += (0.02 - 0.3 * b) * k; w[KNEE] += 0.12 * k;
        // Across the rail the shoulders come square to it, or wind round as far
        // as they go to see where it leads.
        const ahead = this._tx * Math.sin(ch.bodyYaw) + this._tz * Math.cos(ch.bodyYaw);
        w[CY] += lead * k * (ahead < 0 ? -0.5 * ahead : -0.42 * ahead);
        w[PY] += lead * k * (ahead < 0 ? -0.22 * ahead : -0.2 * ahead);
        for (const s of SIDES) {
            const o = s < 0 ? HANDS : HANDS + 3, front = s * lead;
            w[o] += 0.13 * k; w[o + 1] += (0.2 - 0.05 * front + 0.16 * wob * front) * k; w[o + 2] += (-0.02 - 0.14 * wob) * k;
        }
    }

    /** On one end: hips over that foot, that knee loaded, the far leg reaching, arms spread to hold it. */
    _aimPress(ch, p) {
        const w = _want, k = Math.min(1, Math.abs(p)), lead = this._lead;
        const b = (ch.balance || 0) * (ch.switch ? -1 : 1), end = p > 0 ? 1 : -1;
        w[AL] += 0.2 * p; w[HH] -= 0.03 * k; w[LEAN] += 0.1 * b * k;
        w[CR] -= lead * 0.18 * p; w[CP] += (-0.12 - 0.25 * b) * k;
        for (const s of SIDES) {
            const o = s < 0 ? HANDS : HANDS + 3, over = s * lead * end;
            w[o] += 0.05 * k; w[o + 1] += (0.12 - 0.12 * over + 0.1 * b * over) * k; w[o + 2] -= 0.05 * k;
        }
    }

    /** Off the lip long, then small, then reaching for the snow. */
    _aimAir(ch) {
        const w = _want, lead = this._lead, T = this._time, up = ramp(0.02, 0.24, T);
        const spin = clamp(this._spinV / 12, -1, 1), flip = clamp(this._flipV / 9, -1, 1), turning = Math.min(1, Math.abs(spin) + Math.abs(flip));
        const soon = this._soon * (1 - 0.8 * Math.abs(flip)), high = (1 - up) * Math.min(1, this._pop / 5 + 0.3), ball = Math.abs(flip);
        // Knees come up under a quiet head; a flip folds the rider small.
        const small = up * (1 - soon);
        w[HH] = 0.62 + 0.16 * high - 0.13 * small - 0.12 * ball * (1 - soon) + 0.07 * soon;
        w[FO] = -0.10 + 0.04 * high - 0.03 * small;
        w[AL] = 0.02 * lead;
        w[LEAN] *= 0.4;
        w[PP] = 0.25 + 0.15 * small + 0.25 * ball;
        w[CP] = 0.42 - 0.22 * high + 0.2 * small + 0.1 * soon + 0.4 * ball - 0.3 * Math.max(0, flip) * (1 - ramp(0.1, 0.35, T));
        // Shoulders pull the spin along and the hips follow; when it stops they swing past.
        w[CY] = (ch.ski ? 0 : lead * 0.42) + 0.55 * spin;
        w[PY] = (ch.ski ? 0 : lead * 0.12) + 0.12 * spin;
        w[CR] = 0.12 * spin;
        w[KNEE] += 0.12 * small;
        // A long air is balanced all the way down: arms and knees never hold still.
        const t = this._t * 3 + this.style.beat, float = ramp(0.35, 0.9, T) * (1 - turning), loose = (0.03 + 0.04 * float) * Math.sin(t);
        w[HH] += 0.025 * float * Math.sin(t * 0.61 + 2); w[CY] += 0.09 * float * Math.sin(t * 0.47); w[AL] += 0.03 * float * Math.sin(t * 0.53 + 1);
        for (const s of SIDES) {
            const o = s < 0 ? HANDS : HANDS + 3, front = 0.5 + 0.5 * s * lead, into = Math.max(0, -s * spin);
            // Thrown up by the pop, easing down, spread again for the landing; drawn in to turn.
            w[o] = 0.40 + 0.03 * front + 0.05 * soon - 0.16 * turning * (1 - soon);
            w[o + 1] = -0.24 + 0.22 * high + 0.05 * (1 - front) + 0.07 * soon + 0.1 * Math.abs(spin) - 0.08 * ball + loose * s;
            w[o + 2] = 0.16 + 0.08 * front + 0.08 * soon + 0.14 * into - 0.05 * high + 0.1 * ball + 0.05 * float * Math.cos(t * 0.9 + s);
        }
        if (ch.ski) for (const o of ARMS) { w[o] -= 0.06; w[o + 2] += 0.08; }
    }

    /** What the rest of the body does for the hand to reach the board, and the other arm's style. */
    _aimGrab(ch, k) {
        const g = GRAB_POSE[this._grab];
        if (!g || k <= 0) return;
        const w = _want, q = ch.switch ? 1 : -1, e = Math.min(1, k * 1.15), tw = (ch.tweak01 || 0) * e;
        toward(HH, g.hh - 0.03 * tw, e); toward(FO, g.fo * (1 + 0.25 * tw), e); toward(AL, (ch.ski ? 0 : 1) * g.al * (1 + 0.4 * tw), e); toward(LEAN, 0, e);
        toward(PP, g.cp * 0.5, e); toward(PY, q * g.cy * 0.4, e);
        toward(CP, g.cp, e); toward(CY, q * (g.cy + 0.15 * tw) + 0.2 * clamp(this._spinV / 12, -1, 1), e); toward(CR, q * (g.cr + 0.16 * tw * Math.sign(g.cr || 1)), e);
        toward(KNEE, 0.5, e);
        for (let i = 0; i < HANDS; i++) _rate[i] += 5 * e;
        // Hips and shoulders go first, so the legs fold under them and not around the ankles.
        _rate[FO] += 9 * e; _rate[CY] += 6 * e; _rate[HH] -= 6 * e;
        // The free arm, up and out behind it all.
        const free = g.hand === "both" ? -1 : (g.hand === "front") === (q < 0) ? 1 : 0;
        if (free >= 0) {
            const o = HANDS + free * 3;
            toward(o, g.free[0] + 0.03 * tw, e); toward(o + 1, g.free[1] + 0.05 * tw, e); toward(o + 2, g.free[2], e);
        }
    }

    /** Tumbling, limbs go where they are thrown; then sitting up or kneeling, then a push off the snow. */
    _aimBail(ch) {
        // Brace against the actual turn. CrashPose supplies the secondary
        // motion after the board and both bindings have been transformed.
        const w = _want, turn = Math.tanh(this._spinV / 5), fold = Math.tanh(this._flipV / 6);
        w[HH] = 0.57 - 0.08 * Math.abs(fold); w[FO] = 0.02 - 0.07 * fold; w[AL] = 0.06 * turn; w[LEAN] = 0;
        w[PP] = 0.2; w[PY] = 0; w[CP] = 0.44 - 0.24 * fold; w[CY] = -0.32 * turn; w[CR] = 0.15 * fold;
        w[KNEE] = 0.35;
        for (const s of SIDES) {
            const o = s < 0 ? HANDS : HANDS + 3;
            w[o] = 0.31 + 0.07 * s * turn;
            w[o + 1] = -0.13 + 0.19 * s * fold;
            w[o + 2] = 0.26 - 0.10 * turn * s;
        }
        const d = this._down;
        if (d < 0.01) return;
        // Which way is up, to a body lying on its side: the chest comes toward it.
        let f = 0, u = 1;
        if (ch.trickActive) {
            const m = ch.trickMatrix.m, y = ch.bodyYaw;
            f = m[1] * Math.sin(y) + m[9] * Math.cos(y); u = m[5];
        }
        const lie = Math.atan2(f, u), sit = Math.max(0, Math.sin(lie)), kneel = Math.max(0, -Math.sin(lie)), rise = ramp(0.9, 0.3, ch.bail) * (1 - sit) * (1 - kneel);
        toward(HH, 0.50 + 0.12 * sit - 0.02 * kneel + 0.1 * rise, d); toward(FO, -0.12 + 0.05 * sit + 0.24 * kneel, d);
        toward(PP, 0.4 + 0.5 * sit - 0.5 * kneel, d); toward(CP, 0.85 + 0.45 * sit - 1.25 * kneel - 0.2 * rise, d);
        toward(NP, 0.2, d);
        for (const s of SIDES) {
            const o = s < 0 ? HANDS : HANDS + 3;
            // Sitting, one hand on a knee and one behind in the snow; getting up, both on the knees.
            const prop = s * (this.style.loose < 0 ? -1 : 1) > 0 ? sit : 0;
            toward(o, 0.30 + 0.12 * prop + 0.06 * kneel, d); toward(o + 1, -0.38 - 0.02 * prop + 0.04 * kneel, d); toward(o + 2, 0.26 - 0.42 * prop - 0.02 * sit + 0.08 * kneel, d);
        }
    }

    /** Hung by the hands: long, legs a beat behind the swing. */
    _aimHang(k) {
        const w = _want, r = clamp(this._flipV, -3.5, 3.5);
        toward(HH, 0.66 - 0.03 * Math.abs(r), k); toward(FO, -0.03, k); toward(AL, 0.035 * r, k); toward(LEAN, 0, k);
        toward(PP, 0.12, k); toward(PY, 0, k); toward(CP, 0.02, k); toward(CY, 0, k); toward(CR, 0.04 * r, k); toward(KNEE, 0.3, k);
    }

    // --------------------------------------------------------------- settle

    _settle(h, ch) {
        const x = this._x, v = this._v, w = _want;
        if (this._fresh) {
            for (let i = 0; i < N; i++) { x[i] = w[i]; v[i] = 0; }
            this._fresh = false;
            this._first = true;
            this._settled = false;
            this._sag = this._sagV = 0;
            for (let a = 0; a < 2; a++) { this._hold[a] = 0; }
            return;
        }
        if (h < 1e-4) return;
        // Hands have weight: they drop on through a landing, float off a lip,
        // and trail when the body is pushed.
        const loose = 1 + 0.35 * this.style.loose, j = (this._jolt || 0) * (ch.ski ? 0.12 : 0.17) * loose;
        v[HANDS + 1] -= j * 0.9; v[HANDS + 4] -= j * 1.1;
        // The legs catch the board first; the jacket and chest carry on down,
        // while the neck counters the fold to keep the next landing in sight.
        // A velocity impulse (not a frame-dependent target) lets the existing
        // exact springs recover with a small, delayed overshoot.
        const held = Math.max(this._hold[0], this._hold[1], ch.hang01 || 0);
        const absorb = (1 - held) * (ch.bail > 0 ? 0.2 : 1);
        v[CP] += j * 0.52 * absorb;
        v[PP] += j * 0.12 * absorb;
        v[NP] -= j * 0.14 * absorb;
        this._jolt = 0;
        const b = ch.bodyYaw, push = h * 0.05 * loose, r = this._ax * Math.cos(b) - this._az * Math.sin(b), f = this._ax * Math.sin(b) + this._az * Math.cos(b);
        v[HANDS] += r * push; v[HANDS + 3] -= r * push; v[HANDS + 2] -= f * push; v[HANDS + 5] -= f * push;
        for (let i = 0; i < NY; i++) { x[i] = spring(x[i], v[i], w[i], _rate[i], DAMP[i], h); v[i] = _out[1]; }
        for (let i = HANDS; i < N; i++) { x[i] = spring(x[i], v[i], w[i], _rate[i] * (1 - 0.12 * this.style.loose), DAMP[i], h); v[i] = _out[1]; }
    }

    // ---------------------------------------------------------------- torso

    _torso(h, ch) {
        const x = this._x, S = _stance, P = _pelvis, C = _chest, feet = this._feet;
        // ---- the stance frame: up between the sky and out of the snow -----
        // Down the hill the rider stands square to the slope, which is what
        // keeps the weight on both feet; across it, nearer upright.
        const n = ch.boardNormal, sf = Math.sin(ch.facing), cf = Math.cos(ch.facing);
        const along = n.x * sf + n.z * cf, side = n.x * cf - n.z * sf, hang = ch.hang01 || 0;
        const ka = (0.15 + 0.5 * ramp(0.5, 5, ch.speed || 0)) * (1 - hang), ks = 0.2 * (1 - hang);
        let ux = sf * along * ka + cf * side * ks, uy = Math.max(0.3, n.y), uz = cf * along * ka - sf * side * ks;
        // A board tipped on one end, or not yet back flat after a landing,
        // turns the rider with it: stand back up out of that.
        if (!this._fly && !(ch.bail > 0) && ch.trickActive && !ch.rail && Math.abs(this._flip) < 0.8 && !(Math.abs(ch.pipeRide?.tilt || 0) > 0.02)) {
            const m = ch.trickMatrix.m, vx = m[1], vz = m[9], tip = vx * sf + vz * cf;
            ux += sf * tip * 0.85; uz += cf * tip * 0.85;
        }
        // Switch, the hips are a little past square to the board; the same both ways reads better.
        const yaw = ch.bodyYaw + (ch.ski || !ch.switch ? 0 : 0.25 * (1 - hang));
        squared(S, ux, uy, uz, Math.sin(yaw), 0, Math.cos(yaw));

        // ---- pelvis -------------------------------------------------------
        const sag = soft(this._sag), low = Math.max(0.3, x[HH] + sag), lean = x[LEAN];
        const lead = ch.ski ? 1 : this._lead || -1;
        const cl = Math.cos(lean) * low, sl = Math.sin(lean) * low;
        const f = x[FO] + (ch.ski ? 0 : sl), r = lead * x[AL] + (ch.ski ? sl : 0);
        turned(P, S, x[PY], x[PP] + (ch.ski ? 0 : 0.35 * lean), ch.ski ? 0.6 * lean : 0);
        const root = this._root;
        for (let i = 0; i < 3; i++) root[i] = (feet[0][i] + feet[1][i]) * 0.5 + S[3 + i] * cl + S[6 + i] * f + S[i] * r;

        if (this.crash.active) {
            const mx = (feet[0][0] + feet[1][0]) * 0.5, my = (feet[0][1] + feet[1][1]) * 0.5, mz = (feet[0][2] + feet[1][2]) * 0.5;
            const pos = this.crash.drift(this, ch, h, 0, S, root[0] - mx, root[1] - my, root[2] - mz);
            root[0] = mx + pos[0]; root[1] = my + pos[1]; root[2] = mz + pos[2];
        }

        // ---- chest --------------------------------------------------------
        // A swing turns the shoulders with it (see swingTwist).
        const ak = clamp(ch.atk01 || 0, 0, 1), tw = swingTwist(ch);
        // A throw draws the right shoulder back, then follows the ball.
        const cy = x[CY] * (1 - (ch.atkKind === 1 ? ak : 0)) + tw + (ch.atkKind === 3 ? ak * (0.35 - 0.7 * ramp(0.2, 0.55, ch.atkPhase || 0)) : 0);
        turned(C, S, cy, x[CP] + (ch.ski ? 0 : 0.3 * lean), x[CR] + (ch.ski ? 0.35 * lean : 0));
        this._fit(ch, h);

        this._bone(B_ROOT, root[0], root[1], root[2], P);
        for (let i = 0; i < 9; i++) _spine[i] = P[i] * 0.45 + C[i] * 0.55;
        squared(_spine, _spine[3], _spine[4], _spine[5], _spine[6], _spine[7], _spine[8]);
        const c = this._at;
        this._bone(B_SPINE, root[0] + P[3] * 0.11, root[1] + P[4] * 0.11, root[2] + P[5] * 0.11, _spine);
        this._bone(B_CHEST, c[0], c[1], c[2], C);

        // ---- head ---------------------------------------------------------
        // Down the line, or at what is coming; turned as far as a neck goes,
        // and in a spin over the shoulder that will see it first.
        let vx = 0, vy = 1, vz = 0;
        if (ch.trickActive && !this._fly) { const m = ch.trickMatrix.m; vx = m[1]; vy = m[5]; vz = m[9]; }
        if (this._fly || vy < 0.3) { vx = S[3]; vy = S[4]; vz = S[5]; }
        const U = this._up;
        U[0] = damp(U[0], vx, 12, h); U[1] = damp(U[1], vy, 12, h); U[2] = damp(U[2], vz, 12, h);
        vx = U[0]; vy = U[1]; vz = U[2];
        const tight = this._level = damp(this._level, ch.bail > 0 ? 0.35 * this._down : this._fly ? 0.35 : 0.75, 10, h);
        squared(_girdle, C[3] + (vx - C[3]) * tight, C[4] + (vy - C[4]) * tight, C[5] + (vz - C[5]) * tight, C[6], C[7], C[8]);
        const G = _girdle, lx = this._tx, ly = this._ty - 0.14 - 0.2 * (this._fly ? 1 : 0), lz = this._tz;
        const lr = lx * G[0] + ly * G[1] + lz * G[2], lu = lx * G[3] + ly * G[4] + lz * G[5], lf = lx * G[6] + ly * G[7] + lz * G[8];
        let ny = Math.atan2(lr, lf), np = -Math.atan2(lu, Math.hypot(lr, lf));
        const sp = this._spinV;
        if (Math.abs(sp) > 3 && Math.abs(ny) > 1.2) ny = Math.sign(sp) * 1.2;
        // Straight behind is either shoulder: stay with the one it was on.
        if (Math.abs(ny) > 2.3 && ny * x[NY] < 0) ny = -ny;
        ny = clamp(ny + 0.25 * (ch.lean || 0), -1.25, 1.25) * (1 - 0.8 * this._down);
        np = clamp(np, -0.55, 0.6);
        if (hang > 0) np += (0.1 - np) * hang;
        if (ak > 0 && ch.atkKind === 1) ny = clamp(ny - tw * 0.3 * ak, -1.3, 1.3);
        if (this._first) { x[NY] = ny; x[NP] = np; this._first = false; }
        this._nod(NY, ny, h); this._nod(NP, np, h);
        turned(_head, G, x[NY], x[NP], 0);
        const H = _head, bx = C[3] + H[3] * 0.6, by = C[4] + H[4] * 0.6, bz = C[5] + H[5] * 0.6, bl = 0.09 / (Math.hypot(bx, by, bz) || 1);
        const nx = c[0] + C[3] * 0.2, nyy = c[1] + C[4] * 0.2, nz = c[2] + C[5] * 0.2;
        this._setBone(B_NECK, nx, nyy, nz, bx, by, bz, C[6] + H[6], C[7] + H[7], C[8] + H[8]);
        const hx = nx + bx * bl, hy = nyy + by * bl, hz = nz + bz * bl;
        this._bone(B_HEAD, hx, hy, hz, H);
        // The hood rides between the head and the shoulders it is sewn to.
        this._setBone(B_HOOD, hx, hy, hz, H[3] + C[3] * 0.35, H[4] + C[4] * 0.35, H[5] + C[5] * 0.35, H[6] + C[6] * 0.35, H[7] + C[7] * 0.35, H[8] + C[8] * 0.35);
    }

    _nod(i, to, h) {
        if (h < 1e-4) return;
        this._x[i] = spring(this._x[i], this._v[i], to, RATE[i], DAMP[i], h);
        this._v[i] = _out[1];
    }

    /** Where the chest joint is, from the pelvis. */
    _seat() {
        const P = _pelvis, C = _chest, root = this._root, c = this._at;
        for (let i = 0; i < 3; i++) c[i] = root[i] + P[3 + i] * 0.2 + C[3 + i] * 0.11;
    }

    /**
     * Keep the hips where both legs can stand under them, and bring the
     * shoulders to whatever a hand has hold of: the board in a grab, the bar
     * of a chairlift.
     */
    _fit(ch, h) {
        const C = _chest, root = this._root, hang = ch.hang01 || 0, give = this._give;
        this._holds(ch, h);
        const x0 = root[0], y0 = root[1], z0 = root[2];
        for (let n = 0; n < 4 && this._hold[0] + this._hold[1] + hang > 0.01; n++) {
            for (let a = 0; a < 2; a++) {
                this._seat();
                const k = Math.max(this._hold[a], hang);
                if (k < 0.01) continue;
                const s = a ? 1 : -1, t = this._mark, o = a * 3;
                let dx = t[o] - this._at[0] - C[0] * s * 0.185 - C[3] * 0.14, dy = t[o + 1] - this._at[1] - C[1] * s * 0.185 - C[4] * 0.14, dz = t[o + 2] - this._at[2] - C[2] * s * 0.185 - C[5] * 0.14;
                const d = Math.hypot(dx, dy, dz), far = (d - ARM_LEN * 0.955) * k;
                if (far > 0) { dx *= far / d; dy *= far / d; dz *= far / d; root[0] += dx; root[1] += dy; root[2] += dz; }
            }
            this._stand();
        }
        // The body gets there in its own time: the hand waits for the shoulder.
        const k = this._settled ? 1 - Math.exp(-20 * h) : 1;
        give[0] += (root[0] - x0 - give[0]) * k; give[1] += (root[1] - y0 - give[1]) * k; give[2] += (root[2] - z0 - give[2]) * k;
        root[0] = x0 + give[0]; root[1] = y0 + give[1]; root[2] = z0 + give[2];
        this._stand();
        this._seat();
    }

    /** The hips within reach of both ankles. */
    _stand() {
        const P = _pelvis, root = this._root;
        for (let n = 0; n < 3; n++) {
            for (let f = 0; f < 2; f++) {
                const s = f ? 0.1 : -0.1, q = this._feet[f];
                const dx = root[0] + P[0] * s - P[3] * 0.05 - q[0], dy = root[1] + P[1] * s - P[4] * 0.05 - q[1], dz = root[2] + P[2] * s - P[5] * 0.05 - q[2];
                const d = Math.hypot(dx, dy, dz) || 1, e = d > LEG_MAX ? LEG_MAX - d : d < LEG_MIN ? LEG_MIN - d : 0;
                if (e) { root[0] += dx / d * e; root[1] += dy / d * e; root[2] += dz / d * e; }
            }
        }
    }

    // ----------------------------------------------------------------- arms

    /** Where a hand that has hold of something has it: wrist and the way the fingers go, world. */
    _holds(ch, h) {
        const g = ch.grab | 0, hang = ch.hang01 || 0, S = _stance, mark = this._mark, way = this._way;
        if (g && GRAB_POSE[g]) this._grab = g;
        const pose = GRAB_POSE[this._grab], k = clamp(ch.grab01 || 0, 0, 1);
        const A = boardAxes(ch), p = ch.position, n = ch.boardNormal, lift = -this.sink - 0.06, q = ch.switch ? -1 : 1;
        for (let a = 0; a < 2; a++) {
            const o = a * 3, front = a === (ch.switch ? 1 : 0);
            const mine = pose && k > 0.001 && (pose.hand === "both" || (pose.hand === "front") === front);
            // A hand sets off gently and arrives gently, whatever the button does.
            this._hold[a] = mine ? clamp(spring(this._hold[a], this._holdV[a], ch.grab ? 1 : 0, 18, 0.92, h), 0, 1) : 0;
            this._holdV[a] = mine ? _out[1] : 0;
            if (mine) {
                // Board frame: x across, y up, z to the nose. Out from the edge there, and the board's half width.
                const both = pose.hand === "both", z = pose.along - (both && !front ? 0.03 : 0), end = Math.abs(z) > 0.66;
                const half = (ch.ski ? SKI_HALF + 0.05 : 0.127 + 0.024 * Math.min(1, (z / 0.6) ** 2));
                // Around the tip the edge faces the nose or the tail.
                const turn = end ? (both ? (front ? -0.55 : 0.55) : 0.25 * Math.sign(pose.side || 1)) : 0;
                const ex = end ? Math.sin(turn) * q : Math.sign(pose.side) * q, ez = end ? Math.cos(turn) * Math.sign(z) : 0;
                const px = end ? ex * 0.15 : ex * half, pz = end ? Math.sign(z) * (0.63 + 0.15 * Math.cos(turn)) : z, py = end ? 0.055 : 0.012;
                // The fingers go down past the edge and in under it.
                const down = 0.94, inn = 0.34, rise = DOWN * down - PALM * inn, out = DOWN * inn + PALM * down;
                for (let i = 0; i < 3; i++) {
                    const e = A[i] * ex + A[6 + i] * ez, u = A[3 + i], b = (i === 0 ? p.x + n.x * lift : i === 1 ? p.y + n.y * lift : p.z + n.z * lift);
                    mark[o + i] = b + A[i] * px + u * (py + rise) + A[6 + i] * pz + e * out;
                    way[o + i] = -u * down - e * inn;
                    this._palm[o + i] = -e;
                }
            } else if (hang > 0.001) {
                const s = a ? 1 : -1;
                mark[o] = p.x + S[0] * s * HANG_GRIP - S[6] * PALM; mark[o + 1] = p.y + HANG_HANDS - DOWN; mark[o + 2] = p.z + S[2] * s * HANG_GRIP - S[8] * PALM;
                way[o] = 0; way[o + 1] = 1; way[o + 2] = 0;
                this._palm[o] = S[6]; this._palm[o + 1] = 0; this._palm[o + 2] = S[8];
            }
        }
    }

    _arm(a, h, ch) {
        const x = this._x, C = _chest, S = _stance, c = this._at, s = a ? 1 : -1, o = HANDS + a * 3;
        const upperB = a ? B_UPPER_R : B_UPPER_L, foreB = a ? B_FORE_R : B_FORE_L, handB = a ? B_HAND_R : B_HAND_L;
        const sx = c[0] + C[0] * s * 0.185 + C[3] * 0.14, sy = c[1] + C[1] * s * 0.185 + C[4] * 0.14, sz = c[2] + C[2] * s * 0.185 + C[5] * 0.14;

        // The shoulders' own heading, but only half their fold and tilt: hands
        // hang and balance against the hill more than against the ribs.
        const G = squared(_girdle, S[3] + C[3], S[4] + C[4], S[5] + C[5], C[6], C[7], C[8]);
        const mx = c[0] + C[3] * 0.14, my = c[1] + C[4] * 0.14, mz = c[2] + C[5] * 0.14;
        let tx = mx + G[0] * s * x[o] + G[3] * x[o + 1] + G[6] * x[o + 2] - sx;
        let ty = my + G[1] * s * x[o] + G[4] * x[o + 1] + G[7] * x[o + 2] - sy;
        let tz = mz + G[2] * s * x[o] + G[5] * x[o + 1] + G[8] * x[o + 2] - sz;
        if (this.crash.active) {
            const pos = this.crash.drift(this, ch, h, s, G, tx, ty, tz);
            tx = pos[0]; ty = pos[1]; tz = pos[2];
        }
        // Between folded up and nearly straight, an arm stays an arm.
        let d = Math.hypot(tx, ty, tz) || 1;
        const reach = ARM_LEN * (this.crash.active ? 0.98 : 0.93), near = 0.2, k0 = d > reach ? reach / d : d < near ? near / d : 1;
        tx = sx + tx * k0; ty = sy + ty * k0; tz = sz + tz * k0;

        let grip = ch.ski ? 1 : 0.3, limp = 1;
        if (a === 1 && ch.weapon > 0) grip = 1;

        // ---- attack: a swing, a two-handed shove or a throw (combat/combat.js)
        // A swing is a flat sweep at chest height: the hand winds up back and
        // out on the swing's side, then sweeps across in front through the
        // target (see swingPath). A weapon stays in the right hand, so a swing
        // to the left side is a backhand; a fist hooks with the arm on the
        // wind-up's side. A shove uses both hands, a snowball the right, overhand.
        const ak = clamp(ch.atk01 || 0, 0, 1);
        if (ak > 0.001) {
            const kind = ch.atkKind | 0, dx = ch.atkDirX || 0, dz = ch.atkDirZ || 0;
            if (kind === 1) {
                if (a === swingArm(ch)) {
                    swingPath(ch, _sw);
                    // Around the chest at shoulder height, kept inside this arm's reach.
                    let hx = c[0] + C[3] * 0.14 + _sw[0] - sx, hy = c[1] + C[4] * 0.14 + _sw[1] - sy, hz = c[2] + C[5] * 0.14 + _sw[2] - sz;
                    const hl = Math.hypot(hx, hy, hz);
                    if (hl > SWING_REACH) { const k = SWING_REACH / hl; hx *= k; hy *= k; hz *= k; }
                    tx += (sx + hx - tx) * ak; ty += (sy + hy - ty) * ak; tz += (sz + hz - tz) * ak;
                    grip = Math.max(grip, ak); limp = 1 - ak;
                }
            } else if (kind === 2 || a === 1) {
                // Wind-up (w) and strike (s) offsets: along the aim, up, and out to this side.
                let wa, wu, wo, sa, su, so;
                if (kind === 3) { wa = -0.22; wu = 0.36; wo = 0.1; sa = 0.44; su = 0.2; so = 0.02; }
                else { wa = 0.1; wu = 0.04; wo = 0.1; sa = 0.48; su = 0.02; so = 0.08; }
                const ph = ch.atkPhase || 0, e = ramp(0.22, 0.47, ph);
                const al = wa + (sa - wa) * e, up = wu + (su - wu) * e, ou = (wo + (so - wo) * e) * s;
                tx += (sx + dx * al + C[0] * ou - tx) * ak; ty += (sy + up + C[1] * ou - ty) * ak; tz += (sz + dz * al + C[2] * ou - tz) * ak;
                grip += ((kind === 3 && ph < 0.34 ? 1 : 0) - grip) * ak; limp = 1 - ak;
            }
        }

        // ---- holding on: the board's edge, or the bar overhead ------------
        const hold = Math.max(this._hold[a], ch.hang01 || 0);
        if (hold > 0.001) {
            const m = this._mark, q = a * 3;
            // By way of outside the knee, so the hand never goes through it.
            const arc = Math.sin(Math.PI * hold) * 0.12 * (ch.hang01 ? 0 : 1);
            tx += (m[q] - tx) * hold - this._palm[q] * arc; ty += (m[q + 1] - ty) * hold - this._palm[q + 1] * arc; tz += (m[q + 2] - tz) * hold - this._palm[q + 2] * arc;
            grip += (1 - grip) * ramp(0.7, 1, hold);
        }
        if (ch.bail > 0) grip = ch.ski ? 0.7 : 0.15;
        this.grip[a] = damp(this.grip[a], grip, 18, h);

        // Elbows hang, a little back and out; from a rope, or reaching down for
        // the board, they point out.
        const swung = 1 - limp, back = 0.9 * (1 - hold) * (1 - 0.7 * swung), wide = 0.3 + 0.7 * hold, sunk = 0.35 - 0.15 * hold + 0.7 * swung;
        const ex = -G[6] * back + G[0] * s * wide - S[3] * sunk;
        const ey = -G[7] * back + G[1] * s * wide - S[4] * sunk;
        const ez = -G[8] * back + G[2] * s * wide - S[5] * sunk;
        const L = this._swivel(a, C, tx - sx, ty - sy, tz - sz, ex, ey, ez, h);
        solveTwoBone(sx, sy, sz, tx, ty, tz, L[0], L[1], L[2], UPPER_LEN, FORE_LEN, _elbow);
        // What the reach left short, the hand is short too: it stays on the wrist.
        let fx = tx - _elbow[0], fy = ty - _elbow[1], fz = tz - _elbow[2];
        d = Math.hypot(fx, fy, fz) || 1;
        fx /= d; fy /= d; fz /= d;
        tx = _elbow[0] + fx * FORE_LEN; ty = _elbow[1] + fy * FORE_LEN; tz = _elbow[2] + fz * FORE_LEN;

        this._hinged(upperB, foreB, sx, sy, sz, _elbow, tx, ty, tz, -L[0], -L[1], -L[2]);
        // Thumbs on the side the elbow folds to, and in, as hands carry themselves.
        const W = this.world, q0 = foreB * 16 + 8, rx = W[q0] - G[0] * s * 0.3, ry = W[q0 + 1] - G[1] * s * 0.3, rz = W[q0 + 2] - G[2] * s * 0.3;
        // A loose hand droops off the wrist; one that has hold turns its palm to it.
        let wx = fx - G[3] * 0.28 * limp, wy = fy - G[4] * 0.28 * limp, wz = fz - G[5] * 0.28 * limp;
        let zx = rx, zy = ry, zz = rz;
        if (ch.ski || (a === 1 && ch.weapon > 0)) {
            // What a fist holds runs out of it on the thumb's side, so the wrist
            // turns the thumb along the pole or the weapon, as far as a wrist goes.
            const u = this._along(a, ch, tx, ty, tz, G, swung), k = fx * u[0] + fy * u[1] + fz * u[2];
            const m = clamp(k, -WRIST, WRIST), r = Math.sqrt((1 - m * m) / Math.max(1e-6, 1 - k * k));
            zx = (u[0] - fx * k) * r + fx * m; zy = (u[1] - fy * k) * r + fy * m; zz = (u[2] - fz * k) * r + fz * m;
            wx = fx - zx * m; wy = fy - zy * m; wz = fz - zz * m;
        }
        if (hold > 0.001) {
            const q = a * 3, v = this._way, m = this._palm;
            wx += (v[q] - wx) * hold; wy += (v[q + 1] - wy) * hold; wz += (v[q + 2] - wz) * hold;
            // Thumb side: square to the fingers and the palm.
            const ux = (m[q + 1] * v[q + 2] - m[q + 2] * v[q + 1]) * s, uy = (m[q + 2] * v[q] - m[q] * v[q + 2]) * s, uz = (m[q] * v[q + 1] - m[q + 1] * v[q]) * s;
            zx += (ux - zx) * hold; zy += (uy - zy) * hold; zz += (uz - zz) * hold;
        }
        const Z = this._swivel(4 + a, C, wx, wy, wz, zx, zy, zz, h);
        this._setBone(handB, tx, ty, tz, wx, wy, wz, Z[0], Z[1], Z[2]);
    }

    /**
     * Which way a pole or a weapon in hand `a` should run, unit length, up its
     * shaft: poles down and back beside the skis, baskets out of the snow and
     * nearly flat in a tuck; a weapon carried forward and up, and through a
     * swing (`swung`) out from the chest.
     */
    _along(a, ch, x, y, z, G, swung) {
        const u = this._shaft, c = this._at, S = _stance;
        if (a === 1 && ch.weapon > 0) {
            const ox = x - c[0], oz = z - c[2], l = Math.hypot(ox, oz) || 1;
            for (let i = 0; i < 3; i++) u[i] = (G[6 + i] * 0.75 + S[3 + i] * 0.75 + G[i] * 0.2) * (1 - swung);
            u[0] += ox / l * swung; u[1] += 0.45 * swung; u[2] += oz / l * swung;
        } else {
            // Against the slope, not the tipped skis: the inside hand is close to the snow in a turn.
            const A = boardAxes(ch), n = ch.boardNormal, p = ch.position, fx = A[6], fy = A[7], fz = A[8];
            const high = (x - p.x) * n.x + (y - p.y) * n.y + (z - p.z) * n.z - 0.2;
            const down = clamp(high / 1.05, 0.02, 0.86) * (1 - 0.65 * this._poleBack), back = Math.sqrt(0.9856 - down * down), out = a ? 0.12 : -0.12;
            u[0] = n.x * down + fx * back - (n.y * fz - n.z * fy) * out;
            u[1] = n.y * down + fy * back - (n.z * fx - n.x * fz) * out;
            u[2] = n.z * down + fz * back - (n.x * fy - n.y * fx) * out;
        }
        const l = 1 / Math.hypot(u[0], u[1], u[2]);
        u[0] *= l; u[1] *= l; u[2] *= l;
        return u;
    }

    // ----------------------------------------------------------------- legs

    /** Knees go over the toes and apart; the sole lies in its binding. */
    _leg(f, h) {
        const P = _pelvis, S = _stance, root = this._root, q = this._feet[f], s = f ? 1 : -1, k = this._x[KNEE] * s;
        const hx = root[0] + P[0] * s * 0.1 - P[3] * 0.05, hy = root[1] + P[1] * s * 0.1 - P[4] * 0.05, hz = root[2] + P[2] * s * 0.1 - P[5] * 0.05;
        const L = this._swivel(2 + f, P, q[0] - hx, q[1] - hy, q[2] - hz, P[6] * 0.5 + q[3] * 0.6 + S[0] * k + S[3] * 0.12, P[7] * 0.5 + q[4] * 0.6 + S[1] * k + S[4] * 0.12, P[8] * 0.5 + q[5] * 0.6 + S[2] * k + S[5] * 0.12, h), px = L[0], py = L[1], pz = L[2];
        solveTwoBone(hx, hy, hz, q[0], q[1], q[2], px, py, pz, THIGH_LEN, SHIN_LEN, _knee);
        this._hinged(f ? B_THIGH_R : B_THIGH_L, f ? B_SHIN_R : B_SHIN_L, hx, hy, hz, _knee, q[0], q[1], q[2], px, py, pz);
        this._setBone(f ? B_FOOT_R : B_FOOT_L, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8]);
    }

    /**
     * Which way a knee, an elbow or a palm points, eased. `d` is the line from hip to
     * ankle or shoulder to wrist and `p` the way the joint should go; when a
     * limb swings through that very direction the answer jumps to the other
     * side, and a joint has to travel there. Kept in the frame `F` it hangs
     * from, so turning the whole body costs nothing. Returns three numbers.
     */
    _swivel(i, F, dx, dy, dz, px, py, pz, h) {
        const l = 1 / (Math.hypot(dx, dy, dz) || 1), V = this._turns[i], o = _pole;
        dx *= l; dy *= l; dz *= l;
        let k = px * dx + py * dy + pz * dz;
        px -= dx * k; py -= dy * k; pz -= dz * k;
        k = 1 / (Math.hypot(px, py, pz) || 1);
        px *= k; py *= k; pz *= k;
        if (this._settled) {
            let x = F[0] * V[0] + F[3] * V[1] + F[6] * V[2], y = F[1] * V[0] + F[4] * V[1] + F[7] * V[2], z = F[2] * V[0] + F[5] * V[1] + F[8] * V[2];
            k = x * dx + y * dy + z * dz;
            x -= dx * k; y -= dy * k; z -= dz * k;
            k = Math.hypot(x, y, z);
            if (k > 0.05) {
                x /= k; y /= k; z /= k;
                const nx = dy * z - dz * y, ny = dz * x - dx * z, nz = dx * y - dy * x;
                const a = Math.atan2(nx * px + ny * py + nz * pz, x * px + y * py + z * pz), m = 11 * h, b = clamp(a * (1 - Math.exp(-24 * h)), -m, m);
                const c = Math.cos(b), s = Math.sin(b);
                px = x * c + nx * s; py = y * c + ny * s; pz = z * c + nz * s;
            }
        }
        for (let j = 0; j < 3; j++) V[j] = px * F[j * 3] + py * F[j * 3 + 1] + pz * F[j * 3 + 2];
        o[0] = px; o[1] = py; o[2] = pz;
        return o;
    }

    /**
     * Two bones from (hx, hy, hz) over the joint `k` to (ex, ey, ez), both
     * turning about the hinge the pole gives them. Their fronts are square to
     * that hinge and never to the pole itself, so a thigh lifted to point
     * along it does not spin round.
     */
    _hinged(b0, b1, hx, hy, hz, k, ex, ey, ez, px, py, pz) {
        const dx = ex - hx, dy = ey - hy, dz = ez - hz;
        const ax = dy * pz - dz * py, ay = dz * px - dx * pz, az = dx * py - dy * px;
        let x = k[0] - hx, y = k[1] - hy, z = k[2] - hz;
        this._setBone(b0, hx, hy, hz, x, y, z, ay * z - az * y, az * x - ax * z, ax * y - ay * x);
        if (b1 < 0) return;
        x = ex - k[0]; y = ey - k[1]; z = ez - k[2];
        this._setBone(b1, k[0], k[1], k[2], x, y, z, ay * z - az * y, az * x - ax * z, ax * y - ay * x);
    }

    _setBone(b, px, py, pz, yx, yy, yz, zx, zy, zz) {
        setFrameFromDir(this.world, b * 16, px, py, pz, yx, yy, yz, zx, zy, zz);
    }

    /** A bone that stands up in frame `F`. */
    _bone(b, x, y, z, F) {
        setFrameFromDir(this.world, b * 16, x, y, z, F[3], F[4], F[5], F[6], F[7], F[8]);
    }

    /** World position of a hand, for spell emitters. Writes 3 floats to `out`. */
    handPosition(which, out, od) {
        const b = which === 0 ? B_HAND_L : B_HAND_R;
        xformPoint(this.world, b * 16, 0, 0.09, 0, out, od);
    }
}

/**
 * One step of a damped spring toward `to`, exact for any step length, so 30
 * and 144 frames a second settle alike. Returns the place; the speed is in
 * `_out[1]`.
 */
function spring(x, v, to, w, z, h) {
    const e = Math.exp(-z * w * h), d = w * Math.sqrt(1 - z * z), c = Math.cos(d * h), s = Math.sin(d * h) / d, x0 = x - to;
    _out[1] = e * (v * (c - z * w * s) - x0 * w * w * s);
    return to + e * (x0 * (c + z * w * s) + v * s);
}

/** What the legs give of a jolt: a drop's worth of bend at most, and a short stretch the other way. */
function soft(x) {
    return x < 0 ? -0.33 * Math.tanh(-x / 0.33) : 0.14 * Math.tanh(x / 0.14);
}

// ------------------------------------------------------------ side swings
//
// A swing (combat/combat.js, atkKind 1) sweeps flat at chest height. Angles
// are in the rider's travel frame, measured from straight ahead toward the
// swing's side (`atkSide`, +1 right of the heading, -1 left), and the hand
// passes through the aim at the strike (phase 0.45, combat.js STRIKE).
//
// Forehand, the arm on the swing's side: wind up behind and out on that
// side, sweep through the target and follow through across the front, the
// shoulders coiled toward the side and opening to the heading. Every fist
// swing is a forehand hook. Backhand, a weapon swung to the side away from
// the right hand: the hand starts across the front close in, sweeps out
// through the target and finishes behind, the shoulders turning from the
// far side to the near one.

/** Hand angles (wind-up, follow-through) and reach from the chest, by stroke. */
const FORE = { a0: 2.15, a1: -0.55, lo: 0.2, hi: 1.9, r0: 0.4, r1: 0.38, t0: 1.0, t1: 0.1 };
const BACK = { a0: 0.55, a1: 2.45, lo: 0.8, hi: 2.2, r0: 0.24, r1: 0.4, t0: -0.9, t1: 0.8 };
/** Furthest the swing puts a hand from its shoulder (the arm reaches 0.54 m). */
const SWING_REACH = 0.5;
const _sw = new Float32Array(3);

/** The swing's side: the stored one, else the side the aim points to. */
function swingSide(ch) {
    if (ch.atkSide) return ch.atkSide > 0 ? 1 : -1;
    const f = ch.facing || 0;
    return (ch.atkDirX || 0) * Math.cos(f) - (ch.atkDirZ || 0) * Math.sin(f) >= 0 ? 1 : -1;
}

/** Is the hips' right side on the swing's side? Steady through a swing, so nothing flips halfway. */
function rightOnSide(ch) {
    const f = ch.facing || 0, b = ch.bodyYaw || 0;
    // Hips' right axis against the heading's right axis, times the side.
    return (Math.cos(b) * Math.cos(f) + Math.sin(b) * Math.sin(f)) * swingSide(ch) >= 0;
}

/** Which arm swings (0 left, 1 right): a weapon is in the right hand, a fist is the arm on the swing's side. */
function swingArm(ch) {
    return ch.weapon > 0 || rightOnSide(ch) ? 1 : 0;
}

function stroke(ch) {
    return ch.weapon > 0 && !rightOnSide(ch) ? BACK : FORE;
}

/** Hand offset from the chest at shoulder height, world axes, into out[0..2]. */
function swingPath(ch, out) {
    const f = ch.facing || 0, s = swingSide(ch), ph = ch.atkPhase || 0, P = stroke(ch);
    const Fx = Math.sin(f), Fz = Math.cos(f);
    const Rx = Math.cos(f) * s, Rz = -Math.sin(f) * s;
    const dx = ch.atkDirX || 0, dz = ch.atkDirZ || 0;
    // The aim, held between the wind-up and the finish.
    const aim = Math.max(P.lo, Math.min(P.hi, Math.atan2(dx * Rx + dz * Rz, dx * Fx + dz * Fz)));
    const coil = P === FORE ? 0.12 : -0.12;
    let ang, rad, up;
    if (ph < 0.25) {
        // Wind-up: drawn back, still coiling.
        ang = P.a0 + coil * (ph / 0.25); rad = P.r0; up = -0.02;
    } else if (ph < 0.45) {
        // The sweep accelerates into the target.
        const k = (ph - 0.25) / 0.2;
        ang = P.a0 + coil + (aim - P.a0 - coil) * k * k; rad = P.r0 + (0.52 - P.r0) * k; up = -0.02 - 0.06 * k;
    } else {
        // And carries through, slowing.
        const k = Math.min(1, (ph - 0.45) / 0.22), e = 1 - (1 - k) * (1 - k);
        ang = aim + (P.a1 - aim) * e; rad = 0.52 + (P.r1 - 0.52) * e; up = -0.08 - 0.1 * e;
    }
    const c = Math.cos(ang), sn = Math.sin(ang);
    out[0] = (Fx * c + Rx * sn) * rad;
    out[1] = up;
    out[2] = (Fz * c + Rz * sn) * rad;
}

/** Chest yaw added through a swing, rad, at most 1.2 off the hips (see FORE and BACK). */
function swingTwist(ch) {
    const ak = ch.atk01 || 0;
    if (ak <= 0.001 || (ch.atkKind | 0) !== 1) return 0;
    const P = stroke(ch);
    const pr = Math.max(0, Math.min(1, ((ch.atkPhase || 0) - 0.25) / 0.42));
    const s = swingSide(ch);
    // Wrap at the wind-up only, then turn on from there: the twist never jumps.
    let d = (ch.facing || 0) + s * P.t0 - (ch.bodyYaw || 0);
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    d += s * (P.t1 - P.t0) * pr * pr * (3 - 2 * pr);
    return Math.max(-1.2, Math.min(1.2, d)) * ak;
}

/**
 * Each grab, by its id in GRABS: the hand, meters along the board toward the
 * nose, and the edge (+1 toe, -1 heel). Then what the body does for it: hip
 * height, hips toward the toes and toward the nose, chest fold, chest turn
 * toward the nose, chest tilt toward the nose; and the free hand, out, up and
 * forward of the shoulders.
 */
const GRAB_POSE = [
    null,
    // Indy: back hand between the feet on the toe edge.
    { hand: "back", along: -0.04, side: 1, hh: 0.40, fo: -0.10, al: -0.02, cp: 0.95, cy: 0.35, cr: -0.25, free: [0.46, 0.10, 0.0] },
    // Melon: front hand between the feet on the heel edge, back arm high.
    { hand: "front", along: 0.04, side: -1, hh: 0.34, fo: 0.06, al: 0.02, cp: 0.35, cy: -0.1, cr: 0.5, free: [0.44, 0.22, 0.02] },
    // Method: the same edge by the front foot, hips thrown forward, back arched, knees bent behind.
    { hand: "front", along: 0.1, side: -1, hh: 0.27, fo: 0.2, al: 0.03, cp: -0.05, cy: 0.1, cr: 0.6, free: [0.40, 0.36, -0.08] },
    // Nose: over the front foot, back leg long.
    { hand: "front", along: 0.76, side: 1, hh: 0.42, fo: -0.08, al: 0.2, cp: 0.7, cy: 0.75, cr: 0.35, free: [0.46, 0.14, -0.12] },
    // Tail: the other way about.
    { hand: "back", along: -0.76, side: 1, hh: 0.42, fo: -0.08, al: -0.2, cp: 0.6, cy: -0.55, cr: -0.4, free: [0.46, 0.12, 0.08] },
    // Stalefish: back hand round behind the back knee.
    { hand: "back", along: -0.06, side: -1, hh: 0.33, fo: 0.07, al: -0.03, cp: 0.35, cy: 0.35, cr: -0.5, free: [0.46, 0.16, 0.06] },
    // Mute: front hand on the toe edge by the front foot.
    { hand: "front", along: 0.05, side: 1, hh: 0.39, fo: -0.10, al: 0.02, cp: 1.0, cy: 0.0, cr: 0.25, free: [0.46, 0.18, -0.12] },
    // Japan: front hand ahead of the front foot, knees dropped, board pulled up behind.
    { hand: "front", along: 0.40, side: 1, hh: 0.29, fo: 0.14, al: 0.08, cp: 0.35, cy: 0.35, cr: 0.6, free: [0.38, 0.36, -0.08] },
    // Rocket: both hands on the nose, back leg long.
    { hand: "both", along: 0.76, side: 1, hh: 0.40, fo: -0.06, al: 0.2, cp: 0.95, cy: 1.2, cr: 0.15, free: [0.4, 0, 0] },
];

export { HIP_HEIGHT };
