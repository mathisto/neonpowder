/**
 * The director: turns a clip into a short film.
 *
 * It knows what happened (a jump, a bail, a catch) and when, so it lays out a
 * list of shots in clip time with the cuts where the action changes: on the
 * way in, at the lip or in the air, on the landing, riding out. For each shot
 * it tries several camera places and keeps the one with the clearest view: no
 * snow in the way, no trunk beside the lens, no tree across the rider.
 *
 * Time runs slow round the peak. `rate(t)` is clip seconds per film second.
 */

import { F, NF } from "./recorder.js";

const UP = 1; // metres the subject's middle sits over the feet, standing
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

/** The rider's way through the clip, resampled at 60 Hz and smoothed. */
class Path {
    constructor(clip, bind) {
        const n = (this.n = Math.max(2, Math.floor((clip.end - clip.start) * 60) + 1));
        this.t0 = clip.start;
        this.x = new Float64Array(n); this.y = new Float64Array(n); this.z = new Float64Array(n);
        // The middle of the body: where the pelvis was, through flips and falls.
        this.bx = new Float64Array(n); this.by = new Float64Array(n); this.bz = new Float64Array(n);
        const B = clip.sizes.body, b = clip.body, px = bind[12], py = bind[13], pz = bind[14];
        const body = (i, r) => { const o = i * B; return b[o + r] * px + b[o + 4 + r] * py + b[o + 8 + r] * pz + b[o + 12 + r]; };
        for (let k = 0; k < n; k++) {
            const t = this.t0 + k / 60;
            const i = clip.index(t), j = Math.min(clip.n - 1, i + 1);
            const u = clip.t[j] > clip.t[i] ? clamp((t - clip.t[i]) / (clip.t[j] - clip.t[i]), 0, 1) : 0;
            const mix = (a, c) => a + (c - a) * u;
            this.x[k] = mix(clip.f[i * NF], clip.f[j * NF]);
            this.y[k] = mix(clip.f[i * NF + 1], clip.f[j * NF + 1]);
            this.z[k] = mix(clip.f[i * NF + 2], clip.f[j * NF + 2]);
            this.bx[k] = mix(body(i, 0), body(j, 0));
            this.by[k] = mix(body(i, 1), body(j, 1));
            this.bz[k] = mix(body(i, 2), body(j, 2));
        }
        // An operator's hands: the aim lags and smooths, the dolly more so.
        this.ax = blur(this.bx, 5); this.ay = blur(this.by, 5); this.az = blur(this.bz, 5);
        this.wx = blur(this.x, 24); this.wy = blur(this.y, 24); this.wz = blur(this.z, 24);
        this.hx = new Float64Array(n); this.hz = new Float64Array(n);
        let hx = 0, hz = 1;
        for (let k = 0; k < n; k++) {
            const i = Math.max(0, k - 8), j = Math.min(n - 1, k + 8);
            const dx = this.wx[j] - this.wx[i], dz = this.wz[j] - this.wz[i], l = Math.hypot(dx, dz);
            if (l > 0.35) { hx = dx / l; hz = dz / l; }
            this.hx[k] = hx; this.hz[k] = hz;
        }
        this.hx = blur(this.hx, 30); this.hz = blur(this.hz, 30);
        for (let k = 0; k < n; k++) {
            const l = Math.hypot(this.hx[k], this.hz[k]) || 1;
            this.hx[k] /= l; this.hz[k] /= l;
        }
    }

    at(a, t) {
        const s = clamp((t - this.t0) * 60, 0, this.n - 1), i = Math.min(this.n - 2, Math.floor(s));
        return a[i] + (a[i + 1] - a[i]) * (s - i);
    }

    speed(t) {
        const d = 0.1;
        return Math.hypot(this.at(this.wx, t + d) - this.at(this.wx, t - d), this.at(this.wz, t + d) - this.at(this.wz, t - d)) / (2 * d);
    }
}

/** Three box passes of half-width `r`: close to a Gaussian. */
function blur(src, r) {
    let a = Float64Array.from(src);
    const n = a.length;
    for (let pass = 0; pass < 3; pass++) {
        const out = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            let s = 0, w = 0;
            for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { s += a[k]; w++; }
            out[i] = s / w;
        }
        a = out;
    }
    return a;
}

/** A lens that keeps a standing rider at `share` of the frame's height. */
const lensFor = (dist, share, lo, hi) => clamp(2 * Math.atan(1.8 / (2 * share * Math.max(1, dist))), lo, hi);

// ------------------------------------------------------------------ the shots
// Each maker returns { t0, t1, place(t, out) } where `place` writes the
// camera's position; the aim, the lens and the ground are handled by the film.

/** Alongside, sliding from ahead of the rider to level with them. */
function side(P, t0, t1, o) {
    return {
        name: "side", t0, t1, share: o.share ?? 0.32, lo: 0.42, hi: 0.95, rise: 1, height: o.height ?? 1.5, moving: true, ...o,
        place(t, out) {
            const u = (t - t0) / Math.max(0.1, t1 - t0), lead = o.lead0 + (o.lead1 - o.lead0) * u;
            const hx = P.at(P.hx, t), hz = P.at(P.hz, t);
            out.x = P.at(P.wx, t) + hx * lead + hz * o.side * o.dist;
            out.z = P.at(P.wz, t) + hz * lead - hx * o.side * o.dist;
        },
    };
}

/** In front, riding backwards, the snow flying up behind the rider. */
function front(P, t0, t1, o) {
    return {
        name: "front", t0, t1, share: 0.4, lo: 0.5, hi: 1.0, rise: 0.92, height: o.height ?? 0.9, moving: true, ...o,
        place(t, out) {
            const u = (t - t0) / Math.max(0.1, t1 - t0), d = o.dist * (1.15 - 0.25 * u);
            const hx = P.at(P.hx, t), hz = P.at(P.hz, t);
            out.x = P.at(P.wx, t) + hx * d + hz * o.side * o.off;
            out.z = P.at(P.wz, t) + hz * d - hx * o.side * o.off;
        },
    };
}

/** Behind and low, for riding away. */
function follow(P, t0, t1, o) {
    return {
        name: "follow", t0, t1, share: 0.34, lo: 0.5, hi: 1.0, rise: 0.95, height: o.height ?? 1.1, moving: true, ...o,
        place(t, out) {
            const u = (t - t0) / Math.max(0.1, t1 - t0), d = o.dist * (1 + 0.35 * u);
            const hx = P.at(P.hx, t), hz = P.at(P.hz, t);
            out.x = P.at(P.wx, t) - hx * d + hz * o.side * o.off;
            out.z = P.at(P.wz, t) - hz * d - hx * o.side * o.off;
        },
    };
}

/** From above and behind, swinging round as it goes. */
function drone(P, t0, t1, o) {
    return {
        name: "drone", t0, t1, share: 0.27, lo: 0.5, hi: 0.9, over: o.over, moving: true, ...o,
        place(t, out) {
            const u = (t - t0) / Math.max(0.1, t1 - t0), a = o.side * (0.5 + 0.9 * u);
            const hx = P.at(P.hx, t), hz = P.at(P.hz, t), c = Math.cos(a), s = Math.sin(a);
            const dx = -(hx * c + hz * s), dz = -(hz * c - hx * s), d = o.dist * (1 + (o.pull || 0) * u);
            out.x = P.at(P.wx, t) + dx * d;
            out.z = P.at(P.wz, t) + dz * d;
            out.y = Math.max(P.at(P.wy, t), P.at(P.ay, t)) + o.over * (1 + (o.pull || 0) * u);
        },
    };
}

/** Planted in the snow near a spot, panning with the rider. */
function planted(P, t0, t1, o) {
    const hx = P.at(P.hx, o.at), hz = P.at(P.hz, o.at);
    const x = P.at(P.x, o.at) + hx * o.ahead + hz * o.side * o.off;
    const z = P.at(P.z, o.at) + hz * o.ahead - hx * o.side * o.off;
    return {
        name: "planted", t0, t1, share: 0.34, lo: 0.24, hi: 1.05, height: o.height ?? 0.55, ...o,
        place(t, out) { out.x = x; out.z = z; },
    };
}

/** Ahead of the rider, looking back past them at what is coming. */
function hunted(P, t0, t1, o) {
    return {
        name: "hunted", t0, t1, share: 0.34, lo: 0.6, hi: 0.95, rise: 0.9, height: o.height ?? 1.0, moving: true, ...o,
        place(t, out) {
            const x = P.at(P.wx, t), z = P.at(P.wz, t);
            let dx = x - P.at(P.qx, t), dz = z - P.at(P.qz, t);
            const l = Math.hypot(dx, dz) || 1;
            dx /= l; dz /= l;
            out.x = x + dx * o.dist + dz * o.side * o.off;
            out.z = z + dz * o.dist - dx * o.side * o.off;
        },
    };
}

/** A slow push toward somebody down in the snow. */
function pushIn(P, t0, t1, o) {
    const end = t1;
    return {
        name: "push", t0, t1, share: 0.3, lo: 0.5, hi: 0.72, height: o.height ?? 1.1, moving: true, ...o,
        place(t, out) {
            const u = ease((t - t0) / Math.max(0.1, t1 - t0)), a = o.angle + 0.35 * u * o.side, d = o.dist * (1 - 0.42 * u);
            // Toward where the body comes to rest, so the push is a push.
            const w = ease((t - t0) / 0.6);
            const cx = P.at(P.ax, t) + (P.at(P.ax, end) - P.at(P.ax, t)) * w, cz = P.at(P.az, t) + (P.at(P.az, end) - P.at(P.az, t)) * w;
            out.x = cx + Math.sin(a) * d;
            out.z = cz + Math.cos(a) * d;
        },
    };
}

// ------------------------------------------------------------------- the film
export class Film {
    /**
     * @param {import("./recorder.js").Clip} clip
     * @param {any} game
     */
    constructor(clip, game, lead) {
        this.clip = clip;
        this.game = game;
        this.path = new Path(clip, game.figure.figure.bind);
        this.start = Math.min(clip.end - 0.5, clip.start + lead);
        this.end = clip.end;
        this.shots = [];
        /** Where time runs slow: { a, b, rate }. */
        this.slow = [];
        this._solids();
        this._plan();
        for (const s of this.shots) this._groundTrack(s);
        this._out = { x: 0, y: 0, z: 0 };
    }

    /** Clip seconds per film second at clip time t. */
    rate(t) {
        let r = 1;
        for (const s of this.slow) {
            const k = ease((t - s.a) / 0.14) * ease((s.b - t) / 0.18);
            r = Math.min(r, 1 + (s.rate - 1) * k);
        }
        // Settles into the last frame instead of stopping on it.
        const left = this.end - t;
        if (left < 0.5) r = Math.min(r, 0.25 + 0.75 * ease(left / 0.5));
        return r;
    }

    /** Film seconds from `a` to `b` in clip time. */
    length(a = this.start, b = this.end) {
        let s = 0;
        for (let t = a; t < b; t += 0.01) s += 0.01 / this.rate(t);
        return s;
    }

    // -------------------------------------------------------------- planning
    _plan() {
        const P = this.path, i = this.clip.info || {};
        const a = this.start, z = this.end;
        const t1 = clamp(i.at ?? z - 2, a, z);
        const t0 = clamp(i.from ?? t1, a, t1);
        const air = t1 - t0;
        if (i.kind === "bail") this._bail(P, a, t0, t1, z);
        else if (i.kind === "kill") this._kill(P, a, t1, z);
        else if (air > 0.55 && i.kind !== "rail") this._air(P, a, t0, t1, z);
        else this._ride(P, a, t0, t1, z);
        // Shots shorter than a glance join the next one.
        for (let k = this.shots.length - 1; k > 0; k--) {
            const s = this.shots[k], p = this.shots[k - 1];
            if (s.t1 - s.t0 < 0.45) { p.t1 = s.t1; this.shots.splice(k, 1); }
        }
        this.shots[0].t0 = -Infinity;
        this.shots[this.shots.length - 1].t1 = Infinity;
    }

    _air(P, a, t0, t1, z) {
        const air = t1 - t0, v = Math.max(6, P.speed(t1));
        // How far down the landing the last camera stands: about 0.7 s of ride.
        const ahead = clamp(v * 0.7, 7, 17);
        const past = Math.min(z - 0.5, t1 + (ahead / v) * 0.9);
        // The landing camera looks up out of the snow, so it only gets the last
        // of the air: any longer and it films an empty sky.
        const landFrom = air > 1.1 ? t1 - clamp(air * 0.3, 0.4, 0.75) : t1 - 0.15;
        const cutIn = air > 1.1 ? t0 + Math.min(0.12, air * 0.1) : t0 - 0.35;
        this._best("in", (o) => front(P, a, cutIn, { ...o, dist: 6.5 }), [
            ...both({ off: 1.6 }), ...both({ off: 2.8 }),
        ], [(o) => side(P, a, cutIn, { ...o, lead0: 3, lead1: 0.5 }), [...both({ dist: 5 }), ...both({ dist: 7.5 })]]);
        // Level with the rider, so the mountain is behind them; a long flight
        // is then seen from above, with the landing coming up below.
        const half = air > 2.1 ? t0 + (landFrom - t0) * 0.5 : landFrom;
        if (half - cutIn > 0.45) {
            this._best("air", (o) => side(P, cutIn, half, { ...o, lead0: 2.5, lead1: 1, share: 0.42 }), [
                ...both({ dist: 5 }), ...both({ dist: 7 }), ...both({ dist: 6.5, height: 2.5 }),
            ]);
        }
        if (landFrom > half) {
            this._best("over", (o) => drone(P, half, landFrom, o), [...both({ dist: 5, over: 3.5 }), ...both({ dist: 7, over: 6 })]);
        }
        this._best("land", (o) => planted(P, landFrom, past, { ...o, at: t1 }), [
            ...both({ ahead, off: 2.4 }), ...both({ ahead, off: 3.6 }), ...both({ ahead: ahead * 0.75, off: 3.2 }),
            ...both({ ahead: ahead * 1.2, off: 3 }), ...both({ ahead, off: 4.5, height: 1.4 }),
        ]);
        this._best("out", (o) => follow(P, past, z, o), [...both({ dist: 4.2, off: 1.4 }), ...both({ dist: 5.5, off: 0.6, height: 1.8 })]);
        // The peak, and again as the board comes down to the snow.
        const w = Math.min(0.8, air * 0.42), mid = t0 + air * (air > 1.1 ? 0.4 : 0.5);
        this.slow.push({ a: mid - w / 2, b: mid + w / 2, rate: 0.36 });
        if (air > 1.5) this.slow.push({ a: t1 - 0.42, b: t1 + 0.06, rate: 0.42 });
    }

    _bail(P, a, t0, t1, z) {
        const cut = Math.max(a + 0.4, Math.min(t1 - 0.4, t0 + (t1 - t0) * 0.6));
        const down = Math.min(z - 0.8, t1 + 1.15);
        this._best("in", (o) => side(P, a, cut, { ...o, lead0: 3.5, lead1: 1 }), [...both({ dist: 5 }), ...both({ dist: 7.5 })],
            [(o) => front(P, a, cut, { ...o, dist: 6.5 }), both({ off: 1.8 })]);
        const v = P.speed(t1);
        const ahead = clamp(v * 0.45, 4, 10);
        this._best("hit", (o) => planted(P, cut, down, { ...o, at: t1, share: 0.4 }), [
            ...both({ ahead, off: 2.6 }), ...both({ ahead, off: 4 }), ...both({ ahead: ahead + 3, off: 3 }), ...both({ ahead: 1, off: 5.5 }),
            ...both({ ahead, off: 5, height: 1.6 }),
        ]);
        const h = Math.atan2(P.at(P.hx, down), P.at(P.hz, down));
        this._best("down", (o) => pushIn(P, down, z, { ...o, dist: 5.2 }), [
            ...both({ angle: h + 0.7 }), ...both({ angle: h - 0.7 }), ...both({ angle: h + 2 }), ...both({ angle: h - 2 }),
        ]);
        this.slow.push({ a: t1 - 0.16, b: t1 + 0.5, rate: 0.28 });
    }

    /** The beast's way through the clip; the time it first comes near. */
    _beast(P, t1) {
        const c = this.clip, span = c.beastSpan;
        const x = new Float64Array(P.n), z = new Float64Array(P.n);
        let from = -1, lx = 0, lz = 0;
        for (let k = P.n - 1; k >= 0; k--) {
            const t = P.t0 + k / 60, i = c.index(t);
            const out = c.f[i * NF + F.beast] > 0;
            if (out) { lx = c.nodes[i * span]; lz = c.nodes[i * span + 2]; }
            x[k] = lx; z[k] = lz;
            if (out && t < t1 && Math.hypot(lx - P.x[k], lz - P.z[k]) < 24) from = t;
        }
        P.qx = blur(x, 12); P.qz = blur(z, 12);
        return from;
    }

    _kill(P, a, t1, z) {
        const cut = Math.max(a + 0.4, t1 - 0.45), up = Math.min(z - 0.8, t1 + 1.3);
        const near = this._beast(P, t1);
        if (near >= 0) {
            // Nothing to see before the beast is close.
            a = this.start = clamp(near - 0.3, a, t1 - 1.8);
            this._best("hunted", (o) => hunted(P, a, cut, { ...o, dist: 5.5 }), [...both({ off: 1.8 }), ...both({ off: 2.6, height: 1.6 }), ...both({ off: 1.2, dist: 7 })]);
        } else {
            this._best("in", (o) => front(P, a, cut, { ...o, dist: 7.5, share: 0.3 }), [...both({ off: 1.4 }), ...both({ off: 3 })]);
        }
        this._best("catch", (o) => side(P, cut, up, { ...o, lead0: 2, lead1: 1, share: 0.3 }), [...both({ dist: 5.5 }), ...both({ dist: 7.5 })]);
        this._best("up", (o) => drone(P, up, z, { ...o, pull: 0.6, share: 0.22 }), [...both({ dist: 5, over: 3 }), ...both({ dist: 6, over: 6 })]);
        this.slow.push({ a: t1 - 0.35, b: t1 + 0.45, rate: 0.27 });
    }

    _ride(P, a, t0, t1, z) {
        const n = Math.max(2, Math.round((z - a) / 2.6)), d = (z - a) / n;
        const kinds = [
            [(o, x, y) => side(P, x, y, { lead0: 3.5, lead1: 0, ...o }),
                [...both({ dist: 5.5 }), ...both({ dist: 4 }), ...both({ dist: 5, lead0: 1, lead1: 2.5 }), ...both({ dist: 7, height: 2.4 })]],
            [(o, x, y) => front(P, x, y, o), [...both({ dist: 6.5, off: 1.8 }), ...both({ dist: 4.5, off: 1.2 }), ...both({ dist: 6, off: 3, height: 2 })]],
            [(o, x, y) => drone(P, x, y, o), [...both({ dist: 7, over: 4.5 }), ...both({ dist: 4.5, over: 3.5 }), ...both({ dist: 5, over: 7 })]],
            [(o, x, y) => follow(P, x, y, o), [...both({ dist: 4.5, off: 1.2 }), ...both({ dist: 3.4, off: 0.7 }), ...both({ dist: 4.5, off: 0.4, height: 2 })]],
        ];
        for (let k = 0; k < n; k++) {
            const x = a + d * k, y = a + d * (k + 1), of = (j) => {
                const [make, opts] = kinds[(k + j) % kinds.length];
                return [(o) => make(o, x, y), opts];
            };
            // The next kind in turn, or another if trees crowd that one out.
            this._best("ride", ...of(0), of(2), of(3), of(1));
        }
        if (t1 > t0 + 0.3) this.slow.push({ a: t1 - 0.6, b: t1, rate: 0.4 });
    }

    /** Try every option of each maker; keep the shot with the clearest view. */
    _best(role, make, opts, ...others) {
        let best = null, score = Infinity;
        const consider = (m, list, extra) => {
            for (let i = 0; i < list.length; i++) {
                const s = m(list[i]);
                if (!(s.t1 > s.t0)) return;
                // Earlier options are the better looking ones.
                let c = this._cost(s) + i * 0.012 + extra;
                // Stay on one side of the rider from shot to shot.
                if (this._side && s.side !== this._side) c += 0.05;
                if (s.name === this.shots.at(-1)?.name) c += 0.1;
                if (c < score) { score = c; best = s; }
            }
        };
        consider(make, opts, 0);
        for (const [m, list] of others) consider(m, list, 0.08);
        if (!best) return;
        best.role = role;
        best.cost = score;
        this._side = best.side;
        this.shots.push(best);
    }

    /** Trunks, towers and lift poles near the rider's way, once. */
    _solids() {
        const P = this.path, g = this.game;
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let k = 0; k < P.n; k += 6) {
            x0 = Math.min(x0, P.x[k]); x1 = Math.max(x1, P.x[k]);
            z0 = Math.min(z0, P.z[k]); z1 = Math.max(z1, P.z[k]);
        }
        this.solids = [];
        const add = (r, h) => (x, z, rad) => this.solids.push({ x, z, r: rad + r, h });
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, reach = Math.max(x1 - x0, z1 - z0) / 2 + 24;
        for (const t of g.trees.near(cx, cz, reach)) this.solids.push({ x: t.x, z: t.z, r: 0.235 * t.h * t.w, h: t.h, tree: true });
        g.lifts.forEachSolidNear(x0 - 24, z0 - 24, x1 + 24, z1 + 24, add(0.1, 14));
        if (g.night.amount > 0.5) for (const p of g.night.pylons.values()) this.solids.push({ x: p.x, z: p.z, r: 0.3, h: 12 });
    }

    /** 0 for a clear view all through; about 1 for a shot that shows nothing. */
    _cost(s) {
        const P = this.path, g = this.game.terrain;
        const a = Math.max(s.t0, this.start), b = Math.min(s.t1, this.end);
        const o = { x: 0, y: 0, z: 0 };
        let bad = 0, n = 0;
        for (let t = a; t <= b + 1e-6; t += 0.1) {
            n++;
            this._raw(s, t, o);
            const tx = P.at(P.ax, t), ty = P.at(P.ay, t), tz = P.at(P.az, t);
            const dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, d2 = dx * dx + dz * dz;
            let hit = 0;
            for (const q of this.solids) {
                const ex = q.x - o.x, ez = q.z - o.z;
                const lens = Math.hypot(ex, ez);
                if (lens < q.r + 0.8) { hit = 1.5; break; }
                if (d2 < 0.01) continue;
                const u = (ex * dx + ez * dz) / d2;
                // Boughs close to the lens fill the frame, beside the rider or not.
                if (q.tree && lens < q.r + 3 && u * Math.sqrt(d2) > lens * 0.6 && o.y < (q.g ??= g.heightAt(q.x, q.z)) + q.h) hit = Math.max(hit, 0.35);
                if (u <= 0 || u >= 1) continue;
                // A tree narrows to its tip: how wide it is where the line crosses.
                const gy = (q.g ??= g.heightAt(q.x, q.z)), y = o.y + dy * u - gy;
                if (y > q.h) continue;
                const w = q.r * (1 - Math.max(0, y) / q.h) + 0.35;
                if (Math.hypot(ex - dx * u, ez - dz * u) < w) hit = Math.max(hit, 1);
            }
            for (let k = 1; k < 9 && hit < 1; k++) {
                const u = k / 9.5;
                if (g.heightAt(o.x + dx * u, o.z + dz * u) > o.y + dy * u - 0.08) hit = 1;
            }
            // A helicopter's body hides whoever rides its far skid.
            if (hit < 1 && this.game.features?.by.machines?.film?.hides(this.clip, t, o, tx, ty, tz)) hit = 1;
            // The film rests on its last frame, so that one has to be good.
            const w = t > this.end - 0.5 ? 4 : 1;
            bad += hit * w;
            n += w - 1;
        }
        return n ? bad / n : 0;
    }

    // --------------------------------------------------------------- framing
    /** Camera place before smoothing: over the snow by the shot's height. */
    _raw(s, t, o) {
        o.y = 0;
        s.place(t, o);
        const g = this.game.terrain, gy = g.heightAt(o.x, o.z);
        if (s.over) {
            o.y = Math.max(o.y, gy + 2);
            return;
        }
        const P = this.path;
        // Some of the rider's own height off the snow, so a long air is not
        // all looked at from below.
        const lift = s.rise ? Math.max(0, P.at(P.ay, t) - UP - g.heightAt(P.at(P.wx, t), P.at(P.wz, t))) * s.rise : 0;
        o.y = gy + s.height + lift;
    }

    /** The camera's height along a moving shot, smoothed over the bumps. */
    _groundTrack(s) {
        if (!s.moving) return;
        const a = Math.max(s.t0, this.start), b = Math.min(s.t1, this.end), o = { x: 0, y: 0, z: 0 };
        const n = Math.max(2, Math.ceil((b - a) * 30) + 1), ys = new Float64Array(n);
        for (let k = 0; k < n; k++) {
            this._raw(s, a + k / 30, o);
            ys[k] = o.y;
        }
        s.ys = blur(ys, 5);
        s.y0 = a;
    }

    shotAt(t) {
        for (const s of this.shots) if (t >= s.t0 && t < s.t1) return s;
        return this.shots[this.shots.length - 1];
    }

    /**
     * The camera at clip time `t`: { x, y, z, tx, ty, tz, fov, dist, shot }.
     * `fov` is the vertical angle of the film frame.
     */
    frame(t, out) {
        const s = this.shotAt(t), P = this.path, o = this._out, g = this.game.terrain;
        t = clamp(t, this.start, this.end);
        this._raw(s, t, o);
        if (s.ys) {
            const k = clamp((t - s.y0) * 30, 0, s.ys.length - 1), i = Math.min(s.ys.length - 2, Math.floor(k));
            o.y = s.ys[i] + (s.ys[i + 1] - s.ys[i]) * (k - i);
        }
        o.y = Math.max(o.y, g.heightAt(o.x, o.z) + 0.38);
        out.x = o.x; out.y = o.y; out.z = o.z;
        const tx = P.at(P.ax, t), ty = P.at(P.ay, t), tz = P.at(P.az, t);
        const d = Math.hypot(tx - o.x, ty - o.y, tz - o.z);
        // Look room: aim a little ahead of a rider crossing the frame.
        const room = s.moving && s.name === "side" ? 0.09 * d : 0;
        out.tx = tx + P.at(P.hx, t) * room;
        out.ty = ty + 0.1;
        out.tz = tz + P.at(P.hz, t) * room;
        out.dist = d;
        out.fov = lensFor(d, s.share, s.lo, s.hi);
        out.shot = s;
        return out;
    }
}

const both = (o) => [{ ...o, side: 1 }, { ...o, side: -1 }];
