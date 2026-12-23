import { careerKey, inCareer } from "../core/career.js";
/**
 * Runs, the modes they can be ridden in, and the stats that build up over time.
 *
 * A mode is registered with `registerMode` and ridden with `start(id)`; the run
 * button starts the last one picked again. Every mode shares the clock, the
 * run's stats, the saved history (kept apart per mode and board) and the
 * results screen, and adds its own rules in `start`, `update` and `end`.
 * "score" is the plain timed run described next. A mode, or anything in the
 * game, can end a run at once with `finish(cause)`: the rider was caught.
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

const HISTORY_KEY = careerKey("corduroy.runs.v1");
const LIFETIME_KEY = careerKey("corduroy.lifetime.v1");
const HISTORY_MAX = 100;
/** Seconds after the buzzer to finish a trick in progress. */
const GRACE = 8;

/**
 * @typedef {{
 *   id: string, name: string, blurb: string,
 *   seconds?: number | (() => number) | null,   the clock; null counts up until `finish`
 *   order?: number,                             place in the menu
 *   value?: (runs: Runs) => number,             what is ranked; the score by default
 *   format?: (v: number) => string,             how that reads on the results screen
 *   lowWins?: boolean,                          a race: the smallest value is the best
 *   hound?: boolean,                            the Drifthound comes for the last stretch (features/hunt)
 *   board?: () => string,                       a separate history (the day, the course)
 *   title?: (ev: any) => string,                heading of the results screen
 *   rows?: (runs: Runs, ev: any) => [string, string][],  its own lines, above the usual stats
 *   start?: (runs: Runs) => void,
 *   update?: (dt: number, runs: Runs) => void,
 *   end?: (runs: Runs, ev: any) => void,        always called when the run stops, also on a restart
 * }} Mode
 */

/** @type {Map<string, Mode>} */
export const MODES = new Map();

/** @param {Mode} m */
export function registerMode(m) {
    MODES.set(m.id, m);
}

registerMode({
    id: "score", name: "Timed run", order: 0,
    blurb: "Score as much as you can before the clock runs out.",
    seconds: () => S.runSeconds, hound: true,
    start: (runs) => runs.game?.placeRider?.(0, 0),
});

export class Runs {
    /** @param {import("../character/tricks.js").TrickSystem} tricks */
    constructor(tricks) {
        this.tricks = tricks;
        /** "free", "run" or "ending" (time is up, finishing the last trick). */
        this.state = "free";
        /** The mode being ridden, or the last one picked. */
        this.mode = MODES.get("score");
        /** Seconds left in the run (Infinity without a clock) and seconds ridden. */
        this.left = 0;
        this.elapsed = 0;
        /** The game's parts (main.js), for modes. @type {any} */
        this.game = null;
        this.stats = null;
        this.history = load(HISTORY_KEY, []);
        this.lifetime = load(LIFETIME_KEY, { runs: 0, tricks: 0, bails: 0, gates: 0, distance: 0, bestRun: 0 });
        /** This frame's events for the HUD and sound: start, end. */
        this.events = [];
        /** Events raised between updates, delivered with the next one. */
        this._next = [];
        this._save = 0;
    }

    /** Start (or restart) a mode; without an id, the one ridden last. */
    start(id = this.mode.id) {
        if (this.state !== "free") this.mode.end?.(this, null);
        this.mode = MODES.get(id) || MODES.get("score");
        const sec = typeof this.mode.seconds === "function" ? this.mode.seconds() : this.mode.seconds;
        this.seconds = sec ?? 0;
        this.tricks.resetForRun();
        this.state = "run";
        this.left = sec ?? Infinity;
        this.elapsed = 0;
        this.stats = {
            tricks: 0, bails: 0, gates: 0, distance: 0, best: "", bestPts: 0,
            perfects: 0, longestChain: 0, bestChain: 0, topSpeed: 0, maxAir: 0,
        };
        // Snapshot progress before the first frame can credit any distance, landings or gates.
        this.game?.features?.by?.goals?.beginRun?.();
        this._emit({ kind: "runStart", seconds: this.seconds, mode: this.mode });
        this.mode.start?.(this);
    }

    /**
     * Choose the mode the run button starts next. A run of another mode ends
     * here, by its own `end`: nothing may set `mode` past it.
     * @param {string} id
     */
    pick(id) {
        const m = MODES.get(id) || MODES.get("score");
        if (m !== this.mode) this.quit();
        this.mode = m;
    }

    /** Leave the run without a result, back to free riding. */
    quit() {
        if (this.state === "free") return;
        this.state = "free";
        this.mode.end?.(this, null);
    }

    /**
     * End the run now, whatever the rider is doing. The score stands; the open
     * chain is lost unless `bank` says otherwise.
     * @param {string} cause for the results screen ("Caught by the Drifthound"), or ""
     */
    finish(cause = "", { bank = false } = {}) {
        if (this.state === "free") return;
        if (!bank) this.tricks.chain = null;
        this._finish(cause);
    }

    /** What this run is worth in its mode. */
    get value() {
        return this.mode.value ? this.mode.value(this) : this.tricks.score;
    }

    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} ch
     * @param {boolean} pressed the start/restart button this frame
     */
    update(dt, ch, pressed) {
        this.events = this._next;
        this._next = [];
        this._in = true;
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

        if (this.state !== "free") {
            this.elapsed += dt;
            this.mode.update?.(dt, this);
        }
        if (this.state === "run") {
            this.left -= dt;
            if (this.left <= 0) {
                this.left = 0;
                this.state = "ending";
                this._grace = GRACE;
                this._emit({ kind: "buzzer" });
            }
        } else if (this.state === "ending") {
            this._grace -= dt;
            const settled = ch.grounded && !ch.rail && ch.bail <= 0 && !ch.pressDir;
            if (settled && this.tricks.chain) this.tricks.bankNow();
            if ((settled && !this.tricks.chain) || this._grace <= 0) this._finish();
        }

        this._in = false;
        this._save -= dt;
        if (this._save <= 0) {
            this._save = 5;
            store(LIFETIME_KEY, life);
        }
    }

    _finish(cause = "") {
        if (this.tricks.chain) this.tricks.bankNow();
        const st = this.stats;
        const score = this.tricks.score;
        const run = {
            at: Date.now(), mode: this.mode.id, board: this.mode.board?.() || "", seconds: this.seconds, value: this.value,
            elapsed: Math.round(this.elapsed * 10) / 10, cause, score, tricks: st.tricks, bails: st.bails,
            gates: st.gates, distance: Math.round(st.distance), best: st.best, bestPts: st.bestPts,
            perfects: st.perfects, longestChain: st.longestChain, bestChain: st.bestChain,
            topSpeed: Math.round(st.topSpeed * 10) / 10,
        };
        // Place among runs of the same mode, board and length.
        const same = this.peers(run);
        const low = this.mode.lowWins;
        const place = 1 + same.filter((r) => (low ? worth(r) < run.value : worth(r) > run.value)).length;
        this.history.push(run);
        if (this.history.length > HISTORY_MAX) this.history.splice(0, this.history.length - HISTORY_MAX);
        if (inCareer) {
            const best = this.lifetime.events ??= {};
            for (const key of ["gates", "bestChain", "longestChain", "perfects", "score", "tricks", "topSpeed"])
                best[key] = Math.max(best[key] || 0, run[key]);
            if (!run.bails) best.clean = Math.max(best.clean || 0, run.tricks);
        }
        this.lifetime.runs++;
        this.lifetime.bestRun = Math.max(this.lifetime.bestRun, score);
        store(HISTORY_KEY, this.history);
        store(LIFETIME_KEY, this.lifetime);
        this.state = "free";
        const ev = { kind: "runEnd", run, mode: this.mode, cause, place, of: same.length + 1, record: place === 1 && same.length > 0 };
        ev.title = this.mode.title?.(ev) || cause || "Run over";
        ev.rows = this.mode.rows?.(this, ev) || [];
        this.mode.end?.(this, ev);
        this._emit(ev);
    }

    /** Inside `update` an event goes out this frame, outside it with the next. */
    _emit(ev) {
        (this._in ? this.events : this._next).push(ev);
    }

    /** Earlier runs that a run is ranked against. */
    peers(run) {
        return this.history.filter((r) => r !== run && (r.mode || "score") === run.mode
            && (r.board || "") === run.board && r.seconds === run.seconds);
    }
}

/** A saved run's ranked value; runs from before modes were ranked by score. */
export const worth = (r) => r.value ?? r.score;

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
