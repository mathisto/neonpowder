/**
 * The catch: about five seconds from the hit to the howl.
 *
 * One clock, `t`, in the scene's own time (the slow motion is in how fast it
 * runs), and a list of BEATS along it. The beast is steered by hand, its mouth
 * and paws hold the rider's body, and the body itself is a ragdoll
 * (remains.js), so every tear is the joint giving way under a real pull. What
 * bleeds is drops (droplets.js) and what they land in is bloodField.js.
 *
 * The rider is held by `character.captor` a few meters off to the side and out
 * of sight. Whoever launches the rider meanwhile (a restart, a replay, a mode)
 * takes the captor away, and `end` puts everything back from wherever it was.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { rumble } from "../../core/input.js";
import { DROP, MIST } from "./droplets.js";

/** Scene time of each beat, s. */
const SKID = 0.85, SHAKE = [0.85, 2.0], PIN = 2.0, RIP = 2.5, FLING = 3.12, BEHEAD = 3.38, FEED = 3.85, LIFT = 4.75, HOWL = 4.95, DONE = 6.0;
/** How fast the scene runs, from each time on. */
const PACE = [[0, 0.3], [0.1, 0.5], [0.3, 1], [1.22, 0.4], [1.32, 1], [1.6, 0.4], [1.7, 1], [2.38, 0.24], [2.74, 0.5], [2.95, 1], [3.36, 0.3], [3.5, 0.85], [3.9, 1]];
/** The night lights, against the day's sun. */
const KEY = 24, EDGE = 9;
/** From the shot of the hit to the shot of the rest. */
const CUT = 0.3;
/** The swings of the shake, rad/s, and how far the head goes, rad. */
const SWING = 2 * Math.PI * 2.5, SWEEP = 0.95;

const _m = new Vector3(), _a = new Vector3(), _b = new Vector3(), _n = new Vector3();
const _w = new Float64Array(3), _u = new Float64Array(3);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (v) => { const k = clamp(v); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (s = 1) => (Math.random() - 0.5) * 2 * s;

/** Each sound of the scene, written on the tape as it is made. */
const HEARD = ["hit", "shake", "limb", "rip", "chew", "land", "howl"];

export class Kill {
    constructor(game, remains, drops, field, sounds) {
        Object.assign(this, { game, remains, drops, field });
        this.sounds = { duck: (on) => sounds.duck(on) };
        for (const k of HEARD) this.sounds[k] = (...a) => { this.tape?.log(k, a); sounds[k](...a); };
        /** The scene as recorded for a replay (tape.js); set by whoever wants one. */
        this.tape = null;
        /** Where the beast's mouth is. */
        this.mouth = _m;
        /** Where the scene is, for the film cameras and the snow. */
        this.focus = new Vector3();
        this.on = false;
        this.t = 0;
        /** Set once the run can end; `index.js` ends it. */
        this.done = false;
        this.gore = true;
        this.captor = { step: (h, ch) => this._hold(ch) };
        this.cam = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 0.85, cut: false };
        this.still = matchMedia?.("(prefers-reduced-motion: reduce)");
        this.stain = 0;
        this.pose = {};
    }

    // ---------------------------------------------------------------- start

    /** @param {boolean} gore */
    start(gore) {
        const { character: ch, hound: h, terrain, figure, board, rig, tricks, sfx } = this.game;
        this.on = true;
        this.done = false;
        this.gore = gore;
        this.t = 0;
        this.real = 0;
        this._last = -1;
        this._swing = 0;
        this._growl = 0;
        this._chew = 0;
        this._drip = 0;
        this._drag = 0;
        this._stamp = 0;
        const sp = Math.hypot(ch.velocity.x, ch.velocity.z);
        // Which way it all slides: the way the rider was going.
        let dx = Math.sin(h.heading), dz = Math.cos(h.heading);
        if (sp > 4) { dx = ch.velocity.x / sp; dz = ch.velocity.z / sp; }
        this.dx = dx; this.dz = dz;
        this.v0 = clamp(Math.max(sp, h.speed) * 0.75, 9, 17);
        this.x0 = h.x; this.z0 = h.z; this.h0 = h.heading;
        this.px = ch.position.x; this.pz = ch.position.z; this.py = ch.position.y;
        this.focus.copyFrom(ch.position);
        this.slide = (this.v0 * SKID) / 2;
        // Where it ends up, and the middle of the stain.
        this.ex = this.px + dx * (this.slide - 1.9); this.ez = this.pz + dz * (this.slide - 1.9);
        this.fx = this.ex + dx * 1.6; this.fz = this.ez + dz * 1.6;

        // The rider: out of whatever they were doing, held, down.
        if (ch.pressDir) ch._endPress?.(false);
        ch.rail = null;
        ch.grab = null;
        ch.trickActive = false;
        ch.spin = ch.flip = ch.spinRate = ch.flipRate = 0;
        ch.captor = this.captor;
        ch.bail = 1;
        ch.bailHit = 1;
        ch.crashReport = { what: "Caught by the Drifthound", hit: 1, site: "back" };
        tricks.chain = null;
        void sfx;

        this.remains.hide();
        this.remains.take(ch.velocity.x * 0.8, 1.2, ch.velocity.z * 0.8, gore);
        this.remains.board.v[1] = 5.5;
        this.remains.board.v[0] += dz * 3.2; this.remains.board.v[2] -= dx * 3.2;
        this.remains.board.w.set([rnd(9), rnd(12), 13]);
        figure.setVisible(false);
        this.bite = gore ? this.remains.hold("chest", [0, 1.36, -0.1]) : null;
        this.from = this.bite ? [...this.bite.to] : null;

        terrain.normalAt(this.fx, this.fz, _n);
        this._side();
        this.onStart?.();
        if (gore) {
            const at = [this.fx + dx * 1.5, this.fz + dz * 1.5, _n.x * 1.2, _n.z * 1.2];
            this.tape?.log("open", at);
            this.field.open(...at);
        }
        rig.addTrauma?.(this._calm ? 0.2 : 1);
        rumble(1, 1, 600);
        this.sounds.duck(true);
        this.sounds.hit();
        if (gore) {
            const y = ch.position.y + 1.2;
            this.drops.burst(this.px, y, this.pz, dx, 0.5, dz, 170, 7, 0.6, 8);
            this.drops.burst(this.px, y, this.pz, -dx * 0.2, 1, -dz * 0.2, 50, 5, 0.5, 4);
        }
        this._snow(this.px, ch.position.y + 0.4, this.pz, gore ? 60 : 160, 6);
        h.lunge = 0;
        h.act = this.pose;
        board.setVisible(true);
    }

    get _calm() { return !!this.still?.matches; }

    /** The captor: the rider, unseen, goes where the scene goes. */
    _hold(ch) {
        ch.velocity.set(0, 0, 0);
        ch.speed = 0;
        ch.vy = 0;
        ch.bail = 1;
        ch.grounded = true;
        const { hound: h, terrain } = this.game, k = ease(this.t / 0.25);
        const x = lerp(this.px, h.x + this.dx * 1.7, k), z = lerp(this.pz, h.z + this.dz * 1.7, k);
        ch.position.set(x, terrain.heightAt(x, z), z);
        ch.groundY = ch.position.y;
        this.focus.set(x, lerp(this.py + 0.95, ch.position.y + 0.7, k), z);
    }

    /**
     * What the terrain takes for the rider. It lays the snow flat round them,
     * and the trench and the melt should show: so a place off to the far side.
     */
    aside(out) {
        const s = -this.side * 3.4 * ease(this.t / 0.3);
        return out.set(this.focus.x + this.dz * s, this.focus.y, this.focus.z - this.dx * s);
    }

    // ---------------------------------------------------------------- frame

    get pace() {
        let v = 1;
        for (const [t, k] of PACE) if (this.t >= t) v = k;
        return v;
    }

    _at(t) {
        if (this._last < t && this.t >= t) return true;
        return false;
    }

    /** @param {number} dt scene time */
    tick(dt) {
        if (!this.on || dt <= 0) return;
        this._last = this.t;
        this.t += dt;
        const { hound: h, terrain } = this.game, t = this.t, { dx, dz } = this;
        h.t += dt;

        // ---- where the beast is
        const s = t < SKID ? this.v0 * t - (this.v0 * t * t) / (2 * SKID) : this.slide;
        const k = ease(t / 0.2);
        const back = t > PIN ? 0.12 * ease((t - PIN - 0.3) / 0.35) - 0.12 * ease((t - FEED) / 0.4) : 0;
        h.x = lerp(this.x0 + dx * s, this.px + dx * (s - 1.9), k) - dx * back;
        h.z = lerp(this.z0 + dz * s, this.pz + dz * (s - 1.9), k) - dz * back;
        h.y = terrain.heightAt(h.x, h.z);
        let turn = Math.atan2(dx, dz) - this.h0;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        h.heading = this.h0 + turn * k;
        h.speed = t < SKID ? this.v0 * (1 - t / SKID) : 0;

        this._act(dt);
        h.sync(dt);
        h.rig3d.mouth(_m);
        this._grip();
        this.remains.step(dt);
        this._beats();
        if (this.gore) this._bleed(dt);
        else this._cloud(dt, t);
        this.stain = this.gore ? clamp(this.stain + dt * (t < FEED ? 0.35 : 0.5), 0, 1) : 0;
        if (t > DONE) this.done = true;
        this.tape?.frame(this);
    }

    /** The beast's own body, by hand. */
    _act(dt) {
        const t = this.t, o = this.pose;
        const goal = { neck: 0.72, nod: 0.02, jaw: 0.42, lean: 0.12, crouch: 0.32, yaw: 0, tilt: 0, twist: 0 };
        let rate = 14;
        if (t >= SHAKE[0] && t < SHAKE[1]) {
            // Like a dog with a toy: from the shoulders, the head rolling with it.
            const u = t - SHAKE[0], a = ease(u / 0.18) * (1 - 0.3 * ease((u - 0.95) / 0.2)), w = Math.sin(u * SWING);
            Object.assign(goal, { neck: 0.12 + 0.1 * Math.cos(u * SWING * 2), nod: 0.12, jaw: 0.34, lean: -0.05, crouch: 0.2 });
            goal.yaw = w * SWEEP * a;
            goal.tilt = -Math.cos(u * SWING) * 0.55 * a;
            goal.twist = Math.sin(u * SWING - 0.6) * 0.2 * a;
            rate = 30;
            if (Math.sign(w) !== this._swing) { this._swing = Math.sign(w); this.sounds.shake(Math.random()); this._whip(); }
        } else if (t >= PIN && t < FEED) {
            const pull = ease((t - PIN - 0.32) / 0.34);
            Object.assign(goal, { neck: lerp(0.86, -0.32, pull), nod: lerp(0.12, 0.3, pull), jaw: 0.3, lean: lerp(0.2, -0.13, pull), crouch: lerp(0.42, 0.24, pull) });
            goal.yaw = 0.12 * Math.sin(t * 34) * pull * (t < RIP ? 1 : 0);
            if (t > FLING - 0.12) {
                // One last sweep, and the head comes off at the end of it.
                const f = ease((t - FLING + 0.12) / 0.3), b = ease((t - BEHEAD - 0.1) / 0.3);
                goal.yaw = this.side * lerp(-0.7 * ease((t - FLING + 0.12) / 0.14), 1.05, f) * (1 - 0.7 * b);
                goal.tilt = -this.side * 0.5 * f * (1 - b);
                goal.jaw = t > BEHEAD ? lerp(0.12, 0.75, ease((t - BEHEAD - 0.16) / 0.12)) : 0.26;
                goal.neck = lerp(-0.32, 0.15, f);
                rate = 24;
            } else rate = 12;
        } else if (t >= FEED && (t < LIFT || t > DONE + 0.7)) {
            // Muzzle in, tugging.
            const u = t * 7.5, tug = Math.max(0, Math.sin(u * 0.45)) ** 3;
            Object.assign(goal, {
                neck: 0.98 - 0.22 * tug, nod: 0.3 - 0.15 * tug, jaw: 0.3 + 0.28 * Math.sin(u * 2), lean: 0.22 - 0.05 * tug, crouch: 0.46,
                yaw: 0.2 * Math.sin(u * 0.7) + 0.16 * Math.sin(u * 2.3) * tug, tilt: 0.3 * Math.sin(u * 0.8),
            });
            this._chew -= dt;
            if (this._chew <= 0) {
                this._chew = 0.24 + Math.random() * 0.16;
                this.sounds.chew(t > DONE ? 0.4 : 1);
                if (this.gore) this._spurt("pelvis", [0, 1.02, 0], 12, 2.4);
            }
        } else if (t >= LIFT && t <= DONE + 0.7) {
            const a = ease((t - HOWL) / 0.35), z = ease((t - DONE - 0.3) / 0.4);
            Object.assign(goal, {
                neck: lerp(0.0, lerp(-0.82, 0.3, z), a), nod: lerp(0.1, lerp(-0.72, 0.1, z), a), jaw: lerp(0.24, lerp(0.72, 0.2, z), a),
                lean: lerp(0, -0.2, a * (1 - z)), crouch: 0.1, yaw: lerp(this.side * 0.45, this.side * 0.12, a),
            });
            rate = t < HOWL ? 9 : 8;
        }
        const f = 1 - Math.exp(-rate * dt);
        for (const key in goal) o[key] = (o[key] ?? 0) + (goal[key] - (o[key] ?? 0)) * (key === "yaw" || key === "tilt" ? 1 - Math.exp(-Math.max(rate, 26) * dt) : f);
        // Paws on the body to hold it down.
        const pin = t > PIN + 0.02 && t < LIFT + 0.2 && this.gore;
        o.paws = pin ? this._paws(ease((t - PIN) / 0.16) * (1 - ease((t - LIFT) / 0.2))) : null;
    }

    _paws(k) {
        const { hound: h } = this.game, p = this.remains.parts.pelvis.x, out = [];
        h.root.computeWorldMatrix(true).invertToRef(this._inv || (this._inv = h.root.getWorldMatrix().clone()));
        for (const i of [0, 1]) {
            const s = i ? -1 : 1;
            _a.set(p[0] + this.dz * s * 0.16 + this.dx * 0.03, p[1] + 0.13, p[2] - this.dx * s * 0.16 + this.dz * 0.03);
            Vector3.TransformCoordinatesToRef(_a, this._inv, _b);
            const rest = new Vector3(0.36 * s, 0.13, 0.72);
            out.push(Vector3.Lerp(rest, _b, k));
        }
        return out;
    }

    /** The mouth and what is in it. */
    _grip() {
        if (!this.bite) return;
        const k = ease(this.t / 0.1), to = this.bite.to;
        for (const [i, v] of [_m.x, _m.y, _m.z].entries()) to[i] = lerp(this.from[i], v, k);
    }

    // ---------------------------------------------------------------- beats

    _beats() {
        const { remains: R, drops, sounds, game } = this, { dx, dz, side } = this;
        // The view's own side of it, so what flies, flies past the camera.
        const cx = dz * side, cz = -dx * side;
        if (!this.gore) {
            if (this._at(RIP) || this._at(1.25) || this._at(1.62)) { this._jolt(0.5); this._snow(_m.x, _m.y - 0.3, _m.z, 90, 7); sounds.shake(1); }
            if (this._at(HOWL)) sounds.howl();
            return;
        }
        if (this._at(1.25)) this._limb(side > 0 ? "shoulderR" : "shoulderL", [cx * 2.4 + dx * 1.6, 4.6, cz * 2.4 + dz * 1.6]);
        if (this._at(1.62)) this._limb(side > 0 ? "kneeL" : "kneeR", [cx * 0.8 + dx * 2.6, 4.6, cz * 0.8 + dz * 2.6]);
        if (this._at(PIN)) {
            // Down on its back, a paw on each hip.
            const p = R.parts.pelvis.x, x = this.ex + dx * 1.12, z = this.ez + dz * 1.12;
            this.pin = R.hold("pelvis", [0, 0.98, 0], 0.5);
            this.pin.to = [x, game.terrain.heightAt(x, z) + 0.15, z];
            this.pin.from = [...p];
            this._jolt(0.45);
            this._snow(x, this.pin.to[1], z, 40, 4);
        }
        if (this._at(PIN + 0.36)) sounds.rip();
        if (this._at(RIP)) {
            R.where("waist", _w);
            R.tear("waist");
            drops.burst(_w[0], _w[1], _w[2], 0, 0.7, 0, 300, 6.5, 0.9, 10, 0.015);
            drops.burst(_w[0], _w[1], _w[2], cx * 0.8 + dx * 0.5, 0.5, cz * 0.8 + dz * 0.5, 120, 7.5, 0.4, 4, 0.014);
            R.scatter(9, _w[0], _w[1], _w[2], dx * 2 + cx, 3.4, dz * 2 + cz, 2.6);
            this.field.splat(_w[0], _w[2], 0.55, 1.5, 0, 1.2, 0.9, 0.2);
            this._jolt(0.8);
            rumble(1, 1, 380);
        }
        if (this._at(FLING - 0.1)) {
            // It has the neck now.
            R.release(this.bite);
            this.bite = R.hold("head", [0, 1.52, -0.06]);
            this.bite.to = [_m.x, _m.y, _m.z];
            this.from = [_m.x, _m.y, _m.z];
        }
        if (this._at(BEHEAD)) {
            R.where("neck", _w);
            R.tear("neck");
            const c = R.parts.chest;
            for (const b of R._beyond(c, null)) if (b !== R.parts.head) { b.v[0] = cx * 1.3 + dx * 1.9; b.v[1] = 2.2; b.v[2] = cz * 1.3 + dz * 1.9; }
            drops.burst(_w[0], _w[1], _w[2], cx * 0.7 + dx * 0.6, 0.7, cz * 0.7 + dz * 0.6, 240, 7.5, 0.5, 6);
            R.scatter(3, _w[0], _w[1], _w[2], cx * 2 + dx, 2.5, cz * 2 + dz, 1.5);
            sounds.limb();
            this._jolt(0.5);
        }
        if (this._at(BEHEAD + 0.24)) {
            // Spat out, down the hill past the camera.
            R.release(this.bite);
            this.bite = null;
            const b = R.parts.head;
            b.v.set([dx * 1.5 + cx * 1.7, 2.4, dz * 1.5 + cz * 1.7]);
            b.w.set([dz * 8, rnd(5), -dx * 8]);
            sounds.chew(1);
        }
        if (this._at(LIFT + 0.25) && this.pin) { R.release(this.pin); this.pin = null; }
        if (this._at(HOWL)) sounds.howl();
    }

    _limb(joint, kick) {
        const R = this.remains;
        R.where(joint, _w);
        if (!R.tear(joint, kick)) return;
        const l = Math.hypot(...kick);
        this.drops.burst(_w[0], _w[1], _w[2], kick[0] / l, kick[1] / l + 0.1, kick[2] / l, 190, 8, 0.45, 4);
        this.drops.burst(_w[0], _w[1], _w[2], 0, 0.6, 0, 60, 4, 0.9, 1);
        R.scatter(2, _w[0], _w[1], _w[2], kick[0] * 0.5, 2.5, kick[2] * 0.5, 1.6);
        this.sounds.limb();
        this._jolt(0.45);
        rumble(0.9, 0.7, 160);
    }

    _jolt(k) {
        this.game.rig.addTrauma?.(this._calm ? k * 0.2 : k);
    }

    /** Each turn of the shake throws a sheet of it off the body. */
    _whip() {
        if (!this.gore || this.t < SHAKE[0] + 0.1) return;
        const c = this.remains.parts.chest;
        c.velAt([_m.x, _m.y - 0.3, _m.z], _u);
        const l = Math.hypot(..._u) || 1;
        this.drops.burst(_m.x, _m.y - 0.15, _m.z, _u[0] / l, _u[1] / l + 0.35, _u[2] / l, 80, 6.5, 0.35, 1);
    }

    /** A mark pressed into the snow itself. */
    _brush(...a) {
        this.tape?.log("brush", a);
        this.game.terrain.deform?.brush(...a);
    }

    _spurt(part, bind, n, speed) {
        const b = this.remains.parts[part];
        b.at(bind.map((v, i) => v - b.origin[i]), _w);
        this.drops.burst(_w[0], _w[1] + 0.05, _w[2], rnd(0.4), 0.9, rnd(0.4), n, speed, 0.7, 0, 0.011);
    }

    // ---------------------------------------------------------------- blood

    /** Everything torn runs, everything that runs marks the snow. */
    _bleed(dt) {
        const R = this.remains, F = this.field, { terrain } = this.game;
        this._pulse = (this._pulse || 0) + dt * 9;
        const beat = 0.35 + Math.max(0, Math.sin(this._pulse)) * 1.3;
        for (const j of R.doll.joints) {
            if (j.on) continue;
            for (const [b, p, d, big] of [[j.a, j.pa, j.da, 1], [j.b, j.pb, j.db, 0.6]]) {
                if (b.bleed < 0.04) continue;
                const w = j.name === "waist" ? 2.4 : 1, n = 130 * b.bleed * beat * big * w * dt;
                b.at(p, _w);
                rot3(b, d, big === 1 ? 1 : -1, _u);
                b.velAt(_w, _n3);
                for (let i = Math.floor(n + Math.random()); i > 0; i--) {
                    const k = 1.2 + 2.2 * Math.random() * beat;
                    this.drops.emit(_w[0], _w[1], _w[2], _n3[0] * 0.8 + _u[0] * k + rnd(0.5), _n3[1] * 0.8 + _u[1] * k + rnd(0.5), _n3[2] * 0.8 + _u[2] * k + rnd(0.5), 0.005 + 0.013 * Math.random() ** 2, DROP, 3);
                }
            }
        }
        for (const b of /** @type {any[]} */ (R.doll.bodies)) {
            if (!b.on || b === R.board) continue;
            const sp = Math.hypot(b.v[0], b.v[2]);
            if (b.hit > 1.6 && b.bleed > 0.05) {
                const k = clamp(b.hit / 8), r = (b.half[0] + b.half[2]) * 0.5;
                F.splat(b.x[0], b.x[2], r * (0.9 + k), (0.35 + 0.8 * k) * b.bleed, Math.atan2(b.v[2], b.v[0]), 1 + Math.min(1.6, sp * 0.2), 1, 0.12);
                this.drops.burst(b.x[0], b.x[1], b.x[2], b.v[0] * 0.05, 0.8, b.v[2] * 0.05, 5 + 22 * k * b.bleed, 1.6 + 2.4 * k, 0.9, b.half[1] > 0.1 ? 1 : 0, 0.01);
                if (b.half[1] > 0.06) { this.sounds.land(k); this._brush(b.x[0], b.x[2], r * 1.3, 0.07 + 0.08 * k, 0.03, 0.5, 0); }
            }
            b.hit = 0;
            if (b.touch && sp > 0.5 && b.bleed > 0.03) {
                // Dragged: a smear the way it slides.
                b.run = (b.run || 0) + sp * dt;
                if (b.run > 0.09) {
                    b.run = 0;
                    F.splat(b.x[0], b.x[2], 0.05 + b.half[0] * 0.8, 0.28 * b.bleed + 0.08, Math.atan2(b.v[2], b.v[0]), 2.6, 0.9, 0.02);
                }
            } else if (b.touch && b.bleed > 0.03 && b.half[1] > 0.05) {
                // Lying there, emptying out.
                b.pool = (b.pool || 0) - dt;
                if (b.pool <= 0) {
                    b.pool = 0.16;
                    F.splat(b.x[0] + rnd(0.1), b.x[2] + rnd(0.1), 0.12 + 0.5 * b.half[0], 0.16 * b.bleed, 0, 1.2, 0.9, 0.03);
                }
            }
            b.bleed *= Math.exp(-dt * 0.3);
        }
        if (this.t < 0.2) R.parts.chest.bleed = R.parts.pelvis.bleed = 0.75;
        // The trench it is dragged down.
        if (this.t < SKID) {
            const p = R.parts.pelvis.x, yaw = Math.atan2(this.dz, this.dx);
            this._drag += this.game.hound.speed * dt;
            while (this._drag > 0.16) {
                this._drag -= 0.16;
                const q = (this._stamp++ % 3) * 0.12 - 0.12;
                F.splat(p[0] + this.dz * q + rnd(0.06), p[2] - this.dx * q + rnd(0.06), 0.13 + 0.1 * Math.random(), 0.3 + 0.35 * this.t, yaw, 2.8, 1, 0.03);
                if (this._stamp % 2) this._brush(p[0], p[2], 0.38, 0.03, 0.008, 0.25, 0, yaw, 1.6);
            }
        }
        // Under the body, where most of it goes.
        if (this.t > PIN && this.t < LIFT) {
            this._drip -= dt;
            if (this._drip <= 0) {
                this._drip = 0.09;
                const p = R.parts.pelvis.x, a = Math.random() * 6.3, q = 0.3 * Math.random();
                F.splat(p[0] + Math.cos(a) * q, p[2] + Math.sin(a) * q, 0.2 + 0.16 * Math.random(), 0.34, a, 1.3, 1, 0.05);
                this._brush(p[0], p[2], 0.5, 0.006, 0, 0.05, 0);
            }
        }
        // Off its chin.
        if (this.t > 0.3) {
            const n = (this.t > LIFT ? 26 : 44) * Math.exp(-Math.max(0, this.t - DONE) * 0.35) * dt;
            for (let i = Math.floor(n + Math.random()); i > 0; i--) this.drops.emit(_m.x + rnd(0.09), _m.y - 0.12, _m.z + rnd(0.09), rnd(0.3), -0.2, rnd(0.3), 0.005 + 0.007 * Math.random(), DROP, 3);
            if (this.t > HOWL && this.t < DONE && Math.random() < dt * 9) this.drops.emit(_m.x, _m.y, _m.z, rnd(0.5), 1.6, rnd(0.5), 0.13, MIST, 0.8, 0.22);
        }
    }

    /** With blood off: the whole thing happens inside a blizzard of its own. */
    _cloud(dt, t) {
        if (t >= LIFT) return;
        const { terrain, spray, hound, rig } = this.game, h = hound.root.position, m = this.mouth, cam = rig.camera.position;
        // Thickest between the camera and where the rider would be, and carried along by the skid.
        const far = Math.hypot(cam.x - m.x, cam.z - m.z) || 1, cx = (cam.x - m.x) / far, cz = (cam.z - m.z) / far;
        const go = this.v0 * Math.max(0, 1 - t / SKID) * 1.15, many = t < SKID ? 1500 : 760;
        const x = lerp(h.x + this.dx * 1.8, m.x, 0.6) + cx * 0.5, z = lerp(h.z + this.dz * 1.8, m.z, 0.6) + cz * 0.5, y = terrain.heightAt(x, z);
        for (let i = Math.floor(many * dt + Math.random()); i > 0; i--) {
            const a = Math.random() * 6.3, q = Math.random() * 1.2, v = 1.2 + 2.6 * Math.random();
            spray.emit(x + Math.cos(a) * q, y + 0.1 + 1.1 * Math.random(), z + Math.sin(a) * q, Math.cos(a) * v + this.dx * go, 0.8 + 3.4 * Math.random(), Math.sin(a) * v + this.dz * go,
                0.12 + 0.3 * Math.random() ** 2, 0.7 + 0.7 * Math.random(), 0, 2.6);
        }
    }

    _snow(x, y, z, n, v) {
        this.tape?.log("snow", [x, y, z, n, v]);
        for (let i = 0; i < n; i++) {
            const a = Math.random() * 6.3, q = v * (0.3 + 0.7 * Math.random());
            this.game.spray.emit(x, y, z, Math.cos(a) * q * 0.7 + this.dx * v * 0.4, 1 + Math.random() * v * 0.6, Math.sin(a) * q * 0.7 + this.dz * v * 0.4,
                0.05 + 0.09 * Math.random(), 0.6 + 0.8 * Math.random(), 0, 3);
        }
    }

    // --------------------------------------------------------------- camera

    /**
     * Pick the side to watch from: downhill of it, looking back up, with the
     * light on the near side and nothing in the way.
     */
    _side() {
        const { sky, trees, lifts, terrain } = this.game;
        let best = -1e9;
        const base = Math.atan2(this.dx, this.dz);
        this.side = 1;
        this.angle = 0.6;
        for (const s of [1, -1]) {
            for (const a of [0.55, 0.85, 1.15]) {
                const yaw = base + s * a, cx = Math.sin(yaw), cz = Math.cos(yaw), X = this.fx + cx * 6.5, Z = this.fz + cz * 6.5;
                let v = 0.8 * (cx * sky.sunDir.x + cz * sky.sunDir.z) - Math.abs(a - 0.7);
                for (const o of [trees, lifts]) {
                    o.forEachSolidNear(Math.min(X, this.fx) - 1.5, Math.min(Z, this.fz) - 1.5, Math.max(X, this.fx) + 1.5, Math.max(Z, this.fz) + 1.5, (x, z, r) => {
                        const u = clamp((x - this.fx) * cx + (z - this.fz) * cz, 0, 7.5), d = Math.hypot(x - this.fx - cx * u, z - this.fz - cz * u);
                        if (d < r + 1.6) v -= 6;
                    });
                }
                // Ground standing between the two.
                const y0 = terrain.heightAt(this.fx, this.fz) + 0.7, y1 = terrain.heightAt(X, Z) + 0.9;
                for (const k of [0.3, 0.5, 0.7]) v -= Math.max(0, terrain.heightAt(lerp(this.fx, X, k), lerp(this.fz, Z, k)) - lerp(y0, y1, k)) * 8;
                if (v > best) { best = v; this.side = s; this.angle = a; }
            }
        }
    }

    _close() {
        const { rig, terrain } = this.game, cam = rig.camera, { dx, dz, side } = this, u = this.t / CUT;
        const p = this.gore ? this.remains.parts.chest.x : [_m.x, _m.y, _m.z];
        const cx = dz * side, cz = -dx * side, r = lerp(2.7, 2.2, u), f = lerp(1.5, 1.0, u);
        const x = p[0] + cx * r + dx * f, z = p[2] + cz * r + dz * f, y = Math.max(terrain.heightAt(x, z) + 0.5, p[1] - 0.25);
        const tx = p[0] - dx * 0.35 - x, ty = p[1] + 0.12 - y, tz = p[2] - dz * 0.35 - z, flat = Math.hypot(tx, tz);
        const tr = (rig.trauma || 0) ** 2 * (this._calm ? 0 : 0.035), T = this.real * 40;
        cam.position.set(x + tr * Math.sin(T), y + tr * Math.sin(T * 1.3), z + tr * Math.cos(T * 0.9));
        cam.rotation.set(-Math.atan2(ty, flat), Math.atan2(tx, tz), side * 0.1);
        cam.fov = 0.95;
        rig.distance = flat;
    }

    /** The `camera` phase. @param {number} dt real seconds @param {boolean} card the results are up */
    camera(dt, card) {
        if (!this.on) return;
        const { rig, terrain, hound: h } = this.game, t = this.t, C = this.cam;
        this.real += dt;
        if (!C.cut) {
            // The hit itself: right beside it, going down the hill with it.
            if (t < CUT) {
                this._close();
                return;
            }
            C.cut = true;
            C.x = 0;
        }
        const late = ease((t - LIFT) / 0.9), early = 1 - ease((t - CUT) / 0.6), yaw0 = Math.atan2(this.dx, this.dz);
        const yaw = yaw0 + this.side * (this.angle + 0.26 * ease((t - 0.8) / 3) - 0.3 * late);
        const r = lerp(lerp(4.5, 3.9, ease((t - 0.7) / 1.4)), 5.2, late) - 0.5 * ease((t - PIN) / 0.6) * (1 - late) + (card ? 1.6 : 0) * ease((t - DONE) / 1.2);
        const X = this.fx + Math.sin(yaw) * r, Z = this.fz + Math.cos(yaw) * r;
        const up = lerp(lerp(0.85, 1.25, ease((t - PIN) / 0.7)), 0.75, late) + (card ? 0.9 * ease((t - DONE) / 1.2) : 0);
        let Y = Math.max(terrain.heightAt(X, Z) + up, terrain.heightAt((X + this.fx) / 2, (Z + this.fz) / 2) + 0.55);
        // What to look at: between the head and the body, on the head at the end.
        const g = terrain.heightAt(this.fx, this.fz), hx = this.gore ? _m.x : h.x + this.dx * 1.6, hz = this.gore ? _m.z : h.z + this.dz * 1.6;
        const w = 0.35 + 0.25 * late + 0.5 * early;
        const tx = lerp(this.fx, hx, w) - this.dx * 0.35, tz = lerp(this.fz, hz, w) - this.dz * 0.35, ty = lerp(g + 0.75, Math.max(g + 0.5, _m.y), 0.35 + 0.25 * late);
        if (!C.x) { C.x = X; C.y = Y; C.z = Z; C.tx = tx; C.ty = ty; C.tz = tz; }
        const k = 1 - Math.exp(-7 * dt), q = 1 - Math.exp(-9 * dt);
        C.x += (X - C.x) * k; C.y += (Y - C.y) * k; C.z += (Z - C.z) * k;
        C.tx += (tx - C.tx) * q; C.ty += (ty - C.ty) * q; C.tz += (tz - C.tz) * q;
        const cam = rig.camera, vx = C.tx - C.x, vy = C.ty - C.y, vz = C.tz - C.z, flat = Math.hypot(vx, vz);
        const tr = (rig.trauma || 0) ** 2 * (this._calm ? 0.1 : 1), T = this.real * 34;
        cam.position.set(C.x + Math.sin(T) * 0.09 * tr, C.y + Math.sin(T * 1.31) * 0.08 * tr, C.z + Math.cos(T * 0.87) * 0.09 * tr);
        // Beside the results card, not behind it.
        const slide = card ? 0.5 * ease((t - DONE) / 1.0) : 0;
        cam.rotation.set(-Math.atan2(vy, flat) + 0.02 * tr * Math.sin(T * 1.7), Math.atan2(vx, vz) + slide, 0.05 * tr * Math.sin(T * 1.1) + this.side * 0.03 * (1 - late));
        cam.fov = lerp(0.86, 0.8, ease((t - PIN) / 0.5)) * (1 - 0.06 * late) * (1 - 0.42 * early);
        rig.distance = Math.hypot(flat, vy);
    }

    /** By night the scene has its own light: a key from the camera's side, and a cyan edge from behind. */
    light(lights, sun) {
        if (!this.on) return;
        const k = sun * ease(this.real / 0.4), g = this.game.terrain.heightAt(this.fx, this.fz);
        const cx = this.dz * this.side, cz = -this.dx * this.side, { dx, dz } = this;
        // It follows the skid down, then stays over the place.
        const u = ease(this.t / SKID), bx = lerp(this.mouth.x, this.fx, u), bz = lerp(this.mouth.z, this.fz, u);
        lights.add(bx + cx * 5 + dx * 3.5, g + 6.5, bz + cz * 5 + dz * 3.5, 26, 1, 0.9, 0.8, KEY * k);
        lights.add(bx - cx * 4.5 - dx * 3, g + 3.2, bz - cz * 4.5 - dz * 3, 16, 0.08, 0.7, 1, EDGE * k);
    }

    // ------------------------------------------------------------------ end

    /** Everything back as it was; the remains and the stain stay where they are. */
    end() {
        if (!this.on) return;
        this.on = false;
        this.done = false;
        const { character: ch, hound: h, figure, rig } = this.game;
        if (ch.captor === this.captor) {
            ch.captor = null;
            ch.bail = 0;
        }
        for (const k of [this.bite, this.pin]) if (k) this.remains.release(k);
        this.bite = this.pin = null;
        figure.setVisible(true);
        figure._needSettle = true;
        rig.distance = rig.distanceTarget;
        rig.trauma = 0;
        this.cam.cut = false;
        h.act = null;
        if (h.state === "kill") h.leave();
        this.sounds.duck(false);
    }
}

const _n3 = new Float64Array(3);
function rot3(b, d, s, o) {
    const q = b.q, x = d[0] * s, y = d[1] * s, z = d[2] * s;
    const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x);
    o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty;
    o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz;
    o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx;
}
