/**
 * The pond: riding on water, and going under.
 *
 * Above PLANE the board planes. The water drags at it all the way across, more
 * on an edge, and below PLANE the board bogs down for a moment and then sinks.
 * A sunk rider comes up spluttering and is back on the near shore. Ice floes
 * hold a rider at any speed.
 */

import { hash } from "../../terrain/park.js";
import { POND, pondR } from "../../world/reserve.js";

/** Speed a board needs to stay on top, m/s, and how long it lasts below that, s. */
export const PLANE = 12.5;
const BOG_TIME = 0.55;
/** Water drag, m/s^2, on top of the board's own: straight, and on a full carve. */
const DRAG = 1.2, DRAG_EDGE = 6;
/** On the flat shore a rider who has stopped pushes off: how hard (m/s^2), and up to what speed. */
const SKATE = 3.6, SKATE_TO = 7;
/** Water this shallow is slush: it slows a rider and never swallows one, m. */
const SHALLOW = 0.5;
/** The surface, below the level the shore is cut at, m. */
const BELOW = 0.14;
const FLOE_TOP = 0.2;

export class Pond {
    constructor(site, line) {
        this.site = site;
        this.x = site.x;
        this.z = site.z0 + POND.U;
        this.seed = site.seed;
        // The basin's floor is DEPTH under the shore's level.
        let y = 0;
        for (let i = -4; i <= 4; i++) y += line.y(this.z + i * 2);
        this.y = y / 9 + POND.DEPTH - BELOW;
        this.riders = new Map();
        this.floes = floesOf(this);
    }

    /** What a rider meets at (x, z) with the ground at h. */
    floorAt(x, z, h, ch) {
        let st = this.riders.get(ch);
        // Taken out of the water by something else: a restart, a burst potato.
        if (st?.under && st.under !== ch.captor) {
            this.riders.delete(ch);
            st = undefined;
        }
        if (st?.under) return ch.position.y;
        if (this.y < h || pondR(z - this.z, x - this.x, this.seed) > 1.03) return h;
        const f = this.floeAt(x, z);
        if (f) return this.y + FLOE_TOP + f.dy;
        return Math.max(h, this.y - (st ? st.bog * 0.45 : 0));
    }

    wetAt(x, z, ch) {
        const st = this.riders.get(ch);
        if (st?.under && st.under === ch.captor) return true;
        if (pondR(z - this.z, x - this.x, this.seed) > 0.99) return false;
        return true;
    }

    floeAt(x, z) {
        for (const f of this.floes) if ((x - f.x) ** 2 + (z - f.z) ** 2 < f.r * f.r) return f;
        return null;
    }

    /** How deep the water is at (x, z), 0 on the shore. */
    depthAt(x, z) {
        const r = pondR(z - this.z, x - this.x, this.seed);
        if (r >= 1) return 0;
        const t = Math.min(1, Math.max(0, (r - 0.72) / 0.28));
        return Math.max(0, POND.DEPTH * (1 - t * t * (3 - 2 * t)) - BELOW);
    }

    state(ch) {
        let st = this.riders.get(ch);
        if (!st) this.riders.set(ch, (st = { bog: 0, wet: false, floe: null, under: false, run: null, out: 0, x: ch.position.x, z: ch.position.z }));
        return st;
    }

    /** Before a rider moves: the water's drag. The caller restores `ch.ext`. */
    pre(ch) {
        const st = this.riders.get(ch), p = ch.position;
        if (!ch.grounded || ch.captor || ch.bail > 0) return;
        if (!st?.wet) {
            if (ch.speed < SKATE_TO && Math.abs(p.x - this.x) < 52 && Math.abs(p.z - this.z) < 48) ch.ext.thrust += SKATE;
            return;
        }
        const edge = Math.min(1, Math.abs(ch.input ? ch.input.moveX : ch.carve) * 1.2 + (ch.powerCarve || 0));
        ch.snowDrag = 0.5;
        // A tuck does nothing for a board on water, so its push is taken back.
        ch.ext.thrust -= DRAG + DRAG_EDGE * edge * edge + st.bog * 9;
    }

    /**
     * After a rider has moved. Returns "enter", "sink", "hop" (onto a floe),
     * "leave" or "".
     */
    step(ch, dt) {
        const p = ch.position, near = Math.abs(p.x - this.x) < 34 && Math.abs(p.z - this.z) < 46;
        if (!near && !this.riders.has(ch)) return "";
        if (this.riders.get(ch)?.under && this.riders.get(ch).under !== ch.captor) this.riders.delete(ch);
        const st = this.state(ch);
        if (st.under) return "";
        // Set down somewhere else mid-crossing: that crossing never finished.
        if (Math.hypot(p.x - st.x, p.z - st.z) > 4 + ch.speed * dt * 3) st.run = null;
        st.x = p.x;
        st.z = p.z;
        const depth = near ? this.depthAt(p.x, p.z) : 0;
        const floe = depth > 0 && ch.grounded ? this.floeAt(p.x, p.z) : null;
        const wet = near && ch.grounded && !ch.captor && depth > 0.04 && !floe;
        let ev = "";
        if (wet && !st.run) {
            st.run = { len: 0, press: 0, tricks: 0, floes: 0, speed: ch.speed };
            ev = "enter";
        }
        if (floe && floe !== st.floe) {
            floe.v -= 0.5 + Math.min(1.2, ch.landImpact * 0.12);
            if (st.run) st.run.floes++;
            ev ||= "hop";
        }
        st.floe = floe;
        st.wet = wet;
        const r = st.run;
        if (r) {
            if (wet) r.len += ch.speed * dt;
            if (wet && ch.pressDir) r.press += ch.speed * dt;
            const a = ch.report;
            if (a?.kind === "air" && a.grade !== "bail" && (Math.abs(a.spin) >= 180 || a.flips || a.grabs?.length)) r.tricks++;
        }
        if (wet && depth > SHALLOW && (ch.speed < PLANE || ch.bail > 0)) {
            st.bog = Math.min(1, st.bog + dt / BOG_TIME);
            if (st.bog >= 1) {
                st.run = null;
                return "sink";
            }
        } else {
            st.bog = Math.max(0, st.bog - dt * 2.5);
        }
        // Across: back on the snow, past the water.
        if (r && !ev) {
            st.out = depth <= 0 && ch.grounded ? st.out + dt : 0;
            if (st.out > 0.12) {
                st.run = null;
                st.out = 0;
                this.done = r;
                if (!near) this.riders.delete(ch);
                return ch.bail > 0 ? "" : "leave";
            }
        } else if (!near && ch.grounded) {
            this.riders.delete(ch);
        }
        return ev;
    }

    /** The floes rock on their own and dip under a rider. */
    drift(t, dt) {
        const h = Math.min(dt, 1 / 30);
        for (const f of this.floes) {
            f.v += (-22 * (f.s || 0) - 2.6 * f.v) * h;
            f.s = (f.s || 0) + f.v * h;
            f.dy = Math.max(-0.3, f.s * 0.35) + 0.025 * Math.sin(t * 1.1 + f.k * 9);
            f.tx = 0.018 * Math.sin(t * 0.8 + f.k * 17) + f.s * 0.05;
            f.tz = 0.018 * Math.cos(t * 0.67 + f.k * 23);
        }
    }

    /** Where a rider who went in at (x, z) is set down: the near corner of the shore, on their side. */
    shore(x) {
        const m = x >= this.x ? 1 : -1;
        return { x: this.x + m * (POND.B + 7), z: this.z - 14, facing: m * 0.25 };
    }
}

/** Broken ice, the same every time: big plates a rider can use, loosely in two lines. */
function floesOf(p) {
    const out = [], k0 = Math.floor(p.seed * 65536);
    for (let i = 0; i < 9; i++) {
        const k = hash(k0, i, 230);
        const r = 1.7 + 1.5 * hash(k0, i, 231);
        const u = -24 + (i / 8) * 50 + (hash(k0, i, 232) - 0.5) * 5;
        // The middle stays open water for a straight run across.
        const v = (i % 2 ? 1 : -1) * (6 + 12 * hash(k0, i, 233));
        if (pondR(u, v, p.seed) > 0.84) continue;
        out.push({ x: p.x + v, z: p.z + u, r, k, dy: 0, v: 0, s: 0, tx: 0, tz: 0 });
    }
    return out;
}

/**
 * Holds a rider who went through the surface: under, up again for air, and out.
 * `out()` runs at the end, with the rider still held where it left them.
 */
export class Dunk {
    constructor(pond, ch, { swim = 0.9, out, breath }) {
        Object.assign(this, { pond, swim, out, breath, t: 0, y0: ch.position.y, up: false });
        this.end = 1.5 + swim;
        const st = pond.state(ch);
        st.under = this;
        st.bog = 0;
        st.wet = false;
        ch.captor = this;
        ch.grounded = true;
        ch.spin = ch.flip = 0;
        this.roll = Math.random() < 0.5 ? -1 : 1;
    }

    step(h, ch) {
        this.t += h;
        const t = this.t, p = ch.position, y = this.pond.y;
        const k = Math.exp(-3.2 * h);
        ch.velocity.x *= k;
        ch.velocity.z *= k;
        // A swimmer heads for the side; anyone else stays off the basin's walls.
        if (this.goal !== undefined && t > 1.3) {
            const left = Math.max(h, this.end - t);
            p.x += (this.goal - p.x) * Math.min(1, h / left);
        } else if (this.pond.depthAt(p.x + ch.velocity.x * 0.3, p.z + ch.velocity.z * 0.3) > 1.2) {
            p.x += ch.velocity.x * h;
            p.z += ch.velocity.z * h;
        }
        const down = Math.min(1, t / 0.42), rise = Math.min(1, Math.max(0, (t - 0.95) / 0.4));
        const s = (x) => x * x * (3 - 2 * x);
        const swim = this.y0 + (y - 2.15 - this.y0) * s(down) + 0.95 * s(rise) + (rise >= 1 ? 0.06 * Math.sin(t * 7) : 0);
        // Up the bank where the bottom rises.
        p.y = this.goal === undefined ? swim : Math.max(swim, y - this.pond.depthAt(p.x, p.z));
        ch.vy = 0;
        ch.grounded = true;
        ch.flip = 0.5 * Math.sin(Math.min(1, t / 0.95) * Math.PI);
        if (rise > 0.6 && !this.up) {
            this.up = true;
            this.breath?.(ch);
        }
        if (t >= this.end) {
            ch.captor = null;
            ch.flip = 0;
            this.pond.riders.delete(ch);
            this.out(ch);
        }
    }
}
