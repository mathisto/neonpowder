/**
 * Rider physics: always on the board, on an endless downhill.
 *
 * Grounded, the board carries momentum: gravity along the slope pulls it down
 * the fall line, the edge grips hard against sideways slip (the residual reads
 * as a drift when a turn is pushed), and quadratic drag sets a terminal speed.
 * Airborne, the rider is ballistic. Air comes two ways: a jump (Space, plus
 * one double jump in the air), or the ground falling away faster than gravity
 * can follow, which is what launches the rider off a dune crest.
 *
 * Derived from SNOWFLOW's surf controller (MIT); the walk mode is gone.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scalar } from "@babylonjs/core/Maths/math.scalar";
import { input } from "../core/input.js";
import { expDamp } from "../core/camera.js";

const _n = new Vector3();

/** Board speed limit, m/s (about 100 km/h). Drag makes ~26 the natural top. */
const RIDE_MAX = 28;
/** Gravity's pull along the slope, scaled up from 9.8 for an arcade feel. */
const SLOPE_PULL = 26;
/** Small push on flats, so a dune trough never stalls the run. */
const CRUISE = 1.5;
const TUCK = 5.0;
const BRAKE = 14;
const DRAG = 0.42;
const TURN = 2.35; // rad/s at full steer
const GRIP = 7.5;

const GRAVITY = 17;
const JUMP_V = 7.0;
const DOUBLE_JUMP_V = 6.2;
/** Crest test: how far ahead to look (s), and the clearance that means air (m). */
const LOOK_T = 0.12;
const LIFT_GAP = 0.12;

/** Body yaw off the direction of travel: regular stance, chest to the right. */
export const STANCE_YAW = Math.PI * 0.46;

export class CharacterController {
    /**
     * @param {{ heightAt(x:number,z:number):number, normalAt(x:number,z:number,out:Vector3):Vector3 }} terrain
     */
    constructor(terrain) {
        this.terrain = terrain;

        this.position = new Vector3(0, 0, 0);
        this.velocity = new Vector3(0, 0, 0);
        this.prevVelocity = new Vector3(0, 0, 0);
        this.acceleration = new Vector3(0, 0, 0);

        /** Direction of travel and of the board's nose, yaw radians. */
        this.facing = 0;
        /** Yaw the body faces: side-on to the board. */
        this.bodyYaw = STANCE_YAW;
        this.speed = 0;
        this.speed01 = 0;

        /** Always 1: the rider never leaves the board. Kept for the figure. */
        this.surf = 1;
        this.surfActive = true;

        /** Spells are gone; the figure still reads this, so it stays 0. */
        this.cast = 0;
        this.castAimX = 0;
        this.castAimY = 0;
        this.castAimZ = 1;

        this.lean = 0;
        this.carve = 0;
        this.streak01 = 0;

        // Gait fields the figure and the contact system read. Never stepping.
        this.gaitPhase = 0;
        this.stepping = false;
        this.footfall = false;
        this.footIndex = 0;
        this.footPos = new Vector3();
        this.footImpact = 0;

        this.groundY = 0;
        this.groundNormal = new Vector3(0, 1, 0);

        // ----------------------------------------------------------- air
        this.grounded = true;
        /** 0 on the snow, 1 in the air. Eased, for posing. */
        this.air01 = 0;
        this.vy = 0;
        this.jumpsLeft = 1;
        /** Seconds since leaving the ground. */
        this.airTime = 0;
        /** Set for one frame on touchdown: downward speed at impact, m/s. */
        this.landImpact = 0;
        /** Set for one frame on a jump: 1 for the first, 2 for the double. */
        this.jumped = 0;

        // ---------------------------------------------------------- board
        /** Board plane normal: the ground's on the snow, held in the air. */
        this.boardNormal = new Vector3(0, 1, 0);
        /** Edge angle, radians, positive = rolled onto the right edge. */
        this.edge = 0;
        /** Board base above the rider's reference point, metres. */
        this.boardLift = -0.02;

        this._groundVy = 0;
        this._prevGroundY = null;
    }

    /**
     * @param {number} dt
     * @param {import("../core/camera.js").CameraRig} rig
     */
    update(dt, rig) {
        // Paused (the overlay's freeze): nothing moves, and nothing divides by 0.
        if (!(dt > 0)) return;
        const h = Math.min(dt, 1 / 30);
        this.prevVelocity.copyFrom(this.velocity);
        this.landImpact = 0;
        this.jumped = 0;

        // ------------------------------------------------------- steering
        // Keys steer, and the camera swings round behind. With the pointer
        // locked, the mouse aims the camera and the rider carves toward it.
        const mouse = input.locked ? angleDelta(this.facing, rig.yaw) * 1.25 : 0;
        const steer = Scalar.Clamp(input.moveX + mouse, -1, 1);
        const turnRate = this.grounded ? TURN : TURN * 0.6;
        this.facing += steer * turnRate * h;
        if (!input.locked) rig.yaw = angleDamp(rig.yaw, this.facing, 2.2, h);

        if (this.grounded) this._rideStep(h, rig, steer);

        // ---------------------------------------------------------- jump
        if (input.jumpPressed) {
            if (this.grounded) {
                // Relative to the ground's own vertical speed: on a downhill
                // the snow is already falling away, so the pop is all air.
                this.vy = this._groundVy + JUMP_V;
                this._leaveGround();
                this.jumped = 1;
            } else if (this.jumpsLeft > 0) {
                this.jumpsLeft--;
                this.vy = Math.max(this.vy, 0) + DOUBLE_JUMP_V;
                this.jumped = 2;
            }
        }

        // ------------------------------------------------------ integrate
        this.position.x += this.velocity.x * h;
        this.position.z += this.velocity.z * h;

        const gy = this.terrain.heightAt(this.position.x, this.position.z);
        this.terrain.normalAt(this.position.x, this.position.z, this.groundNormal);
        this.groundY = gy;

        if (this.grounded) {
            // The snow's own vertical speed under a board moving at this
            // velocity, straight from the surface normal (no differencing, so
            // no frame-rate noise).
            const n = this.groundNormal;
            const gvy = -(n.x * this.velocity.x + n.z * this.velocity.z) / Math.max(n.y, 0.2);
            // Look a short way ahead: if the snow there is clearly below where
            // a ballistic board would be, the crest is throwing us. Lift off.
            const ax = this.position.x + this.velocity.x * LOOK_T;
            const az = this.position.z + this.velocity.z * LOOK_T;
            const ballistic = gy + gvy * LOOK_T - 0.5 * GRAVITY * LOOK_T * LOOK_T;
            const ahead = this.terrain.heightAt(ax, az);
            this.position.y = gy;
            this._groundVy = gvy;
            this.boardNormal.copyFrom(this.groundNormal);
            if (this.speed > 8 && ahead < ballistic - LIFT_GAP) {
                this.vy = gvy;
                this._leaveGround();
            }
        }

        if (!this.grounded) {
            this.airTime += h;
            this.vy -= GRAVITY * h;
            this.position.y += this.vy * h;
            if (this.position.y <= gy) {
                this.landImpact = Math.max(0, this._groundVy - this.vy);
                this.position.y = gy;
                this.grounded = true;
                this.jumpsLeft = 1;
                this._groundVy = 0;
                this.boardNormal.copyFrom(this.groundNormal);
                // A hard landing costs a little speed; a clean one costs none.
                const loss = Scalar.Clamp((this.landImpact - 6) * 0.015, 0, 0.25);
                this.velocity.x *= 1 - loss;
                this.velocity.z *= 1 - loss;
                rig.addTrauma(Math.min(0.5, this.landImpact * 0.03));
            }
        }
        this._prevGroundY = gy;
        this.air01 = expDamp(this.air01, this.grounded ? 0 : 1, this.grounded ? 14 : 8, h);

        // --------------------------------------------------- bookkeeping
        this.speed = Math.hypot(this.velocity.x, this.velocity.z);
        this.speed01 = Scalar.Clamp(this.speed / 19.5, 0, 1);

        this.acceleration.x = (this.velocity.x - this.prevVelocity.x) / h;
        this.acceleration.z = (this.velocity.z - this.prevVelocity.z) / h;

        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const latAcc = this.acceleration.x * rx + this.acceleration.z * rz;
        const leanWant = this.grounded ? Scalar.Clamp(latAcc / 26, -1, 1) : 0;
        this.lean = expDamp(this.lean, leanWant, 6.5, h);
        this.carve = expDamp(this.carve, leanWant, 9, h);
        this.edge = this.lean * 0.55;

        this.bodyYaw = this.facing + STANCE_YAW;
        this.streak01 = Scalar.Clamp((this.speed - 7) / 11, 0, 1);
    }

    _leaveGround() {
        this.grounded = false;
        this.airTime = 0;
        this._prevGroundY = null;
    }

    _rideStep(h, rig, steer) {
        // Camera shake only from a loaded edge at speed.
        const load = Math.abs(steer) * (this.speed / RIDE_MAX);
        if (load > 0.25) rig.addTrauma((load - 0.25) * 1.35 * h);

        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);

        // Gravity along the slope. The normal's horizontal part points down the
        // fall line, so facing along it pulls forward. (SNOWFLOW had this sign
        // reversed; its symmetric dunes hid it, a real grade does not.)
        this.terrain.normalAt(this.position.x, this.position.z, _n);
        const pull = (_n.x * fx + _n.z * fz) * SLOPE_PULL;

        let thrust = CRUISE + pull;
        if (input.moveZ > 0) thrust += TUCK;
        if (input.moveZ < 0) thrust -= BRAKE;

        this.velocity.x += fx * thrust * h;
        this.velocity.z += fz * thrust * h;

        // Edge grip: kill sideways velocity, but not entirely.
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const lat = this.velocity.x * rx + this.velocity.z * rz;
        const grip = Math.min(1, GRIP * h);
        this.velocity.x -= rx * lat * grip;
        this.velocity.z -= rz * lat * grip;

        // Quadratic drag, lighter in a tuck.
        const s = Math.hypot(this.velocity.x, this.velocity.z);
        if (s > 0.0001) {
            const k0 = input.moveZ > 0 ? 0.7 : 1;
            const drag = DRAG * k0 * s * s * 0.02 + 0.9;
            const k = Math.max(0, s - drag * h) / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
        if (s > RIDE_MAX) {
            const k = RIDE_MAX / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
    }
}

// ------------------------------------------------------------------ helpers

/** Shortest signed delta from a to b, wrapped to [-PI, PI]. */
export function angleDelta(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
}

/** Framerate-independent easing across the shortest arc. */
export function angleDamp(cur, target, rate, dt) {
    return cur + angleDelta(cur, target) * (1 - Math.exp(-rate * dt));
}
