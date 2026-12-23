/**
 * Rider physics: always on the board, on an endless downhill.
 *
 * Snow. The board carries momentum: gravity along the slope pulls it down the
 * fall line, the edge grips hard against sideways slip, and quadratic drag sets
 * a terminal speed that depends on the snow (fresh powder is slow, a packed old
 * track is fast). Crossing an old track's berm pops the board a little.
 *
 * Air. Ballistic. Air comes from a jump (hold to crouch and charge, release to
 * pop), from a kicker's lip, or from
 * the ground falling away faster than gravity can follow. Bumpers spin,
 * triggers flip. Classic uses the stick. Combine axes to go off-axis. Let go and the rotation finishes to the
 * next landable angle by itself; the skill is having enough air for it. Grab
 * buttons hold a grab. The landing is judged on how far the rotation is from a
 * clean angle: clean, sketchy (speed lost) or bail.
 *
 * Rails. Come down onto one while moving roughly along it and the board locks
 * to it: a 50-50 if the board is in line, a boardslide if it is across. Ride it
 * off the end or jump off.
 *
 * Derived from SNOWFLOW's surf controller (MIT); the walk mode is gone.
 */

import { Vector3, Matrix } from "@babylonjs/core/Maths/math.vector";
import { Scalar } from "@babylonjs/core/Maths/math.scalar";
import { latchTricks, input as padInput, rumble as padRumble } from "../core/input.js";
import { expDamp } from "../core/camera.js";
import { MILL } from "../core/course.js";
import { PipeRide } from "./pipeRide.js";
import { boardPressure } from "../terrain/contact.js";
import { crustCover, powderDepth } from "../terrain/drifts.js";
import { groomSD, whaleUnder } from "../terrain/groom.js";

/**
 * The controls the rider being updated reads. The player's controller reads
 * the pad (`core/input.js`); an AI rider sets `controller.input` to its own
 * object of the same shape (see src/npc/brain.js) and its rumble goes nowhere.
 * Bound at the top of `update` and `crash`, the only ways in from outside.
 */
let input = padInput;
let rumble = padRumble;
const noRumble = () => {};
function bindControls(ch) {
    input = ch.input || padInput;
    rumble = ch.input ? noRumble : padRumble;
}

const _n = new Vector3();
const _r = new Vector3();
const _ms = new Matrix();
const _mf = new Matrix();
const _roll = new Matrix();
const _rail = { x: 0, y: 0, z: 0 };

/**
 * Board speed limit, m/s (about 130 km/h). Drag sets the real top speed, and
 * it depends on the snow: about 25 m/s breaking fresh powder, about 31 riding
 * a packed old track, more in a tuck.
 */
const RIDE_MAX = 36;
/** Quadratic drag multiplier: fresh powder, and inside a packed track. */
const POWDER_DRAG = 1.4;
const TRACK_DRAG = 0.9;
/** Groomed corduroy runs fast; a snow-gun whale is heavy, wet and slow (terrain/groom.js). */
const GROOM_DRAG = 0.85;
const WHALE_DRAG = 2.3;
/** Vertical pop from crossing an old track's berm square-on, m/s. */
const BERM_HOP = 3.2;
/** Gravity's pull along the slope, scaled up from 9.8 for an arcade feel. */
const SLOPE_PULL = 26;
/** Small push on flats, so a dune trough never stalls the run. */
const CRUISE = 1.5;
const TUCK = 5.0;
const BRAKE = 14;
const DRAG = 0.42;
const TURN = 2.35; // rad/s at full steer
// Limit ordinary turning demand with speed. At 25 m/s the old 2.35 rad/s
// yaw command asked the snow to supply almost six times body weight sideways.
// Let a deliberate emergency carve pivot into a skid instead.
const CARVE_LIMIT = 20; // m/s², tune against the tightest Mill Creek approaches

const GRAVITY = 17;
/** Jump pop: a tap gives the low end, a full charge (CHARGE_T s) the high end. */
const JUMP_TAP = 4.8;
const JUMP_FULL = 10.6;
const CHARGE_T = 0.6;
// The rider alone can raise the board about 0.55 m on level snow. Park
// features and pipe walls keep their tuned approach and landing arcs.
const EARTH_G = 9.81;
// Assumed rider with gear and cold mountain air. CdA in m² falls as the
// rider tucks. See docs/research/ride-dynamics.md for calibration limits.
const AERO = 1.04 / (2 * 82);
const CDA_UPRIGHT = 0.55;
const CDA_TUCK = 0.48;
const OLLIE_TAP = 1.48;
const OLLIE_FULL = 3.30;

/**
 * Bunny hop: a tap pop (under HOP_TAP of a full charge) adds speed along the
 * board. Each hop in a burst is worth HOP_DECAY of the one before, a burst
 * ends after HOP_REST seconds without a hop, and nothing adds past HOP_CAP:
 * a burst is worth about 12 km/h. One tap per halfpipe crossing keeps a pipe
 * alive; hopping down a slope is still slower than riding it, because the
 * board gains nothing from the slope while it is in the air.
 */
const HOP_TAP = 0.35;
const HOP_REST = 1.2;
const HOP_GAIN = 0.95;
const HOP_DECAY = 0.72;
const HOP_CAP = 22;
/**
 * Perfect release: let go of a charged jump in this window (seconds of charge)
 * on the top of a kicker's ramp, Mario Kart mini-turbo style, for more height,
 * a style bump, and a speed boost on a clean landing.
 */
const PERFECT_LO = 0.45;
const PERFECT_HI = 0.55;
const PERFECT_LIFT = 1.2;
/** The landing boost: seconds, and extra push at its start, m/s^2. */
const BOOST_T = 1.4;
const BOOST = 6;
/** Crest test: how far ahead to look (s), and the clearance that means air (m). */
const LOOK_T = 0.12;
const LIFT_GAP = 0.12;

/**
 * Full-feature rotation, rad/s: 720 deg/s spins, 576 deg/s flips.
 * A charged open-slope ollie fits one 360. Big tricks need a feature.
 */
const SPIN_MAX = Math.PI * 4;
const FLIP_MAX = Math.PI * 3.2;
const OLLIE_SPIN = Math.PI * 3.25;
// A natural release needs about a metre of extra clearance to open flips.
const TRICK_CLEARANCE = 1.6;
/** Slowest a released rotation finishes at, rad/s. */
const FINISH_MIN = Math.PI * 1.4;
/** Stick past this counts as rotation input. */
const ROT_IN = 0.35;
/** Rider's center of mass above the board, metres: the trick pivot. */
const PIVOT_H = 0.85;

/** Landing judgment, radians off the nearest clean angle. */
const CLEAN_SPIN = 0.45; // 26 deg
const CLEAN_FLIP = 0.5;
const SKETCH_SPIN = 0.95; // 54 deg
const SKETCH_FLIP = 0.95;
const BAIL_TIME = 1.7;
const RIGHTING_TIME = 0.46;

function fallWeight(seconds) {
    const u = Scalar.Clamp(seconds / RIGHTING_TIME, 0, 1);
    return u * u * (3 - 2 * u);
}

// Manuals (nose and tail presses on the snow). Lean forward or back to ride on
// one end; a balance needle falls away from center faster the longer the press
// lasts, and shifting weight pushes it back. Hitting either end washes the rider out.
/** Board pitch at full press, radians. */
const PRESS_ANGLE = 0.2;
/** Contact point: the end of the board that stays on the snow, metres from center. */
const PRESS_HALF = 0.72;
/** A press shorter than this does not count as a trick. */
export const PRESS_MIN = 0.4;
/** Balance dynamics: instability, its growth per second, noise, steer push, damping. */
const BAL_FALL = 4.8;
const BAL_GROW = 0.34;
const BAL_NOISE = 3.9;
/** A hop off a bump this short does not end a manual. */
const PRESS_HOP = 0.4;
const BAL_STEER = 5.5;
const BAL_DAMP = 1.4;

/** Power carve (Advanced: stick plus the bumper on that side): turn rate multiple and braking. */
const POWER_TURN = 2.5;
const POWER_BRAKE = 0.9;
/** Released stick below this frees a latched axis (see `_takeOff`). */
const LATCH_FREE = 0.2;

/** Rail lock: horizontal reach (m) and the vertical window around the rail. */
const RAIL_FRICTION = 1.2;
/**
 * Rail balance: the manual's inverted pendulum turned sideways. The needle
 * falls away from center, a little faster the longer the grind, and steering
 * pushes it the way you steer; at either end the rider falls off. Slower to
 * fall than a manual, since a grind on a long lift cable lasts many seconds.
 */
const RAIL_BAL_FALL = 3.0;
const RAIL_BAL_GROW = 0.1;
const RAIL_BAL_NOISE = 3.4;
const RAIL_BAL_STEER = 5.0;
const RAIL_BAL_DAMP = 1.2;
/**
 * A hop off a rail with the stick held left or right goes that way, this far
 * (m) at full stick whatever the charge: the gap between a chairlift's two
 * ropes is 4.2 m on a double and 5.2 m on a quad, and each rope reaches 1 m.
 */
const RAIL_SIDE_HOP = 4.7;
/** Stick past this at the release steers the hop. */
const RAIL_SIDE_MIN = 0.35;
/**
 * A rail may move (`moving`, with the velocity of the point under the rider in
 * vx, vy, vz after `pointAt`): the rider is carried with it, slides along it at
 * a speed relative to it, and leaves with its velocity added. It may also set
 * how it rides: `entry` and `minSpeed` (slowest slide, landing and after),
 * `friction`, `brakes` (extra friction at full brake) and `shake` (how much
 * harder it is to balance on), what it pays (`worth`, `bonus`), and
 * `next(s, dir)`, the rail it hands over to from here, if any.
 */
const STILL = { vx: 0, vy: 0, vz: 0 };

/** Body yaw off the direction of travel: regular stance, chest to the right. */
export const STANCE_YAW = Math.PI * 0.46;

export class CharacterController {
    // Local device flushes are independent of the rider pose saved by replays.
    #cancelId;

    /**
     * @param {{ heightAt(x:number,z:number):number, normalAt(x:number,z:number,out:Vector3):Vector3 }} terrain
     */
    constructor(terrain) {
        this.terrain = terrain;
        this.mill = MILL;
        // The mode is fixed for a run. Tests can compare both glide models.
        this.realGlide = false;
        /** Controls: null reads the pad; an AI rider sets its own (see `bindControls`). */
        this.input = null;

        this.position = new Vector3(0, 0, 0);
        this.velocity = new Vector3(0, 0, 0);
        this.prevVelocity = new Vector3(0, 0, 0);
        this.acceleration = new Vector3(0, 0, 0);

        /**
         * What features add to the riding (features/): extra push along the
         * board (m/s^2), the board's top speed (m/s), and shares of the normal
         * gravity in the air and of the jump. Whoever sets one puts it back.
         */
        this.ext = { thrust: 0, cap: RIDE_MAX, gravity: 1, jump: 1 };
        /**
         * Something that holds the rider and moves them itself (a chairlift
         * they hang from): `{ step(h, ch, rig) }` sets position, velocity and
         * facing each frame in place of the physics. End it with `launchFrom`.
         */
        this.captor = null;
        /**
         * Set while a trick has the board off the feet (features/boost): it
         * cannot catch a rail, and touching the snow before it is over is a bail.
         */
        this.unfinished = false;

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
        /** Seconds since leaving the ground. */
        this.airTime = 0;
        /** Set for one frame on touchdown: downward speed at impact, m/s. */
        this.landImpact = 0;
        /** Set for one frame on a jump: 1 for the first, 2 for the double. */
        this.jumped = 0;
        /** What threw the rider into the air: "jump", "kicker", "crest", "berm", "rail", "pipe". */
        this.launch = "";

        /** Crouch for a charged jump, 0..1, eased. */
        this.crouch01 = 0;
        this._charge = 0;
        this._armed = false;
        /** Jump charge 0..1 while crouched, for the HUD, sound and rumble. */
        this.charge01 = 0;
        /** Set for one frame on a ground jump: the charge it left with, 0..1. */
        this.pop = -1;
        /**
         * Stick axes held when the board left the snow. A held axis does not
         * rotate the rider until it comes back near center, so holding W (tuck)
         * or a carve over a mogul does not throw a flip or a spin.
         */
        this._latchX = false;
        this._latchZ = false;
        /** Bail tumble rates, rad/s, decaying. */
        this._tumbleFlip = 0;
        this._tumbleSpin = 0;
        /** Set for one frame on a bail: 0..1 severity. */
        this.bailHit = 0;

        // -------------------------------------------------------- manuals
        /** Leaning on the snow: +1 on the front end (travel direction), -1 the back, 0 none. */
        this.pressDir = 0;
        /** The press eased, -1..1, for the pose. */
        this.press01 = 0;
        this.pressTime = 0;
        /** Balance needle, -1..1; reaching either end washes out. */
        this.balance = 0;
        this._balV = 0;
        /** A press that just ended, for one frame: { end, time, washout }. Else null. */
        this.pressReport = null;
        /** Hit something solid this frame: { what, hit }. Else null. */
        this.crashReport = null;

        // -------------------------------------------------------- tricks
        /** Accumulated spin about the board normal, radians (+ = clockwise from above). */
        this.spin = 0;
        /** Accumulated flip about the lateral axis, radians (+ = backflip). */
        this.flip = 0;
        this.spinRate = 0;
        this.flipRate = 0;
        /** Grab held now: 0 or a GRABS id. */
        this.grab = 0;
        this.grab01 = 0;
        /** Riding switch (backwards). Flips on every odd-180 landing. */
        this.switch = false;
        /** Rigid trick rotation for the figure and board, about `trickPivot`. */
        this.trickMatrix = Matrix.Identity();
        this.trickPivot = new Vector3();
        this.trickActive = false;
        /** Seconds left in a bail. */
        this.bail = 0;
        /** Per-jump stats, reset on takeoff. */
        this.jump = newJump();
        /** Landing or rail report for one frame, for the trick system. Else null. */
        this.report = null;

        // ---------------------------------------------------------- rails
        /** Park features (Park), set by main. */
        this.park = null;
        /** The rail being ridden, or null. */
        this.rail = null;
        this._railS = 0;
        this._railDir = 1;
        this._railSpeed = 0;
        this.railStyle = "";
        this._railStart = 0;
        this._railTime = 0;
        /** Rail balance needle, -1..1 (left to right); at either end the rider falls off. */
        this.railBal = 0;
        this._railBalV = 0;

        // ---------------------------------------------------------- board
        /** Board plane normal: the ground's on the snow, held in the air. */
        this.boardNormal = new Vector3(0, 1, 0);
        /** Edge angle, radians, positive = rolled onto the right edge. */
        this.edge = 0;
        /** Board base above the rider's reference point, metres. */
        this.boardLift = -0.02;

        this._groundVy = 0;
        this._prevGroundY = null;

        /** Old-track sensor (OldTracks), set by main. */
        this.tracks = null;
        this.crust = this.crustBreak = 0;
        /** Eased drag multiplier from the snow underfoot. */
        this.snowDrag = POWDER_DRAG;
        this.airGravity = GRAVITY;
        this._rollLoad = this._fore = this._compress = this._yawStep = 0;
        /** Absolute edge load 0..1 and slip across the board in m/s. */
        this.edgeLoad = this.edgeSlip = this.powder = 0;
        /** The snow underfoot: "powder", "groomed", "track" or "whale". */
        this.surface = "powder";
        /** Set for one frame when a berm hop fires: 0..1 strength. */
        this.bermHop = 0;
        /** Highest ground speed seen this session, m/s. */
        this.topSpeed = 0;
        /** Halfpipe riding: its own unrolled physics (see pipeRide.js). */
        this.pipeRide = new PipeRide(this, { GRAVITY, JUMP_TAP, JUMP_FULL, CHARGE_T, PIVOT_H });
    }

    /**
     * @param {number} dt
     * @param {import("../core/camera.js").CameraRig} rig
     */
    update(dt, rig) {
        if (!this.input && this.#cancelId !== padInput.cancelId) {
            this.#cancelId = padInput.cancelId;
            this.cancelCharge();
        }
        this.crustBreak = 0;
        // Paused (the overlay's freeze): nothing moves, and nothing divides by 0.
        // One-frame reports must not be read again on every frame of the pause.
        if (!(dt > 0)) {
            this.report = this.pressReport = this.crashReport = null;
            this.perfect = false;
            this.bailHit = 0;
            return;
        }
        this.crust = 0;
        bindControls(this);
        const h = Math.min(dt, 1 / 30);
        this.prevVelocity.copyFrom(this.velocity);
        this.landImpact = 0;
        this._clock = (this._clock || 0) + h;
        // Jump held through a tweak, still held on landing, is not a new
        // charge: the next jump waits for a fresh press.
        if (!input.jumpHeld) this._tweakHeld = false;
        this.jumped = 0;
        this.thud = 0;
        this._rig = rig;
        this.bermHop = 0;
        this.boostStart = false;
        this.report = null;
        this.pressReport = null;
        this.crashReport = null;
        this.pop = -1;
        this.bailHit = 0;
        if (this.bail > 0) this.bail = Math.max(0, this.bail - h);
        const bailing = this.bail > 0;

        if (this.captor) {
            if (this.pressDir) this._endPress(false);
            this.perfect = false;
            this.lipZone = false;
            this.charge01 = 0;
            this.captor.step(h, this, rig);
            this._finish(h);
            return;
        }

        // ------------------------------------------------------- steering
        // Keys or stick steer on the snow and spin in the air (see _airStep).
        // The mouse only looks around (see CameraRig), it never steers.
        const steer = bailing ? 0 : Scalar.Clamp(input.moveX, -1, 1);
        this._pressStep(h, steer, bailing, rig);
        // A shorter contact edge limits steering on one end.
        // A power carve turns two and a half times as hard.
        this.powerCarve = this.grounded && !this.pressDir && !bailing && this.speed > 3 ? input.powerCarve : 0;
        const turnK = this.pressDir ? 0.35 : this.powerCarve ? POWER_TURN : 1;
        if (this.grounded) {
            // Preserve quick edge sets at low speed and small inputs at speed.
            const rate = steer * TURN * turnK;
            const limit = CARVE_LIMIT / Math.max(1, this.speed);
            this._yawStep = h * (this.powerCarve ? rate : Scalar.Clamp(rate, -limit, limit));
            this.facing += this._yawStep;
        }
        const pipeYaw = this.pipeRide.camYaw();
        // A rider can roll backward while still pointing uphill. Keep
        // the last direction through a stop instead of flipping at zero.
        const forward = Math.sin(this.facing) * this.velocity.x + Math.cos(this.facing) * this.velocity.z;
        if (forward < -2) this._reverseView = true;
        if (forward > 1 || this.rail) this._reverseView = false;
        rig.followHeading = pipeYaw ?? (this.facing + (this._reverseView ? Math.PI : 0));
        rig.chaseYaw = angleDamp(rig.chaseYaw, rig.followHeading, this.rail ? 4 : 2.2, h);

        // A charge carried through a launch is dropped once the button is let go.
        if (!input.jumpHeld) this._carry = 0;
        if (this.rail) {
            this._railStep(h, rig);
            this.charge01 = this._armed && this.rail ? this._charge / CHARGE_T : 0;
            this.crouch01 = expDamp(this.crouch01, this.rail && input.jumpHeld ? 0.4 + 0.6 * this.charge01 : 0, 12, h);
            this._finish(h);
            return;
        }
        // In a halfpipe the snow is ridden unrolled; the pipe has its own step.
        if (this.grounded && this.pipeRide.engage() && this.pipeRide.step(h, rig, steer, bailing)) return;

        if (this.grounded) this._rideStep(h, rig, steer);

        // ---------------------------------------------------------- jump
        // Hold to crouch and charge, release to pop. There is no double jump.
        this.perfect = false;
        this.lipZone = this.grounded && !!this.park?.lipZone(this.position.x, this.position.z);
        if (this.grounded && !bailing && !this._tweakHeld) {
            if (input.jumpHeld || input.jumpPressed) {
                this._armed = true;
                this._charge = Math.min(CHARGE_T, this._charge + h);
            }
            if (this._armed && (input.jumpReleased || !input.jumpHeld)) {
                // Ease-in curve: the last of the charge is worth the most, so
                // holding it pays and a tap stays a small ollie.
                const c = this._charge / CHARGE_T;
                const k = c * (0.55 + 0.45 * c);
                const perfect = this.lipZone && this._charge >= PERFECT_LO && this._charge <= PERFECT_HI;
                this.pushHop(this.hopGain(c));
                const kicker = this.park?.kickerAt(this.position.x, this.position.z);
                if (kicker || this.ext.jump !== 1 || perfect) {
                    this.vy = (this._groundVy + (JUMP_TAP + (JUMP_FULL - JUMP_TAP) * k) * this.ext.jump) * (perfect ? PERFECT_LIFT : 1);
                    this._takeOff(kicker ? "kicker" : "jump");
                } else {
                    // Project the release along the current tangent, even on
                    // the first frame after a teleport or another landing.
                    const v = this.velocity;
                    this._pop(k, -(_n.x * v.x + _n.z * v.z) / Math.max(_n.y, 0.2));
                }
                this.jump.perfect = perfect;
                this.perfect = perfect;
                if (perfect) {
                    rig.addTrauma(0.25);
                    rig.fovKick?.(0.09);
                    rumble(0.6, 1, 140);
                }
                this.jumped = 1;
                this.pop = c;
                rig.addTrauma(0.06 + 0.22 * c);
                rig.fovKick?.(0.035 + 0.07 * c);
                rumble(0.25 + 0.55 * c, 0.2, 90);
            } else if (this._armed) {
                // Charging: a building buzz, and a tick when it is full.
                const c = this._charge / CHARGE_T;
                if (c >= 1 && this.charge01 < 1) rumble(0.35, 0.5, 70);
                else if (Math.random() < 0.25) rumble(0, 0.08 + 0.3 * c, 40);
            }
        }
        this.charge01 = this._armed && (this.grounded || this.rail) ? this._charge / CHARGE_T : 0;
        this.crouch01 = expDamp(
            this.crouch01, this.grounded && input.jumpHeld ? 0.4 + 0.6 * (this._charge / CHARGE_T) : 0, 12, h
        );

        // ------------------------------------------------------ integrate
        const px = this.position.x, py = this.position.y, pz = this.position.z;
        this.position.x += this.velocity.x * h;
        this.position.z += this.velocity.z * h;

        // Old tracks: a packed floor to run in, and berms that pop the board.
        let crossed = 0;
        if (this.tracks) {
            this.tracks.sense(this);
            crossed = this.tracks.crossed;
            // Other riders' fresh lines are tracks too (npc/wakes.js).
            if (this.wakes) {
                this.wakes.sense(this, px, pz);
                crossed = Math.max(crossed, this.wakes.crossed);
            }
            const px0 = this.position.x, pz0 = this.position.z;
            const surface = whaleUnder(px0, pz0) ? "whale"
                : this.tracks.inTrack ? "track"
                : groomSD(px0, pz0) < 0 ? "groomed" : "powder";
            const powder = surface === "powder" && !this.pipeRide.active ? powderDepth(px0, pz0) : 0;
            const pack = this.terrain.deform?.snowpack;
            let packed = 0;
            if (pack?.enabled) {
                pack.follow(px0, pz0);
                if (surface === "powder") packed = pack.packed?.(px0, pz0) || 0;
                const cover = powder > 0.54 && this.grounded && this.surf > 0.02 && !this.rail && !this.onWater && !this.park?.pipeAt(px0, pz0)
                    ? crustCover(powder) : 0;
                const { x: vx, z: vz } = this.velocity;
                const lateral = vx * Math.cos(this.facing) - vz * Math.sin(this.facing);
                const skid = Math.abs(lateral) / Math.max(1, Math.hypot(vx, vz));
                const pressure = boardPressure(Math.abs(this.carve), skid, 0, bailing);
                this.crustBreak = pack.load(px0, pz0, cover, pressure, h);
                this.crust = pack.intact;
            }
            this.powder = powder * (1 - packed);
            const loose = POWDER_DRAG * (0.92 + 0.20 * powder - 0.28 * this.crust);
            const want = surface === "whale" ? WHALE_DRAG : surface === "track" ? TRACK_DRAG
                : surface === "groomed" ? GROOM_DRAG
                : this.pipeRide.active ? POWDER_DRAG : loose + (TRACK_DRAG - loose) * packed;
            this.snowDrag = expDamp(this.snowDrag, want, want < this.snowDrag ? 6 : 2.5, h);
            if (this.grounded && !this.rail) {
                // Plowing into a whale: one heavy thump. Fresh corduroy: a fine,
                // steady buzz from the ridges under the edge.
                if (surface === "whale" && this.surface !== "whale" && this.speed > 5) rumble(0.5, 0.6, 160);
                else if (surface === "groomed" && this.speed > 6 && Math.random() < 0.3) {
                    rumble(0, 0.05 + 0.1 * Math.min(1, this.speed / 25), 40);
                }
            }
            this.surface = surface;
        }

        const gy = this.terrain.heightAt(this.position.x, this.position.z);
        this.terrain.normalAt(this.position.x, this.position.z, this.groundNormal);
        this.groundY = gy;
        let leftCrest = false;

        if (this.grounded) {
            // The snow's own vertical speed under a board moving at this
            // velocity, straight from the surface normal (no differencing, so
            // no frame-rate noise).
            const n = this.groundNormal;
            const gvy = -(n.x * this.velocity.x + n.z * this.velocity.z) / Math.max(n.y, 0.2);
            // Look a short way ahead: if the snow there is clearly below where
            // a ballistic board would be, the crest (or a kicker's lip) is
            // throwing us. Lift off.
            // On a kicker look only half a metre ahead, so the board leaves
            // from the lip at the lip's angle instead of a few metres early.
            const onKick = this.park && this.park.kickerAt(this.position.x, this.position.z);
            // Never less than one step, or a fast board steps right across the lip.
            const T = onKick ? Math.min(LOOK_T, Math.max(0.5 / Math.max(this.speed, 1), 1.1 * h)) : LOOK_T;
            const ax = this.position.x + this.velocity.x * T;
            const az = this.position.z + this.velocity.z * T;
            const gravity = (this.realGlide && !onKick ? EARTH_G : GRAVITY) * this.ext.gravity;
            const ballistic = gy + gvy * T - 0.5 * gravity * T * T;
            const ahead = this.terrain.heightAt(ax, az);
            this.position.y = gy;
            this._groundVy = gvy;
            this.boardNormal.copyFrom(this.groundNormal);
            if (this.mill && this.speed > 8 && !bailing && ahead < ballistic - 0.02) {
                // This lip can still point downhill. Project the previous
                // contact along its true tangent rather than the softened
                // board normal and release only when it clears the snow.
                const dx = 0.003 * this.velocity.x, dz = 0.003 * this.velocity.z;
                const tangent = (this.terrain.heightAt(px + dx, pz + dz) - this.terrain.heightAt(px - dx, pz - dz)) / 0.006;
                const contact = py + (tangent - gravity * h * 0.5) * h;
                // A gap of a few microns can open and close within a
                // single tick. Require 1 m/s² of separation acceleration
                // before releasing so the same lip cannot score twice.
                if (contact > gy + 0.5 * h * h && py + (tangent - gravity * (h + T) * 0.5) * (h + T) > ahead + 0.015) {
                    this.position.y = contact;
                    this.vy = tangent - gravity * h;
                    this._takeOff("crest");
                    leftCrest = true;
                }
            } else if (!this.mill && this.speed > 8 && ahead < ballistic - LIFT_GAP) {
                this.vy = gvy;
                const k = this.park?.kickerAt(this.position.x, this.position.z);
                this._takeOff(k ? "kicker" : "crest");
            } else if (crossed > 0 && this.speed > 6 && !onKick) {
                // Hitting a berm: a little hop and a little speed lost.
                const k = crossed * Math.min(1, this.speed / 18);
                this.vy = gvy + BERM_HOP * k;
                this.velocity.x *= 1 - 0.035 * k;
                this.velocity.z *= 1 - 0.035 * k;
                this.bermHop = k;
                this._takeOff("berm");
                rumble(0.15 * k, 0.35 * k, 90);
            }
            // Riding straight into a rail's feed: onto the rail.
            if (this.grounded && this.park && !bailing && this._tryRail(px, py, pz, rig)) {
                this._finish(h);
                return;
            }
        }

        if (!this.grounded && !leftCrest) {
            this.airTime += h;
            const dv = this.airGravity * this.ext.gravity * h;
            this.vy -= dv;
            this.position.y += (this.vy + (this.mill || this.airGravity === EARTH_G ? dv * 0.5 : 0)) * h;
            this._airStep(h);
            this.pipeRide.airStep(h);
            // Coming down onto a rail?
            if (this.park && !bailing && this.vy < 2 && this._tryRail(px, py, pz, rig)) {
                this._finish(h);
                return;
            }
            if (this.position.y <= gy) {
                this._land(gy, rig);
                this.pipeRide.landed();
                const pack = this.terrain.deform?.snowpack;
                if (pack?.enabled && this.tracks && this.surface === "powder" && this.landImpact > 2 &&
                    !this.park?.pipeAt(this.position.x, this.position.z) && !this.onWater) {
                    const { x, z } = this.position;
                    const pressure = boardPressure(Math.abs(this.carve), 0, Math.min(1, this.landImpact / 13), this.bail > 0);
                    this.crustBreak = pack.load(x, z, crustCover(powderDepth(x, z)), pressure, 0);
                    this.crust = pack.intact;
                }
            }
        }
        this._prevGroundY = gy;
        this._finish(h);
    }

    // ------------------------------------------------------------------ air

    /**
     * Nose and tail manuals. Lean (stick up or down on the snow, Q or E) to
     * ride on one end. The front end, in the travel direction, is the nose
     * when riding regular and the tail when riding switch.
     */
    _pressStep(h, steer, bailing, rig) {
        const lean = input.lean || 0;
        // A crest or berm hop of under PRESS_HOP seconds keeps the press going.
        const hop = !this.grounded && (this.launch === "crest" || this.launch === "berm") && this.airTime < PRESS_HOP;
        const can = (this.grounded || hop) && !this.rail && !this.pipeRide.active && !bailing && this.speed > 2.5;
        const dir = can && Math.abs(lean) > 0.5 ? Math.sign(lean) : 0;
        if (dir !== this.pressDir) {
            if (this.pressDir) this._endPress(false);
            if (dir) {
                this.pressDir = dir;
                this.pressTime = 0;
                this.balance = (Math.random() - 0.5) * 0.12;
                this._balV = 0;
            }
        }
        if (this.pressDir && this.grounded) {
            this.pressTime += h;
            // An inverted pendulum: it falls away from center, faster as the
            // press goes on. Advanced and keyboard can balance fore/aft
            // independently of steering. Classic keeps its horizontal axis.
            const adjust = input.pressBalance ?? steer;
            const fall = BAL_FALL * (1 + BAL_GROW * this.pressTime);
            this._balV += (this.balance * fall + (Math.random() - 0.5) * BAL_NOISE + adjust * BAL_STEER) * h;
            this._balV *= Math.exp(-BAL_DAMP * h);
            this.balance += this._balV * h;
            if (Math.abs(this.balance) >= 1) this._washOut(rig);
        }
        this.press01 = expDamp(this.press01, this.pressDir, 12, h);
        if (Math.abs(this.press01) < 1e-3 && !this.pressDir) this.press01 = 0;
    }

    /** Which end of the board a lean puts down: "Nose" or "Tail". */
    _pressEnd(dir) {
        return (dir > 0) !== this.switch ? "Nose" : "Tail";
    }

    _endPress(washout) {
        if (!this.pressDir) return;
        if (washout || this.pressTime >= PRESS_MIN) {
            this.pressReport = { end: this._pressEnd(this.pressDir), time: this.pressTime, washout, switch0: this.switch };
        }
        this.pressDir = 0;
        this.balance = 0;
        this._balV = 0;
    }

    /**
     * Ran into something solid (a light tower): stopped dead, bounced off
     * along `nx, nz` (the push-out direction), and down hard.
     * @param {string} what for the trick log
     * @param {number} nx @param {number} nz unit push-out direction
     */
    crash(what, nx, nz, rig) {
        if (this.bail > 0) return;
        bindControls(this);
        const into = -(this.velocity.x * nx + this.velocity.z * nz);
        const hit = Scalar.Clamp(0.45 + Math.max(0, into) / 22, 0.45, 1);
        if (this.pressDir) this._endPress(false);
        this.bail = BAIL_TIME;
        this.bailHit = hit;
        // Into a rider (or a rider's fist) shoulder-first; into a tree or a
        // tower, square-on is the chest, and a really hard one is the head.
        const rider = /rider|Knocked/i.test(what);
        const site = hit > 0.85 && Math.random() < 0.5 ? "head"
            : rider ? (Math.random() < 0.6 ? "shoulder" : "chest")
            : into > 9 ? "chest" : "shoulder";
        this.crashReport = { what, hit, site };
        this._startTumble(hit);
        const side = nx * Math.cos(this.facing) - nz * Math.sin(this.facing);
        if (Math.abs(side) > 0.12) this._fallSide = -Math.sign(side);
        // Bounce back off it with a fraction of the speed.
        const k = Math.max(0, into);
        this.velocity.x = (this.velocity.x + nx * k * 1.35) * 0.35;
        this.velocity.z = (this.velocity.z + nz * k * 1.35) * 0.35;
        // A glancing collision folds the leading shoulder instead of
        // always throwing the rider through a complete forward roll.
        const square = Scalar.Clamp(into / Math.max(this.speed, 1), 0, 1);
        this._fallAge = 0.28 * (1 - square);
        this._tumbleFlip = -(2.4 + 12.9 * hit * square);
        this._tumbleSpin = (Math.random() - 0.5) * 8;
        rig.addTrauma(0.9 + 0.4 * hit);
        rig.fovKick?.(-0.1 * hit);
        rumble(1, 1, 320);
        const late = rumble;
        setTimeout(() => late(0.8 * hit, 0.6, 200), 280);
    }

    /** Lost the balance: over the nose or onto the tail, and down. */
    _washOut(rig) {
        const dir = this.pressDir;
        this._endPress(true);
        this.bail = BAIL_TIME * 0.7;
        this.bailHit = 0.4;
        // Over the nose, hands out first; onto the tail, the tailbone.
        this.bailSite = dir > 0 ? "wrist" : "tailbone";
        this._startTumble(0.4);
        this._tumbleFlip = -dir * Math.PI * 2.4;
        this._tumbleSpin = (Math.random() - 0.5) * 3;
        this.velocity.x *= 0.5;
        this.velocity.z *= 0.5;
        rig.addTrauma(0.6);
        rumble(0.9, 0.8, 220);
    }

    /** One ordinary release on open snow or the floor of a halfpipe. */
    _pop(k, tangent) {
        this.vy = tangent + OLLIE_TAP + (OLLIE_FULL - OLLIE_TAP) * k;
        this._takeOff("jump");
        this.airGravity = EARTH_G;
        // Predict near the end of a full hop. Long natural drops can earn
        // inversions but never switch gravity midway through the motion.
        const t = 0.62, p = this.position, v = this.velocity;
        const floor = this.terrain.heightAt(p.x + v.x * t, p.z + v.z * t);
        this._ollie = p.y + (this.vy - 0.5 * EARTH_G * this.ext.gravity * t) * t - floor < TRICK_CLEARANCE;
    }

    _takeOff(why) {
        // Popped off the front end with a jump: a nollie.
        const nollie = why === "jump" && this.pressDir > 0;
        if (why !== "crest" && why !== "berm") this._endPress(false);
        this.grounded = false;
        this.airTime = 0;
        this._prevGroundY = null;
        // A berm or a crest is not a jump: a charge being held survives it, and
        // if the button is let go in the air the jump fires on touchdown.
        if (why !== "berm" && why !== "crest") {
            // A charge still held (rolling off a rail's feed ramp, say) is
            // kept aside: landing on a rail picks it back up.
            this._carry = why !== "jump" && input.jumpHeld ? Math.max(this._charge, this._carry || 0) : 0;
            this._armed = false;
            this._charge = 0;
        }
        this.launch = why;
        this.airGravity = this.realGlide && why === "crest" ? EARTH_G : GRAVITY;
        this._ollie = false;
        this._trim = 0;
        // A launch kicker (a cable kicker, a ramp before a tower or a stand of
        // trees) sets its own throw; null on any other kicker.
        if (why === "kicker") {
            const vy = this.park?.launch?.(this.position, this.velocity, GRAVITY * this.ext.gravity, this.vy) ?? null;
            if (vy !== null) this.vy = Math.max(this.vy, vy);
        }
        this.spinRate = 0;
        this.flipRate = 0;
        // Spin and flip keep whatever residue a sketchy landing left: zero them.
        this.spin = 0;
        this.flip = 0;
        this.jump = newJump();
        this.jump.x0 = this.position.x;
        this.jump.z0 = this.position.z;
        this.jump.y0 = this.position.y;
        this.jump.switch0 = this.switch;
        this.jump.launch = why;
        // A deliberate jump lets a held carve pre-wind the spin (SSX does the
        // same). Everything else, and W/S always, needs a fresh input.
        if (input === padInput) latchTricks(why === "jump");
        this._latchX = why !== "jump" && Math.abs(rotX()) > ROT_IN;
        this._latchZ = Math.abs(rotZ()) > ROT_IN;
        this.jump.parts.push(newPart(this.switch));
        this.jump.nollie = nollie;
    }

    /**
     * Into the air from here at this velocity, letting go of whatever held the
     * rider. `why` names the launch in the report ("jump", "kicker", "lift").
     */
    launchFrom(why, vx, vy, vz) {
        if (why === "place") {
            this.cancelCharge();
            this.pipeRide.active = false;
            this.pipeRide.air = null;
            this.pipeRide.drift = this.pipeRide.tilt = this.pipeRide.angle = 0;
            this.pipeRide._uphill = false;
            this.edgeLoad = this.edgeSlip = this.powder = 0;
            this._rollLoad = this._fore = this._compress = this._yawStep = 0;
            this._reverseView = false;
        }
        this.captor = null;
        this.rail = null;
        this.bail = 0;
        this.velocity.set(vx, 0, vz);
        this.speed = Math.hypot(vx, vz);
        if (this.speed > 1) this.facing = Math.atan2(vx, vz);
        this._takeOff(why);
        this.vy = vy;
    }

    _airStep(h) {
        const j = this.jump;
        j.maxClear = Math.max(j.maxClear, this.position.y - this.groundY);

        const bailing = this.bail > 0;
        const ax = rotX(), az = rotZ();
        // After takeoff the input poll masks individual held controls.
        // Release the composite guard so a fresh second source still works.
        if (input === padInput && this.airTime > h && input.filteredAir) this._latchX = this._latchZ = false;
        if (this._latchX && Math.abs(ax) < LATCH_FREE) this._latchX = false;
        if (this._latchZ && Math.abs(az) < LATCH_FREE) this._latchZ = false;
        const ix = bailing || this._latchX ? 0 : ax;
        const iy = bailing || this._latchZ ? 0 : -az; // stick back (S) = backflip = +flip
        const spinIn = Math.abs(ix) > ROT_IN ? ix : 0;
        if (j.maxClear >= TRICK_CLEARANCE) this._ollie = false;
        // A small pop can be boned out, never auto-completed into a flip.
        // Weight changes the board pitch without adding scored rotation.
        const trim = bailing ? 0 : (input.weight || (this._ollie ? -iy : 0));
        this._trim = expDamp(this._trim, trim * 0.28, 12, h);
        const flipIn = !this._ollie && Math.abs(iy) > ROT_IN ? iy : 0;

        // One air can hold several tricks: a new rotation started after the
        // last one finished is a new part ("BS 360, then a Backflip").
        let part = j.parts[j.parts.length - 1];
        const idle = this.spinRate === 0 && this.flipRate === 0;
        if ((spinIn || flipIn) && idle && (this.spin !== part.spin0 || this.flip !== part.flip0)) {
            part.done = true;
            // Stance for the new part: switch if the spin so far ends backwards.
            const halves = Math.round(this.spin / Math.PI);
            part = newPart(j.switch0 !== (halves % 2 !== 0), this.spin, this.flip);
            j.parts.push(part);
        }

        const s = rotate(this.spin, this.spinRate, spinIn, this._ollie ? OLLIE_SPIN : SPIN_MAX, Math.PI, h);
        this.spin = s.angle;
        this.spinRate = s.rate;
        const f = rotate(this.flip, this.flipRate, flipIn, FLIP_MAX, Math.PI * 2, h);
        this.flip = f.angle;
        this.flipRate = f.rate;
        if (this.spinRate !== 0 && this.flipRate !== 0) {
            j.offAxisTime += h;
            part.offAxisTime += h;
        }
        j.maxSpin = Math.max(j.maxSpin, Math.abs(this.spin));
        j.maxFlip = Math.max(j.maxFlip, Math.abs(this.flip));

        // Grabs: hold the button to hold the grab.
        const g = bailing ? 0 : input.grab;
        if (g && g !== this.grab) {
            const gr = { id: g, t: 0 };
            j.grabs.push(gr);
            part.grabs.push(gr);
        }
        if (g && j.grabs.length) {
            const gr = j.grabs[j.grabs.length - 1];
            gr.t += h;
            // Jump held in the air is the tweak: the grab pushed further.
            if (input.jumpHeld) gr.tw = (gr.tw || 0) + h;
        }
        this.grab = g;
        this.tweak = !!g && input.jumpHeld;
    }

    /**
     * Speed a pop adds as a bunny hop, m/s (0 when it is not one), and the
     * chain bookkeeping. `c` is the charge, 0..1. The pipe calls it too.
     */
    hopGain(c) {
        if (c > HOP_TAP) return 0;
        if (this._clock - (this._hopAt ?? -9) > HOP_REST) this.hopChain = 0;
        const gain = HOP_GAIN * HOP_DECAY ** (this.hopChain || 0);
        this.hopChain = (this.hopChain || 0) + 1;
        this._hopAt = this._clock;
        return Math.max(0, Math.min(gain, HOP_CAP - this.speed));
    }

    cancelCharge() {
        this._charge = this._carry = this.charge01 = 0;
        this._armed = this._tweakHeld = false;
        this.pipeRide.cancelIntent();
    }

    pushHop(gain) {
        if (!gain || input.brake > 0.15) return;
        const v = this.velocity;
        const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
        const speed = Math.hypot(v.x, v.z);
        const blend = v.x * fx + v.z * fz > 0 ? Math.min(1, speed / 2) : 0;
        // Push toward the board's nose from rest, even during rollback.
        const along = speed ? blend / speed : 0;
        v.x += (fx * (1 - blend) + v.x * along) * gain;
        v.z += (fz * (1 - blend) + v.z * along) * gain;
    }

    /** A bail's body is thrown up off the snow, to bounce a few times. */
    _startTumble(hit) {
        this._fallSide = this.switch ? -1 : 1;
        this._fallAge = 0;
        this._tumbleLift = 0;
        // Keep early contact close to the snow. A high, long free flight
        // reads as a second jump before any part of the rider gives way.
        this._tumbleVy = 0.8 + 2.5 * hit;
    }

    /**
     * The tumbling body bounces: each touchdown is a thud (sound, snow,
     * camera, rumble), costs some speed and kicks the tumble a new way, and
     * each bounce is lower until it lies still.
     */
    _tumbleBounce(h) {
        if (!(this._tumbleVy > 0) && !(this._tumbleLift > 0)) return;
        // Solve the exact impact instant. Stepping beyond the snow first
        // changed the impact speed and sometimes added a bounce at 30 Hz.
        const vy = this._tumbleVy, lift = this._tumbleLift;
        this._tumbleLift = lift + (vy - 0.5 * GRAVITY * h) * h;
        this._tumbleVy = vy - GRAVITY * h;
        if (this._tumbleLift <= 0) {
            const v = Math.sqrt(vy * vy + 2 * GRAVITY * lift);
            this._tumbleLift = 0;
            this.thud = Math.min(1, v / 6);
            if (v > 1.2) {
                const remain = Math.max(0, h - (vy + v) / GRAVITY);
                const rebound = v * 0.42;
                this._tumbleLift = (rebound - 0.5 * GRAVITY * remain) * remain;
                this._tumbleVy = rebound - GRAVITY * remain;
                this._tumbleSpin += (Math.random() - 0.5) * 6 * this.thud;
                this._tumbleFlip *= 0.8;
                this.velocity.x *= 1 - 0.12 * this.thud;
                this.velocity.z *= 1 - 0.12 * this.thud;
            } else {
                this._tumbleVy = 0;
            }
            this._rig?.addTrauma(0.25 + 0.45 * this.thud);
            rumble(0.5 + 0.5 * this.thud, 0.7 * this.thud, 110);
        }
        this.position.y += this._tumbleLift;
    }

    _land(gy, rig, impact) {
        const j = this.jump;
        if (this.tweak && input.jumpHeld) this._tweakHeld = true;
        // Relative approach speed perpendicular to the landing, independent
        // of takeoff angle. Remove the last fraction of a step below the plane.
        if (impact === undefined) {
            const n = this.groundNormal;
            const closing = -(n.x * this.velocity.x + n.y * this.vy + n.z * this.velocity.z);
            const extra = 2 * this.airGravity * this.ext.gravity * n.y * n.y * (gy - this.position.y);
            impact = closing > 0 ? Math.sqrt(Math.max(0, closing * closing - extra)) : 0;
        }
        this.landImpact = impact;
        this._compress = Scalar.Clamp((impact - 2) / 9, 0, 1);
        this.position.y = gy;
        this.grounded = true;
        this._groundVy = 0;
        // Still holding a charge carried through the launch: keep charging.
        if (this._carry && input.jumpHeld) {
            this._armed = true;
            this._charge = this._carry;
        }
        this._carry = 0;
        this.boardNormal.copyFrom(this.groundNormal);

        // Judge the rotation against the nearest clean angle.
        const spinN = Math.round(this.spin / Math.PI);
        const flipN = Math.round(this.flip / (Math.PI * 2));
        const spinErr = Math.abs(this.spin - spinN * Math.PI);
        const flipErr = Math.abs(this.flip - flipN * Math.PI * 2);
        let grade = "clean";
        if (spinErr > SKETCH_SPIN || flipErr > SKETCH_FLIP || this.unfinished) grade = "bail";
        else if (spinErr > CLEAN_SPIN || flipErr > CLEAN_FLIP || this.grab) grade = "sketchy";

        // A hard landing costs a little speed; a sketchy one more; a bail most.
        let loss = Scalar.Clamp((this.landImpact - 10) * 0.012, 0, 0.2);
        if (grade === "sketchy") loss = Math.max(loss, 0.18);
        if (grade === "bail") loss = 0.72;
        const speedIn = this.speed;
        this.velocity.x *= 1 - loss;
        this.velocity.z *= 1 - loss;
        // A perfect pop landed clean: the mini-turbo.
        if (j.perfect && grade === "clean") {
            this._boost = BOOST_T;
            this.boostStart = true;
        }

        // Parts are measured before the landing trims the angles.
        const parts = partsReport(j, this.spin, this.flip);

        if (grade === "bail") {
            this.bail = BAIL_TIME;
            // Slammed: the body keeps the rotation it came in with and
            // cartwheels down the hill, slowing.
            const hit = Scalar.Clamp(0.35 + speedIn / 45 + this.landImpact / 35, 0.35, 1);
            this.bailHit = hit;
            // What met the snow first, from how far round the body still was.
            const fl = wrapPi(this.flip);
            this.bailSite = Math.abs(fl) > 2.3 ? "head"
                : Math.abs(fl) > 0.8 ? (fl > 0 ? "back" : "chest")
                : spinErr > 0.8 ? "shoulder"
                : hit > 0.6 ? "knee" : "hip";
            this._startTumble(hit);
            const fr = this.flipRate || Math.sign(this.flip || 1) * FLIP_MAX * 0.5;
            this._tumbleFlip = Math.sign(fr) * Math.PI * (2.2 + 2.6 * hit);
            this._tumbleSpin = (this.spinRate || (Math.random() - 0.5) * 6) * 0.6;
            rig.addTrauma(0.75 + 0.5 * hit);
            rig.fovKick?.(-0.08 * hit);
            rumble(1, 1, 260);
            const late = rumble;
            setTimeout(() => late(0.9 * hit, 0.5, 180), 300);
        } else {
            rig.addTrauma(Math.min(0.5, this.landImpact * 0.025));
            rumble(Math.min(1, this.landImpact / 16), 0.3, 120);
        }

        // Landed backwards: ride switch. Keep the small error and ease it out.
        if (grade !== "bail" && spinN % 2 !== 0) this.switch = !this.switch;
        if (grade !== "bail") {
            this.spin -= spinN * Math.PI;
            this.flip -= flipN * Math.PI * 2;
        }
        this.spinRate = 0;
        this.flipRate = 0;
        this.grab = 0;

        this.report = {
            kind: "air",
            grade,
            launch: j.launch,
            airTime: this.airTime,
            distance: Math.hypot(this.position.x - j.x0, this.position.z - j.z0),
            height: j.maxClear,
            drop: j.y0 - gy,
            spin: spinN * 180,
            flips: flipN,
            offAxis: j.offAxisTime > 0.12,
            grabs: j.grabs,
            switch0: j.switch0,
            perfect: !!j.perfect,
            nollie: !!j.nollie,
            speed: this.speed,
            parts,
        };
    }

    // ---------------------------------------------------------------- rails

    _tryRail(px, py, pz, rig) {
        if (this.bail > 0 || this.unfinished) return false;
        let hit = this.park.railContact(px, py, pz, this.position, this.velocity, this.vy, this.grounded);
        // Other rail sources (the lift cables) answer the same question.
        for (const src of this.railSources || []) {
            if (!hit) hit = src.railContact(px, py, pz, this.position, this.velocity, this.vy, this.grounded);
        }
        if (!hit) return false;
        // Upside down is not a landing.
        const flipN = Math.round(this.flip / (Math.PI * 2));
        if (Math.abs(this.flip - flipN * Math.PI * 2) > SKETCH_FLIP) return false;

        // Board across the rail: boardslide. In line: 50-50.
        const quarter = Math.round(this.spin / (Math.PI / 2));
        const across = quarter % 2 !== 0;
        const half = Math.round(this.spin / Math.PI);
        if (!across && half % 2 !== 0) this.switch = !this.switch;

        // The air before the rail still counts as a trick, landed on the rail.
        if (this.airTime > 0.25) {
            const j = this.jump;
            const deg = (across ? quarter - Math.sign(quarter) : half * 2) * 90;
            this.report = {
                kind: "air", grade: "clean", launch: j.launch, airTime: this.airTime,
                distance: Math.hypot(this.position.x - j.x0, this.position.z - j.z0),
                height: j.maxClear, drop: 0, spin: deg,
                flips: flipN, offAxis: j.offAxisTime > 0.12, grabs: j.grabs,
                switch0: j.switch0, perfect: !!j.perfect, nollie: !!j.nollie, speed: this.speed, ontoRail: true,
                parts: partsReport(j, (deg * Math.PI) / 180, flipN * Math.PI * 2),
            };
        }

        const r = hit.rail;
        this.rail = r;
        this.grounded = false;
        this._railS = hit.s;
        this._railDir = hit.dir;
        // Speed along the rail: the 3D velocity projected onto it, less the rail's own.
        const mv = r.moving ? r : STILL;
        const v3 = (this.velocity.x - mv.vx) * r.dx + (this.vy - mv.vy) * r.dy + (this.velocity.z - mv.vz) * r.dz;
        this._railSpeed = Math.max(r.entry ?? 6, Math.abs(v3));
        this._railDist = 0;
        this.railStyle = across ? "Boardslide" : "50-50";
        if (r.styleTag) this.railStyle = r.styleTag + " " + this.railStyle;
        this.spin = across ? Math.sign(this.spin || 1) * Math.PI / 2 : 0;
        this.flip = 0;
        this.spinRate = 0;
        this.flipRate = 0;
        this.grab = 0;
        this._railStart = hit.s;
        this._railTime = 0;
        // A clean landing on the rail starts near level; a sketchy one tilted.
        this.railBal = (Math.random() - 0.5) * 0.16;
        this._railBalV = 0;
        // A charge held onto the rail carries on; one from before a launch
        // that cleared it comes back.
        if (input.jumpHeld) {
            this._armed = true;
            this._charge = Math.max(this._charge, this._carry || 0);
        } else {
            this._armed = false;
            this._charge = 0;
        }
        this._carry = 0;
        this.vy = 0;
        this.facing = this._railFacing();
        this.boardNormal.set(0, 1, 0);
        rig.addTrauma(0.15);
        rumble(0.25, 0.6, 140);
        this._snapToRail();
        return true;
    }

    _snapToRail() {
        this.rail.pointAt(this._railS, _rail);
        this.position.set(_rail.x, _rail.y, _rail.z);
        this.groundY = this.terrain.heightAt(_rail.x, _rail.z);
    }

    _railStep(h, rig) {
        const r = this.rail;
        // Gravity along the rail, minus a little friction.
        const downhill = -r.dy * this._railDir; // >0 when travelling down it
        this._railSpeed += (GRAVITY * downhill - (r.friction ?? RAIL_FRICTION) - (r.brakes || 0) * input.brake) * h;
        if (r.drag) this._railSpeed -= r.drag * this._railSpeed * this._railSpeed * h;
        this._railSpeed = Math.max(r.minSpeed ?? 2, this._railSpeed);
        this._railS += this._railSpeed * this._railDir * h;
        this._railTime += h;
        if (this.spin !== 0) this.spin = Math.sign(this.spin) * Math.PI / 2;
        if (Math.random() < 0.3) rumble(0.05, 0.25, 40);

        // Balance side to side (see RAIL_BAL_*). Faster riding shakes harder.
        const steer = Scalar.Clamp(input.moveX || 0, -1, 1);
        const fall = RAIL_BAL_FALL * (1 + RAIL_BAL_GROW * this._railTime);
        const hard = r.shake || 1;
        const shake = RAIL_BAL_NOISE * (0.75 + Math.min(1, this._railSpeed / 24) * 0.5) * hard;
        this._railBalV += (this.railBal * fall * hard + (Math.random() - 0.5) * shake + steer * RAIL_BAL_STEER) * h;
        this._railBalV *= Math.exp(-RAIL_BAL_DAMP * h);
        this.railBal += this._railBalV * h;
        if (Math.abs(this.railBal) >= 1) {
            this._railFall(rig);
            return;
        }

        const next = r.next?.(this._railS, this._railDir);
        if (next) {
            this._railHandOver(next);
            return;
        }
        const off = this._railS < 0 || this._railS > r.length;
        // Hold to charge on the rail too; letting go pops off it. Holding to
        // the end fires the charged jump there.
        if (input.jumpHeld || input.jumpPressed) {
            this._armed = true;
            this._charge = Math.min(CHARGE_T, this._charge + h);
        }
        const hop = this._armed && (input.jumpReleased || !input.jumpHeld || off);
        if (off) this._railS = Scalar.Clamp(this._railS, 0, r.length);
        this._snapToRail();

        const mv = r.moving ? r : STILL;
        const vx = r.dx * this._railDir * this._railSpeed + mv.vx;
        const vy = r.dy * this._railDir * this._railSpeed + mv.vy;
        const vz = r.dz * this._railDir * this._railSpeed + mv.vz;
        this.velocity.set(vx, 0, vz);
        this._railDist += Math.hypot(vx, vy, vz) * h;
        if (r.moving) this.facing = this._railFacing();

        if (off || hop) {
            this.report = this._railReport();
            const spin = this.spin;
            // Read before _takeOff clears the charge.
            const c = hop ? this._charge / CHARGE_T : 0;
            this.rail = null;
            this._takeOff("rail");
            // Coming off a boardslide the board turns back in line by itself.
            this.spin = spin;
            if (spin !== 0) this.spinRate = -Math.sign(spin) * FINISH_MIN;
            // A pop goes up off the rail, whatever its slope; rolling off
            // the end keeps the rail's own line.
            const pop = JUMP_TAP + ((r.dismountPop ?? JUMP_FULL) - JUMP_TAP) * c * (0.55 + 0.45 * c);
            // Keep a skid dismount relative to the aircraft. A sudden
            // clearance correction on the aircraft is not a launch ramp.
            const base = r.dismountPop ? Math.min(4, vy) : vy;
            this.vy = hop ? (r.dismountPop ? base : Math.max(base, 0)) + pop : base + 1.0;
            // Stick left or right at the release: hop that way, RAIL_SIDE_HOP
            // at full stick. The flight lasts until the rider comes back down
            // to the height the rope has fallen to by then.
            if (hop && Math.abs(steer) > RAIL_SIDE_MIN) {
                const T = Math.max(0.3, (2 * (this.vy - base)) / (GRAVITY * this.ext.gravity));
                const k = (Math.abs(steer) - RAIL_SIDE_MIN) / (1 - RAIL_SIDE_MIN);
                const lat = Math.sign(steer) * (0.35 + 0.65 * k) * RAIL_SIDE_HOP / T;
                const f = r.moving ? this.facing : Math.atan2(vx, vz);
                this.velocity.x += Math.cos(f) * lat;
                this.velocity.z -= Math.sin(f) * lat;
            }
            this.jumped = hop ? 1 : 0;
            if (hop) {
                this.pop = c;
                rig.addTrauma(0.06 + 0.22 * c);
                rumble(0.25 + 0.55 * c, 0.2, 90);
            }
            }
    }

    /** What the ride on this rail was: a moving one counts the ground covered on it. */
    _railReport() {
        const r = this.rail;
        return {
            kind: "rail",
            style: this.railStyle,
            distance: r.moving ? this._railDist : Math.abs(this._railS - this._railStart),
            time: this._railTime,
            switch0: this.switch,
            worth: r.worth, bonus: r.bonus,
        };
    }

    /**
     * Which way the rider faces along the rail: the way they slide. On a moving
     * one, the way they came: a slow drift back along a fast machine is no turn.
     */
    _railFacing() {
        const r = this.rail;
        let d = this._railDir;
        if (r.moving) d = Math.sin(this.facing) * r.dx + Math.cos(this.facing) * r.dz >= 0 ? 1 : -1;
        return Math.atan2(r.dx * d, r.dz * d);
    }

    /** From one rail straight onto another, `{ rail, s, dir }`, in the same slide. */
    _railHandOver(to) {
        this.report = this._railReport();
        const a = this.rail, r = to.rail;
        const from = a.moving ? a : STILL, mv = r.moving ? r : STILL;
        const v = this._railSpeed * this._railDir;
        const v3 = (a.dx * v + from.vx - mv.vx) * r.dx + (a.dy * v + from.vy - mv.vy) * r.dy + (a.dz * v + from.vz - mv.vz) * r.dz;
        this.rail = r;
        this._railS = this._railStart = to.s;
        this._railDir = to.dir;
        this._railSpeed = Math.max(r.entry ?? 2, Math.abs(v3));
        this._railTime = this._railDist = 0;
        this.railStyle = (r.styleTag ? r.styleTag + " " : "") + (this.spin !== 0 ? "Boardslide" : "50-50");
        this._snapToRail();
    }

    /** The rail balance needle hit an end: off the side it leaned to, and down. */
    _railFall(rig) {
        const side = Math.sign(this.railBal);
        const r = this.rail;
        const f = this._railFacing();
        this.rail = null;
        this.railBal = 0;
        this._railBalV = 0;
        this._takeOff("rail");
        this.vy = 0;
        this.velocity.x = this.velocity.x * 0.7 + Math.cos(f) * side * 2.2;
        this.velocity.z = this.velocity.z * 0.7 - Math.sin(f) * side * 2.2;
        this.bail = BAIL_TIME * 0.8;
        this.bailHit = 0.45;
        this.crashReport = { what: "Fell off the rail", hit: 0.45, site: Math.random() < 0.6 ? "chest" : "tailbone" };
        this._startTumble(0.45);
        this._tumbleFlip = -Math.PI * 1.6;
        this._tumbleSpin = side * 2.5;
        rig.addTrauma(0.5);
        rumble(0.8, 0.7, 220);
    }

    // ---------------------------------------------------------- bookkeeping

    _finish(h) {
        this.air01 = expDamp(this.air01, this.grounded || this.rail ? 0 : 1, this.grounded ? 14 : 8, h);
        this.grab01 = expDamp(this.grab01, this.grab ? 1 : 0, this.grab ? 14 : 8, h);
        this.tweak01 = expDamp(this.tweak01 || 0, this.tweak && !this.grounded ? 1 : 0, 10, h);

        if (this.pipeRide.active) this.powder = 0;
        if (!this.grounded || this.rail || this.bail > 0 || this.captor || this.onWater) {
            this.edgeLoad = this.edgeSlip = 0;
            this._rollLoad = expDamp(this._rollLoad, 0, 12, h);
            this._fore = expDamp(this._fore, 0, 9, h);
            this._compress = 0;
        } else {
            const slip = this.velocity.x * Math.cos(this.facing) - this.velocity.z * Math.sin(this.facing);
            this.edgeSlip = Math.abs(slip);
        }
        this.speed = Math.hypot(this.velocity.x, this.velocity.z);
        this.speed01 = Scalar.Clamp(this.speed / 19.5, 0, 1);
        if (this.grounded) this.topSpeed = Math.max(this.topSpeed, this.speed);

        this.acceleration.x = (this.velocity.x - this.prevVelocity.x) / h;
        this.acceleration.z = (this.velocity.z - this.prevVelocity.z) / h;

        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const latAcc = this.acceleration.x * rx + this.acceleration.z * rz;
        const leanWant = this.grounded ? Scalar.Clamp(latAcc / 26, -1, 1) : 0;
        this.lean = expDamp(this.lean, leanWant, 6.5, h);
        this.carve = expDamp(this.carve, leanWant, 9, h);
        this.edge = this.lean * 0.55;

        // Riding switch, the body faces the other way over the same board.
        this.bodyYaw = this.facing + STANCE_YAW + (this.switch ? Math.PI : 0);
        this.streak01 = Scalar.Clamp((this.speed - 7) / 11, 0, 1);

        // A sketchy landing's leftover angle eases out on the snow. In a bail
        // the body tumbles first, then rights itself.
        if (this.grounded) {
            if (this.bail > RIGHTING_TIME && Math.abs(this._tumbleFlip) + Math.abs(this._tumbleSpin) > 0.6) {
                // Integrate the exponential velocity analytically. A frame
                // at 30 Hz otherwise adds noticeably more roll than at 144.
                const span = -Math.expm1(-2.2 * h) / 2.2;
                this.flip += this._tumbleFlip * span;
                this.spin += this._tumbleSpin * span;
                this._tumbleBounce(h);
                this._tumbleFlip = expDamp(this._tumbleFlip, 0, 2.2, h);
                this._tumbleSpin = expDamp(this._tumbleSpin, 0, 2.2, h);
            } else {
                this._tumbleFlip = 0;
                this._tumbleSpin = 0;
                this.spin = wrapPi(this.spin);
                this.flip = wrapPi(this.flip);
                // Give the legs time to roll the base back onto the snow
                // before steering returns, even after a partial rotation.
                const righting = this._fallSide && this.bail <= RIGHTING_TIME && h > 0;
                const decay = righting ? fallWeight(this.bail) / fallWeight(this.bail + h)
                    : Math.exp(-(this.bail > 0 ? 5 : 10) * h);
                this.spin *= decay;
                this.flip *= decay;
                if (Math.abs(this.spin) < 1e-3) this.spin = 0;
                if (Math.abs(this.flip) < 1e-3) this.flip = 0;
            }
        }

        // The rigid trick rotation: spin about the board normal, then the
        // spinning rider tipped by the flip about the lateral axis. Babylon
        // matrices compose left to right: spin first, then flip.
        // A strapped board often completes a whole turn before the rider
        // recovers. Let the hip take the last impact, then roll back onto
        // the base. The board follows this rotation, not the ride heading.
        this.crashRoll = 0;
        if (this.bail > 0 && this._fallSide && this.grounded && !this.captor) {
            this._fallAge += h;
            const t = Scalar.Clamp(Math.min((this._fallAge - 0.42) / 0.48, this.bail / 0.56), 0, 1);
            this.crashRoll = this._fallSide * 1.81 * t * t * (3 - 2 * t);
        } else if (!this.bail) this._fallSide = 0;
        const trim = !this.grounded && !this.rail && !this.captor && !this.bail
            ? (this._trim || 0) * Scalar.Clamp((this.position.y - this.groundY) / 0.6, 0, 1) : 0;
        this.trickActive = this.spin !== 0 || this.flip !== 0 || this.crashRoll !== 0 || Math.abs(trim) > 0.001;
        if (this.trickActive) {
            const n = this.boardNormal;
            _r.set(Math.cos(this.facing), 0, -Math.sin(this.facing));
            Matrix.RotationAxisToRef(n, this.spin, _ms);
            Matrix.RotationAxisToRef(_r, trim - this.flip, _mf);
            _ms.multiplyToRef(_mf, this.trickMatrix);
            if (this.crashRoll) {
                _r.set(Math.sin(this.facing), 0, Math.cos(this.facing));
                Matrix.RotationAxisToRef(_r, this.crashRoll, _roll);
                this.trickMatrix.multiplyToRef(_roll, this.trickMatrix);
            }
            this.trickPivot.set(
                this.position.x + n.x * PIVOT_H,
                this.position.y + n.y * PIVOT_H,
                this.position.z + n.z * PIVOT_H
            );
        } else if (this.grounded && this.press01 !== 0) {
            // A manual: the board pitches onto one end, pivoting on the end
            // that stays on the snow. Positive pitch puts the front end down.
            const s = Math.sign(this.press01);
            const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
            _r.set(Math.cos(this.facing), 0, -Math.sin(this.facing));
            Matrix.RotationAxisToRef(_r, this.press01 * PRESS_ANGLE, this.trickMatrix);
            this.trickPivot.set(
                this.position.x + fx * PRESS_HALF * s,
                this.position.y + this.boardLift,
                this.position.z + fz * PRESS_HALF * s
            );
            this.trickActive = true;
        }
        this.pipeRide.applyTilt();
    }

    _rideStep(h, rig, steer, pipePull) {
        // Camera shake only from a loaded edge at speed.
        const load = Math.abs(steer) * (this.speed / RIDE_MAX);
        if (load > 0.25) rig.addTrauma((load - 0.25) * 1.35 * h);

        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);

        // Gravity along the slope. The normal's horizontal part points down the
        // fall line, so facing along it pulls forward. (SNOWFLOW had this sign
        // reversed; its symmetric dunes hid it, a real grade does not.)
        this.terrain.normalAt(this.position.x, this.position.z, _n);
        const glide = this.realGlide && pipePull === undefined;
        const fall = _n.x * fx + _n.z * fz;
        // Only horizontal velocity is stored. A grade tan(theta) gives a
        // horizontal component g sin(theta) cos(theta) of slope gravity.
        const grade = glide ? fall / Math.max(0.2, _n.y) : 0;
        const cos2 = 1 / (1 + grade * grade);
        const pull = glide ? EARTH_G * grade * cos2 : pipePull ?? fall * SLOPE_PULL;

        const bailing = this.bail > 0;
        // A manual is not a tuck; dragging the tail scrubs a little speed. A
        // power carve digs the edge in hard and bleeds speed.
        const tuck = bailing || this.pressDir ? 0 : input.tuck;
        let brake = bailing ? 0.6 : this.pressDir < 0 ? Math.max(0.3, input.brake * 0.3) : input.brake;
        if (this.powerCarve) brake = Math.max(brake, POWER_BRAKE);
        // The perfect-pop boost fades out over BOOST_T.
        const boost = this._boost > 0 && !bailing ? BOOST * (this._boost / BOOST_T) : 0;
        this._boost = Math.max(0, (this._boost || 0) - h);
        this.boosting = boost > 0;
        const drive = glide ? pull : CRUISE + pull + TUCK * tuck;
        const thrust = drive + boost + (bailing ? 0 : this.ext.thrust);

        this.velocity.x += fx * thrust * h;
        this.velocity.z += fz * thrust * h;

        // The brake bleeds forward speed and stops there. As a thrust it kept
        // pushing once the rider stood still and sent them back up the hill.
        const vf = this.velocity.x * fx + this.velocity.z * fz;
        if (vf > 0 && brake > 0) {
            const cut = Math.min(vf, BRAKE * brake * h);
            this.velocity.x -= fx * cut;
            this.velocity.z -= fz * cut;
        }

        // Rolling to the other edge passes through a flat base. The leading
        // foot engages the cut. Tail pressure floats in loose snow but gives
        // the nose less purchase. Keep a press's balance input independent.
        const fore = !this.pressDir && !bailing ? input.weight || 0 : 0;
        this._fore = expDamp(this._fore, fore, 8, h);
        const request = Scalar.Clamp(steer * TURN * vf / CARVE_LIMIT, -1, 1);
        this._rollLoad = expDamp(this._rollLoad, request, 11, h);
        this._compress = expDamp(this._compress, 0, 10, h);
        const pressure = (1 + 0.18 * this._fore) * (1 - 0.38 * this._compress);
        this.edgeLoad = Math.min(1, Math.abs(this._rollLoad) * pressure);
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const lat = this.velocity.x * rx + this.velocity.z * rz;
        // Rate and finite snow shear capacity are distinct. Overload the
        // edge and the rider skids across the board until alignment returns.
        const depth = this.pipeRide.active ? 0 : this.powder;
        const hold = 1 - depth * 0.30;
        const rate = 5.6 + 10 * this.edgeLoad * hold;
        const maxForce = (12 + 15 * this.edgeLoad) * hold * pressure;
        // Spread the new lateral speed from yaw over the whole step. If
        // applied at the start, a 30 Hz edge damps it far more than at 144.
        const x = rate * h, decay = Math.exp(-x);
        const turn = this._yawStep * vf;
        const delta = lat * (1 - decay) + turn * ((1 - decay) / x - decay);
        const cut = Scalar.Clamp(delta, -maxForce * h, maxForce * h);
        this.velocity.x -= rx * cut;
        this.velocity.z -= rz * cut;

        // Quadratic drag, lighter in a tuck, heavier in fresh powder.
        const s = Math.hypot(this.velocity.x, this.velocity.z);
        if (s > 0.0001) {
            const plow = 1 + 0.16 * this._fore * depth;
            let drag;
            if (glide) {
                // Resolve snow resistance and aerodynamic drag separately.
                // Along-slope air speed is s / cos(theta). Project both
                // forces back to the horizontal velocity after computing it.
                const area = CDA_UPRIGHT + (CDA_TUCK - CDA_UPRIGHT) * tuck;
                const mu = 0.028 + 0.030 * (this.snowDrag - GROOM_DRAG);
                drag = EARTH_G * mu * plow * cos2 + AERO * area * s * s / Math.sqrt(cos2);
            } else {
                const k0 = (1 - 0.3 * tuck) * plow;
                drag = DRAG * k0 * this.snowDrag * s * s * 0.02 + 0.9;
            }
            const k = Math.max(0, s - drag * h) / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
        if (s > this.ext.cap) {
            const k = this.ext.cap / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
    }
}

// ------------------------------------------------------------------ helpers

function newJump() {
    return {
        x0: 0, z0: 0, y0: 0, maxClear: 0, maxSpin: 0, maxFlip: 0,
        offAxisTime: 0, grabs: [], switch0: false, perfect: false, launch: "",
        parts: [],
    };
}

/** One trick inside an air: the rotation from spin0/flip0, and its grabs. */
function newPart(switch0, spin0 = 0, flip0 = 0) {
    return { switch0, spin0, flip0, offAxisTime: 0, grabs: [], done: false };
}

/** Close an air's parts into report form: signed degrees and whole flips. */
export function partsReport(j, spinEnd, flipEnd) {
    const out = [];
    for (let i = 0; i < j.parts.length; i++) {
        const p = j.parts[i];
        const next = j.parts[i + 1];
        const s1 = next ? next.spin0 : spinEnd;
        const f1 = next ? next.flip0 : flipEnd;
        out.push({
            spin: Math.round((s1 - p.spin0) / Math.PI) * 180,
            flips: Math.round((f1 - p.flip0) / (Math.PI * 2)),
            offAxis: p.offAxisTime > 0.12,
            grabs: p.grabs,
            switch0: p.switch0,
        });
    }
    return out;
}

/**
 * One rotation axis, SSX-style. With the stick held the rate eases toward the
 * stick's; let go and the rotation carries on to the next multiple of `unit`
 * in the direction it was going, then stops there.
 */
/**
 * Air rotation input: Classic stick or Advanced buttons (bumpers
 * spin, triggers flip), with keyboard and mouse available in either scheme.
 */
function rotX() {
    return Math.max(-1, Math.min(1, (input.airX ?? input.moveX) + input.spinAxis));
}
function rotZ() {
    return Math.max(-1, Math.min(1, input.moveZ + input.flipAxis));
}

function rotate(angle, rate, stick, max, unit, h) {
    if (stick !== 0) {
        rate = expDamp(rate, stick * max, 16, h);
        return { angle: angle + rate * h, rate };
    }
    if (rate === 0) return { angle, rate };
    const dir = Math.sign(rate);
    const target = (dir > 0 ? Math.ceil(angle / unit - 1e-4) : Math.floor(angle / unit + 1e-4)) * unit;
    const speed = Math.max(Math.abs(rate), FINISH_MIN * (unit > Math.PI ? 1.2 : 1));
    const next = angle + dir * speed * h;
    if ((dir > 0 && next >= target) || (dir < 0 && next <= target)) return { angle: target, rate: 0 };
    return { angle: next, rate: dir * speed };
}

/** An angle wrapped to [-PI, PI]. */
function wrapPi(a) {
    a %= Math.PI * 2;
    if (a > Math.PI) a -= Math.PI * 2;
    if (a < -Math.PI) a += Math.PI * 2;
    return a;
}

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
