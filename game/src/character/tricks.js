import { careerKey } from "../core/career.js";
/**
 * Trick naming, scoring, chains, the style meter and records.
 *
 * The controller reports each landing (and each rail) for one frame; this turns
 * the report into names riders would recognize and points. See
 * docs/research/06-park-and-tricks.md for the vocabulary and how SSX and Tony
 * Hawk score.
 *
 * Names follow the real composition: direction, flip family with its count,
 * spin degrees, then the grab. "BS Double Cork 1080 Indy". Frontside means the
 * chest turns down the hill first; from switch, frontside is a Cab. One air can
 * hold several tricks (a 360, then a backflip), and each is named on its own.
 *
 * Chains, Tony Hawk style: every trick landed within CHAIN_WINDOW seconds of
 * the last joins the chain, and the chain's points multiply by how many tricks
 * it holds. The chain banks into the score when the rider stays on the snow
 * past the window. A bail loses the whole chain.
 *
 * Manuals (nose and tail presses) hold the chain open while they last, as
 * manuals link combos in Tony Hawk; a press of PRESS_MIN or longer is a trick
 * of its own. Slalom gates also hold it open, and a finished course is a trick.
 *
 * Style, in the spirit of a character-action rank meter: landed tricks fill
 * it, speed and hard carving keep it topped up, idling drains it and a bail
 * knocks it down. The rank multiplies every chain banked while it holds.
 */

import { GRABS } from "../core/input.js";
import { countOf } from "./overs.js";

const RECORDS_KEY = careerKey("corduroy.records.v1");

/** Seconds on the snow without a trick before the chain banks. */
export const CHAIN_WINDOW = 3.5;
const CHAIN_MULT_MAX = 12;

export const RANKS = [
    { name: "Dusting", at: 0, mult: 1 },
    { name: "Flurry", at: 90, mult: 1.25 },
    { name: "Squall", at: 210, mult: 1.5 },
    { name: "Blizzard", at: 360, mult: 2 },
    { name: "Whiteout", at: 540, mult: 2.5 },
    { name: "Avalanche", at: 750, mult: 3 },
];
const FLOW_MAX = 950;
/** Seconds after the last gain before the meter starts to drain. */
const FLOW_HOLD = 2.0;
/**
 * Gate streak: every gate pays GATE_BASE times the streak multiplier, which
 * steps up by one every GATE_MULT_EVERY gates in a row (across courses and
 * tree runs), to GATE_MULT_MAX.
 */
const GATE_BASE = 50;
const GATE_MULT_EVERY = 3;
const GATE_MULT_MAX = 8;

/**
 * Injuries by what hit the snow (or the tree) first, mild then bad, each
 * with a made-up medical bill range in dollars. A hit over 0.7 is bad.
 */
const INJURIES = {
    head: [
        [["Bell rung", 0, 0], ["Goggle-shaped bruise", 40, 120], ["Bitten tongue", 0, 60]],
        [["Concussion", 2400, 6800], ["Compressed vertebra", 18000, 46000], ["Neck in a brace", 9000, 22000]],
    ],
    shoulder: [
        [["Bruised shoulder", 80, 300], ["Jammed shoulder", 200, 900]],
        [["Separated shoulder", 3500, 9000], ["Cracked collarbone", 4200, 12500], ["Dislocated shoulder", 2800, 7400]],
    ],
    chest: [
        [["Wind knocked out", 0, 0], ["Snow down the jacket", 0, 0], ["Bruised sternum", 150, 600]],
        [["Cracked rib", 1800, 5200], ["Two cracked ribs", 3600, 9800], ["Bruised lung", 6500, 19000]],
    ],
    back: [
        [["Jarred spine", 120, 500], ["Rattled teeth", 90, 400]],
        [["Slipped disc", 8000, 24000], ["Cracked vertebra", 21000, 58000]],
    ],
    wrist: [
        [["Jammed wrist", 90, 350], ["Sprained thumb", 120, 480]],
        [["Broken wrist", 3200, 8600], ["Snapped forearm", 9500, 26000]],
    ],
    hip: [
        [["Bruised hip", 60, 240], ["Grazed elbow", 30, 150]],
        [["Cracked pelvis", 14000, 38000], ["Hip pointer", 900, 2600]],
    ],
    knee: [
        [["Tweaked knee", 150, 700], ["Knee to the chin", 200, 800]],
        [["Torn ACL", 18000, 42000], ["Dislocated kneecap", 3800, 9900]],
    ],
    tailbone: [
        [["Bruised tailbone", 70, 260], ["Sore everything", 0, 40]],
        [["Cracked tailbone", 1600, 4800], ["Fractured coccyx", 2400, 6200]],
    ],
};
const SITES = Object.keys(INJURIES);

export const RECORD_FIELDS = [
    { k: "hangTime", label: "Hang time", fmt: (v) => v.toFixed(2) + " s" },
    { k: "distance", label: "Distance", fmt: (v) => v.toFixed(1) + " m" },
    { k: "height", label: "Height", fmt: (v) => v.toFixed(1) + " m" },
    { k: "topSpeed", label: "Top speed", fmt: (v) => Math.round(v * 3.6) + " km/h" },
    { k: "rotation", label: "Rotation", fmt: (v) => v + "°" },
    { k: "flips", label: "Flips", fmt: (v) => String(v) },
    { k: "trick", label: "Best trick", fmt: (v) => v.toLocaleString("en-US") },
    { k: "chain", label: "Best chain", fmt: (v) => v.toLocaleString("en-US") },
    { k: "chainLen", label: "Longest chain", fmt: (v) => v + " tricks" },
    { k: "gateStreak", label: "Gate streak", fmt: (v) => v + " gates" },
];

/** Seconds of air below which nothing done in the air is scored. */
const MIN_TRICK_AIR = 0.2;

/** Clearing something with a trick in the same air is worth this many times more. */
const OVER_TRICK = 2;
/** Each further one of the same kind in one air adds this share of its points again. */
const OVER_ROW = 0.5;
/** A repeat of the same kind within the last few clears keeps this share. */
const OVER_REPEAT = 0.8;

const MULT = ["", "", "Double ", "Triple ", "Quad "];

/** Name of one trick: a rotation, its grabs, or both. "" if nothing was done. */
export function trickName(r) {
    const deg = Math.abs(r.spin);
    const flips = Math.abs(r.flips);
    // Regular stance: a negative spin (anticlockwise from above) turns the
    // chest down the hill first, which is frontside. Switch mirrors it.
    const fs = (r.spin < 0) !== !!r.switch0;
    const dir = r.switch0 ? (fs ? "Cab" : "Switch BS") : fs ? "FS" : "BS";
    const back = r.flips > 0;

    let core = "";
    if (flips && deg) {
        const family = back ? (deg >= 720 ? "Cork" : "Rodeo") : "Misty";
        core = `${dir} ${MULT[Math.min(flips, 4)]}${family} ${deg}`;
    } else if (flips) {
        core = `${MULT[Math.min(flips, 4)]}${back ? "Backflip" : "Frontflip"}`;
        if (r.switch0) core = "Switch " + core;
    } else if (deg) {
        core = `${dir} ${deg}`;
    }

    const grabs = [];
    let held = 0, tweak = 0;
    for (const g of r.grabs || []) {
        held += g.t;
        tweak += g.tw || 0;
        const n = GRABS[g.id];
        if (n && grabs[grabs.length - 1] !== n && g.t > 0.08) grabs.push(n);
    }
    let grab = grabs.slice(0, 3).join(" to ");
    if (grab && (held > 0.8 || tweak > 0.2)) grab = "Tweaked " + grab;

    return [core, grab].filter(Boolean).join(" ");
}

/** Points for one trick's rotation and grabs, before grade and chain. */
export function partPoints(p) {
    const deg = Math.abs(p.spin);
    const flips = Math.abs(p.flips);
    let rot = (deg / 180) * 120 + flips * 450;
    if (deg && flips) rot *= 1.4;
    let grab = 0;
    // Chord grabs (two or three face buttons) are harder to hit, and worth more.
    // A tweak (jump held through the grab) adds up to 300 more.
    for (const g of p.grabs || []) {
        if (g.t > 0.08) grab += 150 + Math.min(g.t, 2) * 250 + (g.id >= 6 ? 100 : 0) + Math.min(g.tw || 0, 1.5) * 200;
    }
    return rot + grab;
}

/** Points for the air itself: hang time, height and distance. */
export function airPoints(r) {
    return Math.max(0, r.airTime - 0.5) * 220 + r.height * 25 + r.distance * 4;
}

const round10 = (v) => Math.round(v / 10) * 10;

export class TrickSystem {
    constructor() {
        this.score = 0;
        /** The open chain, or null: { moves: [{name, points}], base, idle }. */
        this.chain = null;
        this.flow = 0;
        this.rank = 0;
        this._flowHold = 0;
        this._recent = [];
        this._recentOvers = [];
        /** Slalom gates passed in a row, across courses; a miss or a bail resets it. */
        this.gateStreak = 0;
        /** The gate run being ridden, for the HUD: { passed, total } or null. */
        this.gateRun = null;
        this.records = loadRecords();
        /** This frame's events, for the HUD and the sound. */
        this.events = [];
        /** Multipliers features set: on every chain banked, and on clears. */
        this.gain = { all: 1, over: 1 };
    }

    /** The gate streak's multiplier: x1 for the first gates, one more every few. */
    get gateMult() {
        return Math.min(GATE_MULT_MAX, 1 + Math.floor(Math.max(0, this.gateStreak - 1) / GATE_MULT_EVERY));
    }

    get chainMult() {
        return this.chain ? Math.min(CHAIN_MULT_MAX, this.chain.moves.length) : 0;
    }

    get rankMult() {
        return RANKS[this.rank].mult;
    }

    /** Fraction of the way from this rank to the next, 0..1. */
    get rank01() {
        const a = RANKS[this.rank].at;
        const b = this.rank + 1 < RANKS.length ? RANKS[this.rank + 1].at : FLOW_MAX;
        return Math.min(1, Math.max(0, (this.flow - a) / (b - a)));
    }

    /** @param {number} dt @param {import("./controller.js").CharacterController} ch */
    update(dt, ch) {
        this.events.length = 0;
        if (ch.perfect) {
            this.events.push({ kind: "perfect" });
            this._gainFlow(60);
        }
        const onSnow = ch.grounded && !ch.rail;

        // ---------------------------------------------------------- chain
        if (this.chain && onSnow && ch.bail <= 0 && !ch.pressDir) {
            this.chain.idle += dt;
            if (this.chain.idle > CHAIN_WINDOW) this._bank();
        }

        // ----------------------------------------------------------- flow
        // Speed and a loaded edge keep the meter warm. They can never lift it
        // into the next rank: only a landed trick does that.
        let riding = false;
        if (onSnow && ch.bail <= 0) {
            const fast = Math.max(0, ch.speed - 16) * 0.5;
            const carve = ch.speed > 12 ? Math.abs(ch.carve) * 9 : 0;
            riding = fast + carve > 0.5;
            if (riding) this._gainFlow((fast + carve) * dt, false);
        }
        // Riding fast slows the drain to a third; a hard carve can then hold
        // or nudge the meter within its rank, while a straight tuck still lets
        // it sink.
        this._flowHold -= dt;
        if (this._flowHold < 0) {
            this.flow = Math.max(0, this.flow - (22 + this.flow * 0.04) * (riding ? 0.35 : 1) * dt);
        }
        this._updateRank();

        // --------------------------------------------------------- records
        const newRecords = [];
        if (ch.grounded && ch.speed > (this.records.topSpeed || 0) && ch.speed > 5) {
            // Speed is a quiet record: no popup for every 0.1 km/h.
            const prev = this.records.topSpeed || 0;
            this.records.topSpeed = ch.speed;
            if (Math.floor(ch.speed * 3.6 / 5) > Math.floor(prev * 3.6 / 5) && prev > 0) newRecords.push("topSpeed");
            this._dirty = true;
        }

        if (ch.pressReport) this._onPress(ch.pressReport, ch);
        if (ch.crashReport) {
            const loss = this._lose(ch.crashReport.hit, ch.crashReport.site);
            this.events.push({
                kind: "bail", name: ch.crashReport.what, lost: loss.lost, count: loss.count,
                injury: loss.injury, bill: loss.bill, hit: ch.crashReport.hit, crash: true,
            });
        }
        const r = ch.report;
        if (r) this._onReport(r, newRecords, ch);
        else if (newRecords.length) this.events.push({ kind: "records", records: newRecords });

        if (this._dirty) {
            this._saveSoon -= dt;
            if (!(this._saveSoon > 0)) {
                saveRecords(this.records);
                this._dirty = false;
                this._saveSoon = 2;
            }
        }
    }

    /**
     * Feed the style meter. A trick holds it from draining. Riding (`hold`
     * false) adds a little, but never past the top of the current rank.
     */
    _gainFlow(v, hold = true) {
        if (hold) {
            this.flow = Math.min(FLOW_MAX, this.flow + v);
            this._flowHold = FLOW_HOLD;
            return;
        }
        const next = RANKS[this.rank + 1];
        const cap = next ? next.at - 1 : FLOW_MAX;
        if (this.flow < cap) this.flow = Math.min(cap, this.flow + v);
    }

    _updateRank() {
        let r = 0;
        for (let i = 0; i < RANKS.length; i++) if (this.flow >= RANKS[i].at) r = i;
        // Hysteresis: drop a rank only once clearly below it, so it never flickers.
        if (r < this.rank && this.flow > RANKS[this.rank].at - 30) r = this.rank;
        if (r !== this.rank) {
            this.events.push({ kind: "rank", rank: r, up: r > this.rank });
            this.rank = r;
        }
    }

    /** Add tricks to the chain, opening one if needed. */
    _addMoves(moves) {
        if (!this.chain) this.chain = { moves: [], base: 0, idle: 0 };
        for (const m of moves) {
            this.chain.moves.push(m);
            this.chain.base += m.points;
        }
        this.chain.idle = 0;
    }

    /** A fresh score for a timed run: no chain, an empty style meter. */
    resetForRun() {
        this.score = 0;
        this.chain = null;
        this.flow = 0;
        this._flowHold = 0;
        this._recent = [];
        this._recentOvers = [];
        this.gateStreak = 0;
        this.gateRun = null;
        this._updateRank();
    }

    /**
     * What an air passed over, as moves for the chain: one per kind, "Over a
     * lift tower" or "Over 3 trees". Doubled when the air held a trick.
     */
    _overMoves(overs, tricked) {
        const kinds = new Map();
        for (const o of overs || []) {
            const k = kinds.get(o.what);
            if (k) k.n++;
            else kinds.set(o.what, { n: 1, points: o.points });
        }
        const moves = [];
        for (const [what, { n, points }] of kinds) {
            const seen = this._recentOvers.filter((w) => w === what).length;
            this._recentOvers.push(what);
            if (this._recentOvers.length > 6) this._recentOvers.shift();
            const row = n * (1 + OVER_ROW * (n - 1));
            moves.push({
                name: `Over ${countOf(what, n)}`,
                points: points * row * (tricked ? OVER_TRICK : 1) * OVER_REPEAT ** seen * this.gain.over,
            });
        }
        return moves;
    }

    /**
     * A trick from outside the rider's own moves (a named gap, a chair let go
     * of): joins the chain and shows on the card. `fresh` false keeps its full
     * value however often it is repeated.
     * @param {string} name @param {number} points
     * @param {{ stats?: string, fresh?: boolean, tone?: string, quiet?: boolean }} [o]
     */
    addTrick(name, points, o = {}) {
        const pts = round10(points * (o.fresh === false ? 1 : this._freshness(name)));
        if (pts <= 0) return 0;
        this._addMoves([{ name, points: pts }]);
        this._gainFlow(pts * 0.07);
        this._updateRank();
        if (!o.quiet) {
            this.events.push({
                kind: "land", name, grade: "clean", points: pts, count: 1,
                stats: o.stats || "", records: [], tone: o.tone || "", extra: true,
            });
        }
        return pts;
    }

    /** Bank the open chain now (the run clock ran out). */
    bankNow() {
        this._bank();
    }

    _bank() {
        const c = this.chain;
        this.chain = null;
        if (!c || c.base <= 0) return;
        const n = c.moves.length;
        const mult = Math.min(CHAIN_MULT_MAX, n);
        const total = Math.round(c.base * mult * this.rankMult * this.gain.all);
        this.score += total;
        const recs = [];
        if (n > 1 && total > (this.records.chain || 0)) {
            this.records.chain = total;
            recs.push("chain");
        }
        if (n > 1 && n > (this.records.chainLen || 0)) {
            this.records.chainLen = n;
            recs.push("chainLen");
        }
        if (recs.length) this._dirty = true;
        this.events.push({ kind: "bank", points: total, count: n, base: c.base, mult, rankMult: this.rankMult, records: recs });
    }

    /** An injury for a slam on `site` (random when unknown), and its bill. */
    static injury(site, hit) {
        const sites = INJURIES[site] ? INJURIES[site] : INJURIES[SITES[(Math.random() * SITES.length) | 0]];
        const pool = sites[hit > 0.7 ? 1 : 0];
        const [name, lo, hi] = pool[(Math.random() * pool.length) | 0];
        const bill = hi > 0 ? Math.round((lo + (hi - lo) * Math.random()) / 10) * 10 : 0;
        return { name, bill };
    }

    _lose(hit, site) {
        const c = this.chain;
        this.chain = null;
        const lost = c ? Math.round(c.base * Math.min(CHAIN_MULT_MAX, c.moves.length) * this.rankMult) : 0;
        const inj = TrickSystem.injury(site, hit);
        const injury = inj.name;
        this.gateStreak = 0;
        this.gateRun = null;
        // The meter takes the hit too: most of it gone.
        this.flow = Math.max(0, this.flow * 0.35 - 40);
        this._flowHold = 0;
        this._updateRank();
        return { lost, count: c ? c.moves.length : 0, injury, bill: inj.bill };
    }

    /** Repeats within the last eight tricks are worth less each time. */
    _freshness(name) {
        const seen = this._recent.filter((n) => n === name).length;
        this._recent.push(name);
        if (this._recent.length > 8) this._recent.shift();
        return Math.pow(0.6, seen);
    }

    /** A nose or tail manual ended: a trick if held long enough, a bail if lost. */
    _onPress(p, ch) {
        const name = `${p.switch0 ? "Switch " : ""}${p.end} Manual`;
        if (p.washout) {
            const loss = this._lose(0.4, ch?.bailSite);
            this.events.push({
                kind: "bail", name: `Washed out of a ${name}`, lost: loss.lost, count: loss.count,
                injury: loss.injury, bill: loss.bill, hit: 0.4, crash: true,
            });
            return;
        }
        const pts = round10((60 + Math.min(p.time, 6) * 110) * this._freshness(name));
        if (pts <= 0) return;
        this._addMoves([{ name, points: pts }]);
        this._gainFlow(pts * 0.07);
        this._updateRank();
        this.events.push({
            kind: "land", name, grade: "clean", points: pts, count: 1,
            stats: `${p.time.toFixed(1)} s on the ${p.end.toLowerCase()}`, records: [],
        });
    }

    /**
     * Knocked a rider down (combat/combat.js): points by who it was, times the
     * style rank; the chain stays open and the meter climbs a little.
     * @param {string} name @param {number} points @param {string} took a weapon taken, or ""
     */
    knockdown(name, points, took) {
        if (this.chain) this.chain.idle = 0;
        this._gainFlow(18);
        const pts = round10(points * this.rankMult);
        this.score += pts;
        this.events.push({ kind: "knockdown", name, points: pts, took });
    }

    /** Points straight into the score for something done (shaking off the Drifthound). */
    award(text, points) {
        this.score += points;
        this._gainFlow(Math.min(40, points * 0.02));
        this.events.push({ kind: "note", text, tone: "rank", points });
    }

    /**
     * A slalom gate passed: the chain stays open and the meter holds. `passed`
     * and `total` count from the gate the rider joined the run at.
     */
    gate(passed, total) {
        if (this.chain) this.chain.idle = 0;
        // The streak pays straight into the score and the meter, more at
        // each step of its multiplier.
        const was = this.gateStreak > 0 ? this.gateMult : 0;
        this.gateStreak++;
        const mult = this.gateMult;
        this._gainFlow(3 + 1.5 * mult);
        const points = GATE_BASE * mult;
        this.score += points;
        this.gateRun = { passed, total };
        const records = [];
        if (this.gateStreak > (this.records.gateStreak || 0)) {
            this.records.gateStreak = this.gateStreak;
            this._dirty = true;
            if (this.gateStreak > 3) records.push("gateStreak");
        }
        this.events.push({ kind: "gate", passed, total, streak: this.gateStreak, points, mult, multUp: was > 0 && mult > was, records });
    }

    /**
     * A slalom course ended. Three gates or more in a row score; a clean
     * course scores half again. `full` is false when the rider joined it
     * partway down: then `total` is the gates left from there, and the clean
     * bonus is a quarter.
     */
    slalom(passed, total, time, full = true) {
        this.gateRun = null;
        if (passed < total) this.gateStreak = 0;
        if (passed < 3) {
            this.events.push({ kind: "slalom", passed, total, points: 0 });
            return;
        }
        const clean = passed === total;
        const name = clean ? `Slalom ${total} gates` : `Slalom ${passed}/${total}`;
        const bonus = clean ? (full ? 1.5 : 1.25) : 1;
        const pts = round10(passed * 110 * bonus * this._freshness(name));
        this._addMoves([{ name, points: pts }]);
        this._gainFlow(pts * 0.07 + (clean ? 20 : 0));
        this._updateRank();
        this.events.push({
            kind: "land", name, grade: "clean", points: pts, count: 1,
            stats: `${passed} of ${total} gates · ${time.toFixed(1)} s`, records: [],
        });
    }

    _onReport(r, newRecords, ch) {
        if (r.kind === "rail") {
            const name = (r.switch0 ? "Switch " : "") + r.style;
            const pts = round10((r.distance * 35 * (r.worth || 1) + (r.bonus || 0))
                * (r.style.endsWith("Boardslide") ? 1.3 : 1) * this._freshness(name));
            if (pts <= 0) return;
            this._addMoves([{ name, points: pts }]);
            this._gainFlow(pts * 0.07);
            this._updateRank();
            this.events.push({
                kind: "land", name, grade: "clean", points: pts, count: 1,
                stats: `${r.distance.toFixed(1)} m of rail`, records: newRecords,
            });
            return;
        }

        // Each part of the air is its own trick.
        const parts = r.parts && r.parts.length ? r.parts : [r];
        const moves = [];
        for (const p of parts) {
            const name = trickName(p);
            if (!name) continue;
            moves.push({ name, points: partPoints(p) * this._freshness(name) });
        }
        const tricked = moves.length > 0;
        // Halfpipe airs are named for how they come down: straight up and back
        // is an Air to Fakie, one carried along the pipe a Frontside or
        // Backside Air (by the wall the chest faced). A grab alone takes the same.
        if (r.pipe && !r.spin && !r.flips) {
            const fs = r.pipe.fs ? "Frontside" : "Backside";
            if (!moves.length) {
                const name = r.pipe.fakie ? "Air to Fakie" : `${fs} Air`;
                moves.push({ name, points: 120 * this._freshness(name) });
            } else if (moves.length === 1) {
                moves[0].name = r.pipe.fakie ? `${moves[0].name} to Fakie` : `${fs} ${moves[0].name}`;
            }
        }
        // Popped off the nose: the first trick is a nollie one, worth a bit
        // more; a nollie with nothing else in it is a trick of its own.
        if (r.nollie) {
            if (moves.length) {
                moves[0].name = "Nollie " + moves[0].name;
                moves[0].points *= 1.15;
            } else {
                moves.push({ name: "Nollie", points: 80 * this._freshness("Nollie") });
            }
        }
        if (r.perfect && r.grade !== "bail") {
            moves.push({ name: "Perfect Pop", points: 150 * this._freshness("Perfect Pop") });
        }
        // A signature trick (features/boost), worth its own points.
        const sig = r.signature;
        if (sig) moves.push({ name: sig.name, points: sig.points * this._freshness(sig.name) });
        if (!moves.length && r.airTime > 0.6) moves.push({ name: "Straight Air", points: 0 });

        if (r.grade === "bail") {
            const hit = ch.bailHit || 0.5;
            const loss = this._lose(hit, ch.bailSite);
            this.events.push({
                kind: "bail", name: moves.map((m) => m.name).join(" + "),
                lost: loss.lost, count: loss.count, injury: loss.injury, bill: loss.bill, hit,
                unfinished: sig?.name || "",
            });
            return;
        }
        // A hop or crest with nothing done in it stays quiet, and so does a
        // bump on a lumpy run-out that a held grab or stick turned into a
        // zero-point "trick".
        const overs = this._overMoves(r.overs, tricked);
        if (!moves.length && !overs.length) return;
        if (!moves.length) moves.push({ name: "Straight Air", points: 0 });
        if (r.airTime < MIN_TRICK_AIR && !r.perfect && !r.ontoRail) return;

        // The air's own points ride on its last trick; a sketchy landing halves all of it.
        moves[moves.length - 1].points += airPoints(r);
        moves.push(...overs);
        const gradeK = r.grade === "clean" ? 1 : 0.5;
        let airTotal = 0;
        for (const m of moves) {
            m.points = round10(m.points * gradeK);
            airTotal += m.points;
        }
        this._addMoves(moves);
        // A straight air scores, but only a real trick feeds the style meter.
        const styled = moves.filter((m) => m.name !== "Straight Air");
        if (styled.length) {
            const pts = styled.reduce((a, m) => a + m.points, 0);
            this._gainFlow(pts * 0.07 + (r.grade === "clean" ? 12 : 0) + (styled.length > 1 ? 25 : 0));
        }
        this._updateRank();

        const rec = this.records;
        const better = (k, v) => {
            if (v > (rec[k] || 0) + 1e-6) {
                rec[k] = v;
                newRecords.push(k);
            }
        };
        better("hangTime", r.airTime);
        better("distance", r.distance);
        better("height", r.height);
        better("rotation", Math.abs(r.spin));
        better("flips", Math.abs(r.flips));
        better("trick", airTotal);
        if (newRecords.length) this._dirty = true;

        const stats = `${r.airTime.toFixed(2)} s air · ${r.distance.toFixed(1)} m · ${r.height.toFixed(1)} m high` +
            (overs.length && tricked ? " · trick over ×" + OVER_TRICK : "");
        this.events.push({
            kind: "land", name: moves.map((m) => m.name).join(" + "), grade: r.grade,
            points: airTotal, stats, records: newRecords, count: moves.length, ontoRail: !!r.ontoRail,
            tone: sig ? "signature" : "", signature: sig?.name || "",
        });
    }
}

function loadRecords() {
    try {
        return JSON.parse(localStorage.getItem(RECORDS_KEY) || "{}") || {};
    } catch {
        return {};
    }
}

function saveRecords(rec) {
    try {
        localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
    } catch {
        // Storage full or blocked: records live for this session only.
    }
}
