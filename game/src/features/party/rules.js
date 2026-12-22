/**
 * The rules of Tag and Hot potato, with no Babylon and no DOM, so node can
 * test them and any machine in a room can run them.
 *
 * One machine owns the game: the rider's own when alone, the host's in a room.
 * It calls `step`. Everyone else holds a copy filled from the host's messages
 * (wire.js) and calls `tick`, which only keeps the clock and the ball moving
 * between them. If the host goes, a copy becomes the owner (`takeOver`).
 *
 * `epoch` counts every change of hands. A claim ("I tagged Vex") names the
 * epoch it was made in, so one that arrives late, or twice, does nothing.
 */

export const KINDS = ["tag", "potato"];
export const PHASE = { count: 0, play: 1, over: 2 };
/** Ball states: nobody has it, held, in the air, coming back to its thrower. */
export const BALL = { rest: 0, held: 1, fly: 2, back: 3 };
/** What happened, in the order the wire numbers them. */
export const EVENTS = ["go", "it", "deal", "throw", "hit", "miss", "burst", "gone", "over"];
/** How it changed hands. */
export const HOWS = ["touch", "shove", "snowball", "hit", "pass", "handed"];

export const MAX_RIDERS = 8;

export const TAG = {
    /** Whoever just passed it on cannot be tagged back this long, s. */
    noBack: 3,
    /** The new one waits this long before tagging, s. */
    arm: 0.8,
    /** Touch range, center to center, m: a rider with an arm out. */
    reach: 1.7,
    /** Extra push along the board for whoever is it, m/s^2. */
    push: 3.2,
};

export const POTATO = {
    lives: 2,
    /** Seconds a ball burns, drawn at random and never shown. */
    fuse: [11, 21],
    /** Quiet after a burst before the next ball lands on someone. */
    rest: 2.6,
    /** A caught ball cannot be thrown on before this, s (a clean catch can). */
    hold: 0.55,
    speed: 24,
    gravity: 9,
    range: 36,
    /** Radius when new, what each pass adds, and the most it reaches, m. */
    r0: 0.24, grow: 0.045, rMax: 0.62,
    /** Lying in the snow before it jumps back to its thrower, then the trip, s. */
    lie: 0.35, home: 0.6,
    /** A clean catch buys this much fuse, s. */
    clean: 1.5,
    push: 2.2,
    points: { hit: 100, clean: 150, survive: 200, win: 1000 },
};

/** Someone it or holding who stops answering (a menu, a lost link) passes it on after this, s. */
const AWAY_PASS = 5;

export const ballRadius = (passes) => Math.min(POTATO.rMax, POTATO.r0 + POTATO.grow * passes);

/** Does the ball touch a rider? The rider is a capsule from the shins to the head. */
export function ballHits(ball, r, b) {
    const y = Math.max(b.y + 0.25, Math.min(b.y + 1.6, ball.y));
    const dx = b.x - ball.x, dy = y - ball.y, dz = b.z - ball.z;
    const reach = r + 0.5;
    return dx * dx + dy * dy + dz * dz <= reach * reach;
}

/**
 * The throw that meets a moving rider: where they will be when it gets there.
 * @param {{x:number,y:number,z:number}} o from here
 * @param {any} from the thrower's body, @param {any} to the target's
 * @param {(x: number, z: number) => number} ground
 * @returns {number[]} velocity
 */
export function aimAt(o, from, to, ground, speed = POTATO.speed) {
    const G = POTATO.gravity;
    const rx = to.x - o.x, rz = to.z - o.z;
    let T = clamp(Math.hypot(rx, rz) / speed, 0.15, 1.5);
    for (let i = 0; i < 3; i++) {
        T = clamp(Math.hypot(rx + (to.vx - from.vx) * T, rz + (to.vz - from.vz) * T) / speed, 0.15, 1.5);
    }
    const fx = to.x + to.vx * T, fz = to.z + to.vz * T;
    const fy = to.grounded ? ground(fx, fz) : Math.max(ground(fx, fz), to.y + to.vy * T - 0.5 * 17 * T * T);
    return [(fx - o.x) / T, (fy + 1.0 - o.y) / T + 0.5 * G * T, (fz - o.z) / T];
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class PartyGame {
    /**
     * @param {{ kind: string, id: string, seconds?: number, lead?: number, lives?: number, rand?: () => number }} o
     */
    constructor(o) {
        this.kind = o.kind;
        /** Names this game on the wire. */
        this.id = o.id;
        this.rand = o.rand || Math.random;
        /** Tag's length; Hot potato has none. */
        this.seconds = o.kind === "tag" ? o.seconds || 120 : 0;
        this.lives = o.lives || POTATO.lives;
        this.phase = PHASE.count;
        /** Seconds to the start, then to the end (Tag), or since the start (Hot potato). */
        this.clock = o.lead ?? 3;
        this.epoch = 0;
        /** @type {any[]} in joining order; a rider who leaves is marked, never removed. */
        this.riders = [];
        /** Index of who is it, or has the ball (still theirs while it flies), or -1. */
        this.holder = -1;
        this.heldFor = 0;
        this.ball = {
            state: BALL.rest, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, down: 0,
            passes: 0, fuse: 0, len: 1, heat: 0, to: -1,
        };
        this._rest = 0;
        /** The last few events, numbered; `drain` hands out the new ones. */
        this.events = [];
        this.eventN = 0;
        this.winner = -1;
        /** True when it ended because everyone else had gone. */
        this.short = false;
    }

    // ------------------------------------------------------------- riders

    add(id, name, bot = false) {
        const old = this.rider(id);
        if (old) {
            old.gone = false;
            old.quiet = 0;
            return old;
        }
        if (this.phase !== PHASE.count || this.riders.length >= MAX_RIDERS) return null;
        const r = {
            id, name, bot, i: this.riders.length,
            /** Seconds spent it. */
            time: 0, lives: this.lives, points: 0, tags: 0,
            /** Seconds in which this rider cannot be tagged. */
            immune: 0, away: false, awayFor: 0, gone: false,
            /** Place at the moment they went out, for Hot potato. */
            place: 0,
            /** Seconds since we last heard from them (rooms). */
            quiet: 0,
        };
        this.riders.push(r);
        return r;
    }

    rider(id) {
        for (const r of this.riders) if (r.id === id) return r;
        return null;
    }

    /** Still playing. */
    alive(r) {
        return !!r && !r.gone && (this.kind === "tag" || r.lives > 0);
    }

    get active() {
        let n = 0;
        for (const r of this.riders) if (this.alive(r)) n++;
        return n;
    }

    get held() {
        return this.riders[this.holder] || null;
    }

    leave(id) {
        const r = this.rider(id);
        if (!r || r.gone) return;
        if (this.phase === PHASE.play && this.alive(r)) r.place = this.active;
        r.gone = true;
        this._say("gone", r.i);
        if (this.phase === PHASE.play && this.holder === r.i) this._handOn();
    }

    setAway(id, on) {
        const r = this.rider(id);
        if (r) r.away = !!on;
    }

    _say(kind, a = -1, b = -1, x = 0) {
        this.events.push({ n: ++this.eventN, kind, a, b, x });
        if (this.events.length > 8) this.events.shift();
    }

    // --------------------------------------------------------------- time

    /** The owner's frame. `ground(x, z)` is the snow's height; `body(id)` a rider's body or null. */
    step(dt, world) {
        if (!(dt > 0) || this.phase === PHASE.over) return;
        for (const r of this.riders) {
            r.immune = Math.max(0, r.immune - dt);
            r.quiet += dt;
            r.awayFor = r.away ? r.awayFor + dt : 0;
        }
        if (this.phase === PHASE.count) {
            this.clock -= dt;
            if (this.clock <= 0) this._begin();
            return;
        }
        if (this.active < 2) {
            this.short = this.riders.some((r) => r.gone);
            this._end();
            return;
        }
        this.heldFor += dt;
        const h = this.held;
        if (h && h.awayFor > AWAY_PASS && this.ball.state !== BALL.fly) this._handOn();
        if (this.kind === "tag") {
            this.clock -= dt;
            // The last frame counts only what was left of it.
            if (this.held) this.held.time += dt + Math.min(0, this.clock);
            if (this.clock <= 0) this._end();
        } else {
            this.clock += dt;
            this._potato(dt, world);
        }
    }

    /** A copy's frame: carry the clock and the ball on until the next message. */
    tick(dt, world) {
        if (!(dt > 0) || this.phase === PHASE.over) return;
        if (this.phase === PHASE.count) {
            this.clock = Math.max(0, this.clock - dt);
            return;
        }
        this.heldFor += dt;
        for (const r of this.riders) r.immune = Math.max(0, r.immune - dt);
        if (this.kind === "tag") {
            this.clock = Math.max(0, this.clock - dt);
            if (this.held) this.held.time += dt;
        } else {
            this.clock += dt;
            this._move(dt, world);
        }
    }

    _begin() {
        this.phase = PHASE.play;
        this.clock = this.kind === "tag" ? this.seconds : 0;
        if (this.active < 2) {
            this.short = true;
            this._end();
            return;
        }
        this._say("go");
        if (this.kind === "tag") this._give(this._pick(), "handed", -1);
        else this._deal();
    }

    /** Someone at random who is playing: an AI rider to start with, and nobody who is away if we can help it. */
    _pick(not = -1) {
        const all = this.riders.filter((r) => this.alive(r) && r.i !== not);
        const here = all.filter((r) => !r.away);
        const bots = this.epoch === 0 ? here.filter((r) => r.bot) : [];
        return this._oneOf(bots.length ? bots : here.length ? here : all);
    }

    _oneOf(list) {
        return list.length ? list[Math.min(list.length - 1, Math.floor(this.rand() * list.length))].i : -1;
    }

    _give(i, how, from) {
        this.epoch++;
        this.holder = i;
        this.heldFor = 0;
        if (i >= 0) this._say("it", i, from, Math.max(0, HOWS.indexOf(how)));
    }

    /** Whoever had it cannot carry on: someone else gets it. */
    _handOn() {
        const to = this._pick(this.holder);
        if (to < 0) return;
        if (this.kind === "tag") this._give(to, "handed", -1);
        else {
            this.ball.state = BALL.held;
            this._give(to, "handed", -1);
        }
    }

    _end() {
        this.phase = PHASE.over;
        this.clock = 0;
        this.epoch++;
        this.ball.state = BALL.rest;
        const top = this.standings()[0];
        this.winner = top ? top.i : -1;
        if (top && this.kind === "potato" && !this.short) top.points += POTATO.points.win;
        this._say("over", this.winner);
    }

    /** Best first. Tag: least time it. Hot potato: most lives, then who lasted longest. */
    standings() {
        const last = (r) => (this.alive(r) ? 0 : 1);
        return [...this.riders].sort(this.kind === "tag"
            ? (a, b) => last(a) - last(b) || a.time - b.time || a.i - b.i
            : (a, b) => last(a) - last(b) || (last(a) ? a.place - b.place : 0) || b.lives - a.lives || b.points - a.points || a.i - b.i);
    }

    placeOf(id) {
        return this.standings().findIndex((r) => r.id === id) + 1;
    }

    // -------------------------------------------------------- changing hands

    /** Could `from` pass it straight to `to` now? */
    canPass(from, to) {
        const a = this.rider(from), b = this.rider(to);
        if (this.phase !== PHASE.play || !a || !b || a === b || a.i !== this.holder) return false;
        if (!this.alive(b) || b.away || b.immune > 0) return false;
        return this.kind === "tag" ? this.heldFor >= TAG.arm
            : this.ball.state === BALL.held && this.heldFor >= POTATO.hold;
    }

    /** Tag someone, or shove the ball into their arms. */
    pass(from, to, how = "touch") {
        if (!this.canPass(from, to)) return false;
        const a = this.rider(from), b = this.rider(to);
        a.tags++;
        if (this.kind === "tag") a.immune = TAG.noBack;
        else {
            a.points += POTATO.points.hit;
            this.ball.passes++;
        }
        this._give(b.i, how, a.i);
        return true;
    }

    canThrow(from) {
        const a = this.rider(from);
        return this.kind === "potato" && this.phase === PHASE.play && !!a && a.i === this.holder
            && this.ball.state === BALL.held && this.heldFor >= (this.ball.clean ? 0 : POTATO.hold);
    }

    /** @param {number[]} p where from, @param {number[]} v velocity, @param {string} [to] who it is meant for */
    throwBall(from, p, v, to = "") {
        if (!this.canThrow(from)) return false;
        const b = this.ball;
        b.state = BALL.fly;
        [b.x, b.y, b.z] = p;
        [b.vx, b.vy, b.vz] = v;
        b.t = 0;
        b.down = 0;
        b.clean = false;
        const t = this.rider(to);
        b.to = t ? t.i : -1;
        this.epoch++;
        this._say("throw", this.holder, b.to);
        return true;
    }

    /** The ball reached `id`: it is theirs now. */
    catchBall(id, clean = false) {
        const r = this.rider(id), b = this.ball;
        if (this.phase !== PHASE.play || b.state !== BALL.fly || !this.alive(r) || r.away || r.i === this.holder) return false;
        const from = this.held;
        b.state = BALL.held;
        b.passes++;
        b.clean = !!clean;
        if (clean) {
            b.fuse = Math.min(b.len, b.fuse + POTATO.clean);
            r.points += POTATO.points.clean;
        }
        if (from) {
            from.tags++;
            from.points += POTATO.points.hit;
        }
        this.epoch++;
        this._say("hit", r.i, this.holder, clean ? 1 : 0);
        this.holder = r.i;
        this.heldFor = 0;
        return true;
    }

    /** A new ball lands on the rider with the most lives, by lot among equals. */
    _deal(not = -1) {
        const here = this.riders.filter((r) => this.alive(r) && !r.away && r.i !== not);
        const most = Math.max(0, ...here.map((r) => r.lives));
        const rich = here.filter((r) => r.lives === most);
        const bots = this.epoch === 0 ? rich.filter((r) => r.bot) : [];
        const to = rich.length ? this._oneOf(bots.length ? bots : rich) : this._pick(not);
        const b = this.ball;
        b.state = BALL.held;
        b.passes = 0;
        b.clean = false;
        const [lo, hi] = POTATO.fuse;
        b.len = b.fuse = lo + (hi - lo) * this.rand();
        b.heat = 0;
        this.epoch++;
        this.holder = to;
        this.heldFor = 0;
        this._say("deal", to);
    }

    _potato(dt, world) {
        const b = this.ball;
        if (b.state === BALL.rest) {
            this._rest -= dt;
            if (this._rest <= 0) this._deal(this._last);
            return;
        }
        b.fuse -= dt;
        b.heat = clamp(1 - b.fuse / b.len, 0, 1);
        this._move(dt, world);
        if (b.state === BALL.fly && (b.down > POTATO.lie || b.t > 4)) {
            b.state = BALL.back;
            b.t = 0;
            this.epoch++;
            this._say("miss", this.holder);
        } else if (b.state === BALL.back && b.t >= POTATO.home) {
            b.state = BALL.held;
            this.heldFor = 0;
            this.epoch++;
            if (!this.alive(this.held)) this._handOn();
        }
        // The fuse waits for a flight to end: it always goes off in someone's hands.
        if (b.state === BALL.held && b.fuse <= 0 && this.heldFor > 0.2) this._burst();
    }

    /** The ball's place: in the air, or on its way back. Held, the drawing puts it in the hands. */
    _move(dt, world) {
        const b = this.ball;
        if (b.state === BALL.fly) {
            b.t += dt;
            if (b.down > 0) {
                b.down += dt;
                return;
            }
            b.vy -= POTATO.gravity * dt;
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
            const g = world.ground(b.x, b.z);
            if (b.y < g + 0.1) {
                b.y = g + 0.1;
                b.down = 1e-4;
            }
        } else if (b.state === BALL.back) {
            b.t += dt;
            const h = this.held && world.body(this.held.id);
            if (!h) return;
            const left = Math.max(0.02, POTATO.home - b.t), k = Math.min(1, dt / left);
            b.x += (h.x - b.x) * k;
            b.z += (h.z - b.z) * k;
            b.y += (h.y + 1.1 + 2.2 * (left / POTATO.home) - b.y) * k;
        } else if (b.state === BALL.held) {
            const h = this.held && world.body(this.held.id);
            if (h) { b.x = h.x; b.y = h.y + 1.1; b.z = h.z; }
        }
    }

    _burst() {
        const r = this.held, P = POTATO.points;
        const before = this.active;
        r.lives--;
        if (r.lives <= 0) r.place = before;
        for (const o of this.riders) if (o !== r && this.alive(o)) o.points += P.survive;
        this._last = r.i;
        this._say("burst", r.i, -1, r.lives);
        this.ball.state = BALL.rest;
        this.epoch++;
        this.holder = -1;
        this._rest = POTATO.rest;
        if (this.active < 2) this._end();
    }

    // -------------------------------------------------------------- rooms

    /** The host is gone and this copy carries on in its place. */
    takeOver() {
        const b = this.ball;
        // The fuse was the host's secret: draw what is left of a new one.
        const [lo, hi] = POTATO.fuse;
        b.len = lo + (hi - lo) * this.rand();
        b.fuse = b.len * (1 - b.heat);
        this._rest = POTATO.rest;
        this.epoch++;
        for (const r of this.riders) r.quiet = 0;
        if (this.phase === PHASE.play && this.holder >= 0 && !this.alive(this.held)) this._handOn();
    }
}
