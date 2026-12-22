/**
 * The race itself, apart from everything drawn: who has passed what, who is
 * ahead, how fast each rival wants to go. No Babylon meshes and no DOM, so the
 * same code runs in the game and in the simulations (tools/checks).
 */

/**
 * Racing speed of the rivals (m/s), and how it bends with the gap to the
 * player, checkpoint penalties counted. Within NEAR metres nobody gives or
 * gains anything. Further out in front they ease off by up to `ease` (a share,
 * at BAND_AT metres), so the leaders stay in reach; further behind they try
 * harder by up to `chase`, much less, so an earned lead is kept. `push` is extra
 * thrust they may use past a tuck (m/s^2), `falls` is falls a minute on open snow.
 * Some fields are quicker than others: `form` is the most, as a share either
 * way, that all three gain or lose together, drawn once a race.
 */
export const LEVELS = {
    easy: { name: "Easy", speed: 22, ease: 0.13, chase: 0.05, push: 0, falls: 0.8, form: 0.05 },
    even: { name: "Even", speed: 30.5, ease: 0.12, chase: 0.05, push: 0, falls: 0.35, form: 0.05 },
    hard: { name: "Hard", speed: 35.8, ease: 0.3, chase: 0.05, push: 5, falls: 0.2, form: 0.06 },
};
const NEAR = 30, BAND_AT = 130;
/** Added to the time for a checkpoint ridden past outside its posts. */
export const MISS = 3;

export class Race {
    /**
     * @param {object} o
     * @param {import("./courses.js").Course} o.course
     * @param {"easy"|"even"|"hard"} o.level
     */
    constructor({ course, level }) {
        this.course = course;
        this.level = LEVELS[level] ? level : "even";
        this.push = LEVELS[this.level].push;
        this.falls = LEVELS[this.level].falls;
        this.form = 1 + LEVELS[this.level].form * (Math.random() * 2 - 1);
        this.entries = [];
        this.you = null;
        this.clock = 0;
        this.started = false;
        /** Metres down the course at each gate. */
        this.at = [0];
        let px = course.start.x, pz = course.start.z;
        for (const g of course.gates) {
            this.at.push(this.at[this.at.length - 1] + Math.hypot(g.x - px, g.z - pz));
            px = g.x; pz = g.z;
        }
        this.length = this.at[this.at.length - 1];
        /** This frame's crossings: { e, gate, ok, last }. */
        this.events = [];
    }

    /** Add a rider: `c` is the rival's cast entry, null for the player. */
    add(ch, c = null) {
        const e = {
            c, ch, next: 0, penalty: 0, done: null, missed: 0, falls: 0, splits: [], s: 0, place: 1,
            grudge: 0, knocks: 0, knockAt: -9, px: ch.position.x, pz: ch.position.z, wave: this.entries.length * 2.1,
        };
        this.entries.push(e);
        if (!c) this.you = e;
        return e;
    }

    /** The player put this rival in the snow (a ram and a swing in one second count once). */
    knocked(e) {
        if (this.clock - e.knockAt < 1.5) return;
        e.knockAt = this.clock;
        e.knocks++;
    }

    /** The gate `n` past the next one, or null after the finish. */
    gate(e, n) {
        const g = this.course.gates;
        const i = e.next + n;
        if (i < g.length) return g[i];
        if (n > 0) return null;
        // Over the line: straight on down.
        const f = g[g.length - 1];
        return { x: f.x, z: e.ch.position.z + 400, half: 60 };
    }

    /** How hard a rival leans on the player: by nature, and more with a grudge. */
    shove(e) {
        return e.c.style.shove * 0.6 + e.grudge * 0.35;
    }

    /** Metres of the course behind a rider. */
    progress(e) {
        const g = this.course.gates;
        if (e.next >= g.length) return this.length;
        const a = e.next ? g[e.next - 1] : this.course.start, b = g[e.next];
        const t = Math.max(0, Math.min(1, (e.ch.position.z - a.z) / (b.z - a.z)));
        return this.at[e.next] + t * (this.at[e.next + 1] - this.at[e.next]);
    }

    /** Where a rider stands: metres down the course, penalties counted as ground lost. */
    standing(e) {
        return e.s - e.penalty * 27;
    }

    /** The speed a rival wants now, m/s. */
    pace(e) {
        const L = LEVELS[this.level], st = e.c.style;
        const f = e.s / this.length;
        let k = st.pace + 0.015 * Math.sin(this.clock * 0.35 + e.wave);
        if (st.fade) k += 0.05 - st.fade * f;
        if (st.late) k += f > 0.7 ? st.late - 0.03 : -0.03;
        const d = this.standing(e) - this.standing(this.you);
        const far = Math.max(0, Math.min(1, (Math.abs(d) - NEAR) / (BAND_AT - NEAR)));
        k *= d > 0 ? 1 - L.ease * far : 1 + L.chase * far;
        return L.speed * this.form * k;
    }

    /** @param {number} dt */
    step(dt) {
        this.events.length = 0;
        if (!this.started) return;
        this.clock += dt;
        const g = this.course.gates;
        for (const e of this.entries) {
            const p = e.ch.position;
            // More than one gate in a frame only happens to a rider far away.
            while (e.next < g.length && p.z >= g[e.next].z) {
                const G = g[e.next];
                const t = p.z > e.pz ? Math.max(0, Math.min(1, (G.z - e.pz) / (p.z - e.pz))) : 1;
                const x = e.px + (p.x - e.px) * t;
                const ok = Math.abs(x - G.x) <= G.half;
                if (!ok) { e.penalty += MISS; e.missed++; }
                const at = this.clock - dt * (1 - t);
                e.splits.push(at + e.penalty);
                e.next++;
                const last = e.next === g.length;
                if (last) e.done = at + e.penalty;
                this.events.push({ e, gate: e.next - 1, ok, last, x });
            }
            e.px = p.x; e.pz = p.z;
            e.s = this.progress(e);
        }
        this.rank();
    }

    /** Places: finishers by time, then the rest by where they are, penalties counted as ground lost. */
    rank() {
        const key = (e) => (e.done !== null ? 1e6 - e.done : this.standing(e));
        for (const e of this.entries) {
            const k = key(e);
            e.place = 1;
            for (const o of this.entries) if (o !== e && (key(o) > k || (key(o) === k && o === this.you))) e.place++;
        }
    }

    /** Seconds `a` is ahead of `b` (negative: behind), from the ground between them. */
    gap(a, b) {
        if (a.done !== null && b.done !== null) return b.done - a.done;
        const d = a.s - b.s;
        const v = Math.max(12, (d > 0 ? b : a).ch.speed || 0);
        return d / v + (b.penalty - a.penalty);
    }

    /** Finishing time: the real one, or an estimate for a rider still out there. */
    time(e) {
        if (e.done !== null) return e.done;
        const v = Math.max(18, this.clock > 5 ? e.s / this.clock : 25);
        return this.clock + (this.length - e.s) / v + e.penalty;
    }

    /** Entries in finishing order, the player winning a dead heat. */
    order() {
        return [...this.entries].sort((a, b) => this.time(a) - this.time(b) || (a === this.you ? -1 : 1));
    }
}
