/**
 * The big jump: how it launches, flies and lands.
 *
 * The ground is `JUMP` in world/reserve.js. A launch strip in the last part of
 * the in-run pulls a slow rider up toward full speed; past the lip gravity
 * drops to about the real thing (the game's own is nearly double) and the air
 * starts to carry a falling rider, the way it does a ski flyer, so the longest
 * flights still meet the landing hill at a shallow angle.
 */

import { JUMP, landmarkCell } from "../../world/reserve.js";
import { CELL_X, CELL_Z } from "../../terrain/park.js";

/** The launch strip: where it pulls (m down the in-run), how hard (m/s^2), and its own speed cap (m/s). */
const STRIP = [48, 150];
const STRIP_PULL = 7;
/** Near the lip it pulls harder on a rider slower than this (m/s), who would stop on the kicker. */
const STRIP_SLOW = 15, SLOW_PULL = 9;
const STRIP_CAP = 40;
/** Gravity off the lip, as a share of the game's, and the fastest a flyer falls (m/s). */
const AIR_GRAVITY = 0.48;
const GLIDE_FALL = 19;
/** A pop off this lip counts for a share of its usual height: the lip does the throwing. */
const LIP_POP = 0.32;
/** Leaving the snow between here and just past the lip is a launch. */
const LAUNCH_FROM = JUMP.LIP - 40;

export class JumpFlight {
    constructor(game) {
        this.game = game;
        /** The jump whose cells the rider is on, and the rider's place on it. */
        this.site = null;
        this.u = 0;
        this.v = 0;
        /** On the launch strip this frame, 0..1. */
        this.pull = 0;
        /** The flight in progress: { site, x0, y0, z0, t, top, speed }, or null. */
        this.flight = null;
    }

    /** Before the rider moves: the strip's pull and the flight's air. The caller restores `ch.ext`. */
    pre(dt) {
        const ch = this.game.character, p = ch.position;
        const s = landmarkCell(Math.floor(p.x / CELL_X), Math.floor(p.z / CELL_Z));
        this.site = s && s.kind === "jump" ? s : null;
        if (this.site) {
            this.u = p.z - s.z0;
            this.v = p.x - s.x;
        }
        this.pull = 0;
        if (!(dt > 0)) return;
        const e = ch.ext;
        if (this.site && this.u > LAUNCH_FROM && this.u < JUMP.LIP + 2) e.jump *= LIP_POP;
        if (this.site && ch.grounded && ch.bail <= 0 && !ch.captor && this.u > STRIP[0] && this.u < (ch.speed < STRIP_SLOW ? JUMP.LIP : STRIP[1])
            && Math.abs(this.v) < 10 && ch.velocity.z > -3 && Math.cos(ch.facing) > 0.3) {
            this.pull = Math.min(1, (this.u - STRIP[0]) / 8);
            e.cap = Math.max(e.cap, STRIP_CAP);
            // The pull eases off as the rider reaches the strip's own speed.
            e.thrust += STRIP_PULL * this.pull * Math.min(1, Math.max(0, (STRIP_CAP - ch.speed) / 5));
            if (this.u > 100) e.thrust += SLOW_PULL * Math.max(0, 1 - ch.speed / STRIP_SLOW);
        }
        if (this.flight) {
            const fall = Math.max(0, -ch.vy) / GLIDE_FALL;
            e.gravity *= AIR_GRAVITY * Math.max(0.02, 1 - fall * fall);
            // The controller judges a landing against the snow it left from.
            // Here that is a steep lip, a long way up: use the snow below.
            const n = ch.groundNormal;
            ch._groundVy = -(n.x * ch.velocity.x + n.z * ch.velocity.z) / Math.max(n.y, 0.2);
        }
    }

    /** After the rider has moved. Returns "launch", "land" or "". */
    step(dt) {
        const ch = this.game.character, p = ch.position;
        if (!(dt > 0)) return "";
        const fl = this.flight;
        if (fl) {
            if (ch.jump !== fl.jump || ch.captor || ch.rail) {
                this.flight = null;
                if (!(ch.grounded && ch.report?.kind === "air")) return "lost";
            }
            fl.t += dt;
            fl.top = Math.max(fl.top, p.y - ch.groundY);
            fl.dist = Math.hypot(p.x - fl.x0, p.z - fl.z0);
            if (!ch.grounded) return "";
            this.flight = null;
            this.last = fl;
            fl.grade = ch.report?.grade || (ch.bail > 0 ? "bail" : "clean");
            fl.u = p.z - fl.site.z0;
            fl.v = p.x - fl.site.x;
            fl.impact = ch.landImpact;
            return "land";
        }
        if (this.site && !ch.grounded && !ch.rail && !ch.captor && ch.bail <= 0 && ch.launch !== "berm" && ch.velocity.z > 5) {
            const u = p.z - this.site.z0;
            if (u > LAUNCH_FROM && u < JUMP.LIP + 6 && Math.abs(p.x - this.site.x) < JUMP.KICK.W / 2 + 1.5) {
                this.flight = {
                    site: this.site, jump: ch.jump, t: 0, top: 0, dist: 0, speed: ch.speed,
                    x0: p.x, y0: p.y, z0: p.z, vy: ch.vy,
                };
                return "launch";
            }
        }
        return "";
    }
}
