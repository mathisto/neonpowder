/**
 * The avalanche's front: where it is, how fast it comes and how deep it flows.
 * Plain numbers with no engine in them; the cloud (cloud.js) draws the same
 * shape, and `offset` and `bulk` here must match shaders/shape.wgsl.
 *
 * The hill falls toward +z. The toe of the front at world x lies at
 * `toeAt(x)`; everything behind it (smaller z) is snow for BODY meters.
 *
 * Pace. The base speed climbs with time and is meant to be read against the
 * rider's own: a straight tuck holds 34 to 36 m/s and a glide without it 22 to
 * 25 (controller.js). So a glide loses ground after some 15 s, and a tuck
 * gains until about a minute in. On top of the base:
 *   - surges and slacks take turns, so there is a rhythm to ride against;
 *   - far behind, it runs at least as fast as the rider, so a lead never grows
 *     past LEASH and it is always there to look back at;
 *   - early on, a rider who goes down gets a moment: the front holds back while
 *     they are down and just after, less and less until about a minute in;
 *   - close behind, it comes in no faster than CLOSING over the rider's speed,
 *     so the last meters are ridden out and not cut short.
 */

/** Dense snow behind the toe, m; behind that it thins out over TAIL. */
export const BODY = 85;
export const TAIL = 40;
/** Half the front's width, m. */
export const HALF_W = 200;

/** How it comes, per kind of avalanche: the run's, and the small one in free riding. */
export const PROFILES = {
    run: {
        gap: 54, height: 42, halfW: HALF_W, tongues: 125,
        v0: 21.2, rise: 0.187, riseT: 80, late: 0.05, max: 43, surge: 5, leash: 58, leashEnd: 34, life: Infinity,
    },
    free: {
        gap: 105, height: 19, halfW: 85, tongues: 0,
        v0: 22, rise: 0.16, riseT: 30, late: 0, max: 28, surge: 2.5, leash: 1e9, leashEnd: 1e9, life: 34,
    },
};

/** Seconds from the crack until the whole front is moving at speed. */
export const SPOOL = 2.3;
const SURGE_T = 3.6;
const SLACK_T = 4.2;
const EVEN_T = 6.5;
const CLOSING = 3.5;
/** Share of its speed the front keeps for a rider who went down in the first seconds. */
const MERCY = 0.45;
const MERCY_GAP = 14;
const CLOSE_GAP = 16;
/** Never slower than this once it is moving, m/s: a stopped rider is caught at once. */
const FLOOR = 19;
/** Depth of the dense flow over the snow, m. Lift ropes hang 6 m up and more. */
const DEPTH = 5;

const smooth = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

export class Front {
    constructor() {
        this.active = false;
        this.p = PROFILES.run;
        this.x = 0;
        this.z = 0;
        this.t = 0;
        this.v = 0;
        /** Phase of the slow lobes along the front. */
        this.ph = 0;
        /** How far the arms on both sides run ahead of the middle, m. */
        this.tongue = 0;
        /** 0..1: how much of its height and width it has grown to. */
        this.grow = 0;
        /** 1 while it lives, falling to 0 as it runs out. */
        this.power = 1;
        /** "even", "surge" or "slack", and how long that lasts. */
        this.beat = "even";
        this._beatT = 0;
        this._add = 0;
        /** 1 while the rider is down, easing to 0 over the seconds after. */
        this.down = 0;
        /** Told to settle: it has gone past and is done. */
        this.fading = false;
        /** Extra base speed carried over from an earlier front in the same run, s. */
        this.head = 0;
    }

    /** Let go: the crack runs across the hill at z0, centered on x. */
    release(kind, x, z0, head = 0) {
        this.p = PROFILES[kind];
        this.active = true;
        this.x = x;
        this.z = z0;
        this.t = 0;
        this.v = 0;
        this.head = head;
        this.tongue = 0;
        this.grow = 0;
        this.power = 1;
        this.fading = false;
        this.down = 0;
        this.ph = (x * 0.13 + z0 * 0.07) % 6.283;
        this.beat = "even";
        this._beatT = EVEN_T + 2;
        this._add = 0;
    }

    /** The base speed `t` seconds after the crack. */
    base(t) {
        const p = this.p, u = t + this.head;
        const early = Math.min(u, p.riseT), late = Math.max(0, u - p.riseT);
        return Math.min(p.max, p.v0 + p.rise * early + p.late * late);
    }

    /**
     * @param {number} dt
     * @param {{ x: number, z: number, vz: number, speed: number, grade: number, down?: boolean }} r
     *   the rider, and the hill's steepness under the front against the usual (1)
     */
    update(dt, r) {
        if (!this.active || dt <= 0) return;
        const p = this.p;
        this.t += dt;
        this.ph += dt * 0.35;
        const gap = this.gap(r.x, r.z);

        // The rhythm: even, surge, slack, even.
        this._beatT -= dt;
        if (this._beatT <= 0) {
            this.beat = this.beat === "even" ? "surge" : this.beat === "surge" ? "slack" : "even";
            this._beatT = this.beat === "surge" ? SURGE_T : this.beat === "slack" ? SLACK_T : EVEN_T;
        }
        const add = this.beat === "surge" ? p.surge : this.beat === "slack" ? -p.surge * 0.8 : 0;
        this._add += (add - this._add) * (1 - Math.exp(-2.5 * dt));

        let v = (this.base(this.t) + this._add) * Math.min(1.12, Math.max(0.88, r.grade));
        // The leash: it shortens as the run goes on.
        const leash = p.leash + (p.leashEnd - p.leash) * smooth(50, 170, this.t + this.head);
        const far = Math.min(1, Math.max(0, (gap - leash) / 40));
        if (far > 0) v = Math.max(v, v + (r.vz + 2 - v) * far);
        this.down = r.down ? 1 : Math.max(0, this.down - dt / 4);
        if (gap > MERCY_GAP) v *= 1 - this.down * (1 - MERCY) * (1 - smooth(18, 60, this.t + this.head));
        if (gap > -4 && gap < CLOSE_GAP) v = Math.min(v, Math.max(FLOOR, r.vz + CLOSING));
        v *= smooth(0.4, SPOOL, this.t);

        if (this.fading || this.t > p.life) this.power = Math.max(0, this.power - dt / (this.fading ? 2.5 : 5));
        v *= 0.25 + 0.75 * this.power;
        this.v = v;
        this.z += v * dt;
        this.grow = smooth(-0.5, 2.8, this.t);

        // The middle drifts after the rider, so riding across the hill buys time, not safety.
        const dx = r.x - this.x;
        const lat = Math.min(13, 2 + Math.abs(dx) * 0.35);
        this.x += Math.sign(dx) * Math.min(Math.abs(dx), lat * dt);
        // The arms race ahead on both sides as it closes in.
        const want = p.tongues * smooth(95, 18, gap) * this.grow;
        this.tongue += Math.sign(want - this.tongue) * Math.min(Math.abs(want - this.tongue), 18 * dt);
        if (this.power <= 0) this.active = false;
    }

    /** Toe of the front against its middle, at world x, m (+ is further down the hill). */
    offset(x) {
        const a = Math.abs(x - this.x);
        const w = this.p.halfW * (0.35 + 0.65 * this.grow);
        const lobes = 3.2 * Math.sin(x * 0.047 + this.ph) + 2.1 * Math.sin(x * 0.113 - this.ph * 1.7 + 1.3);
        const k = (a - 88) / 27;
        const over = Math.max(0, a - w);
        return lobes + this.tongue * Math.exp(-k * k) - 0.02 * over * over;
    }

    toeAt(x) {
        return this.z + this.offset(x);
    }

    /** The rider's lead, m: how far down the hill from the toe. Negative inside it. */
    gap(x, z) {
        return z - this.toeAt(x);
    }

    /** Depth of the dense, deadly part at a point, m over the snow. */
    depthAt(x, z) {
        const s = -this.gap(x, z);
        if (!this.active || s < 0.8 || this.t < 0.8 || this.power < 0.4) return 0;
        const full = DEPTH * Math.min(1, this.p.height / 30) * this.power;
        return full * smooth(0.8, 9, s) * (1 - smooth(BODY, BODY + TAIL, s));
    }
}
