/**
 * Timed runs and the stats that build up over time.
 *
 * A run is S.runSeconds (two minutes by default) to score as much as possible,
 * Tony Hawk style: R or D-pad left starts one, or restarts it. When the clock
 * hits zero, a trick in progress still counts: the run waits for the rider to
 * land and the chain to bank (or bail), up to GRACE seconds, then closes.
 *
 * Every run is saved with its score and how it was made, so a rider can see
 * their history and their place in it. Lifetime totals (tricks landed, bails,
 * gates, distance, runs) count free riding too. Both live in localStorage.
 */

import { S } from "../core/settings.js";

const HISTORY_KEY = "corduroy.runs.v1";
const LIFETIME_KEY = "corduroy.lifetime.v1";
const HISTORY_MAX = 100;
/** Seconds after the buzzer to finish a trick in progress. */
const GRACE = 8;

export class Runs {
    /** @param {import("../character/tricks.js").TrickSystem} tricks */
    constructor(tricks) {
        this.tricks = tricks;
        /** "free", "run" or "ending" (time is up, finishing the last trick). */
        this.state = "free";
        /** Seconds left in the run. */
        this.left = 0;
        this.stats = null;
        this.history = load(HISTORY_KEY, []);
        this.lifetime = load(LIFETIME_KEY, { runs: 0, tricks: 0, bails: 0, gates: 0, distance: 0, bestRun: 0 });
        /** This frame's events for the HUD and sound: start, end. */
        this.events = [];
        this._save = 0;
    }

    start() {
        this.tricks.resetForRun();
        this.state = "run";
        this.left = S.runSeconds;
        this.stats = {
            tricks: 0, bails: 0, gates: 0, distance: 0, best: "", bestPts: 0,
            perfects: 0, longestChain: 0, bestChain: 0, topSpeed: 0, maxAir: 0,
        };
        this.events.push({ kind: "runStart", seconds: S.runSeconds });
    }

    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {boolean} pressed the start/restart button this frame
     */
    update(dt, ch, pressed) {
        this.events.length = 0;
        if (pressed) this.start();

        const life = this.lifetime;
        const st = this.state !== "free" ? this.stats : null;
        if (ch.grounded) {
            life.distance += ch.speed * dt;
            if (st) st.distance += ch.speed * dt;
        }
        if (st) st.topSpeed = Math.max(st.topSpeed, ch.speed);
        for (const ev of this.tricks.events) {
            if (ev.kind === "land") {
                life.tricks += ev.count;
                if (st) {
                    st.tricks += ev.count;
                    if (ev.points > st.bestPts) {
                        st.bestPts = ev.points;
                        st.best = ev.name;
                    }
                }
            } else if (ev.kind === "bail") {
                life.bails++;
                if (st) st.bails++;
            } else if (ev.kind === "gate") {
                life.gates++;
                if (st) st.gates++;
            } else if (ev.kind === "perfect") {
                if (st) st.perfects++;
            } else if (ev.kind === "bank" && st) {
                st.longestChain = Math.max(st.longestChain, ev.count);
                st.bestChain = Math.max(st.bestChain, ev.points);
            }
        }

        if (this.state === "run") {
            this.left -= dt;
            if (this.left <= 0) {
                this.left = 0;
                this.state = "ending";
                this._grace = GRACE;
                this.events.push({ kind: "buzzer" });
            }
        } else if (this.state === "ending") {
            this._grace -= dt;
            const settled = ch.grounded && !ch.rail && ch.bail <= 0 && !ch.pressDir;
            if (settled && this.tricks.chain) this.tricks.bankNow();
            if ((settled && !this.tricks.chain) || this._grace <= 0) this._finish();
        }

        this._save -= dt;
        if (this._save <= 0) {
            this._save = 5;
            store(LIFETIME_KEY, life);
        }
    }

    _finish() {
        if (this.tricks.chain) this.tricks.bankNow();
        const st = this.stats;
        const score = this.tricks.score;
        const run = {
            at: Date.now(), seconds: S.runSeconds, score, tricks: st.tricks, bails: st.bails,
            gates: st.gates, distance: Math.round(st.distance), best: st.best, bestPts: st.bestPts,
            perfects: st.perfects, longestChain: st.longestChain, bestChain: st.bestChain,
            topSpeed: Math.round(st.topSpeed * 10) / 10,
        };
        // Place among runs of the same length.
        const same = this.history.filter((r) => r.seconds === run.seconds);
        const place = 1 + same.filter((r) => r.score > score).length;
        const prevBest = same.reduce((m, r) => Math.max(m, r.score), 0);
        this.history.push(run);
        if (this.history.length > HISTORY_MAX) this.history.splice(0, this.history.length - HISTORY_MAX);
        this.lifetime.runs++;
        this.lifetime.bestRun = Math.max(this.lifetime.bestRun, score);
        store(HISTORY_KEY, this.history);
        store(LIFETIME_KEY, this.lifetime);
        this.state = "free";
        this.events.push({ kind: "runEnd", run, place, of: same.length + 1, record: score > prevBest && same.length > 0 });
    }
}

function load(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch {
        return fallback;
    }
}

function store(key, v) {
    try {
        localStorage.setItem(key, JSON.stringify(v));
    } catch {
        // Storage full or blocked: this session only.
    }
}
