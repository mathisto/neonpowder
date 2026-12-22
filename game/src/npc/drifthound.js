/**
 * The Drifthound: a low, wide, four-legged snow beast that comes out of the
 * snow behind the rider and hunts them down the hill.
 *
 * Pace. It runs at PACE of the speed a straight tuck reaches on the snow the
 * rider is on (the controller's own thrust and drag, solved for the terminal
 * speed), so a clean tuck pulls away and a glide, a slow carve or a stop gets
 * caught. Measured on the run below the start (2026-12-21): a straight tuck
 * holds about 35 m/s, a glide without the tuck about 23 m/s, and the
 * Drifthound about 30 m/s. It bursts out of the snow already running at
 * RISE_PACE of the rider's speed and settles to its pace over RAMP_T.
 *
 * A hunt can bring its own pace: `surface({ pace })` takes the share of that
 * speed as a function of the gap (features/hunt sets it from the clock).
 *
 * What slows it: it runs straight at the rider and never steers around
 * anything, so trees and lift towers stagger it, and so does a rider in its
 * path (it bowls a standing one over, and trips on one already down). The
 * rider's swings, shoves and snowballs land on it through the fight system
 * (combat.js): each hit staggers it, and enough of them (GRIT) knock it down.
 * A lunge that misses costs it its footing too.
 *
 * Endings. It lunges inside LUNGE_RANGE, and a rider high enough in the air
 * goes over the top. A catch calls `onCatch`, and features/hunt/kill.js does
 * the rest. A lead of ESCAPE_GAP, or CHASE_T seconds without being caught,
 * shakes it off for ESCAPE_POINTS, and it sinks back into the snow.
 *
 * When it hunts is `mode`: "timed" (features/hunt starts it in the runs that
 * ask for it), "always" (in free riding too, after a while of riding) or "off".
 *
 * The body and its rig are features/hunt/houndBody.js.
 */

import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

import { rumble } from "../core/input.js";
import { HoundRig } from "../features/hunt/houndBody.js";

// ------------------------------------------------------------------ tuning

/** Share of the rider's straight-tuck terminal speed it runs at. */
const PACE = 0.86;
/** Seconds after surfacing to come up from RAMP_FROM to PACE. */
const RAMP_T = 4;
const RAMP_FROM = 0.7;
/** It never runs slower than this, m/s (flats, uphill). */
const MIN_SPEED = 9;
const ACCEL = 8;
const DECEL = 16;
/** Turn rate, rad/s. A hard carve at the last moment can make it overshoot. */
const TURN = 2.1;
/** Surfaces this far behind the rider, m, already running at RISE_PACE of their speed. */
const SPAWN_BACK = 55;
const RISE_PACE = 0.8;
const RISE_T = 1.0;
/** Riding before the first chase, and after being caught or escaping, s. */
const WAIT_FIRST = 35;
const WAIT_CAUGHT = 60;
const WAIT_ESCAPED = 75;
/** Riding counts toward the wait only above this speed, m/s. */
const WAIT_SPEED = 6;
/** Shaken off: a lead this long, or this long a chase. */
const ESCAPE_GAP = 100;
const CHASE_T = 50;
/** No escape counts before this much of the chase, s. */
const ESCAPE_GRACE = 6;
const ESCAPE_POINTS = 1500;
const KNOCKDOWN_POINTS = 800;
/** The lunge: starts inside LUNGE_RANGE, adds LUNGE_SPEED for LUNGE_T. */
const LUNGE_RANGE = 5;
const LUNGE_SPEED = 7;
const LUNGE_T = 0.45;
const LUNGE_CD = 1.1;
/** A catch: this close on the snow, m, and not this far above it. */
const CATCH_R = 1.9;
const CATCH_DY = 1.5;
/** A missed lunge this close (the rider jumped it or carved away) scores. */
const DODGE_R = 3.2;
const DODGE_POINTS = 300;
/** Hits it takes before it goes down, in weapon damage (a shovel is 48). */
const GRIT = 110;
/** Its body against the trees, towers and riders, m. */
const BODY_R = 1.0;
/** How long each thing staggers it, s, and its speed meanwhile (share). */
const STAGGER_TREE = 1.1;
const STAGGER_BOWL = 0.45;
const STAGGER_TRIP = 1.4;
const STAGGER_DOWN = 3.0;
const STAGGER_SLOW = 0.25;
const STAGGER_MISS = 0.55;
/** On a rail the rider stands higher than CATCH_DY: it jumps for them. */
const CATCH_RAIL = 3.4;

/** The straight-tuck terminal speed (controller.js: CRUISE, TUCK, SLOPE_PULL, DRAG, RIDE_MAX). */
function tuckTerminal(slope, snowDrag) {
    const thrust = 1.5 + 5.0 + slope * 26;
    const k = 0.42 * 0.7 * snowDrag * 0.02;
    return Math.min(36, Math.sqrt(Math.max(0, thrust - 0.9) / k));
}

const _n = new Vector3();
const _p = new Vector3();

export class Drifthound {
    /**
     * @param {object} o
     * @param {import("@babylonjs/core/scene").Scene} o.scene
     * @param {import("../world/lifts.js").Lifts} o.lifts its material maker and helpers
     * @param {any} o.shadows
     * @param {any} o.depthPass
     * @param {any} o.terrain
     * @param {import("../character/controller.js").CharacterController} o.player
     * @param {any} o.npcs
     * @param {any[]} o.obstacles things with forEachSolidNear (trees, lifts)
     * @param {any} o.sfx
     * @param {any} o.spray
     * @param {any} o.rig
     * @param {any} [o.night]
     */
    constructor(o) {
        Object.assign(this, {
            scene: o.scene, terrain: o.terrain, player: o.player, npcs: o.npcs, obstacles: o.obstacles,
            sfx: o.sfx, spray: o.spray, rig: o.rig, night: o.night || null,
        });
        this.name = "the Drifthound";
        /** "timed" | "always" | "off" */
        this.mode = "timed";
        /** Set by features/hunt: the rider is free riding, where "always" lets it hunt. */
        this.roams = false;
        /** Set by features/hunt: what a catch does, `(nx, nz) => void`. */
        this.onCatch = null;
        /** Set by features/hunt: a forepaw or hind paw landing, `(foot, position) => void`. */
        this.onStep = null;
        /** The hunt it is on: { pace, escape, points }, or null for its own. */
        this.hunt = null;
        /** Pose values that win over the run's own, set by the kill. */
        this.act = null;
        /** "away" | "rising" | "chase" | "kill" | "leaving" */
        this.state = "away";
        this.wait = WAIT_FIRST;
        this.t = 0;
        this.x = 0; this.z = 0; this.y = 0;
        this.heading = 0;
        this.speed = 0;
        this.grit = GRIT;
        this.stagger = 0;
        this.lunge = 0;
        this.lungeCd = 0;
        this._closest = 1e9;
        this._ignore = 0;
        this._phase = 0;
        this._sink = 1;
        this._jaw = 0;
        this._shake = 0;
        this._growl = 0;
        this._noteT = 0;
        /** The player's distance to it along the snow, m, while it hunts. */
        this.gap = 0;
        /** What the fight system sees: a rider-like body. */
        this.ch = {
            position: { x: 0, y: -1e4, z: 0 }, velocity: { x: 0, y: 0, z: 0 },
            bail: 1, grounded: true, rail: null, facing: 0,
        };
        /** Its fighter entry (combat.js reads `beast`). */
        this.fighter = { beast: this, name: this.name, kind: "beast", ch: this.ch, f: null };
        this._notes = [];
        this._pending = [];
        this._build(o.lifts, o.shadows, o.depthPass);
    }

    /** Hunting (or rising, about to): it can be hit and it is drawn. */
    get active() {
        return this.state !== "away";
    }

    /** Its grit for the fight HUD, 0..1. */
    get grit01() {
        return Math.max(0, this.grit / GRIT);
    }

    /** @param {"timed" | "always" | "off"} mode */
    setMode(mode) {
        this.mode = mode;
        if (mode === "off" && this.state !== "away" && this.state !== "kill") this._gone(WAIT_FIRST);
    }

    /** It hunts at all. A mode that wants the hill to itself keeps `mode`, sets "off", and puts it back. */
    get enabled() {
        return this.mode !== "off";
    }

    // ---------------------------------------------------------------- body

    _build(lifts, shadows, depth) {
        this.rig3d = new HoundRig(this.scene, lifts, shadows, depth);
        this.material = this.rig3d.material;
        this.root = this.rig3d.root;
        this.meshes = this.rig3d.meshes;
        this._pose = {
            phase: 0, run: 0, crouch: 0, lean: 0, neck: 0, nod: 0, yaw: 0, tilt: 0, jaw: 0, twist: 0, paws: null, leap: 0, dt: 0,
            ground: (x, z) => {
                const s = Math.sin(this.heading), c = Math.cos(this.heading);
                return this.terrain.heightAt(this.x + s * z + c * x, this.z + c * z - s * x) - this.y - z * this._grade;
            },
        };
        this._grade = 0;
        this._turn = 0;
        /** Coming down from a lunge, 1 to 0; seconds to the next breath when it stands. */
        this._land = 0;
        this._sigh = 0;
    }

    async warmUp() {
        await this.rig3d.warmUp();
    }

    // ---------------------------------------------------------------- frame

    /** @param {number} dt 0 while the menu or the results are up */
    update(dt) {
        if (dt <= 0) return;
        this.t += dt;
        this._noteT -= dt;
        const p = this.player;
        if (this.state === "away") {
            if (this.mode !== "always" || !this.roams) return;
            if (p.speed > WAIT_SPEED && p.bail <= 0) this.wait -= dt;
            if (this.wait <= 0 && p.grounded && !p.rail && p.bail <= 0) this.surface();
            return;
        }
        if (this.state === "rising") this._rise(dt);
        else if (this.state === "chase") this._chase(dt);
        else if (this.state === "leaving") this._leave(dt);
        if (this.state !== "away" && this.state !== "kill") this.sync(dt);
    }

    /** Points and log lines, into the trick system's events (after its update). */
    report(tricks) {
        for (const k of this._pending) {
            if (k.kind === "down") tricks.knockdown(this.name, k.points, "");
            else tricks.award(k.text, k.points);
        }
        for (const n of this._notes) tricks.events.push({ kind: "note", text: n[0], tone: n[1] });
        this._pending.length = 0;
        this._notes.length = 0;
    }

    _note(text, tone = "bail") {
        this._notes.push([text, tone]);
    }

    /**
     * Up out of the snow behind the rider.
     * @param {object | null} [hunt] its own terms: `pace(gap)` the share of the
     *   straight-tuck speed, `escape` seconds before it gives up (0: never),
     *   `points` for shaking it off, `back` how far behind it comes up
     */
    surface(hunt = null) {
        this.hunt = hunt;
        this.act = null;
        const p = this.player, v = p.velocity;
        let dx = v.x, dz = v.z;
        const l = Math.hypot(dx, dz);
        if (l < 1) { dx = Math.sin(p.facing); dz = Math.cos(p.facing); } else { dx /= l; dz /= l; }
        const hf = this.terrain.heightfield;
        let back = hunt?.back ?? SPAWN_BACK;
        while (back > 25 && !hf.covers(p.position.x - dx * back, p.position.z - dz * back)) back -= 10;
        const side = (Math.random() - 0.5) * 16;
        this.x = p.position.x - dx * back + dz * side;
        this.z = p.position.z - dz * back - dx * side;
        this.y = this.terrain.heightAt(this.x, this.z);
        this.heading = Math.atan2(p.position.x - this.x, p.position.z - this.z);
        this.speed = 0;
        this.grit = GRIT;
        this.stagger = 0;
        this.lunge = 0;
        this.lungeCd = 2;
        this._closest = 1e9;
        this.chaseT = 0;
        this._sink = 1;
        this.state = "rising";
        this._stateT = 0;
        this.root.setEnabled(true);
        this._puff(40, 4);
        this.sfx.beast?.("roar", this._level(1.2));
        rumble(0.4, 0.3, 400);
        this._note(hunt?.note ?? "The Drifthound is coming. Tuck to outrun it.", "bail");
    }

    /** Bursting up out of the snow at a run. */
    _rise(dt) {
        const p = this.player;
        this._stateT += dt;
        this._sink = Math.max(0, 1 - this._stateT / RISE_T);
        this._face(dt, 4, Math.atan2(p.position.x - this.x, p.position.z - this.z));
        this.speed = Math.max(MIN_SPEED, p.speed * RISE_PACE);
        this.x += Math.sin(this.heading) * this.speed * dt;
        this.z += Math.cos(this.heading) * this.speed * dt;
        this.y = this.terrain.heightAt(this.x, this.z);
        if (Math.random() < 0.6) this._puff(3, 2);
        if (this._stateT >= RISE_T) {
            this.state = "chase";
            this._stateT = 0;
        }
        this._gapNow();
    }

    _chase(dt) {
        const p = this.player;
        this.chaseT += dt;
        this._stateT += dt;
        this.stagger = Math.max(0, this.stagger - dt);
        this.lunge = Math.max(0, this.lunge - dt);
        this.lungeCd -= dt;
        this._ignore -= dt;

        // Pace: a share of the straight-tuck speed on the rider's snow.
        this.terrain.normalAt(p.position.x, p.position.z, _n);
        const slope = Math.hypot(_n.x, _n.z);
        const term = tuckTerminal(slope, p.snowDrag || 1);
        const ramp = Math.min(1, this._stateT / RAMP_T);
        const pace = this.hunt?.pace ? this.hunt.pace(this.gap) : PACE;
        let want = Math.max(MIN_SPEED, term * (RAMP_FROM + (pace - RAMP_FROM) * ramp));
        // Out of the snow it keeps up with the rider until it finds its pace.
        if (ramp < 1) want = Math.max(want, p.speed * RISE_PACE * (1 - ramp));
        if (this.stagger > 0) want *= STAGGER_SLOW;
        if (this.lunge > 0) want += LUNGE_SPEED;
        this.wantSpeed = want;
        const a = want > this.speed ? ACCEL : DECEL;
        this.speed += Math.sign(want - this.speed) * Math.min(Math.abs(want - this.speed), a * dt);

        // Aim a little ahead of the rider, more the further off it is.
        const g = this._gapNow();
        const aim = Math.min(0.6, g / 40);
        const tx = p.position.x + p.velocity.x * aim, tz = p.position.z + p.velocity.z * aim;
        this._face(dt, this.stagger > 0 ? TURN * 0.4 : TURN, Math.atan2(tx - this.x, tz - this.z));
        this.x += Math.sin(this.heading) * this.speed * dt;
        this.z += Math.cos(this.heading) * this.speed * dt;
        this.y = this.terrain.heightAt(this.x, this.z);

        this._bump();
        this._riders();

        // Close in: the lunge, and the catch.
        const dx = p.position.x - this.x, dz = p.position.z - this.z;
        const d = Math.hypot(dx, dz);
        if (this.lunge > 0) this._closest = Math.min(this._closest, d);
        const down = p.bail > 0 && d < 3.2 && this._stateT > 0.6;
        if (d < LUNGE_RANGE && this.lunge <= 0 && this.lungeCd <= 0 && this.stagger <= 0 && p.bail <= 0) {
            this.lunge = LUNGE_T;
            this.lungeCd = LUNGE_CD + LUNGE_T;
            this._closest = d;
            this.sfx.beast?.("snap", this._level(1));
        }
        const above = p.position.y - this.terrain.heightAt(p.position.x, p.position.z);
        const caught = this.lunge > 0 && d < CATCH_R && above < (p.rail ? CATCH_RAIL : CATCH_DY);
        // Down already (a tree, a fight): it has what it came for.
        if ((caught || (down && above < CATCH_DY)) && this.stagger <= 0 && !p.captor) {
            this._catch(dx / (d || 1), dz / (d || 1));
            return;
        }
        if (this.lunge <= 0 && this._closest < DODGE_R && p.bail <= 0) {
            this._pending.push({ text: "Dodged the Drifthound", points: DODGE_POINTS });
            this._staggered(STAGGER_MISS);
            this._puff(12, 3);
        }
        if (this.lunge <= 0) this._closest = 1e9;

        // Growls as it closes.
        this._growl -= dt;
        if (this._growl <= 0 && g < 40) {
            this._growl = 0.6 + g / 25;
            this.sfx.beast?.("growl", this._level(0.8));
        }

        const long = this.hunt ? this.hunt.escape || 1e9 : CHASE_T;
        const lead = this.hunt?.lead ?? ESCAPE_GAP;
        if (this.chaseT > ESCAPE_GRACE && (g > lead || this.chaseT > long)) {
            const pts = this.hunt?.points ?? ESCAPE_POINTS;
            if (pts) this._pending.push({ text: "Shook off the Drifthound", points: pts });
            this.leave(WAIT_ESCAPED);
        }
    }

    _catch(nx, nz) {
        this._closest = 1e9;
        this.lunge = 0;
        this.stagger = 0;
        this.wait = WAIT_CAUGHT;
        if (this.onCatch) {
            this.state = "kill";
            this._stateT = 0;
            this.onCatch(nx, nz);
        } else {
            this.player.crash("Caught by the Drifthound", nx, nz, this.rig);
            this.leave(WAIT_CAUGHT);
        }
    }

    /** Give up the hunt: a howl, and back into the snow. */
    leave(wait = WAIT_ESCAPED) {
        this._leaveStart(wait, true);
    }

    _leaveStart(wait, howl) {
        this.state = "leaving";
        this._stateT = 0;
        this.wait = wait;
        if (howl) this.sfx.beast?.("howl", this._level(1));
    }

    _leave(dt) {
        this._stateT += dt;
        this.speed = Math.max(0, this.speed - 18 * dt);
        this.x += Math.sin(this.heading) * this.speed * dt;
        this.z += Math.cos(this.heading) * this.speed * dt;
        this.y = this.terrain.heightAt(this.x, this.z);
        // Howl, then sink back into the snow.
        if (this._stateT > 1.4) {
            this._sink = Math.min(1, (this._stateT - 1.4) / 1.2);
            if (Math.random() < 0.6) this._puff(3, 2);
        }
        if (this._stateT > 2.7) this._gone(this.wait);
    }

    _gone(wait) {
        this.state = "away";
        this.wait = wait;
        this.speed = 0;
        this.gap = 0;
        this.hunt = null;
        this.act = null;
        this.ch.bail = 1;
        this.ch.position.y = -1e4;
        this.root.setEnabled(false);
    }

    _face(dt, rate, target = this.heading) {
        let d = target - this.heading;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this._turn += (Math.max(-1, Math.min(1, d * 2)) - this._turn) * Math.min(1, dt * 5);
        this.heading += Math.max(-rate * dt, Math.min(rate * dt, d));
    }

    _gapNow() {
        const p = this.player.position;
        this.gap = Math.hypot(p.x - this.x, p.z - this.z);
        return this.gap;
    }

    _level(k) {
        const c = this.rig.camera.position;
        const d = Math.hypot(this.x - c.x, this.y - c.y, this.z - c.z);
        return k * Math.max(0.12, 1 - d / 90);
    }

    /** Trees and lift towers: it runs into them. */
    _bump() {
        if (this._ignore > 0) return;
        const x = this.x, z = this.z, R = BODY_R + 1.5;
        let hit = null;
        for (const o of this.obstacles) {
            o.forEachSolidNear(x - R, z - R, x + R, z + R, (ox, oz, r) => {
                if (hit) return;
                const d = Math.hypot(x - ox, z - oz);
                if (d < r + BODY_R) hit = { ox, oz, r, d };
            });
            if (hit) break;
        }
        if (!hit) return;
        const nx = (x - hit.ox) / (hit.d || 1), nz = (z - hit.oz) / (hit.d || 1);
        this.x = hit.ox + nx * (hit.r + BODY_R + 0.05);
        this.z = hit.oz + nz * (hit.r + BODY_R + 0.05);
        this._staggered(STAGGER_TREE);
        this.speed *= 0.4;
        this._ignore = 0.6;
        this.sfx.beast?.("thud", this._level(1));
        this._puff(14, 3);
        if (this._noteT <= 0 && this.gap < 80) {
            this._noteT = 4;
            this._note("The Drifthound ran into a tree", "rank");
        }
    }

    /** Riders in its path: it bowls the standing ones over and trips on the ones down. */
    _riders() {
        for (const r of this.npcs.riders) {
            const c = r.ch, q = c.position;
            const dx = q.x - this.x, dz = q.z - this.z;
            if (Math.abs(dx) > 2.4 || Math.abs(dz) > 2.4 || Math.abs(q.y - this.y) > 1.8) continue;
            const d = Math.hypot(dx, dz);
            if (d > BODY_R + 0.7 || (r._houndT || 0) > this.t) continue;
            r._houndT = this.t + 3;
            if (c.bail > 0) {
                this._staggered(STAGGER_TRIP);
                this.speed *= 0.5;
                this.sfx.beast?.("yelp", this._level(1));
                if (this._noteT <= 0 && this.gap < 80) {
                    this._noteT = 4;
                    this._note("The Drifthound tripped over a downed rider", "rank");
                }
            } else {
                r.brain.knock(dx / (d || 1), dz / (d || 1), 8);
                this._staggered(STAGGER_BOWL);
                this.sfx.beast?.("thud", this._level(0.8));
            }
            this._puff(10, 3);
        }
    }

    _staggered(s) {
        this.stagger = Math.max(this.stagger, s);
        this.lunge = 0;
        this._shake = 1;
    }

    /**
     * A hit from the fight system: a stagger by its damage, and down when its
     * grit runs out.
     */
    hurt(att, dmg, kx, kz, how) {
        if (this.state !== "chase" && this.state !== "rising") return;
        this.grit -= dmg;
        this.x += kx * 0.15;
        this.z += kz * 0.15;
        this.sfx.beast?.("yelp", this._level(0.9));
        if (this.grit <= 0) {
            this.grit = GRIT;
            this._staggered(STAGGER_DOWN);
            this.speed *= 0.2;
            if (att?.player) this._pending.push({ kind: "down", points: KNOCKDOWN_POINTS });
            else this._note("The Drifthound went down", "rank");
        } else {
            this._staggered(how === "Snowball" ? 0.3 : Math.min(1.4, 0.4 + dmg / 45));
        }
    }

    _puff(n, force) {
        const s = this.spray;
        if (!s) return;
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, out = force * (0.3 + Math.random() * 0.7);
            s.emit(this.x + Math.cos(a) * 0.8, this.y + 0.2, this.z + Math.sin(a) * 0.8,
                Math.cos(a) * out, 1 + Math.random() * 2, Math.sin(a) * out,
                0.05 + Math.random() * 0.08, 0.6 + Math.random() * 0.8, 0, 3.5);
        }
    }

    // ---------------------------------------------------------------- pose

    /**
     * Root on the snow, the gallop, the jaw; and the body the fight system
     * sees. The kill calls it with its own clock and its own `act`.
     */
    sync(dt) {
        const ch = this.ch, rig = this.rig3d, o = this._pose;
        ch.position.x = this.x; ch.position.y = this.y; ch.position.z = this.z;
        ch.velocity.x = Math.sin(this.heading) * this.speed;
        ch.velocity.z = Math.cos(this.heading) * this.speed;
        ch.facing = this.heading;
        ch.bail = this.state === "chase" || this.state === "rising" ? 0 : 1;

        // Pitch with the slope under it, along its heading.
        const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
        const rise = (this.terrain.heightAt(this.x + fx, this.z + fz) - this.terrain.heightAt(this.x - fx, this.z - fz)) / 2;
        this._grade = rise;
        this._shake = Math.max(0, this._shake - dt * 1.5);
        const run = Math.min(1, this.speed / 14);
        const roll = this._shake * 0.25 * Math.sin(this.t * 31) - this._turn * 0.16 * run;
        Quaternion.FromEulerAnglesToRef(-Math.atan(rise), this.heading, roll, this.root.rotationQuaternion);
        this.root.position.set(this.x, this.y - this._sink * 2.9, this.z);

        // A gallop: longer bounds, more than quicker ones, as it speeds up.
        const stride = this._phase / (Math.PI * 2);
        this._phase += dt * run * (7 + this.speed * 0.3);
        o.phase = this._phase;
        o.run = run;
        o.dt = dt;
        const chase = this.state === "chase";
        const near = chase ? Math.max(0, 1 - this.gap / 16) : 0;
        const lunge = this.lunge > 0 ? 1 : 0;
        const howl = this.state === "leaving" && this._stateT < 1.6 ? 1 : 0;
        const to = (key, v, rate = 10) => { o[key] += (v - o[key]) * Math.min(1, dt * rate); };
        // The lunge: bunched up on its haunches for a moment, then flung out full length, and down hard.
        const spent = lunge ? 1 - this.lunge / LUNGE_T : 1;
        if (!lunge && o.leap > 0.6) this._land = 1;
        this._land = Math.max(0, this._land - dt * 2.6);
        to("leap", lunge ? (spent < 0.2 ? -1 : 1) : 0, lunge && spent < 0.2 ? 26 : 17);
        const sink = Math.sin(Math.min(1, (1 - this._land) * 1.8) * Math.PI) * (this._land > 0 ? 1 : 0);
        to("jaw", lunge ? 1.18 : howl ? 0.62 : 0.24 + 0.42 * near + 0.07 * Math.sin(this._phase - 1.2) * run, lunge ? 20 : 10);
        to("neck", howl ? -0.75 : 0.40 - 0.24 * lunge + 0.16 * sink);
        to("nod", howl ? -0.6 : -0.20 - 0.34 * lunge);
        to("lean", howl ? -0.12 : -0.10 * lunge + 0.05 * run + 0.10 * sink);
        to("crouch", howl ? 0.1 : 0.15 * run + 0.05 + 0.24 * sink, 14);
        o.yaw = this._shake * 0.5 * Math.sin(this.t * 23) + this._turn * 0.25;
        o.tilt = this._shake * 0.3 * Math.sin(this.t * 19);
        o.twist = 0;
        o.paws = null;
        if (this.act) Object.assign(o, this.act);
        rig.solve(o);
        this._breathe(dt, stride, run);

        if (this._sink <= 0.05 && this.speed > 1) {
            for (let i = 0; i < 4; i++) {
                if (!rig.legs[i].step) continue;
                rig.foot(i, _p);
                this.terrain.deform?.brush(_p.x, _p.z, 0.3, 0.16, 0.05, 0.8, 0);
                if (this.gap < 60 || this.state === "kill") this._kick(_p, i);
                this.onStep?.(i, _p);
            }
        }

        // Eyes and ice glow by day too; at night as bright as the rails (night.js).
        const n = this.night;
        const sun = (n && n._daySun) || 17;
        this.material.setFloat("glow", sun * (0.03 + 0.02 * (n ? n.amount : 0)));
    }

    /** Steam: once a stride, as the belly is driven up into the lungs; slower when it stands. */
    _breathe(dt, before, run) {
        if (this._sink > 0.3 || (this.gap > 60 && this.state !== "kill")) return;
        const now = this._phase / (Math.PI * 2);
        this._sigh -= dt;
        if (run > 0.3 ? Math.floor(now - 0.4) === Math.floor(before - 0.4) : this._sigh > 0) return;
        this._sigh = 0.9 + Math.random() * 0.5;
        const h = this.rig3d.head, v = this.speed * 0.8, m = this.rig3d.mouth(_p), w = h.getWorldMatrix().m;
        for (let k = 0; k < 7; k++) {
            const q = 0.6 + 2.2 * Math.random(), fx = Math.sin(this.heading) * v, fz = Math.cos(this.heading) * v, a = () => (Math.random() - 0.5) * 0.7;
            this.spray?.emit(m.x, m.y + 0.05, m.z, fx + w[8] * q + a(), w[9] * q * 0.6 + 0.35 + a() * 0.4, fz + w[10] * q + a(),
                0.07 + 0.10 * Math.random(), 0.5 + 0.6 * Math.random(), 0, 2.4, 0.22);
        }
    }

    /** Snow thrown back off a paw: powder, and lumps the claws tore out. */
    _kick(p, i) {
        const s = this.spray, v = this.speed;
        const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
        for (let k = 0; k < (i < 2 ? 10 : 8); k++) {
            const a = (Math.random() - 0.5) * 3, q = 0.1 + 0.4 * Math.random(), lump = k % 4 === 0;
            s?.emit(p.x - fx * 0.15 * k * 0.3, p.y, p.z - fz * 0.15 * k * 0.3, fx * v * q + fz * a, 0.8 + Math.random() * (lump ? 4.2 : 2.8), fz * v * q - fx * a,
                lump ? 0.025 + Math.random() * 0.03 : 0.05 + Math.random() * 0.1, 0.4 + Math.random() * 0.7, lump ? 1 : 0, lump ? 0.8 : 3);
        }
    }
}

export { tuckTerminal };
