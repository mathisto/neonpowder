/**
 * Plays a recorded run back at any moment: where the rider was, how they were
 * turned, what the score stood at. The samples go through the same snapshot
 * interpolation as riders in a room (net/interp.js); this adds the height,
 * which a recording keeps only off the snow: on it, the ground is asked.
 *
 * Pure: the ground is a function, so tests can hand it one.
 */

import { SnapshotBuffer, blankState, angleDelta } from "../../net/interp.js";
import { RATE, F_GROUND, F_RAIL, F_SWITCH, F_BAIL, GRAB_SHIFT, heightOf } from "./codec.js";

const DT = 1 / RATE;
/** The controller's gravity, m/s^2. */
const G = 17;
/** The controller's turn rate at full lean, radians a second, to read the lean back off a turn. */
const TURN_RATE = 2.35;

/** How high a tumbling body rides over the snow, on average, m. */
export const TUMBLE = 0.35;

export class Playback {
    /** @param {import("./codec.js").Run} run */
    constructor(run) {
        this.run = run;
        /** Seconds the recording lasts. */
        this.length = (run.n - 1) * DT;
        this.state = blankState();
        this.reset();
    }

    reset() {
        this._buf = new SnapshotBuffer();
        this._next = 0;
        this._t = 0;
        this.i = 0;
    }

    /** The score `t` seconds in. */
    pointsAt(t) {
        const r = this.run;
        return t >= this.length ? r.score : r.points[Math.max(0, Math.floor(t * RATE))];
    }

    _snap(i) {
        const r = this.run, a = Math.max(0, i - 1), b = Math.min(r.n - 1, i + 1), h = (b - a) * DT;
        const f = r.flags[i], s = blankState();
        s.ts = i * DT * 1000;
        s.x = r.x[i]; s.z = r.z[i];
        s.vx = (r.x[b] - r.x[a]) / h; s.vz = (r.z[b] - r.z[a]) / h;
        s.facing = r.facing[i]; s.bodyYaw = r.facing[i];
        s.grounded = !!(f & F_GROUND);
        s.rail = !!(f & F_RAIL);
        s.switch = !!(f & F_SWITCH);
        s.bail = f & F_BAIL ? 1 : 0;
        s.grab = f >> GRAB_SHIFT;
        s.grab01 = s.grab ? 1 : 0;
        s.air01 = s.grounded || s.rail ? 0 : 1;
        s.spin = r.spin[i]; s.flip = r.flip[i];
        if (s.grounded) s.lean = Math.max(-1, Math.min(1, angleDelta(r.facing[a], r.facing[b]) / h / TURN_RATE));
        s.edge = s.lean * 0.55;
        return s;
    }

    /** Upward speed at sample `i`, off the snow, from its neighbors off the snow. */
    _vy(i) {
        const r = this.run, up = (k) => k >= 0 && k < r.n && !(r.flags[k] & F_GROUND);
        const g = r.flags[i] & F_RAIL ? 0 : G;
        const y = heightOf(r, i);
        if (up(i - 1) && up(i + 1)) return (heightOf(r, i + 1) - heightOf(r, i - 1)) / (2 * DT);
        if (up(i + 1)) return (heightOf(r, i + 1) - y) / DT + 0.5 * g * DT;
        if (up(i - 1)) return (y - heightOf(r, i - 1)) / DT - 0.5 * g * DT;
        return 0;
    }

    /**
     * The rider `t` seconds in. Time may only move on; `reset` goes back.
     * @param {number} t
     * @param {(x: number, z: number) => number} groundAt snow height, or NaN where it is not known
     * @returns {ReturnType<typeof blankState>} the same object each time; `y` is NaN where nothing gives it
     */
    at(t, groundAt) {
        const r = this.run, s = this.state;
        t = Math.min(Math.max(t, 0), this.length);
        const i = (this.i = Math.min(r.n - 2, Math.floor(t * RATE)));
        while (this._next < r.n && this._next <= i + 2) this._buf.push(this._snap(this._next++), 0);
        this._buf.sample(t * 1000, s);
        const u = t - i * DT;
        const g0 = r.flags[i] & F_GROUND, g1 = r.flags[i + 1] & F_GROUND;
        const g = groundAt(s.x, s.z);
        s.grounded = !!(g0 && g1);
        if (g0 && g1) {
            s.y = r.flags[i] & r.flags[i + 1] & F_BAIL ? g + TUMBLE : g;
        } else {
            // One arc from each end that is off the snow, blended across the step.
            const arc = (k, v) => heightOf(r, k) + this._vy(k) * v - (r.flags[k] & F_RAIL ? 0 : 0.5 * G * v * v);
            let y;
            if (g0) y = arc(i + 1, u - DT);
            else if (g1) y = arc(i, u);
            else y = arc(i, u) + (arc(i + 1, u - DT) - arc(i, u)) * (u / DT);
            s.y = g > y ? g : y;
            // Which side of the takeoff or the landing this moment is on.
            if ((g0 || g1) && y <= g + 0.02) s.grounded = true;
        }
        return s;
    }
}
