/**
 * Party messages. They travel with the session's own (net/protocol.js), and a
 * client from before them ignores both types; the relay forwards them as they are.
 *
 *   pt {t, id, v, g, tm, n, k, ph, c, s, e, h, hf, r, b, ev, to?}
 *        from the host, 6 times a second and at every change: the whole game.
 *        g the game, tm the host's term (it goes up when a host is replaced),
 *        n a sequence number, e the epoch (rules.js), h who is it,
 *        r riders as [id, seconds it or lives, immune, flags, points, passes on, place],
 *        b the ball as [state, passes, heat 0..20, to, t, down, x, y, z, vx, vy, vz],
 *        ev the last few events as [n, kind, a, b, x], so a lost message loses nothing,
 *        to the rider who takes over when a host leaves on purpose.
 *   pc {t, id, g, k, e?, ...}
 *        to the host: k "hi" (once a second: in, and aw 1 if in a menu), "out",
 *        "tag" (to, how), "throw" (p, v, to) or "catch" (c 1 if clean). The
 *        sender repeats a claim until the epoch moves on or it gives up.
 *
 * Everything read here comes from another machine: each field is checked and
 * bounded, and a message that makes no sense reads as null.
 */

import { ID_RE } from "../../net/protocol.js";
import { KINDS, PHASE, EVENTS, HOWS, BALL, MAX_RIDERS, TAG, POTATO } from "./rules.js";

export const PARTY_VERSION = 1;
export const GAME_RE = /^[a-z0-9]{4,10}$/;
/** Fastest a thrown ball may go, m/s: the throw plus a rider flat out. */
const V_MAX = 80;
const POS_MAX = 1e7;
const CLAIMS = ["hi", "out", "tag", "throw", "catch"];

const num = (v, lo, hi, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const int = (v, lo, hi, d = 0) => Math.round(num(v, lo, hi, d));
const vec = (a, m) => (Array.isArray(a) && a.length === 3 && a.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= m) ? a.slice() : null);
const r2 = (v) => Math.round(v * 100) / 100;

/** @param {import("./rules.js").PartyGame} g */
export function packState(g, id, term, n, to = "") {
    const b = g.ball;
    const m = {
        t: "pt", id, v: PARTY_VERSION, g: g.id, tm: term, n, k: g.kind, ph: g.phase,
        c: r2(g.clock), s: g.seconds, e: g.epoch, h: g.holder, hf: r2(Math.min(99, g.heldFor)),
        r: g.riders.map((r) => [
            r.id, g.kind === "tag" ? r2(r.time) : r.lives, r2(r.immune),
            (r.away ? 1 : 0) | (r.gone ? 2 : 0), r.points, r.tags, r.place,
        ]),
        b: g.kind === "potato" ? [
            b.state, b.passes, Math.round(b.heat * 20), b.to, r2(b.t), r2(b.down),
            r2(b.x), r2(b.y), r2(b.z), r2(b.vx), r2(b.vy), r2(b.vz),
        ] : null,
        ev: g.events.slice(-6).map((e) => [e.n, EVENTS.indexOf(e.kind), e.a, e.b, e.x]),
        sh: g.short ? 1 : 0,
    };
    if (to) m.to = to;
    return m;
}

/** A host's message, checked, or null. */
export function readState(m) {
    if (!m || m.t !== "pt" || m.v !== PARTY_VERSION || !ID_RE.test(m.id) || typeof m.g !== "string" || !GAME_RE.test(m.g)) return null;
    if (!KINDS.includes(m.k) || ![0, 1, 2].includes(m.ph) || !Array.isArray(m.r) || !m.r.length || m.r.length > MAX_RIDERS) return null;
    const tag = m.k === "tag", seen = new Set(), riders = [];
    for (const a of m.r) {
        if (!Array.isArray(a) || typeof a[0] !== "string" || !ID_RE.test(a[0]) || seen.has(a[0])) return null;
        seen.add(a[0]);
        const f = int(a[3], 0, 3);
        riders.push({
            id: a[0], time: tag ? num(a[1], 0, 3600) : 0, lives: tag ? 0 : int(a[1], 0, 9),
            immune: num(a[2], 0, TAG.noBack), away: !!(f & 1), gone: !!(f & 2),
            points: int(a[4], 0, 1e6), tags: int(a[5], 0, 999), place: int(a[6], 0, MAX_RIDERS),
        });
    }
    const last = riders.length - 1;
    const who = (v) => int(v, -1, last, -1);
    const B = Array.isArray(m.b) ? m.b : [];
    if (!tag && B.length !== 12) return null;
    const events = [];
    for (const e of Array.isArray(m.ev) ? m.ev.slice(-8) : []) {
        if (!Array.isArray(e) || !EVENTS[e[1]] || !(e[0] > 0)) continue;
        events.push({ n: int(e[0], 1, 1e6), kind: EVENTS[e[1]], a: who(e[2]), b: who(e[3]), x: int(e[4], 0, 99) });
    }
    return {
        from: m.id, game: m.g, term: int(m.tm, 0, 1e6), n: int(m.n, 0, 1e9), kind: m.k, phase: m.ph,
        clock: num(m.c, 0, 3600), seconds: tag ? int(m.s, 10, 600, 120) : 0, epoch: int(m.e, 0, 1e6),
        holder: who(m.h), heldFor: num(m.hf, 0, 99), riders, events, short: !!m.sh,
        to: typeof m.to === "string" && seen.has(m.to) ? m.to : "",
        ball: tag ? null : {
            state: int(B[0], 0, BALL.back), passes: int(B[1], 0, 999), heat: int(B[2], 0, 20) / 20, to: who(B[3]),
            t: num(B[4], 0, 10), down: num(B[5], 0, 10),
            x: num(B[6], -POS_MAX, POS_MAX), y: num(B[7], -POS_MAX, POS_MAX), z: num(B[8], -POS_MAX, POS_MAX),
            vx: num(B[9], -V_MAX, V_MAX), vy: num(B[10], -V_MAX, V_MAX), vz: num(B[11], -V_MAX, V_MAX),
        },
    };
}

/** A claim, checked, or null. */
export function readClaim(m) {
    if (!m || m.t !== "pc" || !ID_RE.test(m.id) || typeof m.g !== "string" || !GAME_RE.test(m.g) || !CLAIMS.includes(m.k)) return null;
    const c = { from: m.id, game: m.g, k: m.k, epoch: int(m.e, -1, 1e6, -1), away: m.aw === 1, clean: m.c === 1, to: "", how: "touch", p: null, v: null };
    if (typeof m.to === "string" && ID_RE.test(m.to)) c.to = m.to;
    if (HOWS.includes(m.how)) c.how = m.how;
    if (m.k === "tag" && !c.to) return null;
    if (m.k === "throw") {
        c.p = vec(m.p, POS_MAX);
        c.v = vec(m.v, V_MAX);
        if (!c.p || !c.v) return null;
    }
    return c;
}

/** The furthest apart two riders may look to the host for a claim to stand, m: lag, not reach. */
const FAR = { touch: 9, shove: 9, snowball: 70, hit: 70, pass: 9, handed: 0 };

/**
 * The host rules on a claim. `body(id)` is where the host sees a rider.
 * @returns {boolean} true if the game changed
 */
export function judge(g, c, body) {
    if (c.game !== g.id) return false;
    const r = g.rider(c.from);
    if (c.k === "hi") {
        if (r && !r.gone) { r.quiet = 0; r.away = c.away; }
        return false;
    }
    if (!r || r.gone) return false;
    if (c.k === "out") { g.leave(c.from); return true; }
    if (c.k === "catch" && c.epoch === g.epoch - 1 && g.ball.state === BALL.back && g.ball.to === r.i) {
        // It hit them on their screen while the word of it was on its way here,
        // and we had just called it a miss.
        g.ball.state = BALL.fly;
        return g.catchBall(c.from, c.clean);
    }
    if (c.epoch !== g.epoch) return false;
    const a = body(c.from);
    if (!a) return false;
    if (c.k === "tag") {
        const b = body(c.to);
        if (!b || Math.hypot(a.x - b.x, a.z - b.z) > FAR[c.how]) return false;
        return g.pass(c.from, c.to, c.how);
    }
    if (c.k === "throw") {
        if (Math.hypot(c.p[0] - a.x, c.p[2] - a.z) > 12) return false;
        return g.throwBall(c.from, c.p, c.v, c.to);
    }
    const b = g.ball;
    if (Math.hypot(b.x - a.x, b.z - a.z) > 16) return false;
    return g.catchBall(c.from, c.clean);
}

/**
 * Bring a copy up to date. Returns false, changing nothing, for a message that
 * is stale or from someone who is not the host.
 * @param {import("./rules.js").PartyGame} g
 * @param {{ host: string, term: number, n: number }} link who we follow, updated here
 * @param {ReturnType<typeof readState>} st
 * @param {number} [hold] epoch we are waiting to see after a claim of our own, or -1
 */
export function applyState(g, link, st, hold = -1) {
    if (st.game !== g.id || st.kind !== g.kind || !accept(link, st) || !st.riders.some((r) => r.id === st.from)) return false;
    // The list only grows; a different rider in a place is a lie.
    if (st.riders.length < g.riders.length || g.riders.some((r, i) => st.riders[i].id !== r.id)) return false;
    link.host = st.from;
    link.term = st.term;
    link.n = st.n;
    for (let i = 0; i < st.riders.length; i++) {
        const w = st.riders[i];
        let r = g.riders[i];
        if (!r) {
            r = { id: w.id, name: "", bot: false, i, quiet: 0, awayFor: 0 };
            g.riders.push(r);
        }
        Object.assign(r, { time: w.time, lives: w.lives, immune: w.immune, away: w.away, gone: w.gone, points: w.points, tags: w.tags, place: w.place });
    }
    g.phase = st.phase;
    g.seconds = st.seconds;
    g.short = st.short;
    // Small differences are the network's; only a real one moves the clock.
    if (st.phase !== PHASE.play || Math.abs(g.clock - st.clock) > 0.35) g.clock = st.clock;
    for (const e of st.events) {
        if (e.n > g.eventN) {
            g.eventN = e.n;
            g.events.push(e);
            if (g.events.length > 12) g.events.shift();
            if (e.kind === "over") g.winner = e.a;
        }
    }
    // A claim of ours is on its way: keep showing what we did until it is answered.
    if (hold > 0 && st.epoch < hold && st.phase === PHASE.play) return true;
    const news = st.epoch !== g.epoch;
    g.epoch = st.epoch;
    g.holder = st.holder;
    if (news || Math.abs(g.heldFor - st.heldFor) > 0.4) g.heldFor = st.heldFor;
    if (st.ball) {
        const b = g.ball, w = st.ball;
        b.heat = w.heat;
        b.passes = w.passes;
        b.to = w.to;
        if (news || b.state !== w.state) Object.assign(b, w);
    }
    return true;
}

/** Newer than what we have, from the host we follow or one that has replaced it. */
function accept(link, st) {
    if (st.term > link.term) return st.term <= link.term + 8;
    if (st.term < link.term) return false;
    // Two took over at once: the lower id keeps it.
    if (st.from !== link.host) return st.from < link.host;
    return st.n > link.n;
}

/** Who takes over from a lost host: the lowest id among those still in it. */
export function successors(g, host, here) {
    return g.riders.filter((r) => !r.gone && r.id !== host && here(r.id)).map((r) => r.id).sort();
}
