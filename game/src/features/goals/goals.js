import { careerKey, inCareer } from "../../core/career.js";
/**
 * The three open goals: draws them, counts them, saves them, and starts the
 * next, harder set when all three are done. No DOM and no engine in here.
 */

import { BY_ID, GOALS, TIERS, amount, drawable } from "./goalData.js";

import { MILL } from "../../core/course.js";

// Keep the two sets independently resumable. Gear remains rider-wide.
const KEY = careerKey(MILL ? "neonpowder.mill-goals.v1" : "neonpowder.goals.v1");
/** A goal does not come back within this many draws. */
const RECENT = 15;
// Only intentional riding tasks belong in the run picker. Every tier has
// alternatives even after two families and disabled features are excluded.
const POOL = new Set([
    "grabs", "spins", "backflips", "frontflips", "rails", "rail-meters", "manuals", "pops", "bank", "gates",
    "chain-long", "chain-points", "big-spin", "transfer", "one-grind", "score", "one-manual", "double-flip",
    "tower-flip", "tower-spin", "grab-set", "streak", "clean-course", "no-bail",
    "both-ways", "both-flips", "switch-ride", "nollies", "metal-mix", "both-ends", "same-again", "tweaks", "long-grab",
]);

if (MILL) {
    for (const goal of GOALS) if (["rail", "gate", "tower"].includes(goal.fam)) POOL.delete(goal.id);
    POOL.delete("pops"); // No built kickers on the creek.
    POOL.add("mill-banks");
}

export class GoalBoard {
    /** @param {any} game @param {any} storage */
    constructor(game, storage) {
        this.game = game;
        this.selected = "";
        this.attempt = null;
        this._only = [];
        /** Sets finished so far. */
        this.sets = 0;
        /** The open goals, one per tier: { id, n, v, m, p, done }. */
        this.open = [];
        this.recent = [];
        /** Goals finished since the last `take()`. */
        this._fresh = [];
        this._dirty = false;
        try {
            this.storage = storage ?? globalThis.localStorage;
            const s = JSON.parse(this.storage.getItem(KEY) || "{}") || {};
            this.selected = s.selected || "";
            this.sets = Math.max(0, s.sets | 0);
            this.recent = (s.recent || []).filter((id) => BY_ID.has(id));
            this.open = (s.open || []).filter((o) => BY_ID.has(o?.id) && Number.isFinite(o.n) && o.n > 0 && BY_ID.get(o.id).text(o.n, o.p))
                .map((o) => ({ id: o.id, n: o.n, v: +o.v || 0, m: o.m || {}, p: o.p, done: !!o.done }));
        } catch { /* storage blocked: this session only */ }
    }

    /** Fill what is missing or can no longer be done. Call when the game is up. */
    settle() {
        if (this.open.length === TIERS.length && this.open.every((o) => o.done)) this.open = [];
        const kept = TIERS.map(([tier]) => this.open.find((o) => BY_ID.get(o.id).tier === tier
            && (o.done || POOL.has(o.id)) && !BY_ID.get(o.id).gone?.(o) && (o.done || drawable({ ...BY_ID.get(o.id), from: 0, until: undefined }, this.sets, this.game))));
        this.open = kept;
        for (let i = 0; i < TIERS.length; i++) if (!this.open[i]) this.open[i] = this._draw(i);
        if (!this.open.some(o => o.id === this.selected && !o.done)) this.selected = "";
        this.save();
    }

    /** A new goal for tier `i`, unlike the other two and unlike recent ones. */
    _draw(i) {
        const tier = TIERS[i][0];
        const fams = new Set(this.open.filter((o, k) => o && k !== i).map((o) => BY_ID.get(o.id).fam));
        const all = GOALS.filter((g) => POOL.has(g.id) && g.tier === tier && !fams.has(g.fam) && drawable(g, this.sets, this.game));
        const pool = all.filter((g) => !this.recent.includes(g.id));
        const list = pool.length ? pool : all;
        // Start with deliberate grabs. Swapping still works.
        const opener = !this.sets ? ["grabs", MILL ? "mill-banks" : "chain-long", "both-flips"][i] : null;
        const g = (!this.recent.includes(opener) && list.find(item => item.id === opener)) || list[(Math.random() * list.length) | 0];
        this.recent.push(g.id);
        if (this.recent.length > RECENT) this.recent.shift();
        return { id: g.id, n: amount(g, Math.min(this.sets + 3, 7)), v: 0, m: {}, p: g.pick?.(this.game), done: false };
    }

    /** Swap goal `i` for another of its tier. */
    swap(i) {
        if (!this.open[i] || this.open[i].done) return;
        if (this.selected === this.open[i].id) this.selected = "";
        this.open[i] = this._draw(i);
        this.save();
    }

    choose(id) {
        if (id && !this.open.some(o => !o.done && o.id === id)) return false;
        this.selected = id;
        this.save();
        return true;
    }

    // Keep provisional results out of the save. Quitting or restarting
    // discards the attempt, while an unsuccessful finish retains the choice.
    startAttempt() {
        this.settle();
        const o = this.open.find(o => o.id === this.selected && !o.done);
        this.attempt = o ? { ...o, v: 0, m: {} } : null;
        this._only[0] = this.attempt;
        this._fresh.length = 0;
    }

    finishAttempt() {
        const o = this.attempt;
        this.attempt = null;
        if (o?.done) {
            const i = this.open.findIndex(g => g.id === o.id);
            if (i < 0 || this.open[i].done) return null;
            this.open[i] = o;
            this.selected = "";
            if (this.complete) this.sets++;
            this.save();
        }
        return o;
    }

    /** The next set, after the last one has been celebrated. */
    next() {
        this.open = [];
        this.settle();
    }

    get complete() {
        return this.open.length === TIERS.length && this.open.every((o) => o.done);
    }

    text(o) {
        return BY_ID.get(o.id).text(o.n, o.p);
    }

    /** "2 of 3", "61 of 80 m", or "" for a goal with nothing to count. */
    progress(o) {
        const g = BY_ID.get(o.id);
        if (!g.n || g.hide || o.done) return "";
        const v = Math.min(o.v, o.n);
        if (!g.fmt) return o.n > 1 ? `${Math.floor(v)} of ${o.n}` : "";
        // The unit once: "120 of 300 m".
        return `${g.fmt(v).replace(/( [a-z/]+|°)$/, "")} of ${g.fmt(o.n)}`;
    }

    /** How far along, 0..1. */
    part(o) {
        return o.done ? 1 : BY_ID.get(o.id).hide ? 0 : Math.min(1, o.v / o.n);
    }

    /**
     * Something happened: `kind` is a handler name in goalData.js.
     * @param {string} kind @param {any} arg @param {any} [frame] @param {boolean} [inRun]
     */
    feed(kind, arg, frame, inRun = false) {
        if (inCareer && !inRun) return;
        for (const o of this.attempt ? this._only : this.open) {
            if (o.done) continue;
            const g = BY_ID.get(o.id);
            const fn = g[kind];
            if (!fn || (g.within === "run" && !inRun)) continue;
            const v = o.v;
            fn(arg, o, frame);
            if (o.v !== v) this._dirty = true;
            if (o.v >= o.n - 1e-6) {
                o.done = true;
                o.v = o.n;
                this._fresh.push(o);
                if (this.attempt) continue;
                if (this.complete) this.sets++;
                this.save();
            }
        }
    }

    /** The chain closed ("chain"), or a run began ("run"): those goals start over. */
    reset(within) {
        for (const o of this.attempt ? this._only : this.open) {
            if (o.done || BY_ID.get(o.id).within !== within) continue;
            o.v = 0;
            o.m = {};
        }
    }

    /** Goals finished since last asked, or null. */
    take() {
        if (!this._fresh.length) return null;
        const f = this._fresh;
        this._fresh = [];
        return f;
    }

    saveIfChanged() {
        if (this._dirty) this.save();
    }

    save() {
        this._dirty = false;
        try {
            this.storage.setItem(KEY, JSON.stringify({ sets: this.sets, open: this.open, recent: this.recent, selected: this.selected }));
        } catch { /* storage full or blocked */ }
    }
}
