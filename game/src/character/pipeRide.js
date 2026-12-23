/**
 * Riding a halfpipe.
 *
 * The rest of the controller works in horizontal velocity on a heightfield,
 * which is fine on a slope but wrong on a wall that steepens to 80 degrees:
 * a horizontal speed of 10 m/s there would climb at 57 m/s. Inside a pipe the
 * rider's state is unrolled instead. A pipe is one profile pushed down the
 * hill, so its surface unrolls flat: along the pipe (z, `va`) and across it
 * along the wall's curve (arc speed `vs`). Riding in that unrolled plane is the
 * ordinary ride step (steering, edge grip, drag); the wall adds gravity along
 * the curve, softer going up than coming down, so carving wall to wall pumps a
 * little speed, as riders do in a real pipe.
 *
 * At the lip the arc speed turns into height: most of the speed across the
 * pipe is cancelled (the SSX rule), so the rider goes straight up and comes
 * back down onto the same wall, a little inside the lip. A charge held up the
 * wall fires there and adds height; one released on the upper wall pushes the
 * rider up it faster. In the air the board turns with the trajectory by
 * itself: an air taken across the pipe lands riding fakie ("Air to Fakie"),
 * one taken along it lands forward ("Frontside Air"). Spins and grabs are the
 * ordinary ones, judged by the ordinary landing.
 *
 * The whole rider leans with the wall: on the snow the board's plane is kept
 * level and the controller's trick matrix tilts rider and board together about
 * the pipe's axis, so the board lies on the wall pointing where it travels.
 *
 * Pipes run straight down +z (yaw 0), so "across" is x.
 */

import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { input, rumble } from "../core/input.js";
import { expDamp } from "../core/camera.js";
import { PIPE_LIP, PIPE_TOP } from "../terrain/park.js";

/** Wall gravity along the curve, m/s^2: climbing, and coming back down. */
const G_UP = 12;
const G_DOWN = 13;
/** Pull along the slope, as the open-slope ride uses (see controller). */
const SLOPE_PULL = 26;
/** A lip with less depth than this envelope lets the rider out onto the deck. */
const LIP_MIN_E = 0.15;
/** How far inside the lip a pipe air comes back down, metres. */
const LAND_IN = 0.4;
/**
 * A charge fired at the lip (or released up the wall) adds this share of its
 * pop's energy to the climb: a full charge lifts a 4 m air to about 6 m.
 */
const LIP_POP = 0.5;
/**
 * Down the pipe regardless of facing. The ride step pulls along the board,
 * and edge grip removes the rest, so a rider carving across the pipe (facing
 * near +-90 degrees) got no downhill pull at all and could stall on the floor.
 * This share of the slope's pull builds a separate down-pipe drift, scaled by
 * how far the board points across, which edge grip does not touch (the board
 * slides down the fall line on its base, as a real traverse drifts). When the
 * board turns down the pipe the drift hands its speed to the ride (DRIFT_HAND
 * per second at full alignment). DRIFT_DRAG and DRIFT_MAX keep it a drift.
 */
const PIPE_DRIFT = 0.55;
const DRIFT_HAND = 4;
const DRIFT_DRAG = 0.35;
const DRIFT_MAX = 7;
/**
 * A clean landing with a real trick in it (a grab, a spin of 180 or more, a
 * flip) feeds this much speed back into the wall, m/s, so a good run keeps
 * its flow into the next hit. It fades with each boosted hit in a row
 * (BOOST_FADE^n) and resets after a bail, a sketchy landing or leaving the
 * pipe, so a hands-off air-to-fakie pendulum gets none of it.
 */
const TRICK_BOOST = 1.6;
const BOOST_FADE = 0.6;
/** Seconds without a boosted landing that start the chain over. */
const BOOST_GAP = 4;

const _A = new Vector3(0, 0, 1);
const _up = new Vector3(0, 1, 0);
const _t = new Matrix();
const _m = new Matrix();
const _pipe = { ci: 0, cj: 0, x: 0, v: 0, e: 0, de: 0, angle: 0 };

export class PipeRide {
    /**
     * @param {import("./controller.js").CharacterController} c
     * @param {{ GRAVITY:number, JUMP_TAP:number, JUMP_FULL:number, CHARGE_T:number, PIVOT_H:number }} k
     */
    constructor(c, k) {
        this.c = c;
        this.k = k;
        /** Riding inside a pipe on the snow. */
        this.active = false;
        /** Unrolled velocity: along the pipe, and across it along the wall. */
        this.va = 0;
        this.vs = 0;
        this._pva = 0;
        this._pvs = 0;
        /** The wall's angle under the rider, signed, radians. */
        this.angle = 0;
        /** Body tilt about the pipe's axis, radians (eased in the air). */
        this.tilt = 0;
        /** A pipe air in flight, or null: { sgn, phi0, turn, vy0, fakie, fs }. */
        this.air = null;
        /** Where the last pipe frame left the rider, to notice a teleport. */
        this._px = 0;
        this._pz = 0;
        /** Lip airs so far, for tests. */
        this.airs = 0;
        /** The last pipe air: { height, vy, fakie, grade }. */
        this.last = null;
        /** Boosted trick landings in a row this run, and the last boost, m/s. */
        this.boostChain = 0;
        this.lastBoost = 0;
        this._boostAt = -1e9;
        /** Down-pipe speed edge grip does not see, m/s (part of `va`). */
        this.drift = 0;
        this.cancelIntent();
    }

    cancelIntent() {
        this.transferSide = 0;
        this.slowTime = 0;
        this.stall = 0;
        this.pushSpeed = 0;
        this.pumpReady = false;
        this.lastTuck = 0;
    }

    get climbing() {
        return this.active && this.angle * this.vs > 0 && this.c.grounded && !this.c.bail;
    }

    /**
     * Grounded this frame: in a pipe already, or just rolled into one? Entering
     * converts the horizontal velocity to the unrolled one.
     */
    engage() {
        const c = this.c;
        // Moved by something other than the pipe (a teleport from the debug
        // overlay, say): drop the stale unrolled state and start over.
        if (this.active && Math.hypot(c.position.x - this._px, c.position.z - this._pz) > 3) this.active = false;
        if (this.active) return true;
        if (!c.park || c.rail) return false;
        const P = c.park.pipeAt(c.position.x, c.position.z, _pipe);
        if (!P || P.e < 0.02) return false;
        this.cancelIntent();
        this.active = true;
        this._px = c.position.x;
        this._pz = c.position.z;
        this.va = c.velocity.z;
        this.vs = c.velocity.x;
        this.drift = 0;
        this._pva = this.va;
        this._pvs = this.vs;
        if (c.pressDir) c._endPress(false);
        return true;
    }

    /** Leave the pipe on the snow (off its end, or over a shallow lip). */
    _exit() {
        const c = this.c;
        this.active = false;
        this.cancelIntent();
        this.boostChain = 0;
        c.velocity.set(this.vs * Math.cos(this.angle), 0, this.va);
        c.terrain.normalAt(c.position.x, c.position.z, c.groundNormal);
        c.boardNormal.copyFrom(c.groundNormal);
    }

    /**
     * One grounded frame inside the pipe. The controller has already turned
     * `facing` by the steering, which is the unrolled facing here.
     */
    step(h, rig, steer, bailing) {
        const c = this.c, K = this.k;
        const P = c.park.pipeAt(c.position.x, c.position.z, _pipe);
        if (!P || P.e < 0.02) {
            this._exit();
            return false;
        }
        const th = P.angle;
        this.angle = th;
        const sn = Math.sin(th);

        // Wall gravity along the curve. On the steep top the edge cannot hold
        // it, so part of it skips the grip and the rider always slides down.
        const up = this.vs * sn > 0;
        const ga = -(up ? G_UP : G_DOWN) * sn;
        const free = smoothstep(0.9, 1.35, Math.abs(th));
        this.vs += ga * (1 - free) * h;

        // Along the pipe: the slope's pull, from the snow's own grade there
        // (the landform's, plus the drop in at the top of a run).
        const x = c.position.x, z = c.position.z;
        const dHdz = (c.terrain.heightAt(x, z + 0.25) - c.terrain.heightAt(x, z - 0.25)) / 0.5;
        const pull = (-dHdz / Math.sqrt(1 + dHdz * dHdz)) * Math.cos(c.facing) * SLOPE_PULL;

        // The ride step sees only the board's own speed; the drift rides along.
        c.velocity.set(this.vs, 0, this.va - this.drift);
        c._rideStep(h, rig, steer, pull);
        // The slope's pull the board's facing could not carry (see PIPE_DRIFT).
        const fall = -dHdz / Math.sqrt(1 + dHdz * dHdz);
        const across = 1 - Math.abs(Math.cos(c.facing));
        let d = this.drift + fall * SLOPE_PULL * PIPE_DRIFT * across * h;
        d -= d * Math.min(1, DRIFT_DRAG * h);
        d = Math.max(-DRIFT_MAX, Math.min(DRIFT_MAX, d));
        // Pointed down the pipe, the board takes the drift over as ride speed.
        const hand = d * Math.min(1, DRIFT_HAND * (1 - across) * h);
        this.drift = d - hand;
        this.va = c.velocity.z + hand + this.drift;
        this.vs = c.velocity.x + ga * free * h;

        const controls = c.input || input;
        const side = Math.sign(th);
        if (bailing || this.vs * side <= 0 || c.captor) this.transferSide = 0;
        else if (controls.transferPressed) this.transferSide = side;

        // Low transverse speed near the foot can coexist with a fast drift.
        // Reward steering back toward the middle, never force a turn.
        const slow = !bailing && controls.brake < 0.15 && !c.powerCarve &&
            Math.abs(th) < 0.48 && Math.abs(this.vs) < 2 && P.e > 0.6;
        this.slowTime = slow ? this.slowTime + h : 0;
        if (this.slowTime > 0.4 && Math.abs(steer) > 0.25 && Math.abs(P.v) > 3) {
            const away = -Math.sign(P.v) * Math.sin(c.facing);
            if (away > 0) this.vs -= Math.sign(P.v) * 5 * away * h;
        }

        // On a flat hollow or a fading pipe the drift can reverse. An uphill
        // tuck can also cancel gravity exactly. A stalled rider pushes off
        // along the pipe without changing stance or feeding wall/air speed.
        // Use hysteresis so drag can't keep restarting the push every frame.
        const freeToSlide = !bailing && !c.captor && !c.powerCarve && controls.brake < 0.15;
        if (!freeToSlide || Math.abs(this.vs) > 3 || this.va > 3.5 || this.va < -2) this.stall = 0;
        else if (this.stall > 0 || Math.abs(this.va) < 1.2) this.stall += h;
        if (this.stall < 0.35) this.pushSpeed = this.va;
        else {
            this.pushSpeed = Math.min(2.6, this.pushSpeed + 3.5 * h);
            this.va = Math.max(this.va, this.pushSpeed);
            this.drift = Math.max(0, Math.min(this.drift, this.va));
        }

        // Compress high on the descent, extend as the transition flattens.
        // The tuck release can pay only once per descent, never while stopped.
        const down = side * this.vs < -2 && !bailing && controls.brake < 0.15;
        if (!down) this.pumpReady = false;
        else if (Math.abs(th) > 0.5 && controls.tuck > 0.65) this.pumpReady = true;
        if (this.pumpReady && this.lastTuck >= 0.35 && controls.tuck < 0.35) {
            this.pumpReady = false;
            if (Math.abs(th) <= 0.5) {
                const gain = Math.max(0, Math.min(0.95, 17 - Math.abs(this.vs), 22 - Math.hypot(this.va, this.vs)));
                this.vs -= side * gain;
                if (gain && !c.input) rumble(0.15, 0.28, 55);
            }
        }
        this.lastTuck = controls.tuck;

        // ------------------------------------------------------------- jump
        c.perfect = false;
        c.lipZone = false;
        let lipCharge = -1;
        if (!bailing && !c._tweakHeld) {
            if (controls.jumpHeld || controls.jumpPressed) {
                c._armed = true;
                c._charge = Math.min(K.CHARGE_T, c._charge + h);
            }
            if (c._armed && (controls.jumpReleased || !controls.jumpHeld)) {
                const ch = c._charge / K.CHARGE_T;
                const pop = K.JUMP_TAP + (K.JUMP_FULL - K.JUMP_TAP) * ch * (0.55 + 0.45 * ch);
                c._armed = false;
                c._charge = 0;
                c.pop = ch;
                c.jumped = 1;
                rig.addTrauma(0.06 + 0.22 * ch);
                rumble(0.25 + 0.55 * ch, 0.2, 90);
                // A tap pop soon after the last landing: a bunny hop's speed.
                const hop = c.hopGain(ch);
                if (Math.abs(th) > 0.6 && up) {
                    // An ollie up the wall: faster to the lip, higher out of it.
                    this.vs = Math.sign(th) * (Math.sqrt(this.vs * this.vs + LIP_POP * pop * pop) + hop);
                } else {
                    // An ollie off the floor or the way down: an ordinary jump.
                    const gvy = this.vs * sn + this.va * dHdz;
                    c.velocity.set(this.vs * Math.cos(th), 0, this.va);
                    c.pushHop(hop);
                    this.cancelIntent();
                    this.active = false;
                    c._takeOff("jump");
                    c.vy = gvy + pop;
                    c.boardNormal.copyFrom(_up);
                    this._finishFrame(h);
                    return true;
                }
            } else if (c._armed && controls.jumpHeld) {
                lipCharge = c._charge / K.CHARGE_T;
                const ch = lipCharge;
                if (ch >= 1 && c.charge01 < 1) rumble(0.35, 0.5, 70);
                else if (Math.random() < 0.25) rumble(0, 0.08 + 0.3 * ch, 40);
            }
        }
        c.charge01 = c._armed ? c._charge / K.CHARGE_T : 0;
        c.crouch01 = expDamp(c.crouch01, controls.jumpHeld ? 0.4 + 0.6 * c.charge01 : 0, 12, h);

        // ------------------------------------------------------------- move
        let v = P.v + this.vs * Math.cos(th) * h;
        const nz = z + this.va * h;
        if (c.tracks) {
            c.tracks.sense(c);
            const want = c.tracks.inTrack ? 0.9 : 1.4;
            c.snowDrag = expDamp(c.snowDrag, want, c.tracks.inTrack ? 6 : 2.5, h);
        }

        if (Math.abs(v) >= PIPE_LIP && this.vs * Math.sign(v) > 0) {
            const sgn = Math.sign(v);
            c.position.x = P.x + sgn * (PIPE_LIP - 0.01);
            c.position.z = nz;
            if (P.e >= LIP_MIN_E) {
                this._launch(P, sgn, dHdz, lipCharge, rig, h);
                this._finishFrame(h);
                return true;
            }
            // A shallow lip at either end of the run: out onto the deck.
            c.position.x = P.x + v;
            c.position.y = c.terrain.heightAt(c.position.x, nz);
            this._exit();
            c._finish(h);
            return true;
        }

        c.position.x = P.x + v;
        c.position.z = nz;
        const gy = c.terrain.heightAt(c.position.x, nz);
        c.position.y = gy;
        c.groundY = gy;
        c.terrain.normalAt(c.position.x, nz, c.groundNormal);
        const Q = c.park.pipeAt(c.position.x, nz, _pipe);
        this.angle = Q ? Q.angle : th;
        c._groundVy = this.vs * Math.sin(this.angle) + this.va * dHdz;
        this._grade();
        this.tilt = this.angle;
        this._px = c.position.x;
        this._pz = nz;
        this._finishFrame(h);
        return true;
    }

    /** Leave the lip: up, and back down onto the same wall. */
    _launch(P, sgn, dHdz, lipCharge, rig, h) {
        const c = this.c, K = this.k;
        const thL = Math.atan(P.e * Math.tan(PIPE_TOP));
        const out = Math.max(0, this.vs * sgn);
        let vyUp = out * Math.sin(thL);
        let fired = false;
        if (lipCharge > 0) {
            const ch = lipCharge;
            const pop = K.JUMP_TAP + (K.JUMP_FULL - K.JUMP_TAP) * ch * (0.55 + 0.45 * ch);
            vyUp = Math.sqrt(vyUp * vyUp + LIP_POP * pop * pop);
            c.pop = ch;
            c.jumped = 1;
            rig.addTrauma(0.06 + 0.22 * ch);
            rumble(0.25 + 0.55 * ch, 0.2, 90);
            fired = true;
        }
        c._armed = false;
        c._charge = 0;
        if (fired) c._tweakHeld = true;
        // A deck exit is an ordinary air, with no forced return turn,
        // fakie switch or wall boost. Reject marginal or obstructed arcs.
        const requested = this.transferSide === sgn;
        this.cancelIntent();
        if (requested && P.e >= 0.6 && this._transfer(sgn, out, vyUp, dHdz, h)) return;
        // Cancel the speed across the pipe; drift back in just enough to come
        // down LAND_IN inside the lip. Near the shallow ends less is cancelled.
        const cancel = smoothstep(0.25, 0.6, P.e);
        const tAir = Math.max(0.35, (2 * vyUp) / (K.GRAVITY * c.ext.gravity));
        const drift = LAND_IN / tAir;
        const cross = sgn * out * Math.cos(thL) * (1 - cancel) - sgn * drift * cancel;
        c.position.y = c.terrain.heightAt(c.position.x, c.position.z);
        c.velocity.set(cross, 0, this.va);
        this.active = false;
        c._takeOff("pipe");
        c.vy = vyUp + this.va * dHdz;
        c.jump.pipe = true;
        // The board turns with the trajectory: from across the pipe that is
        // back the way it came (fakie); from along it, round to forward.
        const phi0 = c.facing;
        const fwd = wrap(-2 * phi0);
        const fak = wrap(Math.PI - 2 * phi0);
        const fakie = Math.abs(fak) < Math.abs(fwd);
        // Frontside: the wall the chest faces. Regular riders face +x going down.
        const fs = (sgn * Math.sign(this.va || 1) > 0) !== c.switch;
        this.air = { sgn, phi0, turn: fakie ? fak : fwd, vy0: Math.max(1, vyUp), fakie, fs, fired, tilt0: this.angle };
        this.airs++;
        rumble(0.2, 0.4, 90);
    }

    _transfer(sgn, out, up, grade, h) {
        const c = this.c, gravity = this.k.GRAVITY * c.ext.gravity;
        if (out < 4 || up < 4 || gravity <= 0) return false;
        // Return airs start 1 cm inside. At high tick rates that inset
        // would put the first transfer step below the deck.
        const x = c.position.x + sgn * 0.01, z = c.position.z, y = c.terrain.heightAt(x, z);
        // Redirect a small part of the launch energy to put the board
        // about two meters beyond the coping, inside the flattened deck.
        const cross = Math.min(out * 0.32, gravity / up);
        const vy = Math.sqrt(up * up - cross * cross) + this.va * grade;
        // Use the game's semi-implicit trajectory. Sample the near edge,
        // the board clearance and the outside edge before committing.
        for (const distance of [cross * h, 1.1, 3.2]) {
            const t = distance / cross;
            const gap = y + (vy - gravity * (t + h) * 0.5) * t
                - c.terrain.heightAt(x + sgn * distance, z + this.va * t);
            if (distance < 3 ? gap < 0.02 : gap > 0) return false;
        }
        c.position.set(x, y, z);
        c.velocity.set(sgn * cross, 0, this.va);
        c.facing = Math.atan2(c.velocity.x, this.va);
        this.active = false;
        this.boostChain = 0;
        c._takeOff("transfer");
        c.vy = vy;
        return true;
    }

    /** In the air: the board turns with the trajectory, the body eases upright at the top. */
    airStep(h) {
        const c = this.c, a = this.air;
        if (!a) {
            // Any other air: lean toward the wall below, if there is one.
            const P = c.park && c.park.pipeAt(c.position.x, c.position.z, _pipe);
            this.tilt = expDamp(this.tilt, P ? P.angle * 0.7 : 0, 8, h);
            if (Math.abs(this.tilt) < 1e-3) this.tilt = 0;
            return;
        }
        const p = Math.min(1, Math.max(0, (a.vy0 - c.vy) / (2 * a.vy0)));
        const s = p * p * (3 - 2 * p);
        c.facing = a.phi0 + a.turn * s;
        // The wall angle under the rider, so the landing meets it.
        const P = c.park.pipeAt(c.position.x, c.position.z, _pipe);
        const wall = P ? P.angle : a.tilt0;
        this.tilt = wall * (1 - 0.55 * Math.sin(Math.PI * p));
    }

    /** The impact speed for a landing into the pipe: into the wall, not straight down. */
    impact() {
        const c = this.c;
        const P = c.park && c.park.pipeAt(c.position.x, c.position.z, _pipe);
        if (!P) return undefined;
        const th = P.angle;
        const into = -(c.vy * Math.cos(th) - c.velocity.x * Math.sin(th));
        return Math.max(0, into);
    }

    /** Just landed: back into the pipe, if this is one. */
    landed() {
        const c = this.c;
        const a = this.air;
        this.air = null;
        const P = c.park && c.park.pipeAt(c.position.x, c.position.z, _pipe);
        if (a && c.report) {
            c.report.pipe = { fakie: a.fakie, fs: a.fs };
            this.last = { height: c.report.height, fakie: a.fakie, grade: c.report.grade, airTime: c.report.airTime };
        }
        if (!P || P.e < 0.02) {
            c.facing = a ? a.phi0 + a.turn : c.facing;
            return;
        }
        const th = P.angle;
        // _land has already taken its speed loss from the horizontal part.
        const r = c.report;
        const k = r ? (r.grade === "bail" ? 0.28 : r.grade === "sketchy" ? 0.82 : 1) : 1;
        this.vs = c.velocity.x * Math.cos(th) + c.vy * k * Math.sin(th);
        // A clean trick feeds the flow; a plain air, a sketchy landing or a
        // bail does not, and the last two end the chain.
        this.lastBoost = 0;
        if (a && r) {
            const trick = (r.grabs && r.grabs.length > 0) || Math.abs(r.spin) >= 180 || Math.abs(r.flips) > 0;
            if (r.grade === "bail" || r.grade === "sketchy" || c._clock - this._boostAt > BOOST_GAP) this.boostChain = 0;
            if (r.grade !== "bail" && r.grade !== "sketchy" && trick) {
                this._boostAt = c._clock;
                const b = TRICK_BOOST * BOOST_FADE ** this.boostChain;
                this.boostChain++;
                this.lastBoost = b;
                // Down the wall it landed on: toward the other wall's lip.
                this.vs += (this.vs !== 0 ? Math.sign(this.vs) : -Math.sign(th)) * b;
                rumble(0.15, 0.35, 120);
            }
        }
        this.va = c.velocity.z;
        this.drift = 0;
        this._pva = this.va;
        this._pvs = this.vs;
        this.angle = th;
        this.tilt = th;
        this.active = true;
        this._px = c.position.x;
        this._pz = c.position.z;
        if (a) {
            if (a.fakie && c.bail <= 0) c.switch = !c.switch;
        }
        // Facing is the direction of travel.
        if (Math.hypot(this.va, this.vs) > 0.5) c.facing = Math.atan2(this.vs, this.va);
        this._grade();
    }

    // The trick transform rolls the whole rig onto the wall. Remove only
    // that roll from the real normal, preserving the grade along the pipe.
    _grade() {
        const c = this.c, n = c.groundNormal;
        const co = Math.cos(this.angle), si = Math.sin(this.angle);
        c.boardNormal.set(n.x * co + n.y * si, n.y * co - n.x * si, n.z);
    }

    /** End of a grounded pipe frame: run the bookkeeping on the unrolled velocity. */
    _finishFrame(h) {
        const c = this.c;
        if (this.active) {
            c.prevVelocity.set(this._pvs, 0, this._pva);
            c.velocity.set(this.vs, 0, this.va);
        }
        c._finish(h);
        if (this.active) {
            this._pva = this.va;
            this._pvs = this.vs;
            // Everyone else sees the real horizontal velocity.
            c.velocity.set(this.vs * Math.cos(this.angle), 0, this.va);
        }
    }

    /**
     * After the controller's own trick matrix: tilt rider and board together
     * about the pipe's axis. Spins are exact (their axis runs through the
     * feet); during a flip the pivot moves up to the center of mass.
     */
    applyTilt() {
        const c = this.c;
        if (c.rail) {
            this.air = null;
            this.tilt = 0;
            return;
        }
        const t = this.tilt;
        if (!t || (!this.active && !this.air && Math.abs(t) < 1e-3)) return;
        Matrix.RotationAxisToRef(_A, t, _t);
        const H = this.k.PIVOT_H;
        const flip = Math.sin(c.flip * 0.5) ** 2;
        const k = (1 - flip) * (this.active ? 1 : Math.min(1, Math.abs(t) / 0.15));
        if (c.trickActive) {
            c.trickMatrix.multiplyToRef(_t, _m);
            c.trickMatrix.copyFrom(_m);
            // Pivot: the center of mass (as the trick had it), moved down to
            // the feet as the tilt grows, unless mid-flip.
            const n = c.boardNormal;
            c.trickPivot.x -= n.x * H * k;
            c.trickPivot.y -= n.y * H * k;
            c.trickPivot.z -= n.z * H * k;
        } else {
            c.trickMatrix.copyFrom(_t);
            c.trickPivot.set(c.position.x, c.position.y + H * (1 - k), c.position.z);
            c.trickActive = true;
        }
    }

    /** The camera looks down the pipe while the rider rides it. */
    camYaw() {
        if (!this.active && !this.air) return null;
        if (this.va < -2) this._uphill = true;
        if (this.va > 1) this._uphill = false;
        const axis = this._uphill ? Math.PI : 0;
        return axis + Math.max(-0.45, Math.min(0.45, wrap(this.c.facing - axis) * 0.25));
    }
}

function smoothstep(a, b, x) {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

function wrap(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}
