/**
 * Records the rider's line in every run with a clock, RATE samples a second of
 * run time, whatever the frame rate: each sample falls on its exact moment,
 * between the two frames around it. `last` is the last run that finished.
 *
 * `pre` runs before the rider moves and `sample` after everything has moved
 * and scored, so a recording starts at the very spot the run did. Time stands
 * still while the world does. No allocation while riding.
 */

import { SLOPE_GRADE } from "../../core/world.js";
import { WORLD_SEED } from "../../core/worldSeed.js";
import {
    RATE, SAMPLES_MAX, SECONDS_MIN, SECONDS_MAX, OVERTIME, newRun, F_GROUND, F_RAIL, F_SWITCH, F_BAIL, GRAB_SHIFT,
} from "./codec.js";
import { dayOf } from "./dates.js";
import { Picture } from "./card.js";

const COLS = ["x", "z", "relief", "facing", "spin", "flip"];

export class Recorder {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.on = false;
        /** Seconds into the run being recorded. */
        this.t = 0;
        this.buf = newRun(SAMPLES_MAX);
        /** What happened along the way, for the result card. */
        this.picture = new Picture(120);
        /** The last run that finished, or null. @type {import("./codec.js").Run|null} */
        this.last = null;
        this._run = null;
        this._a = { x: 0, z: 0, relief: 0, facing: 0, spin: 0, flip: 0 };
        this._b = { ...this._a };
    }

    /** Before the rider moves. */
    pre(dt) {
        const { runs, character: ch } = this.game;
        // Every start makes a new stats object, also a restart.
        if (dt > 0 && runs.state === "run" && runs.stats !== this._run) {
            this._run = runs.stats;
            this.on = runs.seconds >= SECONDS_MIN && runs.seconds <= SECONDS_MAX;
            this.t = 0;
            this.buf.n = 0;
            if (!this.on) return;
            this.buf.speed = Math.hypot(ch.velocity.x, ch.velocity.z);
            this.buf.day = dayOf();
            this.limit = Math.min(SAMPLES_MAX, RATE * (runs.seconds + OVERTIME) + 1);
            this.picture = new Picture(runs.seconds);
            this._read(this._a);
            this._write(this._a, this._a, 0);
        }
    }

    /** After the trick system: `dt` seconds have been ridden. */
    sample(dt) {
        if (!this.on || !(dt > 0)) return;
        const { runs, tricks } = this.game;
        if (runs.state === "free" || runs.stats !== this._run) {
            this.on = false;
            return;
        }
        const t1 = this.t + dt;
        this.picture.add(this.t, tricks.events, this.game.character);
        this._read(this._b);
        while (this.buf.n < this.limit && this.buf.n / RATE <= t1 + 1e-9) {
            this._write(this._a, this._b, (this.buf.n / RATE - this.t) / dt);
        }
        const a = this._a;
        this._a = this._b;
        this._b = a;
        this.t = t1;
    }

    _read(o) {
        const ch = this.game.character, p = ch.position;
        o.x = p.x; o.z = p.z; o.relief = p.y + SLOPE_GRADE * p.z;
        o.facing = ch.facing; o.spin = ch.spin; o.flip = ch.flip;
    }

    _write(a, b, k) {
        const r = this.buf, i = r.n++, ch = this.game.character;
        for (const c of COLS) r[c][i] = a[c] + (b[c] - a[c]) * k;
        const down = ch.grounded && !ch.rail;
        r.flags[i] = (down ? F_GROUND : 0) | (ch.rail ? F_RAIL : 0) | (ch.switch ? F_SWITCH : 0)
            | (ch.bail > 0 ? F_BAIL : 0) | (Math.min(9, ch.grab | 0) << GRAB_SHIFT);
        r.points[i] = Math.max(i ? r.points[i - 1] : 0, Math.round(this.game.tricks.score));
    }

    /**
     * The run just ended with `score`: keep it as `last`.
     * @returns {import("./codec.js").Run|null} null if there was no recording worth keeping
     */
    finish(score, daily) {
        this.on = false;
        const b = this.buf;
        if (b.n < 2 || this.game.runs.stats !== this._run) return null;
        const run = newRun(b.n);
        for (const c of [...COLS, "flags", "points"]) run[c].set(b[c].subarray(0, b.n));
        const total = Math.max(0, Math.round(score));
        for (let i = 0; i < b.n; i++) run.points[i] = Math.min(run.points[i], total);
        Object.assign(run, {
            n: b.n, seed: WORLD_SEED, seconds: this.game.runs.seconds, score: total, speed: b.speed,
            day: b.day, daily: !!daily, name: this.game.net?.prefs.name || "Rider",
        });
        return (this.last = run);
    }
}
