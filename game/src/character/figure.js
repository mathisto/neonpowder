/**
 * The figure — skeleton, bind pose, and the procedural locomotion that poses it.
 *
 * There is no rig file and no animation data. Everything here is solved from the
 * motion state the controller already produces. The one thing that buys has to
 * be paid for in exchange: **feet plant rather than slide**.
 *
 * Planting is not approximated. When a foot enters stance its world position is
 * recorded and then held absolutely fixed while the body travels over it; the
 * leg is solved by two-bone IK to reach that fixed point. A foot in this rig
 * cannot slide, because during stance nothing in the code is capable of moving
 * it. The gait phase itself is driven by distance travelled, not by a clock, so
 * the stride length and the ground speed are the same number by construction.
 *
 * Bone convention: a bone's local +Y runs from its own joint toward its child,
 * so a hanging arm has +Y pointing at the floor. Geometry is authored in
 * bind-pose world space and skinned by `world * inverseBind`.
 *
 * Allocation: none per frame. Everything lives in flat arrays sized at
 * construction.
 */

import { setFrameFromDir, invertRigid, mul, xformPoint } from "../core/mat4.js";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { plantFoot } from "./stance.js";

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

/** Pelvis height above the feet in the bind pose. */
const HIP_HEIGHT = 0.95;

/** Hanging by the hands (`ch.hang01`): their height over the rider's reference point, and half the gap between them. */
export const HANG_HANDS = 1.93;
const HANG_GRIP = 0.24;

// ------------------------------------------------------- module-scope scratch
const _axes = new Float32Array(9);   // X, Y, Z of a composed basis
const _p = new Float32Array(3);
const _knee = new Float32Array(3);
const _hip = new Float32Array(3);
const _sh = new Float32Array(3);

/**
 * Compose an orthonormal basis from yaw, then pitch about its own right axis,
 * then roll about its own forward axis. Writes X, Y, Z into `_axes`.
 *
 * Positive pitch leans forward, positive roll tips the head to the character's
 * right — which is the sign the controller's `lean` already uses.
 */
function composeBasis(yaw, pitch, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    let xx = cy, xy = 0, xz = -sy;
    let yx = 0, yy = 1, yz = 0;
    let zx = sy, zy = 0, zz = cy;

    if (pitch !== 0) {
        const c = Math.cos(pitch), s = Math.sin(pitch);
        const nyx = yx * c + zx * s, nyy = yy * c + zy * s, nyz = yz * c + zz * s;
        const nzx = zx * c - yx * s, nzy = zy * c - yy * s, nzz = zz * c - yz * s;
        yx = nyx; yy = nyy; yz = nyz; zx = nzx; zy = nzy; zz = nzz;
    }
    if (roll !== 0) {
        const c = Math.cos(roll), s = Math.sin(roll);
        const nxx = xx * c - yx * s, nxy = xy * c - yy * s, nxz = xz * c - yz * s;
        const nyx = yx * c + xx * s, nyy = yy * c + xy * s, nyz = yz * c + xz * s;
        xx = nxx; xy = nxy; xz = nxz; yx = nyx; yy = nyy; yz = nyz;
    }

    _axes[0] = xx; _axes[1] = xy; _axes[2] = xz;
    _axes[3] = yx; _axes[4] = yy; _axes[5] = yz;
    _axes[6] = zx; _axes[7] = zy; _axes[8] = zz;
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

export class Figure {
    /**
     * @param {{heightAt(x:number,z:number):number, normalAt(x:number,z:number,out:any):any}} terrain
     */
    constructor(terrain) {
        this.terrain = terrain;

        /** World matrix per bone. */
        this.world = new Float32Array(BONE_COUNT * 16);
        /** Bind-pose world matrix per bone. */
        this.bind = new Float32Array(BONE_COUNT * 16);
        /** Inverse of the above. */
        this.invBind = new Float32Array(BONE_COUNT * 16);
        /** `world * invBind` — the matrix geometry is actually skinned by. */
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

        // ------------------------------------------------------------- gait
        /** Where each foot is planted, world. Frozen for the whole stance phase. */
        this.plant = new Float32Array(6);
        /** Live foot position (equals `plant` during stance). */
        this.footPos = new Float32Array(6);
        /** Ground normal under each planted foot. */
        this.footNormal = new Float32Array([0, 1, 0, 0, 1, 0]);
        /** 1 while the foot carries weight, 0 mid-swing. Eased. */
        this.footWeight = new Float32Array([1, 1]);
        /** On the board: each foot's ankle, toes and up from its binding, and how far that counts. */
        this._planted = [new Float64Array(9), new Float64Array(9)];
        this._strapped = 0;
        this._wasStance = [true, true];
        /** Set for one frame when a foot touches down. Drives spray and splats. */
        this.touchdown = [false, false];

        // ------------------------------------------------- smoothed pose state
        this.hipY = HIP_HEIGHT;
        this.pitch = 0;
        this.roll = 0;
        this.bob = 0;
        this.headYaw = 0;
        this.headPitch = 0;
        this.hoodYaw = 0;
        this.hoodPitch = 0;
        this.armPhase = 0;
        /** How far the figure has settled into the snow, metres. */
        this.sink = -0.11;

        this._t = 0;
        this._prevGait = 0;
    }

    /**
     * Pose the skeleton for this frame.
     * @param {number} dt
     * @param {import("./controller.js").CharacterController} ch
     */
    update(dt, ch) {
        const h = Math.min(dt, 1 / 30);
        this._t += h;

        const surf = ch.surf;
        const speed = ch.speed;
        const run = Math.min(1, speed / 5.4);

        // ---------------------------------------------------------- footfalls
        // Stance/swing is derived from the same distance-driven phase the
        // controller uses to fire footfall events, so the visual plant and the
        // snow splat are the same instant by construction.
        this._updateFeet(h, ch);

        // -------------------------------------------------------- body attitude
        // Lean forward with speed, and *into* acceleration — the classic read
        // that a figure is pushing rather than being dragged.
        const fwdAcc =
            ch.acceleration.x * Math.sin(ch.facing) + ch.acceleration.z * Math.cos(ch.facing);
        // Clamped, because the accelerations at either end of a surf run are an
        // order of magnitude larger than anything walking produces: letting go at
        // top speed decelerates at 30 m/s^2, which unclamped throws the torso
        // twenty degrees backwards and reads as a fall rather than as a scrub.
        // Side-on to the board, the carve lean is toe-side or heel-side, which
        // in the body's own frame is pitch; braking and pushing tilt the body
        // toward tail or nose, which is roll.
        const air = ch.air01 || 0;
        const grab = ch.grab01 || 0;
        const hang = ch.hang01 || 0;
        const pitchWant = (1 - hang) * (
            0.14 + 0.06 * ch.speed01
            + ch.lean * 0.55 * (1 - air)
            + grab * 0.32 + (ch.bail > 0 ? 0.5 : 0)) - 0.12 * hang;
        this.pitch = damp(this.pitch, pitchWant, 7, h);

        // A tweak rolls the body over the grab, so the pushed board reads.
        const rollWant = -0.012 * clamp(fwdAcc, -12, 12) * (1 - air) + 0.38 * (ch.tweak01 || 0) * grab;
        this.roll = damp(this.roll, rollWant, 8, h);

        // Vertical bob: the pelvis drops through each stance and rises over the
        // supporting leg, twice per stride. Suppressed while surfing, where the
        // stance is a static crouch.
        const bobWant =
            (1 - surf) * (-0.028 * run * (0.5 - 0.5 * Math.cos(4 * Math.PI * ch.gaitPhase)));
        this.bob = damp(this.bob, bobWant, 18, h);

        // Crouch: a lot on the board, a tuck in the air, deeper still loading
        // a jump or reaching for a grab.
        const crouch = (1 - hang) * (surf * (0.13 + 0.05 * ch.speed01) + air * 0.16
            + (ch.crouch01 || 0) * 0.2 + grab * 0.3 + (ch.bail > 0 ? 0.25 : 0)) + 0.06 * hang;
        this.hipY = damp(this.hipY, HIP_HEIGHT - crouch, 9, h);

        // The figure settles into the snow it is standing on. Reading the real
        // depth would mean a GPU readback; this is the same number the contact
        // brushes are writing, held on the CPU.
        // Corduroy: a board rides on the snow. The sink is negative, so the
        // rider stands a few centimeters up: the drawn snow sits a little
        // above the physics height, and SNOWFLOW's wading figure (up to 10 cm
        // down) buried the board. Deep powder still swallows a little of it.
        this.sink = damp(this.sink, -0.11 + surf * 0.03, 4, h);

        // ------------------------------------------------------------- spine
        const gx = ch.position.x;
        const gz = ch.position.z;
        // The rider's reference point: on the snow it is the snow, in the air
        // it is wherever the jump has put them.
        const groundY = ch.position.y;

        const rootY = groundY - this.sink + this.hipY + this.bob;
        const yaw = ch.bodyYaw;

        composeBasis(yaw, this.pitch, this.roll);
        const rX = _axes[0], rY = _axes[1], rZ = _axes[2];
        const uX = _axes[3], uY = _axes[4], uZ = _axes[5];
        const fX = _axes[6], fY = _axes[7], fZ = _axes[8];

        // Pelvis. Its yaw counter-rotates against the shoulders during a stride,
        // which is most of what stops a procedural walk reading as a shop dummy.
        const twist = (1 - surf) * 0.13 * run * Math.sin(2 * Math.PI * ch.gaitPhase);
        composeBasis(yaw + twist, this.pitch, this.roll);
        this._setBone(B_ROOT, gx, rootY, gz, _axes[3], _axes[4], _axes[5], _axes[6], _axes[7], _axes[8]);

        // Spine and chest lift along the pelvis up-axis, with the chest twisting
        // the opposite way and leaning a little further forward.
        const spineY = rootY + uY * 0.11;
        this._setBone(
            B_SPINE, gx + uX * 0.11, spineY, gz + uZ * 0.11,
            uX, uY, uZ, fX, fY, fZ
        );

        // A side swing turns the shoulders with it (see swingTwist).
        const atkTw = swingTwist(ch);
        const chestTwist = -twist * 1.5 + atkTw;
        const chestPitch = this.pitch + 0.05 * run + surf * 0.10;
        composeBasis(yaw + chestTwist, chestPitch, this.roll * 1.15);
        const cUx = _axes[3], cUy = _axes[4], cUz = _axes[5];
        const cFx = _axes[6], cFy = _axes[7], cFz = _axes[8];
        const cRx = _axes[0], cRy = _axes[1], cRz = _axes[2];

        const chestX = gx + uX * 0.31, chestY = rootY + uY * 0.31, chestZ = gz + uZ * 0.31;
        this._setBone(B_CHEST, chestX, chestY, chestZ, cUx, cUy, cUz, cFx, cFy, cFz);

        const neckX = chestX + cUx * 0.20, neckY = chestY + cUy * 0.20, neckZ = chestZ + cUz * 0.20;
        this._setBone(B_NECK, neckX, neckY, neckZ, cUx, cUy, cUz, cFx, cFy, cFz);

        // ------------------------------------------------------------- head
        // Head stabilisation: the head stays much closer to level than the chest
        // it sits on. Real necks do this and it is very obvious when missing.
        this.headPitch = damp(this.headPitch, -chestPitch * 0.62 + surf * 0.10, 9, h);
        // The head turns back over the leading shoulder to look down the nose.
        // Riding switch the body has turned round, so it is the other shoulder.
        // A skier (an AI rider with `ch.ski`) faces down the hill already.
        this.headYaw = damp(this.headYaw, (ch.ski ? 0 : ch.switch ? 1.15 : -1.15) * (1 - hang) + ch.lean * -0.22, 6, h);
        // Through a swing the head stays on the target rather than turning with the shoulders.
        composeBasis(yaw + chestTwist - atkTw * 0.8 + this.headYaw, chestPitch + this.headPitch, this.roll * 0.5);
        const headX = neckX + cUx * 0.09, headY = neckY + cUy * 0.09, headZ = neckZ + cUz * 0.09;
        this._setBone(B_HEAD, headX, headY, headZ, _axes[3], _axes[4], _axes[5], _axes[6], _axes[7], _axes[8]);

        // The hood is a lagged copy. A hood that tracks the skull exactly reads
        // as a helmet; a few frames of lag reads as fabric.
        this.hoodYaw = damp(this.hoodYaw, yaw + chestTwist - atkTw * 0.8 + this.headYaw, 11, h);
        this.hoodPitch = damp(this.hoodPitch, chestPitch + this.headPitch + 0.05, 9, h);
        composeBasis(this.hoodYaw, this.hoodPitch, this.roll * 0.5);
        this._setBone(B_HOOD, headX, headY, headZ, _axes[3], _axes[4], _axes[5], _axes[6], _axes[7], _axes[8]);

        // -------------------------------------------------------------- arms
        this._poseArms(h, ch, chestX, chestY, chestZ, cRx, cRy, cRz, cUx, cUy, cUz, cFx, cFy, cFz);

        // -------------------------------------------------------------- legs
        this._poseLeg(0, gx, rootY, gz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ);
        this._poseLeg(1, gx, rootY, gz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ);

        // A feature's own pose (features/boost: the signature tricks).
        ch.pose?.(this, h);

        // ----------------------------------------------------------- tricks
        // Spins and flips rotate the whole posed rider rigidly about the
        // centre of mass; the board gets the same rotation (see Board).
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

        // ------------------------------------------------------------- skin
        for (let b = 0; b < BONE_COUNT; b++) {
            mul(this.skin, b * 16, this.world, b * 16, this.invBind, b * 16);
            this.joint[b * 3] = this.world[b * 16 + 12];
            this.joint[b * 3 + 1] = this.world[b * 16 + 13];
            this.joint[b * 3 + 2] = this.world[b * 16 + 14];
        }
    }

    _setBone(b, px, py, pz, yx, yy, yz, zx, zy, zz) {
        // X = Y x Z, completing the frame from the bone axis and its front
        // reference. Both are already orthonormal at every call site.
        setFrameFromDir(this.world, b * 16, px, py, pz, yx, yy, yz, zx, zy, zz);
    }

    /**
     * Advance the stance/swing state machine and place both ankles.
     *
     * Stance is the whole point. `plant` is written exactly once, on touchdown,
     * and read unchanged for the rest of the stance — so no amount of body
     * motion, camera motion or frame-rate variation can move a planted foot.
     */
    _updateFeet(h, ch) {
        const surf = ch.surf;
        const speed = ch.speed;
        const run = Math.min(1, speed / 5.4);
        // Duty factor: a walk keeps both feet down for a moment, a run has a
        // flight phase. Interpolating between them is what makes the transition
        // from walk to run read as a gait change and not a speed change.
        const duty = 0.66 - 0.20 * run;

        const fwdX = Math.sin(ch.facing), fwdZ = Math.cos(ch.facing);
        const rgtX = Math.cos(ch.facing), rgtZ = -Math.sin(ch.facing);

        // Half a stride ahead, scaled by speed — this is the step length, and it
        // has to match the controller's stride or the feet skate.
        const half = 0.34 + 0.42 * run;
        // The controller owns this decision — see `stepping` there. Re-deriving
        // it from `surf` here is how the feet and the footprints end up
        // disagreeing about whether the character is walking.
        const moving = speed > 0.2 && ch.stepping;

        for (let f = 0; f < 2; f++) {
            const side = f === 0 ? -0.105 : 0.105;
            // Left foot leads; the right is half a cycle behind.
            const ph = (ch.gaitPhase + (f === 0 ? 0 : 0.5)) % 1;
            const stance = !moving || ph < duty;

            // Where this foot would land if it touched down right now.
            const nx = ch.position.x + fwdX * half + rgtX * side;
            const nz = ch.position.z + fwdZ * half + rgtZ * side;

            if (stance) {
                if (!this._wasStance[f]) {
                    // Touchdown. This is the only line in the file that writes a
                    // plant position.
                    this.plant[f * 3] = nx;
                    this.plant[f * 3 + 1] = this.terrain.heightAt(nx, nz) - this.sink * 0.7;
                    this.plant[f * 3 + 2] = nz;
                    this.touchdown[f] = true;
                } else {
                    this.touchdown[f] = false;
                }
                if (!moving) {
                    // Standing: ease the feet back under the hips rather than
                    // leaving them wherever the last stride dropped them.
                    const sx = ch.position.x + rgtX * side + fwdX * 0.02;
                    const sz = ch.position.z + rgtZ * side + fwdZ * 0.02;
                    this.plant[f * 3] = damp(this.plant[f * 3], sx, 7, h);
                    this.plant[f * 3 + 2] = damp(this.plant[f * 3 + 2], sz, 7, h);
                    this.plant[f * 3 + 1] = damp(
                        this.plant[f * 3 + 1],
                        this.terrain.heightAt(this.plant[f * 3], this.plant[f * 3 + 2]) - this.sink * 0.7,
                        7, h
                    );
                }
                this.footPos[f * 3] = this.plant[f * 3];
                this.footPos[f * 3 + 1] = this.plant[f * 3 + 1];
                this.footPos[f * 3 + 2] = this.plant[f * 3 + 2];
                this.footWeight[f] = damp(this.footWeight[f], 1, 22, h);
            } else {
                this.touchdown[f] = false;
                // Swing: from the plant it is leaving to the plant it is heading
                // for, on an arc. `nx/nz` keeps updating as the body moves, so
                // the foot is always aimed at where the body will actually be.
                const s = (ph - duty) / (1 - duty);
                const e = s * s * (3 - 2 * s);
                const ny = this.terrain.heightAt(nx, nz) - this.sink * 0.7;
                const px = this.plant[f * 3], py = this.plant[f * 3 + 1], pz = this.plant[f * 3 + 2];
                this.footPos[f * 3] = px + (nx - px) * e;
                this.footPos[f * 3 + 2] = pz + (nz - pz) * e;
                this.footPos[f * 3 + 1] =
                    py + (ny - py) * e + Math.sin(Math.PI * s) * (0.055 + 0.12 * run);
                this.footWeight[f] = damp(this.footWeight[f], 0, 22, h);
            }

            this._wasStance[f] = stance;
        }

        // On the board: each foot where its binding is (stance.js), so it stays
        // there through carves, presses and jumps. Blended in, never snapped.
        this._strapped = surf;
        if (surf > 0.001) {
            for (let f = 0; f < 2; f++) {
                const o = f * 3;
                // Strapped in: the ankle where the binding has it, whatever the board does.
                const q = plantFoot(ch, f, -this.sink - 0.06, this._planted[f]);
                this.footPos[o] += (q[0] - this.footPos[o]) * surf;
                this.footPos[o + 1] += (q[1] - 0.09 - this.footPos[o + 1]) * surf;
                this.footPos[o + 2] += (q[2] - this.footPos[o + 2]) * surf;
                this.footWeight[f] = Math.max(this.footWeight[f], surf);
            }
        }
    }

    /**
     * Solve one leg. `f` is 0 for left, 1 for right.
     *
     * The knee pole tilts outward as well as forward, because a knee that bends
     * in a perfectly sagittal plane looks mechanical — real legs track slightly
     * wide of the hip.
     */
    _poseLeg(f, rootX, rootY, rootZ, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ) {
        const side = f === 0 ? -0.10 : 0.10;
        const hipB = f === 0 ? B_THIGH_L : B_THIGH_R;
        const shinB = f === 0 ? B_SHIN_L : B_SHIN_R;
        const footB = f === 0 ? B_FOOT_L : B_FOOT_R;

        // Hip joint, carried by the pelvis frame.
        _hip[0] = rootX + rX * side - uX * 0.05;
        _hip[1] = rootY + rY * side - uY * 0.05;
        _hip[2] = rootZ + rZ * side - uZ * 0.05;

        const ax = this.footPos[f * 3];
        const ay = this.footPos[f * 3 + 1] + 0.09; // ankle sits above the sole
        const az = this.footPos[f * 3 + 2];

        const outward = f === 0 ? -0.22 : 0.22;
        solveTwoBone(
            _hip[0], _hip[1], _hip[2], ax, ay, az,
            fX + rX * outward, fY + rY * outward, fZ + rZ * outward,
            THIGH_LEN, SHIN_LEN, _knee
        );

        this._setBone(
            hipB, _hip[0], _hip[1], _hip[2],
            _knee[0] - _hip[0], _knee[1] - _hip[1], _knee[2] - _hip[2],
            fX, fY, fZ
        );
        this._setBone(
            shinB, _knee[0], _knee[1], _knee[2],
            ax - _knee[0], ay - _knee[1], az - _knee[2],
            fX, fY, fZ
        );

        // The foot rolls: flat while loaded, toe-down through the swing. The
        // ground normal is folded in so a foot on a dune face lies along it.
        const w = this.footWeight[f];
        const toeDown = (1 - w) * 0.55;
        const c = Math.cos(toeDown), s = Math.sin(toeDown);
        // Rotate the foot's forward axis down about the body's right axis.
        let dx = fX * c - uX * s, dy = fY * c - uY * s, dz = fZ * c - uZ * s;
        // Strapped in, the sole lies on the board, not under the body.
        const k = this._strapped;
        if (k > 0.001) {
            const q = this._planted[f];
            dx += (q[3] - dx) * k; dy += (q[4] - dy) * k; dz += (q[5] - dz) * k;
            uX += (q[6] - uX) * k; uY += (q[7] - uY) * k; uZ += (q[8] - uZ) * k;
            const l = Math.hypot(dx, dy, dz) || 1;
            dx /= l; dy /= l; dz /= l;
            const e = uX * dx + uY * dy + uZ * dz;
            uX -= dx * e; uY -= dy * e; uZ -= dz * e;
            const m = Math.hypot(uX, uY, uZ) || 1;
            uX /= m; uY /= m; uZ /= m;
        }
        this._setBone(footB, ax, ay, az, dx, dy, dz, uX, uY, uZ);
    }

    /**
     * Arms. Counter-swing against the legs while walking, and a wide, low
     * bending stance while surfing — hands out and forward, which is the
     * Water Tribe pose in the reference and also just what a person does at
     * twenty metres a second.
     */
    _poseArms(h, ch, cx, cy, cz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ) {
        const surf = ch.surf;
        const run = Math.min(1, ch.speed / 5.4);
        const swing = Math.sin(2 * Math.PI * ch.gaitPhase) * (0.20 + 0.42 * run) * (1 - surf);
        // Slow idle drift so a standing figure is never perfectly still.
        const idle = Math.sin(this._t * 0.9) * 0.02 + Math.sin(this._t * 1.7 + 1.3) * 0.012;

        for (let a = 0; a < 2; a++) {
            const sgn = a === 0 ? -1 : 1;
            const upperB = a === 0 ? B_UPPER_L : B_UPPER_R;
            const foreB = a === 0 ? B_FORE_L : B_FORE_R;
            const handB = a === 0 ? B_HAND_L : B_HAND_R;

            // Shoulder, on the chest frame.
            _sh[0] = cx + rX * (sgn * 0.185) + uX * 0.14;
            _sh[1] = cy + rY * (sgn * 0.185) + uY * 0.14;
            _sh[2] = cz + rZ * (sgn * 0.185) + uZ * 0.14;

            // ---- walk target: hand swings fore and aft below the hip --------
            //
            // Every offset here is kept comfortably inside the arm's 0.54 m
            // reach. Put the target at or past full extension and the IK solver
            // does exactly what it is told — locks the elbow — and the figure
            // walks around with two straight poles for arms.
            const sw = swing * -sgn;
            let tx = _sh[0] + fX * (sw * 0.38) - uX * 0.43 + rX * (sgn * 0.11);
            let ty = _sh[1] + fY * (sw * 0.38) - uY * 0.43 + rY * (sgn * 0.11);
            let tz = _sh[2] + fZ * (sw * 0.38) - uZ * 0.43 + rZ * (sgn * 0.11);
            ty += idle * sgn;

            // ---- cast target: both hands up and out along the aim -----------
            //
            // A wide base, the leading hand extended along the flow and the
            // trailing hand drawn back across the body, so the arms describe the
            // arc the water is about to take. The right hand leads because that
            // is the hand the ribbon is emitted from.
            //
            // Blended, not switched, and it composes with the walk swing rather
            // than replacing it — a character casting while walking still walks.
            const cast = ch.cast;
            if (cast > 0.001) {
                const ax = ch.castAimX, ay = ch.castAimY, az = ch.castAimZ;
                // The leading hand reaches along the aim; the trailing one sits
                // low and inboard, cocked back.
                const lead = a === 1 ? 1 : 0;
                const outward = lead ? 0.30 : -0.16;
                const along = lead ? 0.52 : 0.16;
                const lift = lead ? 0.26 : 0.02;
                const cx = _sh[0] + rX * (sgn * 0.30 + outward * sgn) + ax * along + uX * lift;
                const cy = _sh[1] + rY * (sgn * 0.30) + ay * along + uY * lift + lift * 0.6;
                const cz = _sh[2] + rZ * (sgn * 0.30 + outward * sgn) + az * along + uZ * lift;
                tx += (cx - tx) * cast;
                ty += (cy - ty) * cast;
                tz += (cz - tz) * cast;
            }

            // ---- surf target: out, forward and a little down ----------------
            if (surf > 0.001) {
                const carve = ch.carve;
                // Trailing arm rises, leading arm drops into the turn — the
                // same asymmetry a snowboarder holds through a carve.
                const rise = 0.02 + carve * sgn * 0.22;
                const sx = _sh[0] + rX * (sgn * 0.33) + fX * 0.24 + uX * rise;
                const sy = _sh[1] + rY * (sgn * 0.33) + fY * 0.24 + uY * rise;
                const sz = _sh[2] + rZ * (sgn * 0.33) + fZ * 0.24 + uZ * rise;
                tx += (sx - tx) * surf;
                ty += (sy - ty) * surf;
                tz += (sz - tz) * surf;
            }

            // ---- grab target: a hand on the board ----------------------------
            // See GRAB_POSE: which hand, how far along the board (+ toward the
            // nose) and to which edge (+ toe, the chest side).
            const g = ch.grab;
            const gk = ch.grab01 || 0;
            const gp = GRAB_POSE[g];
            if (g && gk > 0.001 && gp) {
                const front = ch.switch ? 1 : 0; // left arm leads riding regular
                const want = gp.hand === "back" ? 1 - front : front;
                if (gp.hand === "both" || a === want) {
                    const tf = Math.sin(ch.facing), tz2 = Math.cos(ch.facing);
                    const cxd = Math.sin(ch.bodyYaw), czd = Math.cos(ch.bodyYaw); // chest side = toe edge
                    const along = gp.along;
                    // Two hands on one spot sit either side of it.
                    const side = gp.hand === "both" ? (a === front ? 0.07 : -0.07) : gp.side;
                    const bx = ch.position.x + tf * along + cxd * side;
                    const bz = ch.position.z + tz2 * along + czd * side;
                    const by = ch.position.y + 0.06;
                    tx += (bx - tx) * gk;
                    ty += (by - ty) * gk;
                    tz += (bz - tz) * gk;
                }
            }

            // ---- attack target: a swing, a two-handed shove or a throw -------
            // (combat/combat.js). A swing is a flat sweep at chest height: the
            // hand winds up back and out on the swing's side, then sweeps
            // across in front through the target (see swingPath). A weapon
            // stays in the right hand, so a swing to the left side is a
            // backhand; a fist hooks with the arm on the wind-up's side. A
            // shove uses both hands, a snowball the right, overhand.
            const ak = ch.atk01 || 0;
            if (ak > 0.001) {
                const kind = ch.atkKind | 0;
                const dx = ch.atkDirX || 0, dz = ch.atkDirZ || 0;
                if (kind === 1) {
                    if (a === swingArm(ch)) {
                        swingPath(ch, _sw);
                        // Around the chest at shoulder height, kept inside this arm's reach.
                        let hx = cx + uX * 0.14 + _sw[0] - _sh[0];
                        let hy = cy + uY * 0.14 + _sw[1] - _sh[1];
                        let hz = cz + uZ * 0.14 + _sw[2] - _sh[2];
                        const hl = Math.hypot(hx, hy, hz);
                        if (hl > SWING_REACH) { const k = SWING_REACH / hl; hx *= k; hy *= k; hz *= k; }
                        tx += (_sh[0] + hx - tx) * ak;
                        ty += (_sh[1] + hy - ty) * ak;
                        tz += (_sh[2] + hz - tz) * ak;
                    }
                } else if (kind === 2 || a === 1) {
                    // Wind-up (w) and strike (s) offsets: along the aim, up, and out to this side.
                    let wa, wu, wo, sa, su, so;
                    if (kind === 3) { wa = -0.22; wu = 0.36; wo = 0.1; sa = 0.44; su = 0.2; so = 0.02; }
                    else { wa = 0.1; wu = 0.04; wo = 0.1; sa = 0.48; su = 0.02; so = 0.08; }
                    const ph = ch.atkPhase || 0;
                    const k = ph < 0.22 ? 0 : ph > 0.47 ? 1 : (ph - 0.22) / 0.25;
                    const e = k * k * (3 - 2 * k);
                    const al = wa + (sa - wa) * e, up = wu + (su - wu) * e, ou = (wo + (so - wo) * e) * sgn;
                    const hx = _sh[0] + dx * al + rX * ou;
                    const hy = _sh[1] + up + rY * ou;
                    const hz = _sh[2] + dz * al + rZ * ou;
                    tx += (hx - tx) * ak;
                    ty += (hy - ty) * ak;
                    tz += (hz - tz) * ak;
                }
            }

            // ---- hanging: both hands overhead on the bar ---------------------
            const hk = ch.hang01 || 0;
            if (hk > 0.001) {
                tx += (ch.position.x + rX * sgn * HANG_GRIP - tx) * hk;
                ty += (ch.position.y + HANG_HANDS - ty) * hk;
                tz += (ch.position.z + rZ * sgn * HANG_GRIP - tz) * hk;
            }

            // Elbows point back and out.
            const px = -fX + rX * (sgn * 0.55), py = -fY + rY * (sgn * 0.55) - 0.35, pz = -fZ + rZ * (sgn * 0.55);
            solveTwoBone(
                _sh[0], _sh[1], _sh[2], tx, ty, tz, px, py, pz,
                UPPER_LEN, FORE_LEN, _p
            );

            this._setBone(
                upperB, _sh[0], _sh[1], _sh[2],
                _p[0] - _sh[0], _p[1] - _sh[1], _p[2] - _sh[2],
                fX, fY, fZ
            );
            this._setBone(
                foreB, _p[0], _p[1], _p[2],
                tx - _p[0], ty - _p[1], tz - _p[2],
                fX, fY, fZ
            );
            // The hand continues the forearm, rolled palm-inward.
            let hx = tx - _p[0], hy = ty - _p[1], hz = tz - _p[2];
            const hl = Math.hypot(hx, hy, hz) || 1;
            hx /= hl; hy /= hl; hz /= hl;
            this._setBone(handB, tx, ty, tz, hx, hy, hz, fX, fY, fZ);
        }
    }

    /** World position of a hand, for spell emitters. Writes 3 floats to `out`. */
    handPosition(which, out, od) {
        const b = which === 0 ? B_HAND_L : B_HAND_R;
        xformPoint(this.world, b * 16, 0, 0.09, 0, out, od);
    }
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
 * Where each grab puts a hand (ids as in GRABS): which hand, metres along the
 * board toward the nose, and metres toward the toe edge (negative: heel).
 */
const GRAB_POSE = [
    null,
    { hand: "back", along: 0.02, side: 0.14 },   // Indy: back hand, toe edge
    { hand: "front", along: 0.02, side: -0.14 }, // Melon: front hand, heel edge
    { hand: "front", along: -0.05, side: -0.14 },// Method: front hand, heel edge, board pulled up behind
    { hand: "front", along: 0.62, side: 0 },     // Nose
    { hand: "back", along: -0.62, side: 0 },     // Tail
    { hand: "back", along: -0.15, side: -0.14 }, // Stalefish: back hand round the back leg, heel edge
    { hand: "front", along: 0.12, side: 0.14 },  // Mute: front hand, toe edge
    { hand: "front", along: 0.35, side: 0.14 },  // Japan: front hand, toe edge toward the nose
    { hand: "both", along: 0.6, side: 0 },       // Rocket: both hands on the nose
];

export { HIP_HEIGHT };
