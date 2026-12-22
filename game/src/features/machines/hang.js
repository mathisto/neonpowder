/**
 * Hanging from a chairlift: a rider in the air near a chair going up who holds
 * any grab catches its footrest or seat edge, and hangs by the hands. The body
 * swings as a pendulum the stick pumps, rides up the hill with the chair, and
 * the jump button lets go with the swing's speed. The grip runs out.
 *
 * This is a captor (character/controller.js): while it holds the rider it sets
 * their place every step. The chair is read from the lift system for the end of
 * the frame, which is where it will be drawn.
 */

import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { input, rumble } from "../../core/input.js";
import { hash } from "../../terrain/park.js";
import { partsReport } from "../../character/controller.js";
import { HANG_HANDS } from "../../character/figure.js";
import { CHAIR_GAP, ROPE_V } from "../../world/lifts.js";

/** What the hands take, in the chair's frame (art/machines/lift.py): a loaded chair's footrest, an empty one's seat edge. */
const REST = { y: -2.97, z: 0.5 };
const SEAT = { y: -2.5, z: 0.26 };
/** Reach of the hands round it: beside the seats, along the line, under and over, m. */
const SIDE = 0.65;
const ALONG = 1.25;
const UNDER = 1.15;
const OVER = 0.9;
/** Hands to the board, and hands to the pivot the trick rotation turns about, m. */
const LENGTH = 1.95;
const PIVOT = 0.85;
const ARM = HANG_HANDS - PIVOT;
/** The swing: gravity over length, what the stick adds (1/s^2), drag, and the most it may reach. */
const W2 = 8.7;
const PUMP = 3.4;
const DRAG = 0.16;
const MAX = 1.32;
const MAX_RATE = 3.9;
/** The same sideways, small enough to clear every tower's pole. */
const SIDE_MAX = 0.42;
/** Seconds of grip hanging still, and how much faster a full swing uses it. */
const GRIP = 11;
const GRIP_SWING = 0.5;
/** Letting go: the swing's speed times this, and a kick up, m/s. */
const THROW = 1.35;
const KICK = 1.4;
/** Distance from the top terminal where the hands must come off, and where the meter says so, m. */
const TOP_OFF = 14;
const TOP_WARN = 34;
/** A fall from higher than this without letting go is a bail, m. */
const FALL = 3.2;
/** No second catch for this long after letting go, s. */
const REST_T = 0.9;
/** The body turned square down the hill, the board across it. */
const SQUARE = -1.44;

const CALLS = ["A passenger loses a glove", "The passengers cheer", "The chair rocks, someone screams", "A passenger films it"];

const _q = { x: 0, y: 0, z: 0, tx: 0, tz: 1, up: false };
const _bar = { x: 0, y: 0, z: 0 };
const _roll = new Matrix();
/** Down the hill: the axis the body leans about. */
const DOWNHILL = new Vector3(0, 0, 1);

export class Hang {
    /** @param {*} game */
    constructor(game) {
        this.game = game;
        /** The chair held: { L, c, x, loaded }, x the hands' place along the bar. */
        this.chair = null;
        this.swing = 0; this.rate = 0;
        this.lean = 0; this.leanRate = 0;
        this.grip = 1;
        this.time = 0;
        this.best = 0;
        this.rise = 0;
        this.toTop = Infinity;
        this.dt = 0;
        this._rest = 0;
        this._z0 = 0;
        /** The drop in progress after letting go, scored when it lands. */
        this.drop = null;
        this.lost = false;
        this.caught = 0;
        /** 0..1, eased: the hanging pose and the camera. */
        this.k = 0;
        this._last = { x: 0, y: 0, z: 0 };
        /** What the controller holds: see `captor` in character/controller.js. */
        this.hold = { hang: this, step: (h, ch, rig) => this._ride(h, ch, rig) };
    }

    /** The top terminal is close: time to let go. */
    get nearTop() { return this.toTop < TOP_WARN; }

    get on() { return this.game.character.captor === this.hold; }

    pre(dt) {
        this.dt = dt;
        this._rest -= dt;
        // Taken away by something else: a restart, a fall, another captor.
        if (this.chair && !this.on) this._clear();
        const ch = this.game.character;
        this._last.x = ch.position.x; this._last.y = ch.position.y; this._last.z = ch.position.z;
    }

    _clear() {
        this.chair = null;
        this.game.lifts.hung = null;
    }

    /** After the rider has moved: catch a chair, ease the pose, and lean the body. */
    step(dt) {
        const ch = this.game.character;
        if (this.lost && ch.grounded) {
            this.lost = false;
            if (ch.bail <= 0) {
                ch.report = null;
                ch.crash("Lost the grip", 0, -1, this.game.rig);
            }
        }
        if (!this.on && dt > 0) this._reach(ch);
        const want = this.on ? 1 : 0;
        this.k += (want - this.k) * (1 - Math.exp(-(want ? 16 : 9) * dt));
        if (this.k < 1e-3 && !want) this.k = 0;
        ch.hang01 = this.k;
        if (!this.on) {
            this.lean *= Math.exp(-7 * dt);
            if (ch.grounded || ch.rail) this.lean = 0;
        }
        if (dt > 0 && this.lean !== 0 && ch.trickActive) {
            Matrix.RotationAxisToRef(DOWNHILL, this.lean, _roll);
            ch.trickMatrix.multiplyToRef(_roll, ch.trickMatrix);
        }
    }

    /** The bar of chair (L, c) at lift time t, at place x along it. False where the lift is not built. */
    _place(L, c, t, x, loaded, out) {
        const { lifts } = this.game;
        const loop = 2 * (L.sites[L.sites.length - 1] - L.sites[0]) + 2 * Math.PI * L.half;
        const gap = loop / Math.max(1, Math.round(loop / CHAIR_GAP));
        const u = (((c * gap + L.phase + ROPE_V * t) % loop) + loop) % loop;
        if (!lifts._chairAt(L, u, _q)) return false;
        const tilt = lifts.hung && lifts.hung.L === L && lifts.hung.c === c ? lifts.hung.tilt : 0;
        const sw = 0.04 * Math.sin(1.3 * t + c * 1.7) + tilt;
        const cs = Math.cos(sw), sn = Math.sin(sw), b = loaded ? REST : SEAT;
        out.x = _q.x + x;
        out.y = _q.y + cs * b.y - sn * b.z;
        out.z = _q.z + _q.tz * (sn * b.y + cs * b.z);
        out.up = _q.up;
        return true;
    }

    /** In the air with a grab held: is a chair's bar within the hands' reach this step? */
    _reach(ch) {
        if (ch.grounded || ch.rail || ch.captor || ch.bail > 0 || this._rest > 0 || !input.grab) return;
        const { lifts } = this.game;
        const p = ch.position, a = this._last;
        for (const L of lifts.active.values()) {
            if (!L.H || Math.abs(p.x - (L.x + L.upSide * L.half)) > 3) continue;
            const zt = L.sites[0], zb = L.sites[L.sites.length - 1];
            if (p.z < zt + TOP_OFF + 6 || p.z > zb - 6) continue;
            const loop = 2 * (zb - zt) + 2 * Math.PI * L.half;
            const count = Math.max(1, Math.round(loop / CHAIR_GAP)), gap = loop / count;
            const t = lifts.time + this.dt;
            // The chair whose rope point is nearest on the way up.
            const u0 = L.phase + ROPE_V * t;
            const near = Math.round((zb - p.z - u0) / gap);
            for (let i = -1; i <= 1; i++) {
                const c = (((near + i) % count) + count) % count;
                const loaded = hash(L.k * 977 + L.j, c, 95) < 0.7;
                if (!this._place(L, c, t, 0, loaded, _bar) || !_bar.up) continue;
                const half = (L.quad ? 4 : 2) * 0.29;
                if (Math.abs(p.x - _bar.x) > half + SIDE) continue;
                // Nearest the hands come to it on the way here; the chair's own step is centimeters.
                const dz = p.z - a.z, dy = p.y - a.y, z0 = _bar.z - a.z, y0 = _bar.y - HANG_HANDS - a.y;
                const s = Math.min(1, Math.max(0, (dz * z0 + dy * y0) / (dz * dz + dy * dy || 1)));
                const ez = z0 - dz * s, ey = y0 - dy * s;
                if (Math.abs(ez) > ALONG || ey > UNDER || ey < -OVER) continue;
                this._catch(ch, L, c, Math.min(half - 0.25, Math.max(0.25 - half, p.x - _bar.x)), loaded);
                return;
            }
        }
    }

    _catch(ch, L, c, x, loaded) {
        const { game } = this;
        // The air so far still counts, as it does onto a rail.
        if (ch.airTime > 0.25) {
            const j = ch.jump, turns = Math.round(ch.flip / (Math.PI * 2)), half = Math.round(ch.spin / Math.PI);
            ch.report = {
                kind: "air", grade: "clean", launch: j.launch, airTime: ch.airTime,
                distance: Math.hypot(ch.position.x - j.x0, ch.position.z - j.z0),
                height: j.maxClear, drop: 0, spin: half * 180, flips: turns, offAxis: j.offAxisTime > 0.12, grabs: [],
                switch0: j.switch0, perfect: !!j.perfect, nollie: !!j.nollie, speed: ch.speed, ontoRail: true,
                parts: partsReport({ ...j, parts: j.parts.map((q) => ({ ...q, grabs: [] })) }, half * Math.PI, turns * Math.PI * 2),
            };
        }
        this.chair = { L, c, x, loaded };
        game.lifts.hung = { L, c, tilt: 0 };
        this.swing = 0.12;
        this.rate = Math.max(-MAX_RATE, Math.min(MAX_RATE, (ch.velocity.z + ROPE_V) / LENGTH * 0.5));
        this.lean = 0;
        this.leanRate = Math.max(-1.6, Math.min(1.6, ch.velocity.x / LENGTH * 0.4));
        this.grip = 1;
        this.time = 0;
        this.best = 0;
        this.toTop = Infinity;
        this.drop = null;
        this.lost = false;
        this.caught++;
        this._z0 = ch.position.z;
        this._y0 = ch.position.y;
        ch.captor = this.hold;
        ch.vy = 0;
        ch.spinRate = ch.flipRate = 0;
        ch.grab = 0;
        ch.switch = false;
        game.rig.addTrauma(0.4);
        rumble(0.7, 0.8, 200);
        game.features.by.machines.sound.clank(1);
        if (loaded) {
            game.hud.logLine(CALLS[this.caught % CALLS.length], "", "muted");
            game.features.by.machines.sound.whoop();
        }
    }

    /** The captor's step: the pendulum, the chair, and the rider hung between them. */
    _ride(h, ch, rig) {
        const { lifts, terrain } = this.game;
        const o = this.chair;
        if (!o || ch.bail > 0) return this._off(ch, 0, true);
        this.time += h;
        const along = Math.max(-1, Math.min(1, input.moveZ || 0)), across = Math.max(-1, Math.min(1, input.moveX || 0));
        // Semi-implicit, in small steps, so 30 and 144 frames a second swing alike.
        const n = Math.max(1, Math.ceil(h / 0.008)), d = h / n;
        for (let i = 0; i < n; i++) {
            this.rate += (-W2 * Math.sin(this.swing) + PUMP * along - DRAG * this.rate) * d;
            this.swing += this.rate * d;
            if (Math.abs(this.swing) > MAX) { this.swing = Math.sign(this.swing) * MAX; this.rate *= -0.1; }
            this.leanRate += (-W2 * Math.sin(this.lean) + 1.9 * across - 0.7 * this.leanRate) * d;
            this.lean += this.leanRate * d;
            if (Math.abs(this.lean) > SIDE_MAX) { this.lean = Math.sign(this.lean) * SIDE_MAX; this.leanRate *= -0.2; }
        }
        this.best = Math.max(this.best, Math.abs(this.swing));
        this.grip -= (h / GRIP) * (1 + GRIP_SWING * Math.min(1, Math.abs(this.rate) / 3));
        lifts.hung.tilt = 0.11 * Math.sin(this.swing) + 0.16 * Math.exp(-3 * this.time) * Math.sin(9 * this.time);

        if (!this._place(o.L, o.c, lifts.time + this.dt, o.x, o.loaded, _bar)) return this._off(ch, 0, true);
        this.toTop = _bar.z - o.L.sites[0];
        const px = ch.position.x, py = ch.position.y, pz = ch.position.z;
        const cl = Math.cos(this.lean), sl = Math.sin(this.lean), c = Math.cos(this.swing), s = Math.sin(this.swing);
        // Up the body from the pivot to the hands, swung downhill then leaned: the same turns the figure gets.
        ch.position.x = _bar.x + ARM * c * sl;
        ch.position.y = _bar.y - ARM * c * cl - PIVOT;
        ch.position.z = _bar.z + ARM * s;
        ch.velocity.set((ch.position.x - px) / h, 0, (ch.position.z - pz) / h);
        if (this.time <= h * 1.5) ch.velocity.set(0, 0, -ROPE_V);
        this.vy = (ch.position.y - py) / h;
        ch.vy = 0;
        ch.airTime = 0;
        ch.grounded = false;
        ch.facing = 0;
        ch.boardNormal.set(0, 1, 0);
        ch.spin = SQUARE;
        ch.flip = this.swing;
        ch.crouch01 *= Math.exp(-10 * h);
        ch.groundY = terrain.heightAt(ch.position.x, ch.position.z);
        rig.chaseYaw += Math.atan2(Math.sin(-rig.chaseYaw), Math.cos(-rig.chaseYaw)) * (1 - Math.exp(-3 * h));

        if (input.jumpPressed && this.time > 0.15) return this._off(ch, KICK, false);
        if (this.grip <= 0) return this._off(ch, 0, true);
        if (this.toTop < TOP_OFF) return this._off(ch, 0, false);
        // The rope comes down toward the terminals: feet on the snow.
        if (this._feet(terrain) < 0.25) return this._off(ch, 0, false);
        return undefined;
    }

    /** Height of the board over the snow. */
    _feet(terrain) {
        const s = Math.sin(this.swing), c0 = Math.cos(this.swing), c = c0 * Math.cos(this.lean);
        const x = _bar.x + LENGTH * c0 * Math.sin(this.lean), z = _bar.z + LENGTH * s;
        return _bar.y - LENGTH * c - terrain.heightAt(x, z);
    }

    /** Hands off: the chair's motion plus the swing's, and a kick up when it was chosen. */
    _off(ch, kick, slipped) {
        const s = Math.sin(this.swing), c = Math.cos(this.swing);
        const v = this.rate * LENGTH * THROW;
        const high = Math.max(0, this._feet(this.game.terrain));
        const swing = this.swing, bailed = ch.bail > 0;
        const vz = -ROPE_V + v * c, vx = this.leanRate * LENGTH * Math.cos(this.lean);
        const drop = { high, hang: this.time, speed: Math.abs(v), best: this.best, chosen: kick > 0 };
        const { x, y, z } = ch.position;
        this._clear();
        this._rest = REST_T;
        // Kicked off the chair: never back up the hill.
        ch.launchFrom("lift", vx, Math.max(-6, v * s) + kick, Math.max(1.2, vz));
        ch.position.set(x, y, z);
        ch.facing = Math.atan2(vx, Math.max(3, vz));
        ch.jump.x0 = x; ch.jump.z0 = z;
        if (bailed) return;
        // Out of the hang the body turns back over the board by itself, as it does off a boardslide.
        // Too low for that, it is set down straight.
        const air = (kick + Math.sqrt(kick * kick + 34 * high)) / 17;
        if (air > 0.5) {
            ch.spin = SQUARE; ch.spinRate = Math.PI * 1.5;
            ch.flip = swing; ch.flipRate = -Math.sign(swing || 1) * Math.PI * 1.1;
        }
        this.lost = slipped && high > FALL;
        this.drop = this.lost ? null : drop;
        this.game.features.by.machines.sound.clank(kick ? 0.6 : 0.3);
        rumble(0.4, 0.5, 110);
        if (this.lost) this.game.hud.logLine("Lost the grip", "", "bail");
    }

    /** After the trick system: a landed drop is a trick. */
    score() {
        const { character: ch, tricks } = this.game;
        if (ch.rail || ch.captor) this.lost = false;
        if (this.on || !this.drop) return;
        if (ch.bail > 0 || ch.captor) { this.drop = null; return; }
        if (!ch.grounded && !ch.rail) return;
        const d = this.drop;
        this.drop = null;
        if (!d.chosen && d.high < 1.5) return;
        const name = d.speed > 7 ? "Pendulum Drop" : d.speed > 3.5 ? "Swinging Chair Drop" : "Chair Drop";
        const pts = 100 + d.high * 40 + d.speed * 70 + Math.min(d.hang, GRIP) * 25;
        tricks.addTrick(name, Math.round(pts / 10) * 10, {
            stats: `${d.high.toFixed(1)} m drop, ${d.hang.toFixed(1)} s hanging`, fresh: true, tone: "clean",
        });
    }

    /** Lift the camera and look down past the rider at the slope. */
    camera() {
        const k = this.k * this.k * (3 - 2 * this.k);
        if (k <= 0) return;
        const cam = this.game.rig.camera, f = this.game.rig.forward;
        cam.position.x -= f.x * 1.6 * k;
        cam.position.z -= f.z * 1.6 * k;
        cam.position.y += 1.3 * k;
        cam.rotation.x += 0.2 * k;
    }
}

