/**
 * The kill, kept for a replay.
 *
 * `Tape` is one kill as it happened: where every piece was, RATE times a second
 * of scene time, and everything that was thrown, spilled or heard, with its
 * time. `Film` shows a tape at any moment of a clip: the pieces go where they
 * were, and the blood is thrown, lands and spreads again on a square of snow of
 * its own, so the live one keeps its stain.
 *
 * The clips feature records the rider, the board and the beast by itself. What
 * it stores for us is one small object per kill: the tape, and the clip time of
 * the catch.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { S } from "../../core/settings.js";
import { pushShadows } from "./flesh.js";
import { ROW } from "./remains.js";
import { Kill } from "./kill.js";

const RATE = 60;
/** Scene seconds kept: the whole scene and the first of the feeding. */
const LENGTH = 8;
/** t, stain, mouth xyz; then the remains. */
const HEAD = 5, SPAN = HEAD + ROW;

export class Tape {
    /** @param {Kill} kill */
    constructor(kill) {
        const { dx, dz, side, fx, fz, v0, gore } = kill;
        this.at = { dx, dz, side, fx, fz, v0, gore };
        this.rows = new Float32Array(LENGTH * RATE * SPAN);
        this.n = 0;
        /** [t, what, arguments], in order. */
        this.events = [];
        /** The scene's time now, and the clip time of its start. */
        this.t = 0;
        this.zero = NaN;
    }

    log(what, args) {
        if (this.t < LENGTH) this.events.push([this.t, what, args]);
    }

    /** @param {Kill} kill after a step of it */
    frame(kill) {
        this.t = kill.t;
        const last = this.n ? this.rows[(this.n - 1) * SPAN] : -1;
        if (kill.t - last < 0.9 / RATE || (this.n + 1) * SPAN > this.rows.length) return;
        const o = this.n++ * SPAN, r = this.rows, m = kill.mouth;
        r[o] = kill.t; r[o + 1] = kill.stain;
        r[o + 2] = m.x; r[o + 3] = m.y; r[o + 4] = m.z;
        kill.remains.record(r, o + HEAD);
    }
}

export class Film {
    /**
     * @param {any} game @param {import("./remains.js").Remains} remains
     * @param {import("./droplets.js").Droplets} drops
     * @param {import("./bloodField.js").BloodField} field a square of its own
     * @param {any} sounds @param {any} gore the remains' material
     */
    constructor(game, remains, drops, field, sounds, gore) {
        Object.assign(this, { game, remains, drops, field, sounds, material: gore });
        this.on = false;
        this.mouth = new Vector3();
        this.reel = null;
    }

    /** @param {{ tape: Tape | null }} state @param {number} now clip time @param {number} real s */
    load(state, now, real) {
        const { game: g, drops, remains } = this, tape = state.tape || this.reel;
        if (!this.on) {
            this.on = true;
            this.reel = null;
            drops.park();
            this.field.close();
            this.field.show();
        }
        const t = tape ? now - tape.zero : -1;
        if (tape !== this.reel || t < this.t - 1e-4) {
            this.reel = tape;
            this.next = 0;
            this.t = -1;
            drops.clear();
            this.field.close();
            if (tape) Object.assign(this, tape.at);
            this.focus = new Vector3(tape?.at.fx, 0, tape?.at.fz);
        }
        const out = !!tape && t >= 0 && tape.n > 0;
        if (out) this._advance(t);
        this.t = t;
        this.field.update(real);
        // Playback shows the rider, and has them back as they were at the end; in the scene there are only pieces.
        if (out !== this._out) g.figure.setVisible(!(this._out = out) && S.showCharacter !== false);
        let stain = 0;
        if (out) {
            const r = tape.rows;
            let i = Math.min(tape.n - 1, Math.floor(t * RATE));
            while (i > 0 && r[i * SPAN] > t) i--;
            while (i < tape.n - 1 && r[(i + 1) * SPAN] <= t) i++;
            const j = Math.min(tape.n - 1, i + 1), a = i * SPAN, b = j * SPAN;
            const u = j > i ? Math.max(0, Math.min(1, (t - r[a]) / (r[b] - r[a]))) : 0;
            stain = r[a + 1];
            this.mouth.set(r[a + 2] + (r[b + 2] - r[a + 2]) * u, r[a + 3] + (r[b + 3] - r[a + 3]) * u, r[a + 4] + (r[b + 4] - r[a + 4]) * u);
            if (this.gore) remains.show(r, a + HEAD, b + HEAD, u);
            else remains.blank();
        } else remains.blank();
        g.hound.material.setFloat("stain", stain);
        this.material.setFloat("stain", 0.35 + 0.45 * stain);
        pushShadows(g.hound.material, g.shadows);
        pushShadows(this.material, g.shadows);
    }

    /** What was thrown, spilled and heard since the last frame. */
    _advance(t) {
        const { reel: tape, drops, field, sounds } = this, dt = t - Math.max(0, this.t), jump = dt > 0.2;
        for (; this.next < tape.events.length && tape.events[this.next][0] <= t; this.next++) {
            const [at, what, args] = tape.events[this.next];
            if (what === "drop") { if (t - at < 3) drops.emit(...args); }
            else if (what === "splat") field.put(args);
            else if (what === "open") field.open(...args);
            else if (jump) continue;
            else if (what === "snow") Kill.prototype._snow.apply(this, args);
            else if (what === "brush") this.game.terrain.deform?.brush(...args);
            else sounds[what]?.(...args);
        }
        if (dt <= 0) return;
        for (let left = Math.min(dt, 3); left > 1e-6; left -= 0.05) drops.update(Math.min(left, 0.05), this.game.rig.camera.position);
        if (!this.gore && !jump) Kill.prototype._cloud.call(this, dt, t);
    }

    /** The night's lights for the scene, as `Kill.light`. */
    light(lights, sun) {
        if (this.t < 0) return;
        this.real = this.t;
        Kill.prototype.light.call(this, lights, sun);
    }

    /** The live scene again. @param {Kill} kill */
    close(kill) {
        if (!this.on) return;
        this.on = false;
        this.reel = null;
        this.field.close();
        this.drops.unpark();
        this.remains.restore();
        this._out = false;
        kill.field.show();
    }
}
