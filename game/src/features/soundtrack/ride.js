/**
 * What the rider is doing, in the terms the music understands (`Ride` in
 * audio/musicMix.js), and when a landing should land the beat.
 *
 * A real air is told from a hop by how long the whole flight will last, worked
 * out from the height and the climb over the slope each frame. The music then
 * lets go a tenth of a second after the lip instead of waiting to see. A tap of
 * the jump lasts about 0.6 s and changes nothing.
 */

import { SLOPE_GRADE } from "../../core/world.js";
import { calm } from "../../audio/musicMix.js";

/** The whole flight must last this long, s: off a jump or a crest, and off anything built to launch. */
const REAL = 1.05;
const REAL_LAUNCH = 0.85;
const LAUNCHERS = new Set(["kicker", "pipe", "lift"]);
/** Seconds after takeoff before the music lets go, and what must be left of the flight then. */
const LET_GO = 0.1;
const LEFT_MIN = 0.35;
/** The beast is felt from this far, m. */
const CHASE_FAR = 70;
const GRAVITY = 17;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class RideMusic {
    /** @param {any} game */
    constructor(game) {
        this.game = game;
        this.on = true;
        this.ride = game.music.ride = calm();
        /** In an air the music has let go for. */
        this.up = false;
        /** Drops landed, for tests. */
        this.landed = 0;
        this._intensity = 0;
    }

    /** Seconds until the board meets the slope, on the slope's plane. */
    _left(ch) {
        const g = GRAVITY * ch.ext.gravity;
        const h = Math.max(0, ch.position.y - ch.groundY);
        const v = ch.vy + SLOPE_GRADE * ch.velocity.z;
        return (v + Math.sqrt(Math.max(0, v * v + 2 * g * h))) / g;
    }

    /** After the trick system, once a frame. @param {number} dt @param {number} aurora 0..1 */
    update(dt, aurora) {
        const { character: ch, tricks, features, hound, music } = this.game;
        const r = this.ride;
        r.on = this.on;
        if (!(dt > 0)) return;

        // ------------------------------------------------------------- air
        const flying = !ch.grounded && !ch.rail && ch.bail <= 0 && !ch.captor;
        if (flying) {
            if (!this.up && ch.airTime >= LET_GO) {
                const left = this._left(ch);
                const need = LAUNCHERS.has(ch.jump?.launch) ? REAL_LAUNCH : REAL;
                this.up = left > LEFT_MIN && ch.airTime + left >= need;
            }
            r.air = this.up ? ch.airTime : 0;
        } else {
            if (this.up && this.on && ch.bail <= 0) {
                const rep = ch.report;
                // A rail is a landing too. A sketchy one just lets the low end back in.
                if (ch.rail || (rep?.kind === "air" && rep.grade === "clean")) {
                    this.landed++;
                    music.land(clamp01(0.3 + r.air / 3));
                }
            }
            this.up = false;
            r.air = 0;
        }

        // ------------------------------------------------------- intensity
        const rank = clamp01((tricks.rank + tricks.rank01) / 5.4);
        const speed = clamp01((ch.speed - 6) / 28);
        r.intensity = clamp01(0.82 * rank + 0.28 * speed);

        // ---------------------------------------------------------- colors
        r.rail = ch.rail ? 1 : 0;
        r.press = ch.pressDir ? 1 : 0;
        r.balance = ch.rail ? ch.railBal : ch.pressDir ? ch.balance : 0;
        r.boost = features?.by.boost?.active ? 1 : 0;
        r.chase = hound && (hound.state === "chase" || hound.state === "rising") ? clamp01(1 - hound.gap / CHASE_FAR) : 0;
        r.aurora = aurora;
    }
}
