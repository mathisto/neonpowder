/**
 * Trick naming, scoring and records.
 *
 * The controller reports each landing (and each rail) for one frame; this turns
 * the report into a name riders would recognize, points, a combo multiplier and
 * all-time records. See docs/research/06-park-and-tricks.md for the vocabulary
 * and how SSX and Tony Hawk score.
 *
 * Names follow the real composition: direction, flip family with its count,
 * spin degrees, then the grab. "BS Double Cork 1080 Indy". Frontside means the
 * chest turns down the hill first; from switch, frontside is a Cab.
 */

import { GRABS } from "../core/input.js";

const RECORDS_KEY = "corduroy.records.v1";

/** Seconds on the snow without a trick before the combo resets. */
const COMBO_WINDOW = 2.5;
const COMBO_STEP = 0.25;
const COMBO_MAX = 4;

export const RECORD_FIELDS = [
    { k: "hangTime", label: "Hang time", fmt: (v) => v.toFixed(2) + " s" },
    { k: "distance", label: "Distance", fmt: (v) => v.toFixed(1) + " m" },
    { k: "height", label: "Height", fmt: (v) => v.toFixed(1) + " m" },
    { k: "topSpeed", label: "Top speed", fmt: (v) => Math.round(v * 3.6) + " km/h" },
    { k: "rotation", label: "Rotation", fmt: (v) => v + "°" },
    { k: "flips", label: "Flips", fmt: (v) => String(v) },
    { k: "trick", label: "Best trick", fmt: (v) => v.toLocaleString("en-US") },
];

const MULT = ["", "", "Double ", "Triple ", "Quad "];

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
    let held = 0;
    for (const g of r.grabs || []) {
        held += g.t;
        const n = GRABS[g.id];
        if (n && grabs[grabs.length - 1] !== n && g.t > 0.08) grabs.push(n);
    }
    let grab = grabs.slice(0, 3).join(" to ");
    if (grab && held > 0.8) grab = "Tweaked " + grab;

    const name = [core, grab].filter(Boolean).join(" ");
    if (name) return name;
    return r.airTime > 0.6 ? "Straight Air" : "";
}

export function trickPoints(r) {
    const deg = Math.abs(r.spin);
    const flips = Math.abs(r.flips);
    let rot = (deg / 180) * 120 + flips * 450;
    if (deg && flips) rot *= 1.4;
    let grab = 0;
    for (const g of r.grabs || []) if (g.t > 0.08) grab += 150 + Math.min(g.t, 2) * 250;
    const air = Math.max(0, r.airTime - 0.5) * 200 + r.height * 20;
    return Math.round((rot + grab + air) / 10) * 10;
}

export class TrickSystem {
    constructor() {
        this.score = 0;
        this.combo = 1;
        this._comboIdle = 0;
        this._recent = [];
        this.records = loadRecords();
        /** Latest event for the HUD; the HUD clears what it consumed. */
        this.event = null;
    }

    /** @param {number} dt @param {import("./controller.js").CharacterController} ch */
    update(dt, ch) {
        if (ch.grounded && !ch.rail) {
            this._comboIdle += dt;
            if (this._comboIdle > COMBO_WINDOW) this.combo = 1;
        } else {
            this._comboIdle = 0;
        }

        const newRecords = [];
        if (ch.grounded && ch.speed > (this.records.topSpeed || 0) && ch.speed > 5) {
            // Speed is a quiet record: no popup for every 0.1 km/h.
            const prev = this.records.topSpeed || 0;
            this.records.topSpeed = ch.speed;
            if (Math.floor(ch.speed * 3.6 / 5) > Math.floor(prev * 3.6 / 5) && prev > 0) newRecords.push("topSpeed");
            this._dirty = true;
        }

        const r = ch.report;
        if (r) this._onReport(r, newRecords);
        else if (newRecords.length) this.event = { kind: "records", records: newRecords };

        if (this._dirty) {
            this._saveSoon -= dt;
            if (!(this._saveSoon > 0)) {
                saveRecords(this.records);
                this._dirty = false;
                this._saveSoon = 2;
            }
        }
    }

    _onReport(r, newRecords) {
        if (r.kind === "rail") {
            const pts = Math.round((r.distance * 35 * (r.style === "Boardslide" ? 1.3 : 1)) / 10) * 10;
            if (pts <= 0) return;
            const total = Math.round(pts * this.combo);
            this.score += total;
            this.event = {
                kind: "land", name: (r.switch0 ? "Switch " : "") + r.style, grade: "clean",
                points: total, combo: this.combo, stats: `${r.distance.toFixed(1)} m of rail`,
                records: newRecords,
            };
            this.combo = Math.min(COMBO_MAX, this.combo + COMBO_STEP);
            return;
        }

        // Hops and crests with nothing done in them stay quiet; a trick, or
        // a straight air of 0.6 s or more, gets a card.
        const name = trickName(r);
        if (!name) return;

        let pts = trickPoints(r);
        const seen = this._recent.filter((n) => n === name).length;
        if (name && name !== "Straight Air") pts = Math.round(pts * Math.pow(0.6, seen) / 10) * 10;
        if (name) {
            this._recent.push(name);
            if (this._recent.length > 6) this._recent.shift();
        }

        const gradeK = r.grade === "clean" ? 1 : r.grade === "sketchy" ? 0.5 : 0;
        const total = Math.round(pts * gradeK * this.combo);
        this.score += total;

        if (r.grade !== "bail") {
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
            better("trick", total);
            if (newRecords.length) this._dirty = true;
        }

        const stats = `${r.airTime.toFixed(2)} s air · ${r.distance.toFixed(1)} m · ${r.height.toFixed(1)} m high`;
        this.event = {
            kind: "land", name, grade: r.grade, points: total,
            combo: this.combo, stats, records: newRecords, ontoRail: !!r.ontoRail,
        };

        if (r.grade === "bail") this.combo = 1;
        else if (pts > 0) this.combo = Math.min(COMBO_MAX, this.combo + COMBO_STEP);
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
